// Порядок очереди не меняет даты или галочки. Зависимости берём только
// из явных предшественников, а не из похожих названий или соседних целей.
const validDay = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const last = '9999-12-31';
const queueBasis = new WeakMap();
export const PLAN_RULE = 'faq.html#plan-order';
const dateOf = (task) => [task.dueOn, task.priorityDate].find(validDay) ?? last;
const hardDateOf = (task) => [task.dueOn, task.actionDue].find(validDay) ?? last;

export function orderWeekTasks(tasks) {
  const done = tasks.filter((task) => task.done);
  const open = tasks.filter((task) => !task.done);
  const remaining = new Set(open.map(({ taskId }) => taskId));
  const priority = (date) => new Map(open.map((task) => [task.taskId, date(task)]));
  const hardDates = priority(hardDateOf), dates = priority(dateOf);
  const byDate = (a, b) => hardDates.get(a.taskId).localeCompare(hardDates.get(b.taskId))
    || dates.get(a.taskId).localeCompare(dates.get(b.taskId))
    || dateOf(a).localeCompare(dateOf(b))
    || Number(a.checkpointKind === 'apply') - Number(b.checkpointKind === 'apply')
    || (validDay(a.day) ? a.day : last).localeCompare(validDay(b.day) ? b.day : last);
  const dependencies = (task) => Array.isArray(task.dependsOn) ? task.dependsOn : [];
  // Ранний срок продолжения повышает приоритет его предшественника, но
  // не становится новым сроком в данных или тексте для ученика.
  for (let turn = 0; turn < open.length; turn++) {
    let changed = false;
    for (const task of open) for (const id of dependencies(task)) {
      for (const map of [hardDates, dates]) {
        const target = map.get(task.taskId);
        if (target < map.get(id)) { map.set(id, target); changed = true; }
      }
    }
    if (!changed) break;
  }
  const queue = open.sort(byDate);
  const ordered = [];
  while (remaining.size) {
    const next = queue.find((task) => remaining.has(task.taskId) && !dependencies(task).some((id) => remaining.has(id)));
    // Несвязанные дела остаются доступны даже при испорченных данных.
    if (!next) break;
    ordered.push(next);
    remaining.delete(next.taskId);
  }
  const result = [...done, ...ordered, ...queue.filter((task) => remaining.has(task.taskId))];
  queueBasis.set(result, { hardDates, dates });
  return result;
}

// Берём именно те сроки, по которым очередь уже отсортирована. Они
// не записываются в журнал и не становятся новым сроком подачи.
export function queueRule(task, tasks) {
  const ranks = queueBasis.get(tasks);
  if (!ranks) return null;
  if (task.dependsOn?.some(id => tasks.some(row => row.taskId === id && !row.done && !row.archived))) return 'prerequisite';
  const hard = ranks.hardDates.get(task.taskId) ?? last;
  const soft = ranks.dates.get(task.taskId) ?? last;
  if (hard < hardDateOf(task)) return 'helps-deadline';
  if (hard !== last) return 'fixed-date';
  if (soft < dateOf(task)) return 'helps-plan';
  if (soft !== last) return 'planned-date';
  if (validDay(task.day)) return 'chosen-day';
  return 'week-order';
}

export const applicationForm = (step) => step.documentCode === 'application'
  && /^(?:Заполнить|Подготовить)\s+(?:форму заявки|анкету абитуриента|онлайн-заявку|заявление о приёме)(?=[\s.,:;]|$)/iu.test(step.title);

// Явное условие о сертификате отдельно от рекомендуемого балла.
// Родной язык и язык обучения в анкете неизвестны, поэтому это проверка
// освобождения, а не безусловное требование к этому ученику.
const conditionalLanguageCertificate = (ru) => /^(?:Сертификат по английскому(?: языку)? обязателен[, ]+если(?=\s)|Если английский не родной(?=[\s,])[^.]*\sнужен сертификат(?=[\s.,;]|$))/iu.test(ru);

export function filingExamRequirement(step, goalId, program, conditions) {
  const member = step.members?.find(({ programId }) => programId === goalId);
  const group = step.group ?? step.testGroup;
  const field = group === 'standard' ? 'exam' : 'language';
  const rule = program?.eligibility?.[field];
  if (step.referenceOnly || rule?.optional || rule?.noLimit) return null;
  const languageProof = (conditions ?? []).filter(({ field: sourceField, kind, ru }) =>
    field === 'language' && sourceField === 'language' && ['must', 'workaround'].includes(kind) && typeof ru === 'string'
      && conditionalLanguageCertificate(ru));
  if ((conditions ?? []).some(({ test, ru }) => test?.group && (test.group === group
    || field === 'language' && test.group === 'language') && /после (?:подачи|оплаты заявки|зачисления)/iu.test(ru))
      || languageProof.some(({ ru }) => /после (?:подачи|оплаты заявки|зачисления)/iu.test(ru))) return null;
  if (rule?.advisory || member?.advisory) {
    return languageProof.length && rule?.anyOf?.some(({ test }) => test === step.target?.test)
      ? 'certificate-if-needed' : member?.examChoice ? 'required' : null;
  }
  if (member?.examChoice) return 'required';
  if (!member && Number.isFinite(step.target?.min) && step.members == null) return 'required';
  const selected = rule?.anyOf?.find(({ test }) => test === step.target?.test);
  return selected && (Number.isFinite(selected.min) || field === 'exam' && selected.min == null) ? 'required' : null;
}

// Общий курс может использовать наибольший балл: указываем ровно те
// программы, в чьём правиле записан этот балл, а не соседние цели.
export function examTargetSource(step, plan) {
  if (!Number.isFinite(plan?.target) || !plan.test) return '';
  return [...new Set((step?.members ?? []).filter(member => Boolean(member.advisory) === Boolean(plan.recommended)
    && member.options?.some(option => option.test === plan.test
      && (plan.recommended ? option.min ?? option.recommendedMin : option.min) === plan.target))
    .map(member => member.name?.split(' — ')[0]).filter(Boolean))].join(', ');
}
