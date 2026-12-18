// Одна очередь расходует часы ученика. Даты подготовительных дел — оценки,
// а не дополнительные сроки вуза.
import { mondayOf, weekKey, studyAdvice } from '../exams/study-plan.js';
import { isSent, statusOf, isTask, isTaskForGoal, hasActionTitle } from '../lib/goal-status.js';
import { applicationActions } from '../application/application.js';
import { evaluate } from '../catalog/verdict.js';
import { feeOf } from '../catalog/cost.js';
import { safeHttpUrl } from '../lib/url.js';

const shift = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const pickEarlier = (a, b) => a < b ? a : b;
const pickLater = (a, b) => a > b ? a : b;
const compareDate = (a, b) => (a ?? '9999-12-31').localeCompare(b ?? '9999-12-31');
const unique = (items) => [...new Set(items)];
const BLOCKS = new Set(['citizenship', 'schoolCountry', 'graduationYear', 'age']);
const MAX_WEEKS = 105;
// Ресурсы из PLAN-V3: это упражнения, не требования вуза и не сертификаты.
const PRACTICE = {
  IELTS: ['IELTS Academic', 'https://ielts.org/take-a-test/preparation-resources/sample-test-questions/academic-test'],
  TOEFL_IBT_2026: ['TOEFL iBT', 'https://www.ets.org/toefl/test-takers/ibt/prepare.html'],
  DUOLINGO: ['Duolingo English Test', 'https://blog.englishtest.duolingo.com/duolingo-english-test-sample-test/'],
  SAT: ['SAT', 'https://satsuite.collegeboard.org/practice/practice-tests/bluebook'],
  TOPIK: ['TOPIK', 'https://www.topik.go.kr/TWSTDY/TWSTDY0090.do?sGrade=1&sNo=91&sType=h'],
  JLPT: ['JLPT', 'https://www.irodori.jpf.go.jp/en/starter/pdf.html'],
  HSK: ['HSK', 'https://admin.chinesetest.cn/godownload.do'],
};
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
  if (/эссе|essay|мотивационно[её] письм|personal statement/iu.test(`${step.documentCode ?? ''} ${step.title}`)) return 'essay';
  return 'documents';
}

function feeStatus(fee, budget) {
  if (budget == null) return null;
  if (!amountKnown(fee)) return 'unknown';
  if (fee.amount === 0) return 'free';
  // Даже автоматическое освобождение действует только после выполнения условий.
  if (fee.waivedForAid) return 'conditional';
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
  const prior = profile?.priorityCountries ?? [];
  const goals = route.goals.map((goal, index) => {
    const program = programById.get(goal.id);
    const verdict = program && profile ? evaluate(profile, program, today) : null;
    const { status } = statusOf(routeState, goal.id);
    const sent = isSent(status);
    const block = verdict?.reasons.some(({ field, status }) => status === 'fail' && BLOCKS.has(field));
    const fee = feeOf({ textConditions: conditions[goal.id], feeWaiver: pages[goal.id]?.feeWaiver });
    const blocked = goal.deadline.state === 'closed' || block;
    return { ...goal, program, index, status, sent, blocked, verdict, fee,
      budget: feeStatus(fee, budgetUsd), role: null,
      reason: sent ? 'Заявка уже отправлена.' : blocked ? 'На этот цикл не планируем подачу. Сверь причину в карточке программы.' : '' };
  });
  const active = goals.filter((goal) => !goal.sent && !goal.blocked);
  const cost = ({ verdict, budget, deadline }) => (verdict?.reasons.length ?? 0)
    + (budget === 'over' ? 5 : 0) + (!deadline.closes ? 2 : 0);
  const preference = (goal) => {
    const index = prior.indexOf(goal.country ?? goal.program?.hostCountry);
    return index < 0 ? Infinity : index;
  };
  const ready = (goal) => goal.verdict?.status === 'yes' && goal.deadline.confidence === 'confirmed'
    && !['over', 'unknown', 'conditional'].includes(goal.budget);
  const primary = [...active].sort((a, b) => cost(a) - cost(b) || preference(a) - preference(b) || a.index - b.index)[0];
  active.forEach((goal) => {
    const independent = primary && goal !== primary && (goal.country !== primary.country || goal.deadline.closes !== primary.deadline.closes);
    if (independent && ready(goal)) {
      goal.role = 'backup';
      goal.reason = 'Разложи подачу на две цели: здесь другой набор или другая страна, и известные условия пройдены.';
    } else if ((goal.verdict?.status === 'no' && cost(goal) > 0) || goal.budget === 'over' || (!ready(goal) && goal !== primary)) {
      goal.role = 'dream';
      goal.reason = goal.budget === 'over' ? 'Сначала реши вопрос со взносом.' : 'Начни с условия, которое ещё нужно выполнить или подтвердить.';
    } else {
      goal.role = 'realistic';
      goal.reason = ready(goal) ? 'Начни собирать заявку: известные условия пройдены.' : 'Начни с ближайшего дела и сверь оставшиеся условия до подачи.';
    }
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

function makeWeeks(today, goals, budget) {
  const last = goals.filter((goal) => !goal.sent && !goal.blocked && goal.deadline.closes)
    .map((goal) => goal.deadline.closes).sort().at(-1) ?? today;
  const weeks = [];
  for (let start = mondayOf(today); start <= last && weeks.length < MAX_WEEKS; start = shift(start, 7)) {
    weeks.push({ key: weekKey(start), start, end: shift(start, 6), budget, minutes: 0, tasks: [] });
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
  };
}

function addTask(week, task, old, latest = week.end) {
  const candidate = storedTask(old, task);
  if (candidate.day && (candidate.day < week.start || candidate.day > pickEarlier(latest, week.end))) delete candidate.day;
  if (week.tasks.some(({ taskId }) => taskId === candidate.taskId)) return false;
  if (!knownMinutes(candidate.minutes)) {
    if (!candidate.done) return false;
    // Старую галочку сохраняем, но время без записи не считаем измеренным.
    candidate.minutes = 0;
    candidate.durationUnknown = true;
  }
  if (!candidate.done && (week.minutes + candidate.minutes > week.budget || week.tasks.filter((item) => !item.done).length >= 8)) return false;
  week.tasks.push(candidate);
  week.minutes += candidate.minutes;
  return true;
}

function createCourse(courses, { id, kind, title, goalIds, modules, url, checkpoint = null }) {
  const source = safeHttpUrl(url);
  const course = courses.get(id) ?? { id, kind, title, goalIds: [], modules, checkpointId: checkpoint?.id ?? null, resourceIds: [], ...(source ? { resourceUrl: source } : {}) };
  course.goalIds = unique([...course.goalIds, ...goalIds]);
  courses.set(id, course);
  return id;
}

function prepareCourses(step, kind, goals, courses) {
  const modules = {
    essay: ['Выбери свою историю', 'Набросай текст по вопросу', 'Проверь ответ и сохрани версию'],
    recommendation: ['Выбери автора', 'Передай свои примеры и срок', 'Проверь отправку'],
    documents: ['Сверь формат', 'Запроси документ', 'Проверь файл перед загрузкой'],
  }[kind];
  if (!modules) return null;
  return createCourse(courses, { id: `course:${step.id}`, kind, title: asTitle(step, kind), goalIds: goals,
    modules, url: step.links?.[0]?.url });
}

function checkpoint(goal, tasks, today) {
  const next = tasks.find((task) => !task.done && task.programIds?.includes(goal.id));
  if (next) return { id: `checkpoint:${goal.id}:${next.taskId}`, kind: next.checkpointKind ?? next.kind, title: next.title,
    date: next.dueOn ?? next.day ?? next.plannedBy ?? pickLater(today, next.weekEnd),
    estimated: !next.dueOn && next.officialDue !== true, ...(next.dueOn ? { privateDue: true } : {}), taskId: next.taskId };
  return { id: `checkpoint:${goal.id}`, kind: 'review', title: goal.sent ? 'Запиши ответ вуза' : 'Сверь условия следующего набора',
    date: null, estimated: false };
}

export function buildPersonalPlan({ profile, route = { goals: [], steps: [] }, routeState, weekly, study, programs = [],
  today, budgetUsd = routeState?.planBudgetUsd ?? null, conditions = {}, pages = {}, examPlans = {} }) {
  const goals = identifyGoals({ route, programs, profile, today, routeState, budgetUsd, conditions, pages });
  const active = goals.filter(({ sent, blocked }) => !sent && !blocked);
  const byId = new Map(goals.map((goal) => [goal.id, goal]));
  const minutes = (routeState.hoursPerWeek ?? 4) * 60;
  const weeks = makeWeeks(today, goals, minutes);
  const current = weeks[0];
  const persisted = routeState.weekPlan[current.key] ?? [];
  const old = [...persisted, ...(weekly?.week.tasks ?? [])];
  // Старую запись только с id восстанавливаем при создании её настоящего
  // дела: без заголовка её нельзя показать, а без минут нельзя тратить бюджет.
  for (const task of old.filter((task) => task.done && task.title?.trim())) addTask(current, { ...task, programIds: task.programIds ?? [] }, old);
  const tasksById = new Map(route.steps.map((step) => [step.id, step]));
  const courses = new Map();
  const warnings = [];
  const applyWarnings = new Set();
  const knownFees = active.filter((goal) => ['within-fee-only', 'over'].includes(goal.budget) && goal.fee?.currency === 'USD');
  if (budgetUsd != null && knownFees.reduce((sum, goal) => sum + goal.fee.amount, 0) > budgetUsd) {
    warnings.push({ code: 'budget-plan-over', text: 'Известные взносы вместе превышают твой бюджет. Сравни цели прежде, чем платить.' });
    knownFees.forEach(({ id }) => applyWarnings.add(id));
  }
  // Сроки из уже полученного ответа приватны. Бронируем время в порядке
  // этих сроков до других действий, не передавая сам текст ответа в очередь.
  for (const action of applicationActions(routeState, today)) {
    if (!byId.get(action.goalId)?.sent) continue;
    const hint = action.state === 'overdue' ? 'Сверь, можно ли ещё выполнить условие. Дата из ответа уже прошла.'
      : 'Открой сохранённый ответ, проверь условие и запиши результат в «Заявках».';
    const plannedBy = action.dueOn ? pickLater(today, action.dueOn) : null;
    addTask(current, { taskId: `plan:${current.key}:offer:${action.goalId}:${action.id}`,
      title: action.type === 'reply' ? 'Проверь, как ответить на оффер' : 'Сверь условие оффера',
      kind: 'followup', checkpointKind: 'offer', minutes: 15, done: false, programIds: [action.goalId], hint,
      ...(action.dueOn ? { dueOn: action.dueOn, plannedBy } : {}), privateAction: true }, old, plannedBy ?? current.end);
  }
  const exams = (study?.active ?? []).map((entry) => ({ ...entry, programIds: active
    .filter(({ id }) => isTaskForGoal(entry.step, id)).map(({ id }) => id) })).filter((entry) => entry.programIds.length);
  const lateTest = new Set(route.steps.filter((step) => {
    const exam = examPlans[step.id];
    return !step.done && step.kind === 'test' && isTask(step) && (exam?.tooLate
      || (exam?.lastDate && exam.lastDate < today)
      || (step.dueKind === 'exam-plan' && step.due && step.due < today));
  }).flatMap((step) => step.taskProgramIds ?? step.programIds ?? []));

  for (const goal of goals) {
    if (goal.budget) warnings.push({ code: `budget-${goal.budget}`, goalId: goal.id, text: BUDGET_TEXT[goal.budget] });
    if (goal.blocked && !goal.sent) warnings.push({ code: 'blocked', goalId: goal.id, text: goal.reason });
    if (!goal.sent && !goal.blocked && lateTest.has(goal.id)) warnings.push({ code: 'exam-too-late', goalId: goal.id,
      text: 'По расчёту результат экзамена не успевает к подаче. Сверь разрешённую альтернативу или следующий набор.' });
    if (goal.sent) {
      if (goal.status === 'submitted') addTask(current, {
        taskId: `plan:${current.key}:answer:${goal.id}`, title: 'Проверь, ответил ли вуз', kind: 'followup', checkpointKind: 'response',
        minutes: 10, done: false, programIds: [goal.id], hint: 'Открой кабинет подачи. Если пришёл ответ, сохрани его в «Заявках». Дата ответа не назначена.',
      }, old);
      continue;
    }
    if (goal.blocked) continue;
    const official = goal.deadline.confidence === 'confirmed';
    const closes = goal.deadline.closes;
    const step = tasksById.get(`apply:${goal.id}`);
    if (!closes) {
      addTask(current, { taskId: `plan:${current.key}:verify:${goal.id}`, title: 'Сверь срок на странице вуза', kind: 'verify',
        minutes: 15, done: false, programIds: [goal.id], hint: 'Текущий срок не объявлен в каталоге. Проверь цикл и выпиши подтверждённую дату.',
        url: safeHttpUrl(step?.links?.[0]?.url) }, old);
      continue;
    }
    if (step?.done) continue;
    const week = weeks.find(({ start, end }) => start <= closes && closes <= end);
    const conditional = lateTest.has(goal.id) || goal.budget === 'over' || !official || applyWarnings.has(goal.id);
    if (conditional) applyWarnings.add(goal.id);
    if (!week || !addTask(week, { taskId: `week:${week.key}:apply:${goal.id}`, routeId: `apply:${goal.id}`,
      title: conditional ? 'Сверь, получится ли подать заявку' : 'Проверь комплект и подай заявку',
      applicationGoalId: goal.id,
      kind: 'action', checkpointKind: 'apply', minutes: 20, done: false, programIds: [goal.id], plannedBy: closes,
      officialDue: official, hint: conditional ? 'Сверь цикл, комплект и ограничения. Не отправляй, пока они не прояснились.'
        : 'Открой официальный канал, проверь обязательные материалы и сохрани подтверждение отправки.',
      url: safeHttpUrl(step?.links?.[0]?.url) }, week === current ? old : [], closes)) {
      warnings.push({ code: 'application-capacity', goalId: goal.id, text: 'Не хватило места для проверки подачи. Пересмотри список целей и свободное время.' });
    }
  }

  // Сначала оставляем место одной практике и одному делу портфолио, чтобы
  // бумаги не вытеснили всё обучение. Остальные сессии делят ту же очередь.
  const practiceRows = [];
  for (const week of weeks) {
    const practice = study?.weeks.find(({ key }) => key === week.key);
    for (const task of practice?.tasks ?? []) {
      const exam = exams.find(({ plan }) => plan.code === task.code && (!task.test || plan.test === task.test));
      if (!exam || exam.plan.expired || exam.plan.pastBooking && !exam.plan.hasTime || exam.plan.tooLate || exam.end && exam.end < pickLater(today, week.start)) continue;
      const { plan, track, step, programIds } = exam;
      const resource = safeHttpUrl(task.url);
      const courseId = createCourse(courses, { id: `course:${step.id}`, kind: 'exam', title: `Подготовься к ${track.name}`,
        goalIds: programIds, modules: ['Пройди диагностику', 'Разбери слабую часть', 'Повтори пробу'], url: resource });
      const low = plan.gap != null && plan.gap > 0;
      courses.get(courseId).diagnostic = { test: plan.test, weak: exam.weak, below: low };
      if (resource) courses.get(courseId).resourceIds = unique([...courses.get(courseId).resourceIds, resource]);
      const candidate = { ...task, taskId: task.id, kind: task.kind, minutes: Math.min(45, Math.max(15, task.minutes)), done: false,
        programIds, courseId, hint: studyAdvice(exam, routeState), url: resource };
      practiceRows.push({ week, task: candidate, first: !practiceRows.some((item) => item.week === week), latest: exam.end ?? week.end });
    }
  }
  for (const row of practiceRows.filter((item) => item.first)) addTask(row.week, row.task, row.week === current ? old : [], row.latest);
  for (const task of (weekly?.week.tasks ?? []).filter((item) => !item.done && item.kind === 'portfolio').slice(0, 1)) addTask(current, { ...task, programIds: [] }, old);

  const admin = route.steps.filter((step) => !step.done && isTask(step) && step.kind !== 'apply')
    .map((step) => ({ step, goalIds: active.filter(({ id }) => isTaskForGoal(step, id)).map(({ id }) => id), kind: actionType(step) }))
    .filter(({ goalIds, step, kind }) => goalIds.length && (kind !== 'exam' || !exams.some(({ step: exam }) => exam.id === step.id)));
  admin.sort((a,b) => compareDate(a.step.startBy ?? a.step.due, b.step.startBy ?? b.step.due));
  for (const { step, goalIds, kind } of admin) {
    const test = step.target?.test;
    const preparation = kind === 'exam' && PRACTICE[test];
    const source = safeHttpUrl(preparation?.[1] ?? step.links?.[0]?.url);
    const courseId = kind === 'exam' ? createCourse(courses, { id: `course:${step.id}`, kind,
      title: preparation ? `Подготовься к ${preparation[0]}` : 'Сверь нужный экзамен',
      goalIds, modules: preparation ? ['Сверь формат', 'Пройди диагностику по подходящему материалу', 'Разбери ошибки'] : ['Сверь формат', 'Проверь наличие официальной практики'],
      url: preparation ? source : null }) : prepareCourses(step, kind, goalIds, courses);
    const title = kind === 'exam' ? 'Сверь формат и дату экзамена' : asTitle(step, kind);
    const hint = kind === 'exam' ? 'Сверь принимаемый вариант и дату. Упражнение помогает оценить ошибки, но не заменяет сертификат.' : TASK_NAMES[kind][1];
    const due = goalIds.map((id) => byId.get(id).deadline.closes).filter(Boolean).sort()[0] ?? current.end;
    const bound = step.startBy || due;
    if (bound < today && step.startBy) warnings.push({ code: 'document-buffer', goalId: goalIds[0], text: 'Расчётный запас на документ уже прошёл. Уточни реальную дату готовности.' });
    const lastAllowed = pickLater(today, pickEarlier(bound, due));
    const saved = old.find((task) => !task.done && task.routeId === step.id && task.day >= today && task.day <= lastAllowed);
    // Черновик или запрос с отдельной отметкой не закрывают требование вуза.
    // Добавляем контроль позже, только если обе сессии вмещаются до срока.
    const staged = { essay: ['Выбери историю для эссе', 'Проверь черновик эссе'], recommendation: ['Подготовь примеры для рекомендации', 'Попроси рекомендацию'],
      documents: ['Запроси документ', 'Проверь готовый документ'] }[kind];
    let firstWeek = null;
    if (staged && courseId && !saved && lastAllowed > current.end) {
      const draftId = `plan:${current.key}:start:${step.id}`;
      const completed = Object.values(routeState.weekPlan).flat().some((task) => task.done && task.taskId.endsWith(`:start:${step.id}`));
      if (completed || addTask(current, { taskId: draftId, title: staged[0], kind: 'action', checkpointKind: kind,
        minutes: 15, done: false, courseId, programIds: goalIds, plannedBy: current.end, hint, url: source }, old)) firstWeek = current;
    }
    const eligibleWeeks = firstWeek ? [...weeks.slice(1), current] : weeks;
    const placed = eligibleWeeks.some((week) => week.start <= lastAllowed && (!saved || week === current) && addTask(week, {
      taskId: `week:${week.key}:${step.id}`,
      ...(!['exam', 'fees'].includes(kind) ? { routeId: step.id } : {}),
      title: firstWeek ? staged[1] : title, kind: 'action', checkpointKind: kind,
      minutes: kind === 'essay' ? 35 : kind === 'recommendation' ? 20 : 25, done: false,
      courseId, programIds: goalIds, plannedBy: pickEarlier(lastAllowed, week.end), hint, url: source,
    }, week === current ? old : [], lastAllowed));
    if (placed && preparation) {
      const safeWeek = weeks.find((week) => week.start > current.end && week.start <= lastAllowed) ?? current;
      addTask(safeWeek, { taskId: `plan:${safeWeek.key}:practice:${step.id}`, title: 'Разбери задания из образца', kind: 'practice',
        checkpointKind: 'exam', minutes: 15, done: false, courseId, programIds: goalIds,
        plannedBy: pickEarlier(lastAllowed, safeWeek.end), url: source, hint: test === 'JLPT' || test === 'TOPIK'
          ? 'Проверь уровень и формат. Если образец другой, используй его только для упражнения.'
          : 'Отметь слабый тип заданий. Запиши вывод и повтори одно упражнение, не заноси пробу как сертификат.' },
      safeWeek === current ? old : [], lastAllowed);
    }
    if (!placed) {
      goalIds.forEach((id) => applyWarnings.add(id));
      warnings.push({ code: 'preparation-capacity', goalId: goalIds[0], text: 'Дело осталось за пределами плана. Проверь, можно ли успеть или выбрать другую цель.' });
    }
  }
  for (const row of practiceRows.filter((item) => !item.first)) addTask(row.week, row.task, row.week === current ? old : [], row.latest);

  for (const week of weeks) {
    for (const task of week.tasks) if (task.checkpointKind === 'apply' && task.programIds.some((id) => applyWarnings.has(id))) {
      task.title = 'Сверь, получится ли подать заявку';
      delete task.routeId;
      task.hint = 'Проверь срок, обязательные дела и расходы. Не отмечай подачу, пока она не подтверждена.';
    }
    // В один день подача идёт после подготовки. Сохранённые даты не переносим.
    week.tasks.sort((a,b) => Number(b.done) - Number(a.done) || compareDate(a.dueOn, b.dueOn)
      || Number(a.checkpointKind === 'apply') - Number(b.checkpointKind === 'apply'));
  }
  const allTasks = weeks.flatMap((week) => week.tasks.map((task) => ({ ...task, weekEnd: week.end })));
  const plannedGoals = goals.map(({ program, fee, verdict, index, ...goal }) => ({ ...goal, checkpoint: checkpoint(goal, allTasks, today) }));
  for (const course of courses.values()) {
    const next = allTasks.find((task) => !task.done && task.courseId === course.id);
    course.checkpointId = next?.taskId ?? null;
  }
  const week = current;
  return { today, week, weeks, goals: plannedGoals, courses: [...courses.values()], warnings, facts: plainFacts(goals) };
}
