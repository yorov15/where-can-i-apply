// Одна очередь расходует часы ученика. Даты подготовительных дел — оценки,
// а не дополнительные сроки вуза.
import { mondayOf, weekKey, studyAdvice } from '../exams/study-plan.js';
import { applicationCourse, examCourse, learningContext, mockAdvice } from '../exams/course-library.js';
import { isSent, statusOf, isTask, needsTaskForGoal, hasActionTitle } from '../lib/goal-status.js';
import { applicationActions } from '../application/application-plan.js';
import { essayCourseStages, essayOutline, essayRequirement, essayScope } from '../application/essay-plan.js';
import { askByDate, leadWeeksOf, recommendationCourse } from '../application/recommenders-plan.js';
import { getInterviewTrack, interviewCourse } from '../application/interview-plan.js';
import { evaluate } from '../catalog/verdict.js';
import { feeOf } from '../catalog/cost.js';
import { safeHttpUrl } from '../lib/url.js';
import { formatDate, planStepTitle } from '../lib/format.js';
import { applicationForm, filingExamRequirement, orderWeekTasks, examTargetSource, filingPriority, preparationCycle } from './week-priority.js';
import { goalRoles } from './goal-roles.js';
import { missedWeekHistory } from './plan-history.js';
import { languageNotice, scopedHskProgress } from './language-readiness.js';
import { schoolWindow, weekCapacity } from './school-week.js';
import { readinessSchedule } from './filing-readiness.js';
import { placeDocumentCourse } from './document-queue.js';
import { examFallback, examRiskName, goalExamRisk, grantSupplementCheck, intakeExamRisk, submittedMaterialChecks, urgentExamRisk, zeroBudgetNotice } from './plan-constraints.js';
import { distinguishWeekTitles, documentTitle, refereeContacts, schoolTranscriptRequest, shortGoal } from './week-task-copy.js';

const shift = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const pickEarlier = (a, b) => a < b ? a : b;
const pickLater = (a, b) => a > b ? a : b;
const compareDate = (a, b) => (a ?? '9999-12-31').localeCompare(b ?? '9999-12-31');
const unique = (items) => [...new Set(items)];
const BLOCKS = new Set(['citizenship', 'schoolCountry', 'graduationYear', 'age']);
const MAX_WEEKS = 105;
const TASK_NAMES = {
  essay: ['Набросай эссе', 'Открой настоящий вопрос вуза. Выбери свой пример и проверь, отвечает ли он на вопрос.'],
  recommendation: ['Попроси рекомендацию', 'Уточни, кто пишет и отправляет письмо. Дай этому человеку свои реальные примеры и срок.'],
  documents: ['Собери документ', 'Сверь перечень, формат и способ отправки на странице программы.'],
  inquiry: ['Уточни условие вуза', 'Найди это условие у программы и запиши ответ, который сможешь проверить.'],
  fees: ['Сверь плату за подачу', 'Проверь взнос и право на освобождение до того, как тратить деньги.'],
};
const amountKnown = (fee) => Number.isFinite(fee?.amount) && fee.amount >= 0;

function actionType(step) {
  if (step.kind === 'test') return 'exam';
  if (step.kind === 'fee') return 'fees';
  if (step.kind === 'inquiry') return 'inquiry';
  if (/рекомендац|recommendation|recommender/iu.test(`${step.documentCode ?? ''} ${step.title}`)) return 'recommendation';
  if (essayRequirement(`${step.documentCode ?? ''} ${step.title} ${step.conditionText ?? ''}`)) return 'essay';
  return 'documents';
}

function feeStatus(fee, budget) {
  if (budget == null) return null;
  if (!amountKnown(fee)) return 'unknown';
  // Даже автоматическое освобождение действует только после выполнения условий.
  if (fee.waivedForAid || fee.amount === 0 && fee.unconditional === false) return 'conditional';
  if (fee.amount === 0) return 'free';
  if (budget === 0) return 'over';
  if (fee.currency !== 'USD') return 'unknown';
  return fee.amount > budget ? 'over' : 'within-fee-only';
}

const BUDGET_TEXT = {
  unknown: 'Проверь плату за подачу. Пока не знаем, укладывается ли она в твой бюджет.',
  free: 'Твой бюджет не нужен для взноса. Отдельно проверь экзамен, переводы и дорогу.',
  conditional: 'Сверь условие снятия взноса. Пока не отмечай подачу бесплатной.',
  over: 'Взнос превышает твой бюджет. Сначала проверь освобождение или найди другой путь.',
  'within-fee-only': 'Взнос укладывается в бюджет. Экзамен, переводы и дорога ещё не посчитаны.',
};

function identifyGoals({ route, programs, profile, today, routeState, budgetUsd, conditions, pages }) {
  const programById = new Map(programs.map((p) => [p.id, p]));
  const goals = route.goals.map((goal, index) => {
    const program = programById.get(goal.id);
    const verdict = program && profile ? evaluate(profile, program, today, { includePassed:true }) : null;
    const { status } = statusOf(routeState, goal.id);
    const sent = isSent(status);
    const block = verdict?.reasons.find(({ field, status }) => status === 'fail' && BLOCKS.has(field));
    const fee = feeOf({ textConditions: conditions[goal.id], feeWaiver: pages[goal.id]?.feeWaiver });
    const prepOnly = !sent && (!block || block.field === 'graduationYear' && block.code === 'graduationYear.after-cycle')
      ? preparationCycle({ profile, program, deadline: goal.deadline, today, conditions: conditions[goal.id],
        graduationBlocked: block?.code === 'graduationYear.after-cycle' }) : null;
    const blocked = Boolean(goal.deadline.state === 'closed' || goal.deadline.closes && goal.deadline.closes < today || block || prepOnly);
    return { ...goal, program, index, status, sent, blocked, verdict, fee, prepOnly,
      profileBlocked: Boolean(block), blockedByField: block?.field, budget: budgetUsd != null && !fee && program?.feeFree === true ? 'free' : feeStatus(fee, budgetUsd), role: null,
      reason: sent ? 'Заявка уже отправлена.' : blocked ? 'На этот цикл не планируем подачу. Сверь причину в карточке программы.' : '' };
  });
  return goals;
}

function plainFacts(goals) {
  return goals.flatMap(({ id, program, fee }) => {
    if (!program) return [];
    const facts = [];
    const add = (field, value, sourceId) => facts.push({ id: `${id}:${field}`, programId: id, field, value, ...(sourceId ? { sourceId } : {}) });
    if (program.deadline?.closes) add('deadline', { closes: program.deadline.closes, confidence: program.deadline.confidence });
    if (program.coverage) add('coverage', program.coverage);
    if (amountKnown(fee)) add('applicationFee', { amount: fee.amount, currency: fee.currency }, safeHttpUrl(fee.source?.url));
    for (const field of ['language', 'exam']) {
      const rule = program.eligibility?.[field];
      if (rule?.anyOf) add(field, { anyOf: rule.anyOf, advisory: rule.advisory === true, optional: rule.optional === true });
    }
    return facts;
  });
}

const asTitle = (step, kind) => {
  const title = step.title?.trim();
  if (kind !== 'fees' && title && hasActionTitle(title)) return title;
  return TASK_NAMES[kind][0];
};

function makeWeeks(today, goals, budget, routeState, practiceUntil = today) {
  const last = goals.filter((goal) => !goal.sent && !goal.blocked && goal.deadline.closes)
    .map((goal) => goal.deadline.closes).sort().at(-1) ?? today;
  const weeks = [];
  for (let start = mondayOf(today); start <= pickLater(practiceUntil, last) && weeks.length < MAX_WEEKS; start = shift(start, 7)) {
    weeks.push({ key: weekKey(start), start, end: shift(start, 6), availableFrom: pickLater(today, start), ...schoolWindow(routeState, start, budget, today), minutes: 0, tasks: [] });
  }
  return weeks;
}

const knownMinutes = (value) => Number.isInteger(value) && value > 0 && value <= 600;

function storedTask(current, candidate) {
  const old = current?.find(({ taskId }) => taskId === candidate.taskId);
  if (!old) return candidate;
  return { ...candidate,
    ...(old.done ? { done: true, minutes: knownMinutes(old.minutes) ? old.minutes : 0,
      ...(!knownMinutes(old.minutes) ? { durationUnknown: true } : {}),
      ...(old.completedAt ? { completedAt: old.completedAt } : {}) } : {}),
    ...(old.day ? { day: old.day } : {}),
    ...(old.missedDay ? { missedDay: old.missedDay } : {}),
  };
}

function reserveTask(week, task, old, latest = week.end, earliest = week.start, outside = null) {
  const candidate = storedTask(old, task);
  const availableFrom = pickLater(earliest, week.availableFrom ?? week.start);
  if (candidate.day && !candidate.done && candidate.day < week.availableFrom) {
    candidate.missedDay = candidate.day;
    delete candidate.day;
  }
  if (candidate.day && (candidate.day < week.start || !candidate.done && candidate.day < availableFrom || candidate.day > pickEarlier(latest, week.end)
    || !candidate.done && week.schoolWeek && !week.availableDays.includes(candidate.day))) delete candidate.day;
  if (week.tasks.some(({ taskId }) => taskId === candidate.taskId)) return false;
  if (!knownMinutes(candidate.minutes)) {
    if (!candidate.done) return false;
    // Старую галочку сохраняем, но время без записи не считаем измеренным.
    candidate.minutes = 0;
    candidate.durationUnknown = true;
  }
  if (week.schoolWeek && candidate.done && week.minutes + candidate.minutes > week.budget) {
    // Старые отметки остаются в журнале; уже потраченное время не выдаём за свободное.
    week.historyOutsideBudget = (week.historyOutsideBudget ?? 0) + 1;
    week.historyOutsideMinutes = (week.historyOutsideMinutes ?? 0) + candidate.minutes;
    return false;
  }
  const cutoff = pickEarlier(latest, week.end);
  if (!candidate.done && cutoff < availableFrom) return false;
  if (!candidate.done && (week.historyOutsideBudget || week.minutes + candidate.minutes > week.budget
    || week.schoolWeek && !week.availableDays.some(day => day >= availableFrom && day <= cutoff))) {
    outside?.push(candidate);
    return false;
  }
  week.tasks.push(candidate);
  week.minutes += candidate.minutes;
  return true;
}

// У повторяющейся тренировки уже есть своё место на каждой неделе.
const capacityTaskKey = task => ['practice', 'mock'].includes(task.kind) ? task.taskId
  : task.routeId ?? task.taskId.replace(/^(plan|week):\d{4}-W\d{2}:/u, '$1:');

function capacityForPlan(weeks, refused, byId, pages) {
  const [week, ...later] = weeks;
  if (!refused.length) return weekCapacity(week);
  const scheduled = new Set(week.tasks.map(capacityTaskKey));
  const excess = [...new Map(refused.map(task => [capacityTaskKey(task), task])).entries()].filter(([key]) => !scheduled.has(key));
  const pending = new Set(excess.map(([key]) => key));
  const deferred = new Map();
  for (const next of later) {
    if (!pending.size) break;
    for (const task of next.tasks) {
      const key = capacityTaskKey(task);
      if (pending.delete(key)) deferred.set(key, next.start);
    }
  }
  const outside = excess.map(([key, task]) => {
      const goalId = (task.programIds ?? []).filter(id => byId.get(id)?.deadline.confidence === 'confirmed' && byId.get(id)?.deadline.closes)
        .sort((a, b) => compareDate(byId.get(a).deadline.closes, byId.get(b).deadline.closes))[0];
      // Дата программы берётся в её исходном часовом поясе, не из ориентиров очереди.
      const goal = !task.privateAction && goalId ? byId.get(goalId) : null;
      const officialDue = goal?.program?.deadline?.closes ?? goal?.deadline.sourceDay ?? goal?.deadline.closes ?? null;
      const deadlineSource = officialDue && safeHttpUrl(pages[goalId]?.deadlineSources?.primary?.url);
      return { taskId: task.taskId, title: task.title, minutes: task.minutes, movedTo: deferred.get(key) ?? null,
        officialDue, programName: officialDue ? shortGoal(goal) : null,
        source: deadlineSource || (officialDue ? safeHttpUrl(pages[goalId]?.source?.url) : null),
        deadlineSource: Boolean(deadlineSource) };
    });
  return weekCapacity(week, outside);
}

// Явные варианты доказательств в подписанных условиях, не вывод из
// выбранного трека тренировки. Две группы GIST/Tohoku не заменяют друг друга.
const proofChoices = {
  'gist-korea': [
    ['english', 'Сверь, какой сертификат английского у тебя подойдёт', 'Выбери один из списка GIST: действующий результат не старше двух лет к сроку подачи. Общего минимального балла нет. Если рассчитываешь на исключение, сначала уточни его у приёмной.'],
    ['standard', 'Подготовь отдельное подтверждение по учебным предметам', 'Подойдёт один из вариантов GIST: стандартный тест, международная квалификация или олимпиада; для национального экзамена проверь инструкцию. Не считай подготовку к SAT обязательной.'],
  ],
  'tohoku-gateway-college': [
    ['english', 'Проверь результат английского или справку из школы', 'Выбери подтверждение английского отдельно от профильных предметов. Если у тебя есть основание по языку обучения, проверь справку по форме Tohoku.'],
    ['standard', 'Проверь подтверждение по профильным предметам', 'Нужен один принимаемый результат теста или квалификация по предметам.'],
  ],
  'nagoya-g30': [
    ['english', 'Проверь, чем подтвердить английский без нового экзамена', 'Сначала проверь уже имеющийся результат или справку о трёх годах обучения подряд на английском по форме Nagoya. Уточни срок действия и отправку. Не оплачивай новый тест до этой проверки.'],
  ],
};

function proofChoiceNote(goal, group, text) {
  const rule = goal?.program?.eligibility?.exam;
  const sat = rule?.anyOf?.find(option => option.test === 'SAT')?.min;
  if (goal?.id === 'tohoku-gateway-college' && group === 'standard' && rule?.advisory && Number.isFinite(sat))
    return `${text} SAT ${sat} — рекомендация Tohoku, не обязательный порог и не правило GIST.`;
  return text;
}

function mandatoryOutsideWeek(active, steps, current, refused, conditions, pages, today) {
  const pending = new Set(refused.filter(task => !task.privateAction).map(task => task.routeId ?? task.preparesRouteId).filter(Boolean));
  const rows = [];
  for (const goal of active) {
    if (goal.deadline.confidence !== 'confirmed' || !goal.deadline.closes || goal.deadline.closes < today || goal.deadline.state === 'closed') continue;
    const proof = pages[goal.id]?.source;
    const url = proof?.approvedBy && proof.lastVerified && safeHttpUrl(proof.url);
    if (!url) continue;
    const material = conditions[goal.id] ?? [];
    const scheduled = step => current.tasks.some(t => !t.archived && t.programIds?.includes(goal.id)
      && (t.routeId === step.id || t.preparesRouteId === step.id && (t.checkpointKind === 'exam-choice' || t.checkpointKind === 'exam')));
    const heading = shortGoal(goal);
    const special = new Set();
    for (const [group,title,hint] of proofChoices[goal.id] ?? []) {
      const stated = material.find(item => item.kind === 'documents' && item.test?.group === group);
      const nagoya = goal.id === 'nagoya-g30' && group === 'english'
        && material.some(item => item.field === 'language' && item.kind === 'workaround' && /последние три года школы подряд/u.test(item.ru));
      if (!stated && !nagoya) continue;
      const matched = steps.find(step => step.kind === 'test' && (step.group ?? step.testGroup) === group
        && (step.taskProgramIds ?? step.programIds)?.includes(goal.id));
      if (matched) {
        special.add(matched.id);
        if (matched.done || matched.doneProgramIds?.includes(goal.id) || scheduled(matched)) continue;
      }
      rows.push({ goalId:goal.id, heading, title, hint:proofChoiceNote(goal,group,hint), url });
    }
    for (const step of steps) {
      if (!pending.has(step.id) || special.has(step.id) || !needsTaskForGoal(step,goal.id) || scheduled(step)) continue;
      if (step.kind === 'test' && filingExamRequirement(step,goal.id,goal.program,material) === 'required') {
        rows.push({ goalId:goal.id,heading,title:'Проверь, какой результат принимает программа', hint:'Если результат уже есть, проверь формат, срок действия и отправку. Не записывайся на новый экзамен до проверки.',url });
      } else if (step.kind === 'document') {
        const named = step.members?.find(member => member.programId === goal.id)?.requirement ?? step.conditionText ?? step.sourceTitle;
        const item = material.find(entry => entry.kind === 'documents' && entry.ru === named);
        if (!item || /если|по желанию|по запросу|после (?:зачисления|подачи)|необязательн/iu.test(item.ru)) continue;
        if (!applicationForm(step) && !/^Нуж(?:ен|на|но|ны)|^Обязател/iu.test(item.ru)) continue;
        rows.push({ goalId:goal.id,heading,title:planStepTitle(step),hint:item.ru,url });
      }
    }
  }
  return [...new Map(rows.map(row => [`${row.goalId}:${row.title}`,row])).values()];
}

function createCourse(courses, { id, kind, title, goalIds, library }) {
  const course = courses.get(id) ?? { id, kind, title, goalIds: [], modules: library?.modules ?? [], checkpointId: null,
    ...(library ? { resourceUrl: library.checkpoint.source.url, checkpoint: library.checkpoint,
      alternate: library.alternate, note: library.note } : {}) };
  course.goalIds = unique([...course.goalIds, ...goalIds]);
  courses.set(id, course);
  return id;
}

function checkpoint(goal, tasks, today) {
  const next = tasks.find((task) => !task.done && task.programIds?.includes(goal.id));
  if (next) return { id: `checkpoint:${goal.id}:${next.taskId}`, kind: next.checkpointKind ?? next.kind, title: next.title,
    date: next.dueOn ?? next.publicDue ?? next.day ?? (next.privateAction || next.checkpointKind === 'response' ? null : next.plannedBy ?? pickLater(today, next.weekEnd)),
    estimated: !next.dueOn && !next.publicDue && next.officialDue !== true, ...(next.dueOn ? { privateDue: true } : {}), taskId: next.taskId };
  return { id: `checkpoint:${goal.id}`, kind: 'review', title: goal.sent ? 'Запиши ответ вуза' : 'Сверь условия следующего набора',
    date: null, estimated: false };
}

export function buildPersonalPlan({ profile, route = { goals: [], steps: [] }, routeState, weekly, study, programs = [],
  today, budgetUsd = routeState?.planBudgetUsd ?? null, conditions = {}, pages = {}, examPlans = {}, examTracks = {}, essaySpecs = {}, requireLivingCoverage = false, cataloguePending = false, afterSubmission = () => [] }) {
  const goals = identifyGoals({ route, programs, profile, today, routeState, budgetUsd, conditions, pages });
  const active = goals.filter(({ sent, blocked }) => !sent && !blocked);
  const byId = new Map(goals.map((goal) => [goal.id, goal]));
  const minutes = (routeState.hoursPerWeek ?? 4) * 60;
  const interviews = new Map(goals.filter(goal => goal.status !== 'answered' && (!goal.blocked || goal.sent))
    .map(goal => [goal.id, interviewCourse(conditions[goal.id], getInterviewTrack(routeState, goal.id), goal.id)]));
  const hasOpenPractice = [...interviews.values()].some(course => course && !course.checkTrack);
  const practiceUntil = hasOpenPractice ? shift(mondayOf(today), 21) : today;
  const weeks = makeWeeks(today, goals, minutes, routeState, practiceUntil);
  const current = weeks[0], refused = [];
  const addTask = (week, task, old, latest, earliest) =>
    reserveTask(week, task, old, latest, earliest, week === current ? refused : null);
  const history = missedWeekHistory(routeState, today, current.key);
  const persisted = routeState.weekPlan[current.key] ?? [];
  const old = [...persisted, ...(weekly?.week.tasks ?? [])];
  // Старую запись только с id восстанавливаем при создании её настоящего
  // дела: без заголовка её нельзя показать, а без минут нельзя тратить бюджет.
  for (const task of new Map(old.filter(task => task.done && task.title?.trim()).map(task => [task.taskId, task])).values()) {
    addTask(current, { ...task, programIds: task.programIds ?? [] }, old);
  }
  const tasksById = new Map(route.steps.map((step) => [step.id, step]));
  const courses = new Map();
  const warnings = [];
  if (current.schoolWeek) warnings.push({ code: 'school-exam-week',
    text: `Школьные экзамены: на этой неделе доступно ${current.budget} мин вместо обычных ${minutes}. ${current.blockedDays.length ? 'На занятые дни дела не назначаются. ' : ''}Несрочные тренировки перенесены или пропущены. Если подача близко, сначала открой условия и проверь, что можно успеть.` });
  const applyWarnings = new Set();
  for (const goal of goals.filter(({ sent, blocked, prepOnly }) => !sent && (!blocked || prepOnly))) {
    const notice = goal.program && profile && languageNotice({ goalId: goal.id, rule: goal.program.eligibility?.language,
      verdict: goal.verdict, profile, conditions: conditions[goal.id], page: pages[goal.id] });
    if (notice) {
      warnings.push(notice);
      if (notice.checkBeforeFiling) applyWarnings.add(goal.id);
    }
  }
  const knownFees = active.filter((goal) => ['within-fee-only', 'over'].includes(goal.budget) && goal.fee?.currency === 'USD');
  if (budgetUsd != null && knownFees.reduce((sum, goal) => sum + goal.fee.amount, 0) > budgetUsd) {
    warnings.push({ code: 'budget-plan-over', text: 'Известные взносы вместе превышают твой бюджет. Сравни цели прежде, чем платить.' });
    knownFees.forEach(({ id }) => applyWarnings.add(id));
  }
  const after = afterSubmission({ state: routeState, goals, profile, today });
  function addAfterAction(candidate, dueOn, buffer) {
    const before = dueOn ? pickLater(today, shift(dueOn, -buffer)) : null;
    const noSchoolTime = before && before < current.end && current.schoolWeek
      && !current.availableDays.some(day => day >= today && day <= before);
    const bound = noSchoolTime ? pickLater(today, dueOn) : before;
    const urgent = dueOn && dueOn >= today && bound >= dueOn;
    const hint = urgent ? `${candidate.hint} Предварительного запаса уже нет; сначала сверь дату.` : candidate.hint;
    const task = { ...candidate, hint, privateAction: true, ...(dueOn ? { dueOn, plannedBy: bound } : {}) };
    const placed = addTask(current, task, old, bound ?? current.end);
    if (!placed) warnings.push({ code: 'offer-capacity', goalId: task.programIds[0], dueOn, privateAction: true,
      text: 'Дело после подачи не помещается в эту неделю. Сверь ближайшие даты в «Заявках» и освободи время под срочное.' });
  }
  const reserveAfter = ({ action, buffer, dueOn, goalId, title, hint, minutes, scope, url }) => addAfterAction({
    taskId: `plan:${current.key}:offer:${goalId}:after-${action}:${scope}`,
    title, hint, minutes, kind: 'followup', checkpointKind: `after-${action}`, done: false, programIds: [goalId], url,
    afterAction: action, afterScope: scope,
  }, dueOn, buffer);

  // Сроки из писем и приглашений приватны; сводим сроки в одну очередь,
  // прежде чем расходовать бюджет. Сам текст ответа в задачу не копируем.
  const isTimely = action => action.dueOn || ['interview', 'deposit'].includes(action.action);
  const quick = after.filter(isTimely).map(action => ({ dueOn: action.dueOn, reserve: () => reserveAfter(action) }));
  for (const action of applicationActions(routeState, today)) {
    if (!byId.get(action.goalId)?.sent) continue;
    const hint = action.state === 'overdue' ? 'Сверь, можно ли ещё выполнить условие. Дата из ответа уже прошла.'
      : 'Открой сохранённый ответ, проверь условие и запиши результат в «Заявках».';
    quick.push({ dueOn: action.dueOn, reserve: () => addAfterAction({
      taskId: `plan:${current.key}:offer:${action.goalId}:${action.id}`,
      title: action.type === 'reply' ? 'Проверь, как ответить программе' : 'Сверь условие оффера',
      kind: 'followup', checkpointKind: 'offer', minutes: 15, done: false, programIds: [action.goalId], hint,
    }, action.dueOn, 2) });
  }
  const submittedChecks = submittedMaterialChecks({ goals, state:routeState, profile, today, conditions, pages });
  const addSubmitted = ({ key, goalId, kind, title, hint, due, url }) => {
    const goal = byId.get(goalId);
    const name = shortGoal(goal) || goalId;
    addTask(current, { taskId: `plan:${current.key}:submitted:${key}`,
      kind: 'followup', checkpointKind: `submitted-${kind}`, done: false, title: `${title}: ${name}`,
      minutes: 15, hint, programIds: [goalId], url,
      ...(due ? { publicDue: due, actionDue: due, priorityDate: due, plannedBy: pickEarlier(current.end, due) } : {}) },
    old, due ?? current.end);
  };
  quick.push(...submittedChecks.filter(check => check.due).map(check => ({ dueOn: check.due, reserve: () => addSubmitted(check) })));
  quick.sort((a, b) => compareDate(a.dueOn, b.dueOn)).forEach(item => item.reserve());
  const exams = (study?.active ?? []).map((entry) => ({ ...entry, programIds: active
    .filter(({ id }) => needsTaskForGoal(entry.step, id)).map(({ id }) => id) })).filter((entry) => entry.programIds.length);
  const risks = new Map();
  for (const step of route.steps.filter(step => !step.done && step.kind === 'test' && isTask(step))) {
    const exam = examPlans[step.id];
    for (const goal of goals) {
      if (goal.sent || goal.profileBlocked || goal.prepOnly || !needsTaskForGoal(step, goal.id)) continue;
      const requirement = filingExamRequirement(step, goal.id, goal.program, conditions[goal.id]);
      if (!requirement) continue;
      const conditionalCertificate = requirement === 'certificate-if-needed';
      const signal = goalExamRisk(step, exam, goal, profile, today, conditionalCertificate);
      if (!signal) continue;
      if (exam?.needsSectionCheck && signal !== 'closed') {
        // Сначала проверяем уже имеющийся сертификат. Расчёт даты новой
        // записи сейчас не говорит, что ученику нужно сдавать тест снова.
        applyWarnings.add(goal.id);
        continue;
      }
      if (!risks.has(goal.id)) risks.set(goal.id, []);
      risks.get(goal.id).push({ step, exam, signal, conditionalCertificate });
    }
  }
  for (const goal of active) {
    // Условия могут описывать ветку HSK в тексте без общего порога в
    // анкете. Сохраняем проверенную оговорку, не подменяя её новым баллом.
    const notice = warnings.find(w => w.goalId === goal.id && w.scopedHsk && w.checkBeforeFiling);
    const scopedNote = notice?.notes.find(line => /CSCA/u.test(line) && /(?:освобожд|не нужен|не требуют|не пода)/iu.test(line));
    if (scopedNote && !(risks.get(goal.id) ?? []).some(({ step }) => step.target?.test === 'HSK')) {
      const previous = risks.get(goal.id) ?? [];
      risks.set(goal.id, [...previous, { step: { id: 'scoped-hsk', track: 'hsk', target: { test: 'HSK' } },
        signal: intakeExamRisk(goal, today), scopedNote }]);
    }
  }

  const choiceTasks = new Map();
  const examNeeded = new Set();
  // Резервируем выбор экзамена до мест для регулярной практики/подачи.
  // Галочка выбора не закрывает требование о результате самого экзамена.
  for (const step of route.steps.filter(step => !step.done && step.kind === 'test' && isTask(step)
    && examPlans[step.id]?.needsSectionCheck)) {
    const goalsToCheck = active.filter(goal => needsTaskForGoal(step, goal.id));
    if (!goalsToCheck.length) continue;
    const goalIds = goalsToCheck.map(({ id }) => id);
    const earliest = [...goalsToCheck].sort((a, b) => filingPriority(a.deadline).localeCompare(filingPriority(b.deadline)))[0];
    const closes = earliest.deadline.closes;
    const bound = closes ?? current.end;
    const hint = 'Открой свой сертификат и сравни аудирование, чтение, письмо и речь с условиями программы. Пока не записывайся на новый экзамен. Решай вопрос о пересдаче, только если сертификат не подходит.';
    for (const week of weeks) {
      if (week.start > bound) break;
      const taskId = `plan:${week.key}:ielts-sections:${step.id}`;
      if (addTask(week, { taskId, title: 'Сверь баллы по четырём частям IELTS в своём сертификате',
        kind: 'verify', checkpointKind: 'exam', minutes: 15, done: false, programIds: goalIds,
        preparesRouteId: step.id, examBeforeApplyFor: goalIds, plannedBy: pickEarlier(bound, week.end),
        priorityDate: closes, hint, url: safeHttpUrl(step.links?.[0]?.url ?? pages[earliest.id]?.source?.url),
      }, week === current ? old : [], bound)) {
        choiceTasks.set(step.id, { taskId, week, goalIds });
        break;
      }
    }
  }
  const unfinishedChoices = route.steps.filter((step) => !step.done && step.kind === 'test' && isTask(step)
    && !examPlans[step.id]?.needsSectionCheck)
    .map((step) => ({ step, members: (step.members ?? []).filter(({ programId, examChoice }) =>
      examChoice && byId.has(programId) && !byId.get(programId).sent && !byId.get(programId).blocked && needsTaskForGoal(step, programId)) }))
    .filter(({ members }) => members.length)
    .sort((a, b) => compareDate(a.step.due, b.step.due));
  for (const { step, members } of unfinishedChoices) {
    const goalIds = unique(members.map(({ programId }) => programId));
    goalIds.forEach((id) => examNeeded.add(id));
    if (Object.values(routeState.weekPlan).some((tasks) => tasks.some((task) => task.done && task.taskId.endsWith(`:choice:${step.id}`)))) continue;
    const closes = goalIds.map((id) => byId.get(id).deadline.closes).filter(Boolean).sort()[0];
    const priorityDate = [step.due, closes].filter(Boolean).sort()[0];
    const bound = priorityDate ? pickLater(today, priorityDate) : current.end;
    const title = members.length === 1 ? members[0].examChoice : 'Выбери принимаемый результат для этих заявок';
    const notes = members.map(({ programId }) => {
      const group = step.group ?? step.testGroup;
      if (!(conditions[programId] ?? []).some(item => item.kind==='documents' && item.test?.group===group)) return '';
      const note = proofChoices[programId]?.find(candidate => candidate[0]===group)?.[2];
      return note ? `${shortGoal(byId.get(programId))}: ${proofChoiceNote(byId.get(programId),group,note)}` : '';
    }).filter(Boolean);
    for (const week of weeks) {
      if (week.start > bound) break;
      const taskId = `plan:${week.key}:choice:${step.id}`;
      const candidate = { taskId, title, kind: 'action', checkpointKind: 'exam-choice', minutes: 15, done: false,
        programIds: goalIds, examBeforeApplyFor: goalIds, preparesRouteId: step.id, priorityDate,
        ...(step.dueKind === 'booked' && priorityDate === step.due ? { actionDue: step.due } : {}),
        priorityKind: step.due && priorityDate === step.due ? (step.dueKind === 'booked' ? 'booking' : 'exam-estimate') : 'application-target',
        plannedBy: pickEarlier(bound, week.end),
        hint: notes.length ? notes.join(' ') : 'Определи, какой из принимаемых результатов приложишь к заявке. Если результат уже есть, сверь его с требованиями.',
      };
      if (addTask(week, candidate, week === current ? old : [], bound)) {
        choiceTasks.set(step.id, { taskId, week, goalIds });
        break;
      }
    }
  }
  const choicesFor = (ids) => [...choiceTasks.values()].filter(({ goalIds }) => ids.some((id) => goalIds.includes(id)));

  const backup = goalRoles({ goals, programs, profile, today, pages, conditions, budgetUsd, risks, notices:warnings, routeState, requireLivingCoverage:requireLivingCoverage === true, cataloguePending });
  const officialFiling = goal => goal.deadline.confidence === 'confirmed' && !goal.blocked && !goal.sent ? goal.deadline : null;
  const filing = [...goals].sort((a, b) => filingPriority(officialFiling(a)).localeCompare(filingPriority(officialFiling(b))));
  const nextActions = [];
  const decisionHints = new Map();
  const grantChecks = new Map();
  for (const goal of filing) {
    if (goal.budget) {
      const zero = budgetUsd === 0 && !goal.sent && !goal.blocked;
      const taskSteps = route.steps.filter(step => !step.done && step.kind === 'test' && needsTaskForGoal(step, goal.id));
      const notice = zero ? zeroBudgetNotice(goal, pages[goal.id], taskSteps)
        : { code: `budget-${goal.budget}`, goalId: goal.id, text: BUDGET_TEXT[goal.budget] };
      warnings.push(notice);
      if (zero && goal.budget !== 'free') {
        applyWarnings.add(goal.id);
        decisionHints.set(goal.id, notice);
      }
    }
    if (goal.requiredExamProof) {
      applyWarnings.add(goal.id);
      const prior = decisionHints.get(goal.id);
      decisionHints.set(goal.id, { text:[goal.requiredExamProof, prior?.text].filter(Boolean).join(' '),
        url:prior?.url ?? safeHttpUrl(pages[goal.id]?.source?.url) });
    }
    if (goal.blocked && !goal.sent && !goal.prepOnly && !risks.has(goal.id)) warnings.push({ code: 'blocked', goalId: goal.id, text: goal.reason });
    for (const risk of risks.get(goal.id) ?? []) {
      const other = active.find(candidate => candidate.id !== goal.id && candidate.role === 'backup' && !risks.has(candidate.id)
        && (budgetUsd !== 0 || candidate.budget === 'free'));
      const notice = examFallback({ ...risk, goal, page: pages[goal.id], other });
      warnings.push(notice);
      if (!goal.blocked && urgentExamRisk(risk)) nextActions.push({ goal, risk, notice });
      const previous = decisionHints.get(goal.id);
      if (!previous) decisionHints.set(goal.id, notice);
    }
    if (goal.sent) continue;
    if (goal.prepOnly) {
      const url = safeHttpUrl(pages[goal.id]?.source?.url);
      addTask(current, { taskId: `plan:${current.key}:prepare-cycle:${goal.id}:${goal.prepOnly.year}`,
        title: `Наметь подготовку к своему набору: ${shortGoal(goal) || goal.id}`, kind: 'action',
        checkpointKind: 'prepare-cycle', minutes: 20, done: false, programIds: [goal.id], url,
        hint: `Твой выпуск в ${goal.prepOnly.year} году. Выпиши экзамены и справки, которые могут понадобиться, и выбери один шаг подготовки без оплаты. Срок своей подачи сверь, когда объявят твой набор.` }, old);
      // Если программа требует экзамен, которого ещё нет в анкете, даём
      // бесплатную пробу без срока подачи — чтобы 9–10 класс не видел пустую заглушку.
      const haveTests = new Set([...(profile?.languageTests ?? []), ...(profile?.exams ?? [])]
        .filter(entry => Number.isFinite(entry?.score)).map(entry => entry.test));
      for (const field of ['language', 'exam']) {
        const rule = goal.program?.eligibility?.[field];
        if (!rule?.anyOf?.length || rule.optional) continue;
        if (rule.anyOf.some(opt => haveTests.has(opt.test))) continue;
        const pick = rule.anyOf.find(opt => opt.test === 'IELTS')
          ?? rule.anyOf.find(opt => opt.test === 'TOEFL_IBT_2026')
          ?? rule.anyOf[0];
        const lib = pick && examCourse({ target: { test: pick.test } });
        if (!lib?.checkpoint) continue;
        const name = shortGoal(goal) || goal.id;
        addTask(current, { taskId: `plan:${current.key}:prepare-exam:${goal.id}:${pick.test}:${goal.prepOnly.year}`,
          title: `${lib.checkpoint.title}: ${name}`, kind: 'mock',
          checkpointKind: 'prepare-cycle', minutes: Math.min(30, lib.checkpoint.minutes ?? 25),
          done: false, programIds: [goal.id], url: safeHttpUrl(lib.checkpoint.source?.url) ?? url,
          hint: `Выпуск в ${goal.prepOnly.year} году: начни с бесплатной пробы, чтобы увидеть стартовый уровень. На платный экзамен записываться рано.` }, old);
        break;
      }
      continue;
    }
    if (goal.blocked) {
      if (!goal.profileBlocked && goal.deadline.closes && goal.deadline.confidence !== 'confirmed') {
        const step = tasksById.get(`apply:${goal.id}`);
        addTask(current, { taskId: `plan:${current.key}:verify:${goal.id}`, title: `Сверь срок подачи: ${shortGoal(goal)}`,
          kind: 'verify', minutes: 15, done: false, programIds: [goal.id],
          hint: 'Примерный срок прошёл. Проверь на сайте, объявлена ли точная дата этого или следующего набора.',
          url: safeHttpUrl(step?.links?.[0]?.url ?? pages[goal.id]?.source?.url) }, old);
      }
      continue;
    }
    const official = goal.deadline.confidence === 'confirmed';
    const closes = goal.deadline.closes;
    const step = tasksById.get(`apply:${goal.id}`);
    if (!closes) {
      addTask(current, { taskId: `plan:${current.key}:verify:${goal.id}`, title: `Сверь срок подачи: ${shortGoal(goal)}`, kind: 'verify',
        minutes: 15, done: false, programIds: [goal.id], hint: 'Точной даты в Nerio нет. Открой сайт программы и проверь, есть ли срок для твоего набора.',
        url: safeHttpUrl(step?.links?.[0]?.url) }, old);
      continue;
    }
    if (step?.done) continue;
    const week = weeks.find(({ start, end }) => start <= closes && closes <= end);
    const dependsOn = choicesFor([goal.id]).map(({ taskId }) => taskId);
    const grant = official ? grantSupplementCheck(conditions[goal.id], pages[goal.id]) : null;
    if (grant) grantChecks.set(goal.id, grant);
    const conditional = examNeeded.has(goal.id) || risks.has(goal.id) || goal.budget === 'over' || !official || applyWarnings.has(goal.id);
    if (conditional) applyWarnings.add(goal.id);
    if (!week || !addTask(week, { taskId: `week:${week.key}:apply:${goal.id}`,
      ...(grant ? { filingMode: 'grant-supplements' } : { routeId: `apply:${goal.id}` }),
      title: grant?.title ?? (conditional ? 'Проверь, всё ли готово для подачи' : 'Проверь комплект перед подачей'),
      applicationGoalId: goal.id,
      kind: 'action', checkpointKind: 'apply', minutes: 20, done: false, programIds: [goal.id], plannedBy: closes, priorityDate: closes,
      ...(official ? { actionDue: closes, ...(goal.deadline.clock ? { actionDueClock: goal.deadline.clock } : {}) } : {}),
      ...(dependsOn.length ? { dependsOn } : {}),
      officialDue: official, hint: grant?.text ?? (conditional ? 'Сверь цикл, комплект и ограничения. Не отправляй, пока они не прояснились.'
        : 'Открой форму и проверь обязательные материалы. Отправляй, только если всё готово. Сохрани подтверждение.'),
      url: grant?.url ?? safeHttpUrl(step?.links?.[0]?.url) }, week === current ? old : [], closes)) {
      warnings.push({ code: 'application-capacity', goalId: goal.id, ...(official ? { actionDue: closes } : {}),
        text: 'Не хватило времени на проверку заявки. Открой условия подачи сейчас и проверь, что можно отправить вовремя.' });
    }
  }

  for (const check of submittedChecks.filter(item => !item.due)) addSubmitted(check);
  for (const goal of filing.filter(item => item.status === 'submitted')) addTask(current, {
    taskId: `plan:${current.key}:answer:${goal.id}`, title: `Проверь ответ по заявке: ${shortGoal(goal) || goal.id}`, kind: 'followup', checkpointKind: 'response',
    minutes: 10, done: false, programIds: [goal.id], hint: 'Открой кабинет подачи. Если пришёл ответ, сохрани его в «Заявках». Дата ответа не назначена.',
  }, old);

  // Ближайшие сроки других заявок уже получили место; проверка дороги
  // и жилья без даты не вытесняет саму подачу.
  for (const action of after.filter(action => !isTimely(action))) reserveAfter(action);

  for (const { goal, risk, notice } of nextActions) {
    const closes = goal.deadline.closes;
    const name = shortGoal(goal);
    const due = closes ? pickEarlier(closes, current.end) : current.end;
    addTask(current, { taskId: `plan:${current.key}:fallback:${goal.id}:${risk.step.id}`, kind: 'verify',
      title: `Проверь срок результата ${examRiskName(risk.step)}: ${name}`, checkpointKind: 'exam-fallback', priorityDate: closes,
      minutes: 15, done: false, programIds: [goal.id], plannedBy: due, url: notice.url, hint: notice.text }, old, due);
  }

  // До первой фактически помещённой пробы навык не считается измеренным.
  // Храним зависимость внутри недели, чтобы сортировка не подняла практику над диагностикой.
  const diagnostics = new Map();
  const passed = new Set(Object.values(routeState.weekPlan).flat()
    .filter(task => task.done && (task.kind === 'mock' || /^study:.*:mock$/u.test(task.taskId)))
    .map(task => task.code ?? task.taskId.split(':').at(-2)));
  const placedPractice = new Set();
  const addPractice = (row) => {
    const { week, latest, diagnostic, needsDiagnostic } = row;
    let { task } = row;
    let initial = false;
    if (diagnostic && needsDiagnostic && !passed.has(task.code)) {
      const already = diagnostics.get(task.courseId);
      if (!already || already.start > week.start) {
        initial = true;
        if (task.kind !== 'mock') {
          const taskId = task.taskId.startsWith('study:') ? task.taskId.replace(/:[^:]+$/u, ':mock') : task.taskId;
          task = { ...task, taskId, id: taskId, kind: 'mock', moduleId: 'mock', template: 'mock', part: undefined,
            estimateMinutes: diagnostic.minutes,
            title: diagnostic.title, url: diagnostic.source.url,
            hint: [row.diagnosticHint || 'Сначала определи стартовый результат.', diagnostic.check].join(' ') };
        }
      } else if (already.start === week.start) {
        if (already.taskId === task.taskId) return false;
        task = { ...task, dependsOn: unique([...(task.dependsOn ?? []), already.taskId]) };
      }
    }
    if (!addTask(week, task, week === current ? old : [], latest)) return false;
    if (initial) diagnostics.set(task.courseId, { taskId: task.taskId, start: week.start });
    placedPractice.add(row);
    return true;
  };

  const practiceRows = [];
  for (const week of weeks) {
    const practice = study?.weeks.find(({ key }) => key === week.key);
    for (const task of practice?.tasks ?? []) {
      const exam = exams.find(({ plan }) => plan.code === task.code && (!task.test || plan.test === task.test));
      if (!exam || exam.plan.expired || exam.plan.pastBooking && !exam.plan.hasTime || exam.plan.tooLate || exam.end && exam.end < pickLater(today, week.start)) continue;
      const { plan, track, step, programIds } = exam;
      const library = examCourse(step);
      const resource = safeHttpUrl(task.url);
      const courseId = createCourse(courses, { id: `course:${step.id}`, kind: 'exam', title: `Подготовься к ${track.name}`,
        goalIds: programIds, library });
      const scoped = scopedHskProgress(warnings, programIds, plan.test, plan.current);
      const scope = examTargetSource(step, plan);
      const progress = scoped ?? [library && learningContext(library, plan), scope && `Этот балл указан для: ${scope}.`].filter(Boolean).join(' ');
      const advice = scoped ? 'Разбери ошибки в одном разделе и повтори его в том же формате.'
        : library && mockAdvice(library, { ...plan, parts: plan.partsUnknown || step.target?.perPart, knownCertificate: !plan.recent });
      const choice = choiceTasks.get(step.id);
      if (choice && choice.week.start > week.start) continue;
      const candidate = { ...task, taskId: task.id, kind: task.kind,
        minutes: Math.min(45, Math.max(15, task.minutes)), done: false, programIds, courseId,
        priorityDate: exam.end ?? plan.lastDate ?? step.due, ...(choice ? { dependsOn: [choice.taskId] } : {}),
        hint: [progress, advice ?? studyAdvice(exam, routeState)].filter(Boolean).join(' '), url: resource };
      practiceRows.push({ week, task: candidate, diagnostic: library?.checkpoint, diagnosticHint: progress, needsDiagnostic: !Number.isFinite(plan.current),
        needsProgress: !plan.recommended && Number.isFinite(plan.current) && plan.gap > 0,
        latest: exam.end ?? week.end });
    }
  }
  const firstPractice = new Map();
  for (const row of practiceRows) {
    const currentChoice = firstPractice.get(row.week);
    if (!currentChoice || row.needsProgress && !currentChoice.needsProgress) firstPractice.set(row.week, row);
  }
  for (const row of firstPractice.values()) {
    // Новый пробник не вытесняет настоящее дело с более ранним сроком.
    const nearer = active.some(goal => goal.deadline.confidence === 'confirmed' && goal.deadline.closes
      && goal.deadline.closes <= row.week.end && goal.deadline.closes < row.latest)
      || route.steps.some(step => !step.done && step.phase !== 'tests' && isTask(step) && step.actionDue
        && step.actionDue <= row.week.end && step.actionDue < row.latest);
    if (history.pending.length && nearer) continue;
    if (!row.needsDiagnostic || row.week === current && !nearer) addPractice(row);
  }
  for (const task of (weekly?.week.tasks ?? []).filter((item) => !item.done && item.kind === 'portfolio').slice(0, 1)) addTask(current, { ...task, programIds: [] }, old);

  const courseHistory = Object.values(routeState.weekPlan).flat();
  const admissionCourses = active.flatMap(goal => {
    const plan = recommendationCourse(conditions[goal.id], routeState, goal.id);
    return plan ? [{ goal, ...plan }] : [];
  });
  const admissionByGoal = new Map(admissionCourses.map(entry => [entry.goal.id, entry]));

  // Здесь планируются занятия и проверки, не новые дедлайны вуза. Прогресс
  // по этапу узнаём и в прошлой неделе; приглашение не требуется для репетиции.
  function addAdmissionCourse({ goal, kind, modules, note, label, mode, waiting = false, routeStep, routeStage = 'status', askBy }) {
    const id = `course:${kind}:${goal.id}`;
    createCourse(courses, { id, kind, title: `${label ?? (kind === 'recommendation' ? 'Рекомендации' : 'Репетиция собеседования')}: ${shortGoal(goal)}`, goalIds: [goal.id] });
    const course = courses.get(id);
    const url = safeHttpUrl(pages[goal.id]?.source?.url ?? routeStep?.links?.[0]?.url);
    const source = url ? { title: 'Условия программы', url, access: 'Проверь свой набор' } : null;
    course.modules = modules.map(({ skip, ...module }) => ({ ...module, source }));
    course.note = note;
    if (mode) course.mode = mode;
    if (routeStep?.done && routeStage === 'status') return { complete: true };
    const closes = goal.deadline.confidence === 'confirmed' && !waiting && kind !== 'interview' ? goal.deadline.closes : null;
    // Четыре недели — обычный горизонт репетиции, а не дата от вуза.
    // Если подтверждённая подача позже, можно разнести подготовку по
    // свободным неделям до подачи, не вытесняя срочные документы.
    const practiceEnd = weeks.find(week => week.start === practiceUntil)?.end ?? current.end;
    const laterFiling = kind === 'interview' && !waiting && goal.deadline.confidence === 'confirmed'
      && goal.deadline.closes > practiceEnd ? goal.deadline.closes : null;
    const limit = closes ?? (kind === 'interview' ? (laterFiling ?? practiceEnd) : current.end);
    const available = weeks.filter(week => week.start <= limit);
    let previous = null, previousWeek = -1;
    for (const module of modules) {
      const suffix = `:${kind}-prep:${goal.id}:${module.id}`;
      if (module.skip || routeStep?.done && module.id === routeStage || courseHistory.some(task => task.done && task.taskId.endsWith(suffix))) continue;
      // По возможности занятия в разных неделях. Если ближайший срок не
      // оставляет двух недель, выполняются по порядку в оставшееся время.
      const earliest = Math.max(0, previousWeek);
      const split = previousWeek >= 0 && available.length > previousWeek + 1;
      const indices = available.map((_, index) => index).slice(earliest);
      if (split) indices.push(indices.shift());
      const saved = old.find(task => !task.done && task.day && task.taskId.endsWith(suffix));
      if (saved && indices.includes(0)) indices.unshift(...indices.splice(indices.indexOf(0), 1));
      let placed = false;
      for (const index of indices) {
        const week = available[index];
        const taskId = `plan:${week.key}${suffix}`;
        const lastStage = module.id === routeStage && routeStep;
        const task = { taskId, title: module.title, kind: kind === 'interview' ? 'practice' : 'action',
          checkpointKind: kind, minutes: module.minutes, done: false, courseId: id, moduleId: module.id,
          programIds: [goal.id], hint: module.hint, url,
          plannedBy: pickEarlier(limit, week.end),
          ...(kind === 'recommendation' && closes ? { priorityDate: module.id === 'ask' && askBy ? pickLater(today, askBy) : closes } : {}),
          ...(lastStage ? { routeId: routeStep.id } : {}),
          ...(previous ? { dependsOn: [previous] } : {}),
        };
        if (addTask(week, task, week === current ? old : [], limit)) {
          previous = taskId; previousWeek = index; placed = true;
          break;
        }
      }
      if (!placed) return { complete: false, lastTaskId: previous };
    }
    return { complete: true, lastTaskId: previous };
  }

  for (const goal of goals) {
    if (goal.status === 'answered' || goal.profileBlocked || goal.prepOnly) continue;
    // Открытый справочный курс: документы после предварительного решения
    // не превращаются в задачи подачи и не расходуют её недельный бюджет.
    const deferred = route.steps.filter(step => step.phase === 'after' && step.programIds?.includes(goal.id)
      && ['medical', 'legalization'].includes(step.documentCode));
    if (!deferred.length) continue;
    const url = safeHttpUrl(pages[goal.id]?.source?.url ?? deferred.flatMap(step => step.links ?? [])[0]?.url);
    const source = url ? { title: 'Официальный источник программы', url, access: 'Сверь свой набор и инструкции из решения' } : null;
    const id = createCourse(courses, { id: `course:after-documents:${goal.id}`, kind: 'documents',
      title: `Документы после решения: ${shortGoal(goal)}`, goalIds: [goal.id] });
    const course = courses.get(id);
    course.note = 'Не требуется для этой проверки до подачи. Сверь заранее, что попросят после отбора, где получить документ и сколько займёт доставка.';
    course.modules = deferred.map((step) => ({ id: `after:${step.id}`, title: step.title, minutes: 10,
      hint: (step.members ?? []).find(member => member.programId === goal.id)?.requirement ?? step.conditionText,
      ...(source ? { source } : {}) }));
  }

  const admin = route.steps.filter((step) => !step.done && isTask(step) && step.kind !== 'apply')
    .map((step) => ({ step, goalIds: active.filter(({ id }) => needsTaskForGoal(step, id)).map(({ id }) => id), kind: actionType(step) }))
    .filter(({ goalIds, step, kind }) => goalIds.length && (kind !== 'exam' || !examPlans[step.id]?.needsSectionCheck && !exams.some(({ step: exam }) => exam.id === step.id)));
  for (const goal of active) {
    const summary = essayOutline(essaySpecs[goal.id], today);
    if (!summary.count || summary.cycle.countScope || admin.some(({ step, kind, goalIds }) => kind === 'essay' && goalIds.includes(goal.id)
      && !['conditional', 'optional-or-none', 'historical'].includes(essayScope(step.conditionText ?? step.sourceTitle ?? step.title)))) continue;
    // У опубликованного курса может быть подтверждённый текст, но ещё нет
    // отдельной строки в каталожном маршруте. Курс не добавляет новый вердикт.
    admin.push({ step: { id: `essay:${goal.id}`, title: 'Эссе по форме', links: [] },
      goalIds: [goal.id], kind: 'essay', courseOnly: true });
  }
  function recommendationRows(id) {
    return admin.filter(row => row.kind === 'recommendation' && row.goalIds.includes(id));
  }
  function separateRecommendationChecks(id) {
    const rows = recommendationRows(id);
    return rows.length > 1 || rows.some(row => row.goalIds.length > 1);
  }
  function scheduleRecommendation(entry) {
    const { goal, need, beforeFiling, modules, timing: officialTiming, chosen, mode, label } = entry;
    // Одна общая галочка не закрывает разные письма или разные программы.
    const separateChecks = need === 'required' && separateRecommendationChecks(goal.id);
    const rows = recommendationRows(goal.id);
    const routeStep = rows.length === 1 && rows[0].goalIds.length === 1 ? rows[0].step : null;
    const confirmed = goal.deadline.confidence === 'confirmed' ? goal.deadline.closes : null;
    const lead = leadWeeksOf(routeState);
    const askBy = askByDate(confirmed, lead);
    const scope = need === 'required' ? '' : need === 'optional' ? 'Письмо по желанию.' : 'Сначала сверь, относится ли условие к твоему пути.';
    const timing = !confirmed
      ? 'Срок подачи не объявлен или не подтверждён: начни с проверки формы.'
      : `Попросить за ${lead} нед. до подачи (до ${formatDate(askBy)}) — совет для запаса, не правило программы. Если у письма отдельный срок, проверь его в форме.`;
    const planned = modules.map(module => ({ ...module, skip: module.skip
      || need !== 'required' && !chosen && module.id !== 'ask' || separateChecks && module.id === 'status' }));
    const { complete, lastTaskId } = addAdmissionCourse({ goal, kind: 'recommendation', modules: planned,
      routeStep, routeStage: need === 'required' ? 'status' : 'ask', askBy: mode ? null : askBy, mode, label,
      note: mode ? officialTiming : [scope, timing, officialTiming].filter(Boolean).join(' ') });
    if (need !== 'required') return;
    if (!complete) {
      if (beforeFiling) applyWarnings.add(goal.id);
      warnings.push({ code: 'recommendation-capacity', goalId: goal.id,
        text: mode === 'referee-contact' ? 'Проверь, успеешь ли согласовать и указать email рекомендателя. Загружать письмо не нужно.'
          : 'Письмо не поместилось целиком в план. Сверь срок и способ отправки у программы и согласуй их с рекомендателем.' });
    } else if (beforeFiling && lastTaskId) {
      for (const task of weeks.flatMap(week => week.tasks)) {
        if (!task.done && task.checkpointKind === 'apply' && task.programIds.includes(goal.id)) {
          task.dependsOn = unique([...(task.dependsOn ?? []), lastTaskId]);
        }
      }
    }
  }
  for (const entry of admissionCourses.filter(({ need }) => need === 'required')) scheduleRecommendation(entry);

  const extraPractice = [];
  const capacityByGoal = new Map();
  const schoolRequests = admin.filter(({ step }) => schoolTranscriptRequest(step));
  let sharedSchoolRequest;
  const courseDocumentIds = placeDocumentCourse({ admin, weeks, current, old, today, byId, courses, warnings, applyWarnings, addTask, routeState, pages });
  admin.sort((a,b) => compareDate(a.step.startBy ?? a.step.due, b.step.startBy ?? b.step.due));
  for (const { step, goalIds: ownGoals, kind, courseOnly } of admin) {
    const goalIds = kind === 'recommendation' ? ownGoals.filter(id => {
      const entry = admissionByGoal.get(id);
      return !entry || entry.need === 'required' && separateRecommendationChecks(id);
    }) : ownGoals;
    if (!goalIds.length) continue;
    if (kind === 'essay') {
      const id = goalIds[0], spec = goalIds.length === 1 ? essaySpecs[id] : null;
      const scope = essayScope(step.conditionText ?? step.sourceTitle ?? step.title);
      const intake = essayOutline(spec, today);
      const scopedCount = intake.verified && Boolean(intake.cycle.countScope);
      if (scope === 'conditional' || scopedCount) {
        const source = spec?.essayCycle?.source ?? pages[id]?.source;
        addTask(current, { taskId: `plan:${current.key}:essay-scope:${step.id}`,
          title: scopedCount ? `Сверь способ подачи и число эссе: ${shortGoal(byId.get(id))}`
            : `Сверь, нужно ли эссе: ${shortGoal(byId.get(id))}`, kind: 'verify', checkpointKind: 'essay-scope',
          minutes: 10, done: false, programIds: goalIds,
          hint: scopedCount ? intake.cycle.alternativeRoute.note
            : 'Текст нужен не всем. Открой форму для своей программы или стипендии и сверь условия.',
          url: safeHttpUrl(source?.url ?? step.links?.[0]?.url) }, old);
        continue;
      }
      if (scope === 'historical' || scope === 'optional-or-none') continue;
      const outline = intake;
      const stages = essayCourseStages(spec, today);
      const source = spec?.essayCycle?.source ?? outline.items[0]?.source ?? pages[id]?.source;
      const url = safeHttpUrl(source?.url ?? step.links?.[0]?.url);
      const resource = url ? { title: 'Официальное задание и требования', url, access: 'Проверь свой набор и направление' } : null;
      const separate = admin.some(row => row.kind === 'essay' && row.step.id !== step.id && row.goalIds.some(goal => goalIds.includes(goal)));
      const courseId = createCourse(courses, { id: `course:${step.id}`, kind,
        title: `Эссе: ${goalIds.map(goal => shortGoal(byId.get(goal))).filter(Boolean).join(', ')}${separate ? ` · ${step.title}` : ''}`, goalIds });
      const course = courses.get(courseId);
      course.modules = stages.map(stage => ({ ...stage, source: resource }));
      course.note = outline.verified
        ? `${outline.cycle.label}. ${outline.count ? `Текстов по источнику: ${outline.count}. ` : ''}Открой требования своего направления.`
        : 'Задание для этого набора не подтверждено. Открой актуальную форму и не подставляй тему прошлого года.';
      const closes = goalIds.map(goal => byId.get(goal).deadline.closes).filter(Boolean).sort()[0];
      const limit = closes ?? current.end;
      const history = Object.values(routeState.weekPlan).flat();
      let from = 0, previous = null, complete = true;
      const goalTag = goals.length > 1 && goalIds.length === 1 ? shortGoal(byId.get(goalIds[0])) : '';
      for (const stage of stages) {
        const final = stage.id === 'final';
        const suffix = `:${stage.id === 'choose' ? 'start' : `essay-${stage.id}`}:${step.id}`;
        if ((!final || courseOnly) && history.some(task => task.done && task.taskId.endsWith(suffix))) continue;
        const saved = old.find(task => !task.done && task.day && (final && !courseOnly ? task.routeId === step.id : task.taskId.endsWith(suffix)));
        const stageTitle = goalTag && !stage.title.includes(goalTag) ? `${stage.title}: ${goalTag}` : stage.title;
        let placed = false;
        for (let i = from; i < weeks.length && weeks[i].start <= limit; i++) {
          const week = weeks[i];
          if (saved && week !== current) break;
          const taskId = final && !courseOnly ? `week:${week.key}:${step.id}` : `plan:${week.key}${suffix}`;
          if (!addTask(week, { taskId, title: stageTitle, kind: 'action', checkpointKind: 'essay',
            minutes: stage.minutes, done: false, courseId, moduleId: stage.id, programIds: goalIds,
            plannedBy: pickEarlier(limit, week.end), priorityDate: closes, hint: stage.hint, url,
            ...(!courseOnly ? final ? { routeId: step.id } : { preparesRouteId: step.id } : {}),
            ...(previous ? { dependsOn: [previous] } : {}),
          }, week === current ? old : [], limit)) continue;
          from = i;
          previous = taskId;
          placed = true;
          break;
        }
        if (!placed) { complete = false; break; }
      }
      if (!complete) {
        for (const goal of goalIds) applyWarnings.add(goal);
        warnings.push({ code: 'essay-capacity', goalId: id,
          text: 'Все этапы эссе не помещаются в часы до подачи. Сверь реальный срок и выдели время; готовность не отмечена.' });
      } else if (previous) {
        for (const task of weeks.flatMap(week => week.tasks)) {
          if (!task.done && task.checkpointKind === 'apply' && task.programIds.some(goal => goalIds.includes(goal))) {
            task.dependsOn = unique([...(task.dependsOn ?? []), previous]);
          }
        }
      }
      continue;
    }
    if (courseDocumentIds.has(step.id)) continue;
    const contactsOnly = kind === 'recommendation' && refereeContacts(step);
    const library = kind === 'exam' ? examCourse(step) : contactsOnly ? null : applicationCourse(kind);
    const exam = examPlans[step.id];
    const source = budgetUsd === 0 && (kind === 'fees' || kind === 'exam') ? safeHttpUrl(library?.checkpoint?.source?.url ?? pages[goalIds[0]]?.source?.url) : safeHttpUrl(step.links?.[0]?.url);
    const courseId = library ? createCourse(courses, { id: `course:${step.id}`, kind,
      title: kind === 'exam' ? `Подготовься к ${library.name}` : library.name, goalIds, library }) : null;
    const title = kind === 'exam'
      ? exam?.certifiedTargetMet && library ? `Найди на сайте программы, как отправить результат ${library.name}`
        : library ? `Сверь формат и дату: ${library.name}` : `Сверь принимаемый экзамен: ${step.title.replace(/^Сдать /u, '')}`
      : kind === 'fees' || kind === 'inquiry' ? asTitle(step, kind) : documentTitle(step, kind, 'full');
    const certificate = kind === 'exam' && [...(profile?.languageTests ?? []), ...(profile?.exams ?? [])]
      .find(({ test }) => test === step.target?.test);
    const examInfo = exam ?? { test: step.target?.test, target: step.target?.min ?? step.target?.recommendedMin,
      current: certificate?.score, recommended: step.target?.min == null && step.target?.recommendedMin != null };
    const scope = kind === 'exam' && examTargetSource(step, examInfo);
    const progress = library && kind === 'exam' ? [learningContext(library, examInfo), scope && `Этот балл указан для: ${scope}.`].filter(Boolean).join(' ') : '';
    const late = goalIds.some(id => risks.get(id)?.some(risk => risk.step.id === step.id && urgentExamRisk(risk)));
    const noPay = budgetUsd === 0 ? ' Не записывайся и не оплачивай, пока не проверишь цену и освобождение.' : '';
    const hint = kind === 'exam' ? [exam?.certifiedTargetMet ? '' : progress, exam?.certifiedTargetMet
      ? 'Указанный сертификат достигает записанного порога. Повторять тест по этому порогу не нужно; проверь допустимую дату, способ отправки и полный список условий.'
      : late
      ? 'По текущему расчёту результат может не успеть. Сверь разрешённую альтернативу или следующий набор до оплаты экзамена.'
      : 'Сверь принимаемый формат, уровень и дату; пробник не заменяет сертификат.'].filter(Boolean).join(' ') + noPay
      : kind === 'fees' && budgetUsd === 0 ? goalIds.map(id => decisionHints.get(id)?.text).filter(Boolean)[0]
        ?? 'Сначала проверь цену и условия освобождения. Пока не оплачивай.'
      : contactsOnly ? 'Если форма просит поручителей, получи разрешение указать два контакта. Один поручитель должен знать занятие из твоего ответа; если ещё учишься в школе, один должен быть из школы. Сверь имена и контакты в форме.'
      : TASK_NAMES[kind][1];
    const closes = goalIds.map((id) => byId.get(id).deadline.closes).filter(Boolean).sort()[0];
    const priorityDate = [step.startBy, step.due, closes].filter(Boolean).sort()[0];
    const due = closes ?? current.end;
    const bound = priorityDate ?? due;
    if (bound < today && step.startBy) warnings.push({ code: 'document-buffer', goalId: goalIds[0], text: 'Расчётный запас на документ уже прошёл. Уточни реальную дату готовности.' });
    const lastAllowed = pickLater(today, pickEarlier(bound, due));
    const saved = old.find((task) => !task.done && task.routeId === step.id && task.day >= today && task.day <= lastAllowed);
    // Черновик или запрос с отдельной отметкой не закрывают требование вуза.
    // Добавляем контроль позже, только если обе сессии вмещаются до срока.
    const form = applicationForm(step);
    const prior = form ? choicesFor(goalIds) : [];
    const examChoice = kind === 'exam' ? choiceTasks.get(step.id) : null;
    const startModule = !form && library?.modules.find(({ id }) => id === { essay: 'choose', recommendation: 'examples', documents: 'request' }[kind]);
    let firstWeek = null;
    let earlierDraft;
    const canShare = schoolTranscriptRequest(step);
    const peer = canShare && schoolRequests.some(({ step: other, goalIds: ids }) =>
      other.id !== step.id && ids.every(id => !goalIds.includes(id)));
    const fitsWithCheck = peer && current.minutes + 15 + library.checkpoint.minutes <= current.budget
      && current.tasks.filter(task => !task.done).length <= 6;
    if (startModule && !saved && (lastAllowed > current.end || peer && (sharedSchoolRequest || fitsWithCheck))) {
      const draftId = `plan:${current.key}:start:${step.id}`;
      const completed = Object.values(routeState.weekPlan).flat().some((task) => task.done && task.taskId.endsWith(`:start:${step.id}`));
      const request = !completed && canShare && sharedSchoolRequest && !sharedSchoolRequest.weekday
        && !old.some(({ taskId, day }) => taskId === draftId && day)
        && !goalIds.some(id => sharedSchoolRequest.programIds.includes(id)) ? sharedSchoolRequest : null;
      if (request) {
        const task = current.tasks.find(({ taskId }) => taskId === request.taskId);
        task.programIds = unique([...task.programIds, ...goalIds]);
        sharedSchoolRequest.programIds = task.programIds;
        task.title = 'Попроси в школе общую официальную выписку оценок';
        task.priorityDate = [task.priorityDate, priorityDate].filter(Boolean).sort()[0];
        task.plannedBy = pickEarlier(task.plannedBy, lastAllowed);
        task.hint = 'Запроси выписку один раз. Укажи все требуемые годы и школы; загрузку, формат и дополнительные справки проверь отдельно для каждой заявки.';
        firstWeek = current;
        earlierDraft = request.taskId;
      } else if (completed || addTask(current, { taskId: draftId, title: documentTitle(step, kind, 'start'), kind: 'action', checkpointKind: kind,
        minutes: Math.min(15, startModule.minutes), done: false, courseId, moduleId: startModule.id, programIds: goalIds,
        plannedBy: pickEarlier(current.end, lastAllowed), priorityDate, hint, url: source, preparesRouteId: step.id }, old, lastAllowed)) {
        if (!completed && canShare && !sharedSchoolRequest) {
          sharedSchoolRequest = { taskId: draftId, programIds: goalIds, weekday: old.find(({ taskId }) => taskId === draftId)?.day };
        }
        firstWeek = current;
        if (!completed) earlierDraft = draftId;
      }
    }
    const eligibleWeeks = firstWeek ? [...weeks.slice(1), current] : weeks;
    const dependsOn = [...prior.map(({ taskId }) => taskId), ...(earlierDraft ? [earlierDraft] : [])];
    const placed = examChoice?.week ?? eligibleWeeks.find((week) => week.start <= lastAllowed && (!saved || week === current)
      && prior.every((choice) => choice.week.start <= week.start) && addTask(week, {
      taskId: `week:${week.key}:${step.id}`,
      ...(!['exam', 'fees'].includes(kind) ? { routeId: step.id }
        : kind === 'exam' ? { preparesRouteId: step.id } : {}),
      title: firstWeek ? documentTitle(step, kind, 'check') : title, kind: 'action', checkpointKind: kind,
      minutes: kind !== 'exam' && library ? Math.min(45, library.checkpoint.minutes) : 25, done: false,
      courseId, programIds: goalIds, plannedBy: pickEarlier(lastAllowed, week.end), priorityDate,
      ...(dependsOn.length ? { dependsOn } : {}), hint, url: source,
    }, week === current ? old : [], lastAllowed));
    if (placed && kind === 'exam' && library && !exam?.certifiedTargetMet && !exam?.expired && !exam?.tooLate
        && (!exam?.lastDate || exam.lastDate >= today)) {
      const adviceForLevel = scopedHskProgress(warnings, goalIds, examInfo.test ?? step.target?.test, examInfo.current);
      const advice = adviceForLevel ? 'Разбери ошибки в одном разделе и повтори его в том же формате.' : mockAdvice(library, { ...examInfo, parts: examInfo.partsUnknown || step.target?.perPart || step.target?.parts,
        knownCertificate: !examInfo.recent });
      const bound = [due, exam?.booked >= today && exam.booked, exam?.lastDate, step.due].filter(Boolean).sort()[0];
      // Без подтверждённой даты не строим месяцы занятий: показываем шаг на этой неделе.
      const practiceWeeks = bound >= today ? weeks.filter((week) => week.start >= placed.start && week.start <= bound) : [];
      const weak = exam?.recent?.parts && Object.entries(exam.recent.parts).filter(([, score]) => Number.isFinite(score))
        .sort((a, b) => a[1] - b[1])[0]?.[0];
      const modules = library.modules.filter(({ only }) => only !== 'optional').sort((a,b) => Number(b.part === weak) - Number(a.part === weak));
      for (const [i, week] of practiceWeeks.entries()) {
        const beginWithSkill = Number.isFinite(examInfo.current) && examInfo.target > examInfo.current;
        const practice = i % 3 === (beginWithSkill ? 2 : 0) ? library.checkpoint : modules[i % modules.length];
        const moduleId = practice.id ?? 'mock';
        const length = Math.min(30, practice.minutes);
        extraPractice.push({ week, latest: bound, diagnostic: library.checkpoint, diagnosticHint: adviceForLevel ?? progress, needsDiagnostic: !Number.isFinite(examInfo.current),
          task: { taskId: `plan:${week.key}:practice:${step.id}`, title: practice.title, code: examInfo.code ?? step.id.slice(5),
          kind: moduleId === 'mock' ? 'mock' : 'practice', checkpointKind: 'exam', minutes: length,
          done: false, courseId, moduleId, programIds: goalIds, plannedBy: pickEarlier(bound, week.end), priorityDate: bound,
          ...(examChoice ? { dependsOn: [examChoice.taskId] } : {}),
          url: practice.source.url,
          hint: [adviceForLevel ?? progress, moduleId === 'mock' ? `Начни с одного раздела, если времени мало. ${advice}`
            : 'Пройди часть модуля за отведённое время. Оставшееся можно продолжить позже.'].filter(Boolean).join(' ') } });
      }
    }
    if (!placed) for (const id of goalIds) {
      applyWarnings.add(id);
      if (!capacityByGoal.has(id)) {
        const deadline = byId.get(id).deadline;
        const due = deadline.confidence === 'confirmed' && deadline.closes
          ? ` Срок подачи: ${formatDate(deadline.closes)}${deadline.clock ? ` в ${deadline.clock} по твоему времени` : ''}.` : '';
        capacityByGoal.set(id, { code: 'preparation-capacity', goalId: id,
          text: `Первое дело без места: «${title}».${due} Остальные дела проверь в списке «Не вошло в неделю».`,
          url: safeHttpUrl(step.links?.[0]?.url ?? pages[id]?.source?.url) });
      }
    }
  }
  warnings.push(...capacityByGoal.values());
  for (const row of [...extraPractice, ...practiceRows].sort((a,b) => a.week.start.localeCompare(b.week.start))) {
    if (!placedPractice.has(row)) addPractice(row);
  }

  for (const entry of admissionCourses.filter(({ need }) => need !== 'required')) scheduleRecommendation(entry);
  for (const goal of goals) {
    if (goal.status === 'answered' || goal.blocked && !goal.sent) continue;
    const course = interviews.get(goal.id);
    if (course) addAdmissionCourse({ goal, kind: course.checkTrack ? 'interview-track' : 'interview',
      ...(course.checkTrack ? { label: 'Проверь тип подачи' } : {}), ...course, waiting: goal.sent });
  }

  for (const week of weeks) {
    for (const task of week.tasks) {
      if (task.done || task.checkpointKind !== 'apply') continue;
      const grant = grantChecks.get(task.applicationGoalId);
      if (grant) {
        const constraint = decisionHints.get(task.applicationGoalId);
        if (constraint?.text) task.hint = `${grant.text} ${constraint.text}`;
      } else if (task.programIds.some((id) => applyWarnings.has(id))) {
        task.title = 'Проверь, всё ли готово для подачи';
        delete task.routeId;
        const constraint = decisionHints.get(task.applicationGoalId);
        task.hint = constraint?.text ?? 'Проверь срок, обязательные дела и расходы. Не отмечай подачу, пока она не подтверждена.';
        if (budgetUsd === 0 && constraint) task.url = constraint.url;
      }
      const name = shortGoal(byId.get(task.applicationGoalId));
      if (name) task.title = `${task.title}: ${name}`;
    }
    distinguishWeekTitles(week.tasks, byId, tasksById);
    week.tasks = orderWeekTasks(week.tasks);
  }
  const allTasks = weeks.flatMap((week) => week.tasks.map((task) => ({ ...task, weekEnd: week.end })));
  const plannedGoals = goals.map(({ program, fee, verdict, index, profileBlocked, blockedByField, ...goal }) => ({ ...goal, checkpoint: checkpoint(goal, allTasks, today) }));
  for (const course of courses.values()) {
    const next = allTasks.find((task) => !task.done && task.courseId === course.id);
    course.checkpointId = next?.taskId ?? null;
  }
  // Расходы и разбор пропущенного берут тот же расчёт. Не повторяем
  // расписание при подключении полной оболочки Недели.
  function completePlan({money, recovery}) {
    const moneyExams = route.steps.filter(step => !step.done && step.kind === 'test' && isTask(step)
      && !examPlans[step.id]?.certifiedTargetMet && !examPlans[step.id]?.needsSectionCheck).flatMap(step => {
      const needed = active.filter(goal => needsTaskForGoal(step, goal.id)
        && filingExamRequirement(step, goal.id, goal.program, conditions[goal.id]));
      if (!needed.length) return [];
      const choice = (step.candidates?.length ?? 0) > 1 && !examPlans[step.id]?.booked;
      const labels = choice ? step.candidates.map(code => code === 'TOEFL_IBT_2026' || code === 'TOEFL_IBT' ? 'TOEFL iBT' : code)
        : [examTracks[step.track]?.name ?? step.target?.test ?? step.title];
      return [{ id: step.id, goalIds: needed.map(goal => goal.id),
        labels: [...new Set(labels)], track: step.track, choice, booked: examPlans[step.id]?.booked,
        conditional: needed.every(goal => filingExamRequirement(step, goal.id, goal.program, conditions[goal.id]) === 'certificate-if-needed') }];
    });
    const moneyCourse = money({ goals: active, conditions, pages, exams: moneyExams, examTracks,
      today, budgetUsd, backup });
    const catchup = recovery({ history, goals, weeks, routeState, routeSteps: route.steps, warnings, backup, today });
    return { courses: [...courses.values(), ...(moneyCourse ? [moneyCourse] : [])], recovery: catchup,
      essentialOutside: mandatoryOutsideWeek(active, route.steps, current, refused, conditions, pages, today) };
  }
  const week = current;
  week.capacity = capacityForPlan(weeks, refused, byId, pages);
  const readiness = readinessSchedule({ goals, today, routeState, conditions, pages });
  const plan = { today, week, weeks, goals: plannedGoals, courses: [...courses.values()], warnings, backup, recovery: null, readiness, facts: plainFacts(goals) };
  return Object.defineProperty(plan, 'completePlan', { value: completePlan });
}
