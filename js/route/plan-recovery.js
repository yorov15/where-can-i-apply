import { weekKey } from '../exams/study-plan.js';
import { shortGoal } from './week-task-copy.js';

const taskPrefix = /^(week|plan|study):\d{4}-W\d{2}:/u;
const planPrefix = /^(?:week|plan):\d{4}-W\d{2}:/u;
const practice = ({ kind }) => ['mock', 'practice', 'lesson', 'review'].includes(kind);
import { mapTasks, equalDeadline } from './plan-history.js';
export { rememberPlanDeadlines, missedWeekHistory } from './plan-history.js';
const sortDay = (a, b) => (a ?? '9999-12-31').localeCompare(b ?? '9999-12-31');

const applicationId = (task) => task.applicationGoalId
  ?? (task.routeId ?? task.taskId.replace(planPrefix, '')).match(/^apply:(.+)$/u)?.[1];
const routeKey = (task) => task.routeId ?? (applicationId(task) ? `apply:${applicationId(task)}` : null);
const stableKey = (task) => {
  const id = applicationId(task);
  return id ? `apply:${id}` : routeKey(task) ?? task.taskId.replace(taskPrefix, '$1:');
};
const hardDate = (task) => task.dueOn ?? task.actionDue ?? null;
function goalDecision(goal, tasks, warnings, today) {
  const { deadline } = goal;
  const closed = deadline.state === 'closed' || Boolean(deadline.closes && deadline.closes < today);
  const result = { id: goal.id, name: shortGoal(goal) || goal.id, closes: deadline.closes ?? null,
    confidence: deadline.confidence ?? null, ...(deadline.clock ? { clock: deadline.clock } : {}) };
  const decide = (outcome, reason) => ({ ...result, outcome, reason });
  if (goal.sent) return decide('sent', goal.reason || 'Заявка уже отправлена. Не готовь её повторно.');
  if (goal.prepOnly) return { ...decide('verify', goal.reason), closes: null, confidence: null, clock: undefined };
  if (closed && deadline.confidence === 'confirmed') return decide('closed', 'Этот набор закрыт. Не трать время на его заявку; проверь следующий набор или запас.');
  if (goal.profileBlocked) return decide('drop', goal.reason || 'Подтверждённое условие допуска не выполнено. Сверь его в карточке программы.');
  if (closed) return decide('verify', 'Примерный срок прошёл. Точной даты в Nerio нет. Проверь новый срок на сайте программы.');
  if (!deadline.closes || deadline.confidence !== 'confirmed') return decide('verify', 'Точный срок не подтверждён. Сначала найди дату этого набора у программы.');
  const blocker = warnings.find(warning => (warning.goalId === goal.id || warning.goalIds?.includes(goal.id))
    && ['application-capacity', 'preparation-capacity', 'essay-capacity', 'preparation-deadline-passed',
      'documents-capacity', 'exam-too-late', 'exam-closed'].includes(warning.code));
  const apply = tasks.find(task => !task.done && task.checkpointKind === 'apply' && applicationId(task) === goal.id);
  if (blocker || apply && !apply.routeId) return decide('verify',
    blocker?.text ?? apply.hint ?? 'Проверь обязательные условия и расходы. Не считай заявку готовой.');
  if (apply) return decide('continue', 'В плане есть дела до срока подачи. Проверь, успевают ли необходимые документы и результаты.');
  return decide('verify', 'Подачи нет в очереди. Проверь, отправлена ли заявка и что ещё можно сделать до срока.');
}

// lastReview хранит дату, но не список решений. Показываем срез журнала
// и фактической очереди, не выдаём его за список снятых на сверке задач.
function reviewedPlan({ routeState, weeks, today }) {
  const reviewedOn = routeState.lastReview;
  if (!reviewedOn || reviewedOn > today) return null;
  const reviewWeek = weekKey(reviewedOn);
  const archived = mapTasks(routeState.weekPlan ?? {}).flatMap(([week, tasks]) =>
    tasks.filter(task => task.title?.trim() && (week < reviewWeek
      || week === reviewWeek && (task.missedDay ?? task.day) < reviewedOn))
      .map(task => ({ task, week })));
  const scheduled = weeks.flatMap(week => week.tasks);
  const carried = routeState.carryTasks ?? [];
  const current = [...scheduled, ...carried];
  const key = task => practice(task) ? task.taskId : stableKey(task);
  const active = new Map();
  for (const task of current) {
    const id = key(task);
    if (!active.has(id)) active.set(id, []);
    active.get(id).push(task);
  }
  const covers = (a, b) => !a.programIds?.length
    || a.programIds.every(id => b.programIds?.includes(id));
  const matches = task => (active.get(key(task)) ?? []).filter(item =>
    covers(task, item) && (!hardDate(task) || hardDate(task) === hardDate(item)));
  const scheduledTasks = new Set(scheduled);
  const scopeKey = task => JSON.stringify([key(task), [...(task.programIds ?? [])].sort()]);
  const latest = new Map();
  for (const { task, week } of archived) latest.set(scopeKey(task), { task, week });
  const stateOf = task => {
    const same = matches(task);
    const routeId = routeKey(task);
    const doneOnRoute = !task.programIds?.length && routeId && Object.hasOwn(routeState.done ?? {}, routeId);
    if (task.done || same.some(item => item.done) || doneOnRoute) return 'completed';
    if (same.some(item => scheduledTasks.has(item))) return 'queued';
    return same.length ? 'held' : 'outside';
  };
  const items = [...latest.values()].map(({ task, week }) => {
    const chosenDay = task.missedDay ?? task.day;
    const actionDue = hardDate(task);
    const outcome = stateOf(task);
    return { taskId: task.taskId, title: task.title, week, outcome,
      ...(chosenDay ? { chosenDay } : {}), ...(actionDue ? { actionDue } : {}) };
  });
  // Сохранившиеся в отдельном списке отметки могут не иметь старой записи.
  for (const task of carried) {
    if (!task.title?.trim() || latest.has(scopeKey(task))) continue;
    latest.set(scopeKey(task), true);
    items.push({ taskId: task.taskId, title: task.title, outcome: stateOf(task) });
  }
  const done = items.filter(item => item.outcome === 'completed').length;
  return { reviewedOn, weeks: [...new Set(archived.map(row => row.week))], done, items, goals: [], backup: null };
}

// Старые недели остаются журналом, а не вторым списком для выполнения.
// Сопоставляем их с пересчитанной очередью и отдельно около каждой цели
// сохраняем полный статус срока, в том числе если дела больше не нужны.
export function recoverPlan({ history, goals, weeks, routeState, routeSteps, warnings, backup, today }) {
  if (!history.weeks.length && !history.pending.length) return reviewedPlan({ routeState, weeks, today });
  const current = weeks[0].key;
  const scheduled = weeks.flatMap(week => week.tasks.map(task => ({ task, week })));
  const currentTasks = scheduled.map(({ task }) => task);
  const decisions = goals.map(goal => {
    const result = goalDecision(goal, currentTasks, warnings, today);
    const formerDeadlines = (routeState.recoveryDeadlines?.[goal.id] ?? []).filter(date =>
      goal.deadline.confidence !== 'confirmed' || !equalDeadline(date, goal.deadline));
    return formerDeadlines.length ? { ...result, formerDeadlines } : result;
  })
    .sort((a, b) => sortDay(a.closes, b.closes));
  const byGoal = new Map(decisions.map(goal => [goal.id, goal]));
  const byStep = new Map(routeSteps.map(step => [step.id, step]));
  const completed = new Set(scheduled.filter(({ task }) => task.done).map(({ task }) => stableKey(task)));
  const completedLater = new Map();
  for (const [week, tasks] of mapTasks(routeState.weekPlan ?? {})) {
    for (const task of tasks) if (task.done) completedLater.set(stableKey(task), week);
  }
  const open = new Map();
  for (const entry of scheduled) {
    const key = stableKey(entry.task);
    if (!entry.task.done && !open.has(key)) open.set(key, entry);
  }
  const items = new Map();
  for (const { item, week } of history.pending) {
    const stable = stableKey(item);
    const routeId = routeKey(item);
    if (byStep.get(routeId)?.done || routeId && Object.hasOwn(routeState.done ?? {}, routeId)
        || !practice(item) && (completed.has(stable) || completedLater.get(stable) >= week)) continue;
    const next = open.get(stable);
    const preliminaryId = item.taskId.match(/^plan:\d{4}-W\d{2}:(?:start|essay-[^:]+|choice|practice):(.+)$/u)?.[1];
    const step = byStep.get(routeId ?? preliminaryId);
    const goalIds = item.programIds?.length ? item.programIds
      : applicationId(item) ? [applicationId(item)]
      : step?.taskProgramIds ?? step?.programIds ?? next?.task.programIds ?? [];
    const due = hardDate(item);
    const row = { taskId: item.taskId, title: item.title, week, routeId, programIds: goalIds,
      ...(due ? { actionDue: due } : {}), ...(item.day ?? item.missedDay ? { chosenDay: item.day ?? item.missedDay } : {}) };
    const related = goalIds.map(id => byGoal.get(id)).filter(Boolean);
    const active = next?.task.programIds?.some(id => byGoal.has(id) && !['closed','drop','sent'].includes(byGoal.get(id).outcome));
    const dateChanged = due && (next && hardDate(next.task) !== due || applicationId(item) && !related.some(goal => goal.closes === due));
    let outcome, reason;
    if (dateChanged && (!related.length || related.some(goal => !['closed','drop','sent'].includes(goal.outcome)))) {
      outcome = 'verify';
      reason = 'Ранее был записан другой срок. Сверь срок и условия этого набора; старую дату не считаем новой.';
    } else if (next && (!goalIds.length || active || next.task.privateAction || next.task.kind === 'followup')
      && (!practice(item) || item.taskId === next.task.taskId)) {
      outcome = next.week.key === current ? 'today-week' : 'later-week';
      if (next.task.privateAction && next.task.dueOn && next.task.dueOn < today) {
        outcome = 'verify'; reason = 'Дата из ответа прошла. Проверь в кабинете, можно ли ещё выполнить условие.';
      } else reason = next.task.kind === 'verify' || next.task.checkpointKind === 'apply' && !next.task.routeId
        ? 'В новой очереди сначала проверка срока или условий. Заявка не отмечена готовой.'
        : next.week.key === current ? 'Дело осталось в очереди этой недели. Прежний выбранный день не переносим.'
          : 'Дело перенесено на следующую часть плана без изменения срока программы.';
    } else if (related.length && related.every(goal => ['closed','drop','sent'].includes(goal.outcome))) {
      outcome = 'drop'; reason = related.map(goal => goal.reason).filter((r,i,all) => all.indexOf(r)===i).join(' ');
    } else if (practice(item)) {
      outcome = 'drop'; reason = 'Старую тренировку не добавляем сверх нового плана. Выбери занятия из пересчитанной очереди.';
    } else if (goalIds.length && !related.length) {
      outcome = 'drop'; reason = 'Этой программы больше нет среди выбранных целей. Если она нужна, проверь её условия и добавь снова.';
    } else {
      outcome = 'verify'; reason = 'Дело не вошло в новую очередь. Сверь, нужно ли оно сейчас и хватит ли времени до срока.';
    }
    items.set(due ? `${stable}|${due}` : stable, { ...row, outcome, reason,
      ...(next ? { nextWeek: next.week.start, nextTaskId: next.task.taskId } : {}) });
  }
  const selected = goals.find(goal => goal.role === 'backup' && !goal.blocked && !goal.sent);
  const reserve = backup ?? (selected ? { id: selected.id, name: shortGoal(selected), reason: selected.reason } : null);
  return { weeks: history.weeks, done: history.done,
    items: [...items.values()].sort((a,b)=>sortDay(a.actionDue,b.actionDue)), goals: decisions, backup: reserve };
}
