// Загружается только по нажатию. Файл не включает анкету, черновики или имена людей.
import { routeCalendarEvents } from '../catalog/agenda.js';
import { validScheduleDay } from '../catalog/agenda-schedule.js';
import { buildEventsIcs } from '../catalog/plan.js';
import { planTaskLabel } from '../lib/goal-status.js';

function privateTask(task) {
  return task.privateAction || task.experienceId || task.kind === 'portfolio';
}

function titleOf(task, steps) {
  if (privateTask(task)) return task.privateAction ? 'Дело после подачи' : 'Шаг личной работы';
  const step = steps.get(task.routeId);
  return step ? planTaskLabel(step) : String(task.title ?? '').trim();
}

export function weekCalendarEvents(week, route, deadlines, today) {
  if (!validScheduleDay(week?.end) || week.end < today || !validScheduleDay(week.start)) return [];
  const steps = new Map((route?.steps ?? []).map(step => [step.id, step]));
  const existing = new Set(deadlines.map(({ id, date }) => JSON.stringify([id, date])));
  const dated = [], undated = [];
  for (const task of week.tasks ?? []) {
    if (task.done || task.archived) continue;
    const title = titleOf(task, steps);
    if (!title || !task.taskId) continue;
    const deadline = task.privateAction && validScheduleDay(task.dueOn) ? task.dueOn : null;
    // Просроченную дату не передвигаем в календаре за ученика.
    if (deadline && deadline < today) continue;
    const chosen = validScheduleDay(task.day) && task.day >= today && task.day >= week.start && task.day <= week.end ? task.day : null;
    const duration = Number.isFinite(task.minutes) && task.minutes > 0 ? ` · ${task.minutes} мин по плану` : '';
    if (chosen && !existing.has(JSON.stringify([`route-${task.routeId}`, chosen]))) {
      dated.push({ id: `study-${task.taskId}`, date: chosen, title, free: true,
        description: `Ты выбрал этот день для работы${duration}. Это не срок программы.`,
        url: privateTask(task) ? null : task.url });
    } else if (!chosen) {
      undated.push(`• ${title}${duration}`);
    }
    if (deadline) dated.push({ id: `private-week-${task.taskId}`, date: deadline, title: 'Личная дата после подачи',
      description: 'Дата сохранена тобой. Сверь её с письмом программы.' });
  }
  if (undated.length) dated.push({ id: `week-undated-${week.start}`, date: week.end, free: true,
    title: 'Дела этой недели без выбранного дня',
    description: ['Пометка в конце недели для списка. Это не срок отдельного дела.', ...undated].join('\n') });
  return dated;
}

export function preparePlanCalendar({ route, plans, tracks, urls, week, today, now }) {
  const stamp = new Date(now).toISOString().replace(/[-:]|\.\d{3}/g, '');
  const deadlines = routeCalendarEvents(route, plans, tracks, urls, today)
    // Не переносим free-form детали шага: в них могут оказаться личные записи.
    .map(({ description, ...item }) => {
      const [note, next, third] = description.split('\n');
      const forecast = next === 'Срок подачи ожидаемый — сверь на сайте.';
      const goals = forecast ? third : next;
      return { ...item, description: [note, forecast && next, goals?.startsWith('Цели: ') && goals].filter(Boolean).join('\n') };
    });
  return buildEventsIcs([...deadlines, ...weekCalendarEvents(week, route, deadlines, today)], today, stamp, now);
}
