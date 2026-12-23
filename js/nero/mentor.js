// Наставник в браузере: собирает запрос из того, что уже посчитал движок
// (дела недели и ближайшие сроки), отправляет его функции и хранит ответ на
// устройстве до конца недели. Личные дела по ответам вузов остаются на устройстве.
import { isPrivatePlanItem, isShareableNeroTask } from '../lib/nero-chat.js';
import { localStorage } from '../lib/storage.js';

export const MENTOR_KEY = 'nerio-mentor';
export const MENTOR_PER_DAY = 5;
export const MENTOR_DEADLINE_NOTE = {
  exam: 'Расчёт Nerio от срока подачи',
  confirmed: 'Подтверждённый срок',
  expected: 'Ожидаемый срок',
};
export const MENTOR_ERRORS = {
  rate: 'На сегодня вопросы к Nero закончились. Завтра можно снова.',
  off: 'Nero сейчас недоступен. Дела недели и сроки на Главной работают как обычно.',
  model: 'Nero не дал ответа, который прошёл проверку. Дела недели на Главной — те же, что и с ним.',
  network: 'Нет связи с Nero. Проверь интернет и попробуй позже.',
  empty: 'В плане недели нет дел, которые можно отправить Nero.',
};
const ID = /^[\w:.-]{1,80}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const publicDeadlineNotes = new Set(Object.values(MENTOR_DEADLINE_NOTE));

function read(storage) {
  try { const value = JSON.parse(storage.getItem(MENTOR_KEY) ?? 'null'); return value && typeof value === 'object' ? value : {}; } catch { return {}; }
}
function write(storage, value) {
  try { storage.setItem(MENTOR_KEY, JSON.stringify(value)); return true; } catch { return false; }
}

export function mentorUsage(storage, today) {
  const saved = read(storage);
  return saved.day === today && Number.isInteger(saved.count) ? Math.min(MENTOR_PER_DAY, Math.max(0, saved.count)) : 0;
}

export function mentorTaskAvailable(task) {
  return isShareableNeroTask(task) && !task.done && ID.test(task.taskId);
}

// Сроки идут только из каталога и его расчёта экзамена, не из личных записей.
export function mentorRequest({ week, dates = [], today, hoursPerWeek, deviceId, programsOf = () => '' }) {
  const tasks = (Array.isArray(week?.tasks) ? week.tasks : []).filter(mentorTaskAvailable).slice(0, 8)
    .map((task) => ({
      taskId: task.taskId,
      title: [task.title.trim(), programsOf(task)].filter((part) => typeof part === 'string' && part).join(' · ').slice(0, 160),
      kind: typeof task.kind === 'string' && /^[a-z-]{1,24}$/.test(task.kind) ? task.kind : 'action',
      minutes: Math.min(600, Math.max(5, Math.round(task.minutes ?? 30))),
      ...(typeof task.day === 'string' && DAY.test(task.day) && task.day >= week.start && task.day <= week.end ? { day: task.day } : {}),
    }));
  const deadlines = (Array.isArray(dates) ? dates : []).filter((item) => publicDeadlineNotes.has(item?.note) && !isPrivatePlanItem(item)
    && typeof item.title === 'string' && item.title.trim() && typeof item.date === 'string' && DAY.test(item.date) && item.date >= today)
    .slice(0, 6).map((item) => ({ title: item.title.slice(0, 160), date: item.date }));
  return { mode: 'mentor-week', deviceId, today, hoursPerWeek: Math.min(40, Math.max(1, Number(hoursPerWeek) || 4)), tasks, deadlines };
}

// Сохранённый ответ этой недели, только по делам, которые ещё не сделаны.
export function savedMentorPlan(storage, week) {
  const saved = read(storage);
  if (!week || saved.week !== week.key || !Array.isArray(saved.plan?.days)) return null;
  const tasks = Array.isArray(week.tasks) ? week.tasks : [];
  const privateIds = new Set(tasks.filter(isPrivatePlanItem).map((task) => task.taskId));
  // Общий совет мог опираться на личное дело; не показываем его даже без строки дела.
  if (saved.plan.days.some((item) => isPrivatePlanItem(item) || privateIds.has(item?.taskId))) return null;
  const open = new Map(tasks.filter(mentorTaskAvailable).map((task) => [task.taskId, task]));
  const days = saved.plan.days.filter((item) => open.has(item?.taskId)).map((item) => ({ ...item, title: open.get(item.taskId).title }));
  return days.length ? { focus: saved.plan.focus, days } : null;
}

const validPlan = (plan, request) => {
  const ids = new Set(request.tasks.map((task) => task.taskId));
  const line = (text) => typeof text === 'string' && text.length > 0 && text.length <= 240;
  return plan && line(plan.focus) && Array.isArray(plan.days) && plan.days.length === ids.size
    && plan.days.every((item) => ids.has(item.taskId) && /^\d{4}-\d{2}-\d{2}$/.test(item.day) && line(item.why) && line(item.firstStep));
};

export async function askMentor({ week, dates, today, hoursPerWeek, programsOf }, { url, storage = localStorage, fetchImpl = fetch, randomId = () => crypto.randomUUID() } = {}) {
  const fail = (kind) => { const error = new Error(kind); error.kind = kind; throw error; };
  if (!url) fail('off');
  const saved = read(storage);
  const deviceId = ID.test(saved.deviceId ?? '') && /^[a-f0-9-]{36}$/i.test(saved.deviceId) ? saved.deviceId : randomId();
  const request = mentorRequest({ week, dates, today, hoursPerWeek, deviceId, programsOf });
  if (!request.tasks.length) fail('empty');
  const count = mentorUsage(storage, today);
  if (count >= MENTOR_PER_DAY) fail('rate');
  // Попытку считаем до отправки: перезагрузка страницы не даёт лишнего вопроса.
  if (!write(storage, { ...saved, deviceId, day: today, count: count + 1 })) fail('off');
  let response;
  try {
    response = await fetchImpl(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request), signal: AbortSignal.timeout(50000) });
  } catch { fail('network'); }
  let value = null;
  try { value = await response.json(); } catch { /* разбор ниже */ }
  if (!response.ok) fail(response.status === 429 ? 'rate' : value?.error === 'off' ? 'off' : 'model');
  if (!validPlan(value?.plan, request)) fail('model');
  write(storage, { ...read(storage), week: week.key, plan: value.plan });
  return value.plan;
}

export function forgetMentorPlan(storage) {
  const saved = read(storage);
  delete saved.plan; delete saved.week;
  write(storage, saved);
}
