import { serviceTiming } from '../application/document-course.js';
import { safeHttpUrl } from '../lib/url.js';
import { documentTitle, shortGoal } from './week-task-copy.js';

const shift = (day, amount) => new Date(Date.parse(`${day}T00:00:00Z`) + amount * 86400000).toISOString().slice(0, 10);
const earliest = (...days) => days.filter(Boolean).sort()[0];
const later = (a, b) => a > b ? a : b;
const BEFORE_FILING_DAYS = 3; // Запас плана, не правило вуза и не срок выдачи.
const COURSE = 'course:filing-documents';

function shiftWorking(day, count, direction) {
  for (let passed = 0; passed < count;) {
    day = shift(day, direction);
    const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
    if (weekday !== 0 && weekday !== 6) ++passed;
  }
  return day;
}

// При отсутствии местного календаря праздников это консервативный
// ориентир по будням. Для месяца на практике оставляем до 31 дня.
function startFor(day, wait) {
  if (!wait) return day;
  return wait.unit === 'month' ? shift(day, -31) : shiftWorking(day, wait.max, -1);
}
function readyFrom(day, wait) {
  if (!wait) return day;
  return wait.unit === 'month' ? shift(day, 31) : shiftWorking(day, wait.max, 1);
}
function sourceFor(step, goalIds, pages, byId) {
  const local = safeHttpUrl(step.documentCourse?.local?.source?.url);
  if (local) return { title: 'Официальное ведомство', url: local, access: 'Уточни применимость к своей бумаге' };
  // docSource может вести к шаблону из другой программы. Для условия
  // с несколькими целями подписываем конкретную активную цель, чей источник даём.
  for (const id of goalIds) {
    const url = safeHttpUrl(pages[id]?.source?.url);
    if (!url) continue;
    const name = goalIds.length > 1 && shortGoal(byId.get(id));
    return { title: name ? `Официальный источник: ${name}` : 'Официальный источник программы', url,
      access: 'Сверь требования для своего набора' };
  }
  return null;
}

function requirementFor(step, goalIds) {
  const exact = (step.members ?? []).filter(member => goalIds.includes(member.programId) && member.requirement);
  const distinct = [...new Set(exact.map(member => member.requirement))];
  if (distinct.length === 1) return `Требование: ${distinct[0]}`;
  if (distinct.length > 1) return exact.map(member => `${member.name}: ${member.requirement}`).join(' ');
  return step.members?.length ? '' : step.conditionText && `Требование: ${step.conditionText}`;
}

export function placeDocumentCourse({ admin, weeks, current, old, today, byId, courses, warnings, applyWarnings, addTask, routeState, pages }) {
  const rows = admin.filter(row => row.kind === 'documents' && row.step.documentCourse);
  if (!rows.length) return new Set();
  const taken = new Set(rows.map(row => row.step.id));
  const rowById = new Map(rows.map(row => [row.step.id, row]));
  const bounds = new Map(rows.map(({ step, goalIds }) => [step.id, {
    application: earliest(...goalIds.map(id => byId.get(id).deadline.closes)),
    confirmed: earliest(...goalIds.map(id => byId.get(id).deadline.confidence === 'confirmed' ? byId.get(id).deadline.closes : null)),
  }]));
  const important = ({ step }) => {
    const boundary = bounds.get(step.id).application;
    return boundary ? startFor(shift(boundary, -BEFORE_FILING_DAYS), step.documentCourse.local?.wait) : current.end;
  };
  const rank = new Map(rows.map(row => [row.step.id, important(row)]));
  for (const row of rows) {
    const prior = row.step.documentCourse.prerequisite;
    if (prior && rowById.has(prior)) rank.set(prior, earliest(rank.get(prior), rank.get(row.step.id)));
  }
  const arranged = [], visited = new Set();
  const queue = row => {
    if (visited.has(row.step.id)) return;
    visited.add(row.step.id);
    const prior = rowById.get(row.step.documentCourse.prerequisite);
    if (prior) queue(prior);
    arranged.push(row);
  };
  [...rows].sort((a, b) => rank.get(a.step.id).localeCompare(rank.get(b.step.id))).forEach(queue);
  const course = { id: COURSE, kind: 'documents', title: 'Документы к подаче',
    goalIds: [...new Set(rows.flatMap(row => row.goalIds))], checkpointId: null, modules: [],
    note: 'Паспорт и бумаги из школы можно проверять параллельно. Перевод или заверение начинай после исходной бумаги. Когда нужны оба, сверь у программы, в каком порядке их примут. Запас на проверку — три календарных дня; праздники и фактическое ожидание уточняй.' };
  courses.set(COURSE, course);
  const placed = new Map();
  const completed = Object.values(routeState.weekPlan ?? {}).flat().filter(task => task.done);
  const warn = (row, code, reason) => {
    for (const goalId of row.goalIds) {
      const deadline = byId.get(goalId).deadline;
      warnings.push({ code, goalId, ...(deadline.confidence === 'confirmed' && deadline.closes ? { actionDue: deadline.closes } : {}), text: reason });
      if (!row.step.documentCourse.optional) applyWarnings.add(goalId);
    }
  };
  for (const row of arranged) {
    const { step, goalIds } = row;
    const guide = step.documentCourse;
    const source = sourceFor(step, goalIds, pages, byId);
    const { application, confirmed } = bounds.get(step.id);
    const parent = guide.prerequisite && placed.get(guide.prerequisite);
    const wait = guide.local?.wait;
    const title = documentTitle(step, 'documents', 'full');
    const missingParent = guide.prerequisite && rowById.has(guide.prerequisite) && !parent;
    const near = confirmed && startFor(shift(confirmed, -BEFORE_FILING_DAYS), wait) < today;
    const afterParent = parent ? later(today, parent.available) : today;
    const notarial = guide.notarial ? 'Программа прямо требует нотариальное заверение.' : '';
    const proof = [requirementFor(step, goalIds), guide.issuer, guide.local?.note, serviceTiming(wait), notarial].filter(Boolean).join(' ');
    const resource = source ? { source } : {};
    course.modules.push({ id: step.id, title, minutes: 15, ...resource });
    if (missingParent || application && afterParent > application) {
      warn(row, 'document-prerequisite', 'Сначала нужна исходная бумага, а отдельное место до подачи не найдено. Сверь правила программы и возможную замену.');
      continue;
    }
    if (near && !guide.optional) warn(row, 'document-buffer',
      'Расчётный запас на документ уже прошёл. Сверь, какой вариант примут и когда бумага реально будет готова.');
    const cutoff = application ? later(afterParent, earliest(rank.get(step.id), application)) : current.end;
    const needsNotary = guide.notarial;
    const prepSuffix = `:document-original:${step.id}`;
    let prep = null;
    if (needsNotary && !completed.some(task => task.taskId.endsWith(prepSuffix))) {
      const title = 'Подготовь исходник для нотариального заверения';
      const hint = step.documentCode === 'translation'
        ? 'Подготовь исходный документ и согласуй с исполнителем язык и формат перевода.'
        : 'Возьми исходную школьную бумагу. Уточни у программы, какой экземпляр надо заверить.';
      for (const week of weeks) {
        if (week.end < afterParent || week.start > cutoff) continue;
        const taskId = `plan:${week.key}${prepSuffix}`;
        if (addTask(week, { taskId, preparesRouteId: step.id, title, kind: 'action', checkpointKind: 'documents',
          minutes: 10, done: false, courseId: COURSE, programIds: goalIds, priorityDate: application, hint,
          ...(parent ? { dependsOn: [parent.taskId] } : {}),
        }, week === current ? old : [], cutoff, afterParent)) {
          prep = { taskId, start: week.start };
          break;
        }
      }
      if (!prep) {
        warn(row, 'document-capacity', 'До подачи не нашлось времени на исходный документ и нотариальное заверение. Сверь допустимый формат.');
        continue;
      }
    }
    const saved = old.find(task => !task.done && task.routeId === step.id && task.day >= afterParent && task.day <= cutoff);
    let selected;
    const taskFor = week => ({
      taskId: `week:${week.key}:${step.id}`, routeId: step.id,
      title: needsNotary ? step.documentCode === 'translation' ? 'Проверь перевод с нотариальным заверением'
        : 'Проверь нотариальное заверение школьной бумаги' : title, kind: 'action', checkpointKind: 'documents',
      minutes: 15, done: false, courseId: COURSE, moduleId: step.id, programIds: goalIds,
      ...(wait && application ? { plannedBy: earliest(cutoff, week.end) } : {}),
      priorityDate: application,
      ...(prep || parent ? { dependsOn: [prep?.taskId ?? parent.taskId] } : {}),
      hint: proof,
      ...(source ? { url: source.url } : {}),
    });
    for (const week of weeks) {
      if (week.end < afterParent || week.start > cutoff || (prep && week.start < prep.start) || (saved && week !== current)) continue;
      const task = taskFor(week);
      if (!addTask(week, task, week === current ? old : [], cutoff, afterParent)) continue;
      // Дата начала — последний допустимый день недели, если ученик сам
      // не назначил более ранний. В очереди не обещаем день выдачи.
      const started = saved?.day ?? later(afterParent, earliest(week.end, cutoff));
      selected = { ...task, available: readyFrom(started, wait) };
      break;
    }
    if (!selected) {
      warn(row, 'document-capacity', 'На этот документ не нашлось места до подачи. Проверь комплект и реальный срок выдачи.');
      continue;
    }
    placed.set(step.id, selected);
    if (confirmed && selected.available >= confirmed && wait && !guide.optional && !near)
      warn(row, 'document-timing', 'По опубликованному сроку документ может не быть готов к подаче. Уточни, подходит ли другой документ или следующий набор.');
  }
  return taken;
}
