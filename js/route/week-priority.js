// Порядок очереди не меняет даты или галочки. Зависимости берём только
// из явных предшественников, а не из похожих названий или соседних целей.
const validDay = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const last = '9999-12-31';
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
  return [...done, ...ordered, ...queue.filter((task) => remaining.has(task.taskId))];
}

export const applicationForm = (step) => step.documentCode === 'application'
  && /^(?:Заполнить|Подготовить)\s+(?:форму заявки|анкету абитуриента|онлайн-заявку|заявление о приёме)(?=[\s.,:;]|$)/iu.test(step.title);

// Вывод о позднем результате привязан к требованию конкретной цели.
// Рекомендованный тест и экзамен после отправки заявки не делают её поздней.
export function examRelevantBeforeFiling(step, goalId, program, conditions) {
  const member = step.members?.find(({ programId }) => programId === goalId);
  const field = (step.group ?? step.testGroup) === 'standard' ? 'exam' : 'language';
  const rule = program?.eligibility?.[field];
  const group = step.group ?? step.testGroup;
  if ((conditions ?? []).some(({ test, ru }) => test?.group && (test.group === group
    || field === 'language' && test.group === 'language') && /после (?:подачи|оплаты заявки|зачисления)/iu.test(ru))) return false;
  if (member?.examChoice) return true;
  if (step.referenceOnly || rule?.optional || rule?.advisory || member?.advisory) return false;
  if (!member) return Number.isFinite(step.target?.min) && step.members == null;
  return rule?.anyOf?.some(({ test, min }) => Number.isFinite(min) && test === step.target?.test) === true;
}
