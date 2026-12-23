// Аккаунт в браузере: кто вошёл, загрузка копии и отправка изменений. Без
// входа ничего не отправляется: всё по-прежнему живёт только в этом браузере.
//
// В localStorage рядом с планом лежит запись nerio-sync:
//   owner — чей план в этом браузере (код, по которому человека не узнать);
//   on    — вход здесь действует;
//   base  — копия, на которой браузер и сервер совпали: {rev, at, profile, route};
//   out   — вышли без сети, сервер об этом ещё не знает.
import { decideSync, isEmptyLocal, mergeProfile, mergeRoute, sameData } from './sync-merge.js';
import { ROUTE_STATE_KEY } from '../route/route-state.js';
import { parseRoute, rescueRoute } from '../route/route-state-core.js';
import { STORAGE_KEY } from '../profile/profile.js';

export const SYNC_META_KEY = 'nerio-sync';
const SYNCED = [ROUTE_STATE_KEY, STORAGE_KEY];
const API = '/api/account';
const DELAY_MS = 1500;
const RETRY_MS = 3000;
const TURNS = 4;
// Обрыв связи: повторяем сами, всё реже.
const AGAIN_MS = [30_000, 60_000, 300_000];

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const read = (storage, key) => { try { const value = JSON.parse(storage.getItem(key) ?? 'null'); return object(value) ? value : null; } catch { return null; } };
const normalRoute = route => route ? parseRoute(JSON.stringify(route)) : null;

// apply({profile, route, reset}) — показать новые данные на экране; reset —
// план заменён целиком ('account', 'merge') или пришёл в пустой браузер ('first'). Вернёт 'reload', если страница
// перезагружается: старый экран больше ничего не запишет.
// busy() — человек печатает: подменять экран под рукой нельзя.
// fresh — страница открыта сразу после входа через Google.
export function createAccount({ storage, fetcher = (...args) => fetch(...args), apply = () => {}, busy = () => false, fresh = false, guestEnabled = false }) {
  // Отдельный вход уже получил свежий ответ о госте. Следующий start()
  // заберёт этот же ответ; профиль и сессия по-прежнему проверяются.
  let status = { enabled: guestEnabled === true, user: null };
  let ready = false;   // можно отправлять: копию видели, вопросов нет
  let stale = false;   // соседняя вкладка записала новое, экран ещё старый
  let ask = null;
  let notice = null;
  let error = null;
  let timer = null;
  let waiting = null;
  let frozen = false;
  let session = 0;     // растёт при выходе: ответы на старые запросы не применяем
  let queue = Promise.resolve();
  let again = null;
  let failures = 0;
  const listeners = new Set();

  const meta = () => read(storage, SYNC_META_KEY) ?? {};
  const setMeta = value => { try { storage.setItem(SYNC_META_KEY, JSON.stringify(value)); return true; } catch { return false; } };
  const local = () => ({ profile: read(storage, STORAGE_KEY), route: parseRoute(storage.getItem(ROUTE_STATE_KEY)) });
  const damaged = rescueRoute(storage, meta().on ? meta().base?.route : null);
  // Текст, по которому нарисован экран. Другой текст в хранилище — значит,
  // записала соседняя вкладка.
  const seen = {};
  const look = () => { for (const key of SYNCED) seen[key] = storage.getItem(key); };
  const drifted = () => SYNCED.some(key => storage.getItem(key) !== seen[key]);
  look();
  const mine = () => { const value = meta(); return Boolean(status.user && value.on && value.owner === status.user.id); };
  const state = () => ({ ...status, ready, ask: ask && { reason: ask.reason, hasServer: Boolean(ask.server) }, notice, error, lastSync: meta().base?.at ?? null });
  const notify = () => listeners.forEach(listener => { try { listener(state()); } catch { /* вид сам за себя */ } });
  const call = (action, init = {}) => fetcher(`${API}?do=${action}`, { credentials: 'same-origin', cache: 'no-store', ...init,
    headers: { ...(init.method && init.method !== 'GET' ? { 'x-nerio': '1' } : {}), ...(init.headers ?? {}) } });

  function setBase(doc) {
    const value = { owner: status.user.id, on: true, base: doc ? { rev: doc.rev, at: doc.updatedAt, profile: doc.profile, route: doc.route } : null };
    // Не хватило места на base: старая base хуже, чем никакой, — без неё
    // сайт спросит человека, а не сольёт по устаревшим данным.
    if (!setMeta(value) && !setMeta({ owner: value.owner, on: true, base: null })) throw new Error('storage');
  }

  function quit() {
    session += 1;
    clearTimeout(timer);
    clearTimeout(waiting);
    clearTimeout(again);
    status = { ...status, user: null };
    ready = false;
    ask = null;
    error = null;
  }

  // Выход на этом устройстве. Владельца помним: план остался в браузере, и
  // следующий вошедший не должен молча забрать его себе.
  function stop(note = null) {
    const value = meta();
    if (status.user && value.owner === status.user.id) setMeta({ owner: value.owner });
    quit();
    notice = note;
    notify();
  }

  // Вышли или сменили аккаунт в соседней вкладке.
  function left() { quit(); stale = true; notify(); }

  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(sync, DELAY_MS);
  }

  // Ждём, пока человек допишет. Без запросов: сверяемся один раз, в конце.
  function wait() {
    clearTimeout(waiting);
    waiting = setTimeout(() => { if (busy()) wait(); else if (status.user) start(); else caughtUp(); }, RETRY_MS);
  }

  // Всё или ничего: не записался второй ключ — первый возвращаем.
  function write({ profile, route }) {
    const before = SYNCED.map(key => storage.getItem(key));
    const put = (key, text) => { if (text === null) storage.removeItem(key); else storage.setItem(key, text); };
    try {
      put(ROUTE_STATE_KEY, route ? JSON.stringify(route) : null);
      put(STORAGE_KEY, profile ? JSON.stringify(profile) : null);
    } catch {
      SYNCED.forEach((key, at) => { try { put(key, before[at]); } catch { /* места нет и на прежнее */ } });
      throw new Error('storage');
    }
  }

  async function show(data, reset = false) {
    stale = false;
    look();
    try { if (await apply({ ...data, reset }) === 'reload') frozen = true; } catch { /* экран перерисуется при следующем переходе */ }
  }

  // Копию от более новой версии сайта не понимаем — не трогаем её.
  function clean(doc) {
    if (!doc) return null;
    const route = normalRoute(doc.route);
    if (doc.route && !route) throw new Error('route');
    return { ...doc, profile: doc.profile ?? null, route };
  }

  // Отправка с условием «на сервере всё ещё версия rev».
  async function send(data, rev) {
    const body = JSON.stringify({ v: 1, owner: status.user.id, base: rev, profile: data.profile, route: data.route });
    // keepalive доводит отправку до конца, если вкладку закрыли; у браузеров
    // для него предел 64 КБ, кириллица занимает по два байта.
    const response = await call('data', { method: 'PUT', headers: { 'content-type': 'application/json' }, body, keepalive: body.length < 30_000 });
    if (response.status === 401) return { login: true };
    if (response.status === 412) return { other: true };
    if (response.status === 409) return { conflict: true, doc: clean((await response.json()).doc) };
    if (response.status === 400) throw new Error('size');
    if (!response.ok) throw new Error('net');
    const { rev: next, updatedAt } = await response.json();
    return { doc: { rev: next, updatedAt, ...data } };
  }

  // Решить, применить, отправить; копия изменилась по дороге — ещё раз.
  async function settle(server) {
    const me = session;
    for (let turn = 0; turn < TURNS; turn += 1) {
      const { base = null, owner = null } = meta();
      const known = owner === status.user.id ? base : null;
      let data = local();
      const plan = decideSync({ local: data, server, base: known, owner, user: status.user.id });
      if (plan.action === 'ask') { ask = { reason: plan.reason, server }; ready = false; return; }
      if (plan.action === 'deleted') { stop('deleted'); await tellLogout(); return; }
      if (plan.action === 'none') { setBase(server); ready = true; return; }
      if (plan.action !== 'push') {
        // Пока человек печатает, ничего не пишем и пробуем позже.
        if (busy()) { if (!known) setBase(null); ready = true; wait(); return; }
        const next = plan.action === 'adopt' ? { profile: server.profile, route: server.route } : { profile: plan.profile, route: normalRoute(plan.route) };
        // Слияние не прошло проверку (например, записей больше предела).
        if (plan.route && !next.route) { ask = { reason: 'big', server }; ready = false; return; }
        write(next);
        setBase(server);
        // Браузер был пуст — терять на экране нечего, перезагрузка не нужна.
        await show(next, !known && (isEmptyLocal(data) ? 'first' : 'account'));
        if (me !== session) return;
        ready = true;
        data = local();
        if (plan.action === 'adopt') { if (!sameData(data, server)) schedule(); return; }
      }
      const sent = await send(data, server?.rev ?? null);
      if (me !== session) return;
      if (sent.login) { quit(); return; }
      if (sent.other) { left(); return; }
      if (sent.conflict) { server = sent.doc; continue; }
      setBase(sent.doc);
      ready = true;
      if (!sameData(local(), data)) schedule();
      return;
    }
    throw new Error('net');
  }

  // Запросы идут по одному: два прохода сразу мешали бы друг другу.
  function run(task) {
    queue = queue.then(async () => {
      const me = session;
      try {
        await task();
        if (me === session) error = null;
        failures = 0;
        clearTimeout(again);
      } catch (problem) {
        if (me === session) error = ['storage', 'route', 'size'].includes(problem?.message) ? problem.message : 'net';
        if (me === session && error === 'net' && (status.user || meta().on)) {
          clearTimeout(again);
          again = setTimeout(start, AGAIN_MS[Math.min(failures++, AGAIN_MS.length - 1)]);
          again?.unref?.();
        }
      }
      notify();
    });
    return queue;
  }

  // Экран старее хранилища — сначала обновить экран, потом отправлять.
  async function caughtUp() {
    if (drifted()) stale = true;
    if (!stale) return true;
    if (busy()) { wait(); return false; }
    await show(local());
    return true;
  }

  // Отправить сделанное здесь. Совпадает с base — не отправляем: сайт
  // пересохраняет план при каждом открытии.
  function sync() {
    return run(async () => {
      if (!status.user || ask || !ready) return;
      if (!mine()) { left(); return; }
      const { base } = meta();
      const now = local();
      if (base ? sameData(now, base) : isEmptyLocal(now)) return;
      await settle(base ? { rev: base.rev, updatedAt: base.at, profile: base.profile, route: base.route } : null);
    });
  }

  // Узнать, кто вошёл, и свериться с копией: при открытии сайта, при возврате
  // на вкладку и когда появилась сеть.
  function start() {
    return run(async () => {
      if (!status.user) {
        await caughtUp();
        const me = session;
        const response = await call('status');
        if (!response.ok) return;
        const body = await response.json();
        if (me !== session) return;
        status = { enabled: body.enabled === true, user: body.user?.id ? body.user : null };
        if (status.user && meta().out && !fresh) { quit(); await tellLogout(); return; }
        fresh = false;
        if (status.user) notice = null;
      }
      if (!status.user || ask) return;
      if (ready && !mine()) { left(); return; }
      if (!await caughtUp()) return;
      const me = session;
      const response = await call('data');
      if (me !== session) return;
      if (response.status === 401) { quit(); return; }
      if (!response.ok) throw new Error('net');
      const body = await response.json();
      if (me !== session) return;
      // Cookie уже другого человека: эта вкладка о нём не знает.
      if (body.owner !== status.user.id) { left(); return; }
      await settle(clean(body.doc));
    });
  }

  // Ответ человека: 'account' — взять из аккаунта (или начать с пустого),
  // 'browser' — оставить план браузера, 'merge' — объединить.
  function resolve(choice) {
    return run(async () => {
      if (!ask || !status.user) return;
      const me = session;
      const { server, reason } = ask;
      notice = null;
      if (choice === 'account') {
        const next = { profile: server?.profile ?? null, route: server?.route ?? null };
        write(next);
        ask = null;
        setBase(server);
        ready = true;
        await show(next, 'account');
        return;
      }
      let data = local();
      if (choice === 'merge') {
        if (reason !== 'both' || !server) return;
        const next = { profile: mergeProfile(null, data.profile, server.profile), route: normalRoute(mergeRoute(null, data.route, server.route)) };
        if (!next.route && (data.route || server.route)) { ask = { reason: 'big', server }; return; }
        data = next;
      }
      const sent = await send(data, server?.rev ?? null);
      if (me !== session) return;
      if (sent.login) { quit(); return; }
      if (sent.other) { left(); return; }
      // Пока человек думал, копия изменилась: спрашиваем заново, уже о новой.
      if (sent.conflict) { ask = { reason, server: sent.doc }; notice = 'again'; return; }
      if (choice === 'merge') write(data);
      ask = null;
      setBase(sent.doc);
      ready = true;
      if (choice === 'merge') await show(data, 'merge');
    });
  }

  // Соседняя вкладка записала своё, а эта ещё не видела: складываем обе правки.
  function combine(key, text, before) {
    try {
      const [base, mine, theirs] = [seen[key], text, before].map(value => JSON.parse(value ?? 'null'));
      const next = key === STORAGE_KEY ? mergeProfile(base, mine, theirs) : normalRoute(mergeRoute(base, mine, theirs));
      return next ? JSON.stringify(next) : text;
    } catch { return text; }
  }

  // Обёртка над localStorage: запись плана или анкеты через полторы секунды
  // уходит в аккаунт.
  const tracked = {
    getItem: key => storage.getItem(key),
    removeItem: key => storage.removeItem(key),
    setItem(key, value) {
      if (frozen && SYNCED.includes(key)) return;
      const text = String(value);
      if (!SYNCED.includes(key)) { storage.setItem(key, text); return; }
      const before = storage.getItem(key);
      const next = before === null || before === seen[key] || before === text ? text : combine(key, text, before);
      storage.setItem(key, next);
      seen[key] = text;
      if (next !== text && !stale) { stale = true; setTimeout(() => { if (stale) refreshStale(); }, 0); }
      if (before !== next && status.user && ready) schedule();
    },
  };

  // Сервер не услышал о выходе — cookie ещё жива: запоминаем и скажем при
  // следующем открытии, иначе сайт вошёл бы сам.
  async function tellLogout() {
    let done = false;
    try { done = (await call('logout', { method: 'POST' })).ok; } catch { /* нет сети */ }
    const { out, ...rest } = meta();
    if (!done) setMeta({ ...rest, out: true });
    else if (out) setMeta(rest);
  }

  // forget — стереть и память о том, чей это был план (кнопка «Очистить»).
  async function logout({ forget = false } = {}) {
    const was = Boolean(status.user);
    if (was) stop();
    if (forget) { try { storage.removeItem(SYNC_META_KEY); } catch { /* приватный режим */ } }
    if (was) await tellLogout();
  }

  async function removeCopy() {
    if (!status.user) return false;
    clearTimeout(timer);
    ready = false;
    // Ждём отправку, которая уже ушла: иначе она вернёт удалённое.
    await queue;
    const response = await call('delete', { method: 'POST' }).catch(() => null);
    if (response?.ok) { stop('removed'); return true; }
    ready = mine() && !ask;
    return false;
  }

  // Событие storage: соседняя вкладка записала план, вышла или стёрла всё.
  async function changed(key) {
    if (key !== null && key !== SYNC_META_KEY && !SYNCED.includes(key)) return;
    if (key !== SYNC_META_KEY) stale = true;
    else if (status.user && ready && !mine()) { left(); return; }
    if (key === null && status.user && ready && !mine()) { left(); return; }
    if (!stale || ask || status.user && !ready) return;
    await refreshStale();
  }

  async function refreshStale() {
    if (!status.user && !drifted()) { stale = false; return; }
    if (busy()) wait();
    else await show(local());
  }

  return { start, sync, resolve, logout, removeCopy, changed, storage: tracked, state, damaged,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); } };
}
