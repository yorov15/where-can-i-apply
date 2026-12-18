import { weekKey } from '../exams/study-plan.js';

export const mapTasks = (weekPlan) => Object.entries(weekPlan).sort(([a], [b]) => a.localeCompare(b));
export const equalDeadline = (a, b) => a?.closes === b?.closes && (a?.clock ?? null) === (b?.clock ?? null);

// Возможность подачи есть в будущей неделе, которая ещё не сохранена.
// Держим два последних подтверждённых срока отдельно от задач. Новая
// дата или исчезнувшее объявление не стирают предыдущее знание.
export function rememberPlanDeadlines(previous = {}, goals) {
  const records = new Map();
  for (const { id, deadline } of goals) {
    const dates = Object.hasOwn(previous, id) ? previous[id] : [];
    if (deadline?.confidence !== 'confirmed' || !deadline.closes || equalDeadline(dates.at(-1), deadline)) {
      if (dates.length) records.set(id, dates);
      continue;
    }
    const latest = { closes: deadline.closes, ...(deadline.clock ? { clock: deadline.clock } : {}) };
    records.set(id, [...dates.filter(date => !equalDeadline(date, latest)).slice(-1), latest]);
  }
  return Object.fromEntries(records);
}

export function missedWeekHistory(state, today, current) {
  const reviewedDay = state.lastReview ?? '';
  const reviewed = reviewedDay ? weekKey(reviewedDay) : '';
  const hadDeadlines = Boolean(Object.keys(state.recoveryDeadlines ?? {}).length);
  const previous = mapTasks(state.weekPlan ?? {}).filter(([key, items]) =>
    key < current && key >= reviewed && (items.some(item => item.title?.trim()) || hadDeadlines && !items.length));
  const missedToday = (state.weekPlan?.[current] ?? []).filter(item => {
    const day = item.day ?? item.missedDay;
    return !item.done && item.title?.trim() && day && day < today && day > reviewedDay;
  });
  const history = previous.flatMap(([week, items]) => items.filter(item => item.title?.trim()).map(item => ({ item, week })));
  const done = history.filter(({ item }) => item.done).length;
  return {
    weeks: previous.map(([week]) => week),
    done,
    pending: [...history.filter(({ item }) => !item.done), ...missedToday.map(item => ({ item, week: current }))],
  };
}
