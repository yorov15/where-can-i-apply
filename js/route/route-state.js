import { localDay } from '../lib/dates.js';
import { SCORE_LIMITS } from '../lib/limits.js';
import { normalizeSchoolWeek } from './school-week.js';
import { emptyProfile } from '../profile/profile.js';
import { weekKey } from '../exams/study-plan.js';
import { isGoalStatus, isSent, statusOf } from '../lib/goal-status.js';
import { ROUTE_STATE_KEY, MAX_GOALS, MAX_DISMISSED, MAX_BALANCE_HIDDEN, STUDY_HOURS, portableStep, isStepDone, safeKey, day,
  list, copy, object, normalize, validPlanBudget, PORTABLE_DOCS, PLAN_KEY, normalizeGoalChange } from './route-state-core.js';
export { ROUTE_STATE_KEY, ROUTE_VERSION, MAX_GOALS, MAX_DISMISSED, MAX_BALANCE_HIDDEN, WEEK_HOURS, loadRouteState,
  portableStep, doneStepGoals, isStepDone, exportState, importState, isDone, reconcileProgress } from './route-state-core.js';

export function saveRouteState(state, storage) {
  if (!storage?.setItem) return false;
  try {
    const next = normalize(state);
    if (!next) return false;
    storage.setItem(ROUTE_STATE_KEY, JSON.stringify(next));
    // Совместимость со старой вкладкой каталога; источник истины — v2.
    try { storage.setItem(PLAN_KEY, JSON.stringify(next.goals)); } catch { /* маршрут уже сохранён */ }
    return true;
  } catch { return false; }
}

export function setGoals(state, ids, { today, tasks = [], steps = [] } = {}) {
  const next = copy(state);
  const goals = list(ids);
  // Старый длинный план не обрезаем. Новые цели сверх лимита не добавляем.
  if (goals.length > MAX_GOALS && goals.some(id => !next.goals.includes(id))) return next;
  if (day(today) && next.goals.length && (goals.length !== next.goals.length || goals.some(id => !next.goals.includes(id)))) {
    // Старые общие галочки появились до привязки к целям. Без привязки
    // отметка репетиции IELTS или старого перевода стала бы зачётом в новом вузе.
    const related = new Map(steps.flatMap(step => [step.id, ...(step.legacyIds ?? [])].map(id => [id, step])));
    for (const id of Object.keys(next.done)) {
      const step = related.get(id);
      if ((step ? !portableStep(step) : /^(?:test|doc):/.test(id) && !PORTABLE_DOCS.has(id))
          && !next.doneScope?.[id]?.length) {
        (next.doneScope ??= {})[id] = step?.taskProgramIds?.length ? step.taskProgramIds
          : step?.programIds?.length ? step.programIds : next.goals;
      }
    }
  }
  if (day(today) && (next.goalChange || next.goals.some(id => !goals.includes(id)))) {
    const added = goals.filter(id => !next.goals.includes(id));
    const removed = next.goals.filter(id => !goals.includes(id) && !next.goalChange?.added.includes(id));
    const currentWeek = weekKey(today);
    const previous = [...(next.goalChange?.tasks ?? []), ...[
      ...(next.weekPlan[currentWeek] ?? []), ...next.carryTasks, ...tasks,
    ].filter(task => !task.done && task.programIds?.length
      && task.programIds.some(id => removed.includes(id)) && task.programIds.every(id => !goals.includes(id)))];
    const change = normalizeGoalChange({
      removed: [...(next.goalChange?.removed ?? []), ...removed].filter(id => !goals.includes(id)),
      added: [...(next.goalChange?.added ?? []), ...added].filter(id => goals.includes(id) && !next.goalChange?.removed.includes(id)),
      tasks: [...new Map(previous.map(task => [task.routeId ?? task.taskId, task])).values()],
    });
    if (change) next.goalChange = change;
    else delete next.goalChange;
    const retired = next.goals.filter(id => !goals.includes(id));
    const keep = task => task.done || !task.programIds?.some(id => retired.includes(id))
      || task.programIds.some(id => goals.includes(id));
    if (retired.length) {
      next.carryTasks = next.carryTasks.filter(keep);
      for (const week of Object.keys(next.weekPlan)) next.weekPlan[week] = next.weekPlan[week].filter(keep);
    }
  }
  return { ...next, goals };
}

export function replaceGoal(state, from, to, options) {
  const next = copy(state);
  if (!next.goals.includes(from) || !safeKey(to) || next.goals.includes(to) || isSent(statusOf(next, from).status)
      || isSent(statusOf(next, to).status)) return next;
  const changed = setGoals(next, next.goals.map(id => id === from ? to : id), options);
  return changed.goals.includes(to) && changed.dismissed?.includes(to) ? toggleDismissed(changed, to) : changed;
}

export function acknowledgeGoalChange(state) {
  const next = copy(state);
  delete next.goalChange;
  return next;
}

// Совпавшее дело не исчезло: общий документ остался или тот же экзамен
// ещё нужен. Сами черновики и сданные результаты не копируем в новый вуз.
export function goalChangeSummary(state, route, weekly) {
  const change = state?.goalChange;
  if (!change) return null;
  const routeIds = new Set((route?.steps ?? []).flatMap(step => [step.id, ...(step.legacyIds ?? [])]));
  const tasks = weekly?.personalPlan?.weeks.flatMap(week => week.tasks) ?? weekly?.week?.tasks ?? [];
  const current = new Set(tasks.filter(task => !task.done).flatMap(task => [task.taskId, task.code].filter(Boolean)));
  const commonDocuments = [...new Set((route?.steps ?? []).filter(step => step.done && portableStep(step)).map(step => step.title).filter(Boolean))];
  const essayDrafts = state.applications?.materials.filter(material => change.removed.includes(material.goalId)
    && material.versions.some(version => ['essay', 'short-answer'].includes(version.kind))).length ?? 0;
  return { ...change, commonDocuments, essayDrafts, tasks: change.tasks.filter(task => !current.has(task.taskId)
    && (!task.routeId || !routeIds.has(task.routeId)) && (!task.code || !current.has(task.code))) };
}

// Статус заявки по цели. «Рассматриваю» — состояние по умолчанию, его не храним.
// Дата ставится, когда статус меняется, и не сдвигается, если выбрали тот же.
export function setGoalStatus(state, id, status, today = localDay()) {
  const next = copy(state);
  if (!safeKey(id) || !day(today)) return next;
  if (status === 'thinking') delete next.statuses[id];
  else if (isGoalStatus(status)) {
    const same = next.statuses[id]?.status === status;
    next.statuses[id] = { status, since: same ? next.statuses[id].since : today };
  }
  return next;
}

// Отложить программу («Не моё») или вернуть её в список каталога.
export function toggleDismissed(state, id) {
  const next = copy(state);
  if (!safeKey(id)) return next;
  const current = next.dismissed ?? [];
  const dismissed = current.includes(id) ? current.filter(item => item !== id) : [...current, id].slice(-MAX_DISMISSED);
  if (dismissed.length) next.dismissed = dismissed;
  else delete next.dismissed;
  return next;
}

// «Понятно, скрыть» в «Проверке пути». Повторное скрытие ничего не меняет.
export function hideBalance(state, id) {
  const next = copy(state);
  if (!safeKey(id)) return next;
  const current = next.balanceHidden ?? [];
  if (!current.includes(id)) next.balanceHidden = [...current, id].slice(-MAX_BALANCE_HIDDEN);
  return next;
}

export function setGoal(state, id) {
  return setGoals(state, id ? [id] : []);
}

// Базовый документ можно снова достать и использовать. Перевод, заверение,
// эссе и тренировку не трактуем как зачёт по требованиям другого вуза.
export function toggleStep(state, stepId, today = localDay(), aliases = [], step = null) {
  const next = copy(state);
  if (!safeKey(stepId) || !day(today)) return next;
  const ids = [stepId, ...aliases.filter(safeKey)];
  const checked = step ? isStepDone(next, step) : ids.some(id => Object.hasOwn(next.done, id));
  const scoped = step && !portableStep(step) ? step.taskProgramIds?.length ? step.taskProgramIds : step.programIds : [];
  const older = [...new Set(ids.flatMap(id => next.doneScope?.[id] ?? []))];
  const olderDate = ids.filter(id => next.doneScope?.[id]?.length).map(id => next.done[id]).filter(day).sort()[0];
  for (const id of ids) {
    delete next.done[id];
    if (next.doneScope) delete next.doneScope[id];
  }
  const goals = checked ? older.filter(id => !scoped?.includes(id)) : [...new Set([...older, ...(scoped ?? [])])];
  if (!checked || goals.length) next.done[stepId] = older.length && olderDate ? olderDate : today;
  if (goals.length) (next.doneScope ??= {})[stepId] = goals;
  return next;
}

export function clearProgress(state) {
  const next = copy(state);
  next.done = {};
  delete next.doneScope;
  for(const entry of next.portfolio?.experiences??[])for(const step of entry.workPlan?.steps??[]){step.done=false;delete step.completedOn;}
  for (const tasks of Object.values(next.weekPlan)) for (const task of tasks) task.done = false;
  return next;
}

// Файл «Скачать маршрут»: маршрут и анкета. importState анкету не читает,
// поэтому старые файлы по-прежнему загружаются.
export function exportFile(state, profile) { return JSON.stringify({ ...copy(state), profile }); }
// Анкета из такого файла. Берём только известные поля с подходящим типом.
export function profileFromFile(text) {
  try {
    const saved = JSON.parse(text)?.profile;
    if (!object(saved)) return null;
    const next = emptyProfile();
    for (const key of Object.keys(next)) {
      const value = saved[key];
      if (value == null || Array.isArray(value) !== Array.isArray(next[key])) continue;
      next[key] = Array.isArray(value) ? value.filter(Boolean) : value;
    }
    return next;
  } catch { return null; }
}
export function setExamPlan(state, code, { date, format, bufferDays }) {
  const next = copy(state);
  if (!safeKey(code)) return next;
  if (date === '') delete next.examDates[code];
  else if (day(date)) next.examDates[code] = date;
  if (['computer','paper','default'].includes(format)) next.examFormats[code] = format;
  if (Number.isInteger(bufferDays) && bufferDays >= 0 && bufferDays <= 180) next.retakeBuffers[code] = bufferDays;
  return next;
}

// Пустое поле — неизвестно, а не ноль.
export function setPlanBudget(state, budgetUsd) {
  const next = copy(state);
  if (budgetUsd == null) delete next.planBudgetUsd;
  else if (validPlanBudget(budgetUsd)) next.planBudgetUsd = budgetUsd;
  return next;
}

export function setSchoolWeek(state, value) {
  const next = copy(state);
  if (value == null) delete next.schoolWeek;
  else {
    const schoolWeek = normalizeSchoolWeek(value);
    if (schoolWeek) next.schoolWeek = schoolWeek;
  }
  return next;
}

export function setStudyHours(state, hours) {
  const next = copy(state);
  if (STUDY_HOURS.includes(hours)) next.hoursPerWeek = hours;
  return next;
}

export function recordMock(state, code, score, today) {
  const tests={ielts:'IELTS',toefl:'TOEFL_IBT_2026',duolingo:'DUOLINGO',sat:'SAT'};
  if (tests[code]!==score.test) return null;
  const limit = SCORE_LIMITS[score.test];
  if (!safeKey(code) || !limit || !day(score.date) || score.date > today || !Number.isFinite(score.overall)
    || score.overall < limit.min || score.overall > limit.max || Math.abs(score.overall / limit.step - Math.round(score.overall / limit.step)) > 1e-8) return null;
  const partLimit = score.test === 'SAT' ? { min:200, max:800, step:10 } : limit;
  const parts = score.parts ?? {};
  if (Object.values(parts).some(value => !Number.isFinite(value) || value < partLimit.min || value > partLimit.max || Math.abs(value / partLimit.step - Math.round(value / partLimit.step)) > 1e-8)) return null;
  const next = copy(state);
  // One self-report per day and scale; editing it does not inflate the history.
  next.scores[code] = [...(next.scores[code] ?? []).filter(item => item.date !== score.date || item.test !== score.test), { ...score, mock:true }].sort((a,b) => a.date.localeCompare(b.date));
  return next;
}

export function toggleStudyTask(state, week, taskId, today = null) {
  const next = copy(state);
  if (!/^\d{4}-W\d{2}$/.test(week) || !safeKey(taskId)) return next;
  const tasks = next.weekPlan[week] ?? [];
  const existing = tasks.find(item => item.taskId === taskId);
  if (existing) { existing.done = !existing.done; if (existing.done&&day(today)) existing.completedAt=today; else delete existing.completedAt; }
  else tasks.push({ taskId, done:true });
  next.weekPlan[week] = tasks;
  return next;
}
