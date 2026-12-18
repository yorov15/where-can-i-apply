import { mondayOf } from '../exams/study-plan.js';

const date = (value) => typeof value === 'string' && /^\d{4}-\d\d-\d\d$/u.test(value)
  && Number.isFinite(Date.parse(`${value}T00:00:00Z`))
  && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
export const shiftSchoolDay = (start, offset) =>
  new Date(Date.parse(`${start}T00:00:00Z`) + 86400000 * offset).toISOString().slice(0, 10);

export function normalizeSchoolWeek(value) {
  if (!value || !date(value.start) || mondayOf(value.start) !== value.start
    || !Number.isInteger(value.minutes) || value.minutes < 0 || value.minutes > 900
    || !Array.isArray(value.blockedDays)) return null;
  const end = shiftSchoolDay(value.start, 6);
  const blockedDays = [...new Set(value.blockedDays.filter(day => date(day) && value.start <= day && day <= end))].sort();
  return { start: value.start, minutes: value.minutes, blockedDays };
}

export function schoolWindow(state, start, regularBudget, today) {
  const school = normalizeSchoolWeek(state?.schoolWeek);
  if (!school || school.start !== start) return { budget: regularBudget };
  const availableDays = Array.from({ length: 7 }, (_, i) => shiftSchoolDay(start, i))
    .filter(day => day >= today && !school.blockedDays.includes(day));
  return { schoolWeek: true, declaredMinutes: school.minutes, regularBudget, blockedDays: school.blockedDays,
    availableDays, budget: availableDays.length ? Math.min(regularBudget, school.minutes) : 0 };
}

export const schoolDayAllowed = (state, day) => !normalizeSchoolWeek(state?.schoolWeek)?.blockedDays.includes(day);

// Только оценки из очереди, не обещание, что столько займут процедуры вуза.
export function weekCapacity(week, outside = []) {
  const completedMinutes = week.tasks.filter(task => task.done).reduce((sum, task) => sum + task.minutes, 0)
    + (week.historyOutsideMinutes ?? 0);
  return { completedMinutes, spareMinutes: Math.max(0, week.budget - week.minutes - (week.historyOutsideMinutes ?? 0)),
    outside, outsideMinutes: outside.reduce((sum, task) => sum + task.minutes, 0) };
}
