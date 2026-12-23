// Объяснение читает только уже построенную неделю. Оно не пересчитывает
// приоритеты, не сохраняется и никуда не отправляется. Код и поля основания
// нужны для проверки текста на том же снимке плана, из которого он получен.
import { formatDate, formatDue, filingLabel, planStepTitle } from '../lib/format.js';
import { isSent, isTaskForGoal, needsTaskForGoal, statusOf, savedStatusText } from '../lib/goal-status.js';
import { SCORE_LIMITS, scoreProblem } from '../lib/limits.js';
import { testName } from '../catalog/wording.js';
import { PLAN_RULE, queueRule, examTargetSource } from '../route/week-priority.js';
import { safeHttpUrl } from '../lib/url.js';

const validDay = day => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day))
  && new Date(day).toISOString().slice(0, 10) === day;
const label = name => typeof name === 'string' ? name.split(' — ')[0].replace(/\s+/gu, ' ').trim().slice(0, 88) : '';
const result = (code, text, basis) => ({ code, text, basis });
const score = (value, test) => Number.isFinite(value) && Object.hasOwn(SCORE_LIMITS, test) && !scoreProblem(test, value);
const shortScore = value => String(value).replace('.', ',');

const COURSE_KIND = new Set(['essay', 'recommendation', 'interview', 'interview-track', 'documents', 'exam', 'fees', 'inquiry']);
const TYPE_REASON = {
  essay: 'Пиши по вопросу из действующей формы и используй свой опыт.',
  recommendation: 'Уточни, кто должен написать письмо и как его отправить.',
  interview: 'Это репетиция для выбранной программы, а не назначенное собеседование.',
  'interview-track': 'В плане ещё не выбран вариант подачи; сначала уточни формат.',
  documents: 'Проверь, кто выдаёт документ и принимает ли вуз твою версию.',
  exam: 'Проверь, какой экзамен принимает программа и когда нужен результат.',
  fees: 'До оплаты проверь сумму и право на освобождение.',
  inquiry: 'Если ответа нет в условиях программы, уточни у приёмной комиссии.',
};

function examContext(task, step, ids, study) {
  return study?.active?.find(item => {
    if (!item.step || (task.test && task.test !== item.plan?.test)) return false;
    const same = (step?.id === item.step.id || (task.code && task.code === item.plan?.code));
    return same && (!task.courseId || task.courseId === `course:${item.step.id}`)
      && (!ids.length || ids.some(id => needsTaskForGoal(item.step, id) || item.step.programIds?.includes(id)));
  });
}

function examResult(task, current, profile, routeState, today) {
  const plan = current?.plan;
  if (!plan || !Object.hasOwn(SCORE_LIMITS, plan.test)) return null;
  const { test } = plan;
  const sources = [ ...(profile?.languageTests ?? []), ...(profile?.exams ?? []) ];
  const reported = sources.find(row => row?.test === test && score(row.score, test));
  const saved = (routeState?.scores?.[plan.code] ?? []).find(row => row?.date === plan.recent?.date
    && row.test === plan.recent?.test && (!row.test || row.test === test) && row.mock === plan.recent?.mock
    && row.date <= today && row.overall === plan.current && score(row.overall, test));
  const exact = saved ?? (reported?.score === plan.current ? reported : null);
  const basis = { exam: test, track: plan.code };
  const exam = testName(test);
  if (validDay(today) && validDay(plan.booked) && plan.booked >= today
    && routeState?.examDates?.[plan.code] === plan.booked) {
    return result('exam-booking', `Ты указал дату экзамена ${exam}: ${formatDate(plan.booked)}.`, { ...basis, day: plan.booked });
  }
  if (exact && score(plan.target, test) && plan.current < plan.target) {
    const source = examTargetSource(current.step,plan);
    const scoped = source ? ` для ${label(source)}` : '';
    const origin = saved ? (saved.mock === true ? 'Твой пробник' : 'Твой результат в журнале') : 'Твой балл из анкеты';
    return result('exam-progress', `${origin}: ${exam} ${shortScore(plan.current)}; ориентир в плане${scoped} — ${shortScore(plan.target)}.`,
      { ...basis, source: saved ? 'journal' : 'profile', current: plan.current, target: plan.target, ...(saved ? { date: saved.date } : {}) });
  }
  if (task.kind === 'mock' && plan.current == null && !reported && !saved) {
    return result('exam-diagnostic', `В плане пока нет результата ${exam}; пробник поможет выбрать, что повторять.`, basis);
  }
  if (task.courseId) {
    const skill = current.track?.parts?.find(part => part.code === task.part);
    const part = skill && label(skill.name);
    return result('exam-module', part ? `В курсе ${exam} на эту неделю выбрано упражнение «${part}».`
      : `В плане на эту неделю есть занятие по ${exam} для выбранной цели.`,
      { ...basis, courseId: task.courseId, ...(part ? { part: task.part } : {}) });
  }
  return null;
}

// Факты показываем только из текущего маршрута. Если условие длинное,
// оставляем короткую подсказку и ссылку, а не обрываем «если» или «или».
function routeActionReason(step) {
  const source = step.conditionText ?? step.sourceTitle ?? '';
  if (step.kind === 'inquiry' && /^Уточнить у приёмной комиссии, принимают ли 11-летнюю школу/u.test(source))
    return 'В данных программы нет ответа, подойдёт ли твой аттестат после 11 лет школы.';
  if (step.kind === 'fee') return 'До оплаты проверь сумму и право на освобождение от взноса.';
  if (step.kind === 'document') {
    if (planStepTitle(step) === 'Открой форму заявки в Common App') return 'Для этой заявки программа принимает Common App.';
    if (source.startsWith('Запросить список документов на странице приёма')) return 'В Nerio нет полного списка документов. Проверь его на странице приёма.';
    const normal = source.replace(/\s+/gu, ' ').trim();
    if (normal && normal.length <= 145 && !/https?:|%|undefined|null|nan/iu.test(normal)
      && !/^(?:Подготовить|Сверить|Проверить|Запросить|Получить|Загрузить)\s/u.test(normal))
      return `В списке программы: ${normal.replace(/[.!?]+$/u, '')}.`;
    return 'На странице программы проверь, какой вариант документа примут и как его отправить.';
  }
  if (step.kind === 'test') return 'Проверь у программы, какой результат подходит, сколько он действует и как его отправить.';
  if (step.kind === 'inquiry') return 'Если ответа нет в условиях, уточни у приёмной комиссии до подачи.';
  if (step.kind === 'apply') return 'Проверь обязательные материалы и официальный способ подачи.';
  return 'Сверь это условие в карточке программы. Если ответа там нет, открой её сайт.';
}

function priorTask(task, routeState, week) {
  const dependsOn = new Set(task.dependsOn ?? []);
  if (!dependsOn.size) return null;
  const recorded = Object.values(routeState?.weekPlan ?? {}).flat();
  const ids = [...dependsOn];
  const done = ids.every(id => {
    const row = week.tasks.find(item => item.taskId === id) ?? recorded.find(item => item.taskId === id);
    return row?.done === true && !row.archived;
  });
  return done ? ids : null;
}

export function weekTaskWhy(task, { route, weekly, routeState, study, profile, today } = {}, week = weekly?.week) {
  if (!task || task.done || task.archived || !week?.tasks?.some(row => row.taskId === task.taskId)) return null;
  const goals = route?.goals ?? [];
  const step = (task.routeId ?? task.preparesRouteId) && route?.steps?.find(row => row.id === (task.routeId ?? task.preparesRouteId));
  const ids = task.programIds?.length ? task.programIds : step?.taskProgramIds ?? step?.programIds ?? [];
  const related = goals.filter(goal => ids.includes(goal.id));
  const kind = task.checkpointKind ?? task.kind;
  // Из ответа можно показать факт действия, но не повторять его текст, дату
  // или приватный идентификатор: они уже имеют отдельный локальный экран.
  if (task.afterAction === 'interview') return result('interview-invite',
    'Ты записал приглашение; этот шаг помогает подготовиться до встречи.', { field: 'afterAction' });
  if (task.afterAction === 'visa') return result('offer-visa',
    'После сохранённого оффера нужно сверить официальный порядок въезда, прежде чем планировать поездку.', { field: 'afterAction' });
  if (task.afterAction === 'travel' || task.afterAction === 'housing') return result('offer-logistics',
    'Оффер записан; можно сравнить варианты, не принимая обязательств.', { field: 'afterAction' });
  if (task.afterAction === 'deposit') return result('offer-deposit',
    'Депозит указан в твоей записи об оффере; проверь условия до оплаты.', { field: 'afterAction' });
  if (task.afterAction === 'documents') return result('offer-documents',
    'Оффер записан; проверь, какие документы понадобятся для зачисления.', { field: 'afterAction' });
  if (task.privateAction === true) return result('offer', 'В сохранённом ответе есть действие, которое стоит проверить в «Заявках».', { field: 'privateAction' });
  const sent = related.find(goal => statusOf(routeState, goal.id).status === 'submitted');
  if (kind === 'prepare-cycle' && related.length) {
    return result('prepare-cycle', 'Сроки на карточке относятся к другому набору. Это подготовка к твоему выпуску, а не дело по текущей заявке.',
      { goalId: related[0].id, field: 'graduationYear' });
  }
  if (/^submitted-/u.test(kind) && sent) {
    return result('submitted', 'Ты отметил заявку как поданную. По условиям программы стоит отдельно проверить этот материал или кабинет.',
      { goalId: sent.id, status: 'submitted' });
  }
  if (kind === 'response' && sent) {
    return result('submitted', `${savedStatusText(statusOf(routeState, sent.id), today)} Проверь ответ в кабинете программы.`,
      { goalId: sent.id, status: 'submitted' });
  }
  const verifies = task.kind === 'verify' && (!task.checkpointKind || kind === 'verify');
  const unknown = related.find(({ deadline }) => deadline?.confidence !== 'confirmed' || !validDay(deadline.closes));
  if (verifies && unknown) {
    return result('unknown-deadline', 'В плане нет подтверждённого срока для этого набора; сначала сверь его у программы.',
      { goalId: unknown.id, field: 'deadline.confidence' });
  }
  if (kind === 'essay-scope' && related.length) {
    return result('essay-scope', 'Подготовка эссе зависит от способа подачи. Сверь требования своей формы, прежде чем писать.',
      { goalId: related[0].id, field: 'checkpointKind' });
  }
  if (task.filingMode === 'grant-supplements' && related.length) {
    return result('grant-supplements', 'Обычная заявка не заменяет отдельный комплект для гранта.',
      { goalId: related[0].id, field: 'filingMode' });
  }
  const previous = priorTask(task, routeState, week);
  if (previous) return result('previous-done', 'Ты отметил предыдущее дело. Теперь можно перейти к этому.', { previousTaskIds: previous });
  const exam = ['exam', 'mock', 'practice', 'review', 'lesson'].includes(kind) || step?.kind === 'test'
    ? examResult(task, examContext(task, step, ids, study), profile, routeState, today) : null;
  // Конкретный прогресс или запись ученика важнее общей привязки к курсу.
  if (exam && exam.code !== 'exam-module') return exam;
  const dates = related.filter(goal => validDay(today) && validDay(week.start) && validDay(week.end) && goal.deadline?.confidence === 'confirmed'
    && validDay(goal.deadline.closes) && goal.deadline.closes >= today && goal.deadline.closes >= week.start && goal.deadline.closes <= week.end
    && goal.deadline.state !== 'closed' && !isSent(statusOf(routeState, goal.id).status))
    .sort((a, b) => a.deadline.closes.localeCompare(b.deadline.closes));
  const due = dates[0];
  if (due && ['apply', 'exam-choice', 'exam-fallback', 'documents', 'recommendation', 'essay', 'inquiry', 'fees', 'exam'].includes(kind)) {
    const { closes, clock } = due.deadline;
    const name = label(due.name);
    return result('filing-deadline', `На этой неделе ${filingLabel(due.id).toLowerCase()}${name ? ` · «${name}»` : ''}: ${formatDue(closes, clock)}.`,
      { goalId: due.id, field: 'deadline.closes', day: closes, ...(clock ? { clock } : {}) });
  }
  if (exam) return exam;
  const examGoal = kind === 'exam' && task.preparesRouteId && step?.kind === 'test'
    ? related.find(goal => isTaskForGoal(step, goal.id)) : null;
  if (examGoal) {
    return result('exam-check', 'Для этой заявки нужно сверить формат результата, его срок действия и отправку.',
      { goalId: examGoal.id, stepId: step.id, field: 'preparesRouteId' });
  }
  if (kind === 'exam-choice' && related.some(goal => task.examBeforeApplyFor?.includes(goal.id))) {
    return result('exam-choice', 'До подачи план предлагает выбрать один из результатов, которые принимает программа.',
      { goalIds: related.filter(goal => task.examBeforeApplyFor.includes(goal.id)).map(goal => goal.id), field: 'examBeforeApplyFor' });
  }
  if (kind === 'exam-fallback' && related.length) {
    return result('exam-fallback', 'Для этой заявки план предлагает сверить, успеет ли прийти результат экзамена.',
      { goalId: related[0].id, field: 'checkpointKind' });
  }
  if (kind === 'fees' && related.length) {
    return result('fee-check', 'До оплаты проверь взнос и право на освобождение.',
      { goalId: related[0].id, field: 'checkpointKind' });
  }
  if (kind === 'apply' && unknown) {
    return result('conditional-filing', 'План не подтверждает дату подачи; сверь срок, прежде чем отправлять заявку.',
      { goalId: unknown.id, field: 'deadline.confidence' });
  }
  const member = related.find(goal => step && needsTaskForGoal(step, goal.id));
  if (member) {
    return result('route-action', routeActionReason(step), { stepId: step.id, goalId: member.id });
  }
  if (task.kind === 'portfolio' && routeState?.portfolio?.experiences?.some(item => item.id === task.experienceId
    && item.workPlan?.steps?.some(row => row.id === task.workStepId && !row.done))) {
    return result('portfolio', 'В твоей работе ещё не отмечен этот шаг; он включён в план недели.', { field: 'portfolio.workPlan' });
  }
  if (related.length && COURSE_KIND.has(kind) && (task.courseId || kind === 'interview-track')) {
    const names = related.map(goal => label(goal.name)).filter(Boolean);
    const text = names.length === 1 ? `Для «${names[0]}»: ${TYPE_REASON[kind].slice(0, 1).toLowerCase() + TYPE_REASON[kind].slice(1)}`
      : names.length > 1 && kind === 'documents' ? 'Это общий шаг подготовки документов для нескольких выбранных заявок.' : TYPE_REASON[kind];
    return result('course', text, { goalIds: related.map(goal => goal.id), field: 'checkpointKind' });
  }
  if (task.day && validDay(task.day)) {
    return result('chosen-day', `Ты выбрал день для этого дела: ${formatDate(task.day)}.`, { day: task.day, field: 'day' });
  }
  return result('scheduled', 'Это дело включено в план на эту неделю.', { week: week.key, field: 'tasks' });
}

const queueNotes = {
  prerequisite: 'Это дело после шага, без которого дальше не пройти.',
  'helps-deadline': 'Сделай это раньше, чтобы успеть со следующим делом.',
  'fixed-date': 'Очередь учитывает точные даты прежде расчётных.',
  'helps-plan': 'Это дело идёт раньше следующего шага с расчётной датой.',
  'planned-date': 'Дату дела поставил Nerio, срок вуза смотри в «Заявках».',
  'chosen-day': 'При равных сроках очередь учитывает выбранный день.',
  'week-order': 'Без срочной даты действует порядок плана подготовки.',
};

// Отдельно от факта для ученика: порядок ссылается на правила очереди,
// а утверждение про вуз — на подписанный источник или карточку.
export function decisionSource(decision, goalId, pages) {
  if (goalId && decision?.rule === 'saved-status' && decision.field === 'statuses')
    return { href: '#route/applications', label: 'Открыть сохранённую заявку', applicationId: goalId };
  if (!goalId || !decision?.field) return { href: PLAN_RULE, label: 'Правило плана' };
  const page = pages?.[goalId];
  const signed = page?.source;
  const reviewed = signed?.approvedBy && signed.lastVerified;
  const direct = reviewed && decision.field === 'deadline.closes' && safeHttpUrl(page.deadlineSources?.primary?.url);
  if (direct) return { href: direct, label: 'Источник срока' };
  const official = reviewed ? safeHttpUrl(signed.url) : null;
  return official ? { href: official, label: 'Условия на сайте вуза' }
    : { href: `#program/${encodeURIComponent(goalId)}`, label: 'Данные программы' };
}

export function explainWeekTask(task, props, week = props.weekly?.week) {
  const why = weekTaskWhy(task, props, week);
  if (!why) return null;
  const rule = queueRule(task, week.tasks);
  const id = why.basis.goalId ?? why.basis.goalIds?.[0];
  const basisLink = decisionSource(id && { field: why.basis.field ?? why.code }, id, props.details?.programs ?? props.pages);
  // В очередь попала задача из локального ответа. Ссылка открывает именно
  // эту заявку, не отдавая текст оффера, внутренний id условия или его дату.
  const privateGoal = (task.privateAction || task.afterAction) && task.programIds?.length === 1
    && task.programIds[0];
  const submittedId = (why.code === 'submitted' && id) || (privateGoal
    && isSent(statusOf(props.routeState, privateGoal).status) ? privateGoal : null);
  const source = submittedId ? decisionSource({ rule:'saved-status', field:'statuses' },submittedId)
    : id && why.code !== 'previous-done' ? basisLink : null;
  // Мягкая дата дела не отменяет объявленный вузом срок, названный
  // выше. Не приклеиваем к точному сроку фразу «не срок вуза».
  const soft = why.code === 'filing-deadline' && ['planned-date','helps-plan','chosen-day'].includes(rule);
  const queueText = !rule ? '' : !soft ? queueNotes[rule]
    : rule === 'chosen-day' ? 'Ты выбрал день для дела. Срок вуза указан выше.'
      : 'День этого дела выбрал план. Официальный срок указан выше.';
  return { ...why, rule: rule ?? 'week-order', queueText,
    ruleLink: { href: PLAN_RULE, label: 'Почему такой порядок' }, source };
}

// Дело может быть общим для двух заявок. Рядом с конкретной программой
// показываем только её доказательство (либо общее правило), не срок другой.
export function explainCheckpointTask(goal, task, props, week) {
  if (!goal?.id || !task) return null;
  const why = explainWeekTask(task,props,week);
  if (!why || ['scheduled','submitted'].includes(why.code)) return null;
  if (why.basis.goalId && why.basis.goalId !== goal.id) return null;
  if (why.basis.goalIds?.some(id => id !== goal.id)) return null;
  if (why.source?.applicationId && why.source.applicationId !== goal.id) return null;
  return why;
}
