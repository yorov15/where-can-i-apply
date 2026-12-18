// Как свести план и анкету этого браузера с копией в аккаунте. Чистые
// функции: сеть и хранилище — в js/account/account.js.
//
// Слияние трёхстороннее. base — копия, на которой браузер и сервер совпали в
// прошлый раз. По ней видно, кто что изменил: снятая галочка и удалённая
// цель не возвращаются, а правки с двух устройств остаются обе.

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const keys = value => object(value) ? Object.keys(value) : [];
const has = (value, key) => object(value) && Object.hasOwn(value, key);
const blank = value => value === undefined || value === null || value === '';

// Порядок ключей в объекте не важен.
export function same(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((item, at) => same(item, b[at]));
  if (!object(a) || !object(b)) return false;
  const left = Object.keys(a);
  return left.length === Object.keys(b).length && left.every(key => Object.hasOwn(b, key) && same(a[key], b[key]));
}
export const sameData = (a, b) => same(a?.profile ?? null, b?.profile ?? null) && same(a?.route ?? null, b?.route ?? null);

const CONTENT = ['portfolio', 'applications', 'applicationNotes', 'interview', 'recommenders', 'spotlight', 'dismissed', 'balanceHidden', 'goalChange'];

export function isEmptyLocal({ profile, route }) {
  const answered = object(profile) && (!blank(profile.gpa?.value) || Object.entries(profile)
    .some(([key, value]) => key !== 'gpa' && !blank(value) && !(Array.isArray(value) && !value.length)));
  const planned = object(route) && (Boolean(route.goals?.length) || ['done', 'scores', 'examDates', 'statuses'].some(key => keys(route[key]).length)
    || CONTENT.some(key => route[key] != null));
  return !answered && !planned;
}

// По чему узнаём запись списка. Не узнали — список сравнивается целиком.
function idOf(item) {
  if (typeof item === 'string' || typeof item === 'number') return String(item);
  if (!object(item)) return null;
  if (typeof item.taskId === 'string') return `t:${item.week ?? ''}:${item.taskId}`;
  if (typeof item.id === 'string') return `i:${item.id}`;
  if (typeof item.experienceId === 'string') return `e:${item.experienceId}`;
  if (typeof item.date === 'string') return `d:${item.date}:${item.test ?? ''}`;
  if (typeof item.test === 'string') return `x:${item.test}`;
  return null;
}

function index(list) {
  const map = new Map();
  for (const item of list) {
    const id = idOf(item);
    if (id === null || map.has(id)) return null;
    map.set(id, item);
  }
  return map;
}

function mergeList(base, local, server) {
  const was = index(base), mine = index(local), theirs = index(server);
  if (!was || !mine || !theirs) return local;
  const out = [];
  for (const id of new Set([...mine.keys(), ...theirs.keys()])) {
    const value = merge3(was.get(id), mine.get(id), theirs.get(id));
    if (value !== undefined) out.push(value);
  }
  return out;
}

// undefined — записи нет. Если её удалили на одном устройстве, а на другом в
// это время правили, остаётся правка: потерять её хуже, чем удалить ещё раз.
export function merge3(base, local, server) {
  if (same(local, server)) return local;
  if (same(local, base)) return server;
  if (same(server, base)) return local;
  if (blank(local)) return server;
  if (blank(server)) return local;
  if (object(local) && object(server)) {
    const next = {};
    for (const key of new Set([...Object.keys(server), ...Object.keys(local)])) {
      const value = merge3(has(base, key) ? base[key] : undefined, has(local, key) ? local[key] : undefined, has(server, key) ? server[key] : undefined);
      if (value !== undefined) next[key] = value;
    }
    return next;
  }
  if (Array.isArray(local) && Array.isArray(server)) return mergeList(Array.isArray(base) ? base : [], local, server);
  // Сделано на одном из устройств — значит, сделано.
  if (typeof local === 'boolean' && typeof server === 'boolean') return local || server;
  return local;
}

// null в done — «дата неизвестна», это тоже отметка, а не пустота.
function mergeDone(base, local, server) {
  const next = {};
  for (const id of new Set([...keys(server), ...keys(local)])) {
    if (has(local, id) && has(server, id)) {
      const [a, b] = [local[id], server[id]];
      next[id] = a && b ? (a < b ? a : b) : a ?? b;
    } else if (!has(base, id)) next[id] = has(local, id) ? local[id] : server[id];
    // Была в base, а на одном устройстве её сняли — значит, снята.
  }
  return next;
}

// Недели сайт пересобирает сам при каждом открытии. Задача, пропавшая на одной
// стороне, уходит, только если она не выполнена и на другой её не трогали.
function mergeWeeks(base, local, server) {
  const next = {};
  for (const week of new Set([...keys(server), ...keys(local)])) {
    const list = value => (has(value, week) && Array.isArray(value[week]) ? value[week] : []);
    const find = (tasks, task) => tasks.find(item => item.taskId === task.taskId);
    const was = list(base), mine = list(local), theirs = list(server);
    const alone = (tasks, other) => tasks.filter(task => !find(other, task) && (task.done || !same(find(was, task), task)));
    next[week] = [...mine.filter(task => find(theirs, task)).map(task => merge3(find(was, task), task, find(theirs, task))),
      ...alone(mine, theirs), ...alone(theirs, mine)];
  }
  return next;
}

export function mergeRoute(base, local, server) {
  if (!object(local)) return object(server) ? server : null;
  if (!object(server)) return local;
  const next = merge3(object(base) ? base : undefined, local, server);
  next.done = mergeDone(base?.done, local.done, server.done);
  next.weekPlan = mergeWeeks(base?.weekPlan, local.weekPlan, server.weekPlan);
  const reviews = [local.lastReview, server.lastReview].filter(Boolean).sort();
  next.lastReview = reviews.at(-1) ?? null;
  const starts = [local.studyStarted, server.studyStarted].filter(Boolean).sort();
  next.studyStarted = starts[0] ?? null;
  return next;
}

export const mergeProfile = (base, local, server) => merge3(base ?? undefined, local ?? undefined, server ?? undefined) ?? null;

// Что делать с копией. owner — чей план лежит в этом браузере, user — кто
// вошёл. Ответы:
//   none    — всё совпадает;
//   push    — отправить своё;
//   adopt   — взять копию;
//   merge   — записать слияние и отправить его;
//   deleted — копию удалили на другом устройстве;
//   ask     — решает человек: 'other' — здесь план другого аккаунта,
//             'both' — план есть и здесь, и в аккаунте, а общей истории нет.
export function decideSync({ local, server, base = null, owner = null, user }) {
  const empty = isEmptyLocal(local);
  if (owner && owner !== user) {
    if (!empty) return { action: 'ask', reason: 'other' };
    base = null;
  }
  if (!server) return { action: base ? 'deleted' : empty ? 'none' : 'push' };
  if (sameData(local, server)) return { action: 'none' };
  if (!base) return empty ? { action: 'adopt' } : { action: 'ask', reason: 'both' };
  // Пропавшее или испорченное в браузере — не «удалено», а «не трогали».
  const mine = { profile: local.profile ?? base.profile, route: local.route ?? base.route };
  if (server.rev === base.rev) return sameData(mine, local) ? { action: 'push' } : sameData(mine, server) ? { action: 'adopt' } : { action: 'merge', ...mine };
  const profile = mergeProfile(base.profile, mine.profile, server.profile);
  const route = mergeRoute(base.route, mine.route, server.route);
  return sameData({ profile, route }, server) ? { action: 'adopt' } : { action: 'merge', profile, route };
}
