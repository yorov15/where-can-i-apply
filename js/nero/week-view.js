import { statusOf, isSent } from '../lib/goal-status.js';
import { MENTOR_DEADLINE_NOTE, mentorTaskAvailable } from './mentor.js';

export const DAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
export const NERO_HASH = '#route/nero';
const shortName = (name) => String(name ?? '').split(' — ')[0];
// Ближайшие даты: выбранные дни дел, последний день сдать экзамен, сроки
// подачи. Главная показывает все; наставник получает только сроки из каталога и расчёта без личных дел.
export function weekDates({ route, routeState, weekly, study, today }) {
  const dates = [];
  for (const task of weekly?.week?.tasks ?? []) {
    if (task.day && task.day >= today && !task.done) dates.push({ date: task.day, title: task.title, note: 'Выбранный день' });
  }
  for (const { plan, track } of study?.active ?? []) {
    if (plan.lastDate && plan.lastDate >= today) {
      dates.push({ date: plan.lastDate, title: `Последний день сдать ${track.name || plan.test}`, note: MENTOR_DEADLINE_NOTE.exam });
    }
  }
  const open = (route?.goals ?? [])
    .filter(goal => !isSent(statusOf(routeState, goal.id).status))
    .filter(goal => goal.deadline?.closes && goal.deadline.state !== 'closed' && goal.deadline.closes >= today)
    .sort((a, b) => a.deadline.closes.localeCompare(b.deadline.closes));
  for (const goal of open) {
    dates.push({
      date: goal.deadline.closes,
      title: `Подача в ${shortName(goal.name)}`,
      note: goal.deadline.confidence === 'confirmed' ? MENTOR_DEADLINE_NOTE.confirmed : MENTOR_DEADLINE_NOTE.expected,
    });
  }
  return dates.sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4);
}

// Строка на Главной вместо блока наставника.
export function neroLink(model, props) {
  if (!props.mentor || !model.tasks.some(mentorTaskAvailable)) return null;
  const link = document.createElement('a');
  link.className = 'link-button';
  link.textContent = 'Nero разложит неделю по дням →';
  link.href = NERO_HASH;
  return link;
}
