import { test } from 'node:test';
import { Readable } from 'node:stream';
import assert from 'node:assert/strict';
import {
  accountConfig, signSession, verifySession, parseCookies, cookie, googleAuthUrl, userFromIdToken, validateDoc,
  validateWrite, blobStoreId, userPath, ownerId, blobRead, blobWrite, blobDelete, saveDoc, sameSiteWrite, SESSION_COOKIE,
} from '../api/_account-core.js';
import accountHandler from '../api/account.js';
import { createAccount, SYNC_META_KEY } from '../js/account/account.js';
import { ROUTE_STATE_KEY } from '../js/route/route-state.js';
import { STORAGE_KEY } from '../js/profile/profile.js';

const SECRET = 'x'.repeat(40);
const TOKEN = 'vercel_blob_rw_AbCdStore_secretpart';
const ENV = { GOOGLE_CLIENT_ID: 'cid.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 's', SESSION_SECRET: SECRET, BLOB_READ_WRITE_TOKEN: TOKEN };
const NOW = Date.parse('2026-11-29T12:00:00Z');
const jwt = claims => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.sig`;

test('вход выключен, пока нет всех настроек; короткий секрет не годится', () => {
  assert.equal(accountConfig(ENV).enabled, true);
  for (const key of Object.keys(ENV)) assert.equal(accountConfig({ ...ENV, [key]: '' }).enabled, false, key);
  assert.equal(accountConfig({ ...ENV, SESSION_SECRET: 'short' }).enabled, false);
  assert.equal(accountConfig(ENV).baseUrl, 'https://nerio.study');
});

test('сессия: подпись проверяется, подделка и истёкший срок отклоняются', () => {
  const token = signSession({ sub: '123', email: 'a@b.c', name: 'A' }, SECRET, NOW);
  assert.deepEqual(verifySession(token, SECRET, NOW + 1000), { sub: '123', email: 'a@b.c', name: 'A' });
  assert.equal(verifySession(token, 'y'.repeat(40), NOW), null);
  const [payload, signature] = token.split('.');
  const forged = Buffer.from(JSON.stringify({ sub: '999', exp: NOW / 1000 + 1e6 })).toString('base64url');
  assert.equal(verifySession(`${forged}.${signature}`, SECRET, NOW), null);
  assert.equal(verifySession(`${payload}.${signature}.x`, SECRET, NOW), null);
  assert.equal(verifySession(token, SECRET, NOW + 181 * 86400_000), null);
  assert.equal(verifySession(undefined, SECRET, NOW), null);
});

test('cookie: HttpOnly, Secure, SameSite=Lax; разбор заголовка', () => {
  assert.equal(cookie('a', 'b c', { maxAge: 60 }), 'a=b%20c; Path=/; Max-Age=60; HttpOnly; Secure; SameSite=Lax');
  assert.deepEqual(parseCookies('x=1; nerio_session=ab.cd; bad; y=%E0'), { x: '1', nerio_session: 'ab.cd' });
});

test('адрес Google: код, свой адрес возврата, state', () => {
  const url = new URL(googleAuthUrl(accountConfig(ENV), 'st8'));
  assert.equal(url.origin + url.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(url.searchParams.get('redirect_uri'), 'https://nerio.study/api/auth');
  assert.equal(url.searchParams.get('response_type'), 'code');
  assert.equal(url.searchParams.get('state'), 'st8');
  assert.equal(url.searchParams.get('scope'), 'openid email profile');
});

test('id_token: чужой адресат, чужой издатель и истёкший срок не проходят', () => {
  const good = { aud: ENV.GOOGLE_CLIENT_ID, iss: 'https://accounts.google.com', exp: NOW / 1000 + 600, sub: '42', email: 'e@x.y', email_verified: true, name: 'N' };
  assert.deepEqual(userFromIdToken(jwt(good), ENV.GOOGLE_CLIENT_ID, NOW), { sub: '42', email: 'e@x.y', name: 'N' });
  assert.equal(userFromIdToken(jwt({ ...good, aud: 'other' }), ENV.GOOGLE_CLIENT_ID, NOW), null);
  assert.equal(userFromIdToken(jwt({ ...good, iss: 'https://evil' }), ENV.GOOGLE_CLIENT_ID, NOW), null);
  assert.equal(userFromIdToken(jwt({ ...good, exp: NOW / 1000 - 1 }), ENV.GOOGLE_CLIENT_ID, NOW), null);
  assert.equal(userFromIdToken(jwt({ ...good, email_verified: false }), ENV.GOOGLE_CLIENT_ID, NOW).email, null);
  assert.equal(userFromIdToken('nope', ENV.GOOGLE_CLIENT_ID, NOW), null);
});

test('копия: только своя форма и не больше предела', () => {
  const doc = { v: 1, rev: 'r1', updatedAt: '2026-11-29T12:00:00.000Z', profile: { citizenship: 'TJ' }, route: { version: 2 } };
  assert.deepEqual(validateDoc(JSON.stringify({ ...doc, extra: 1 })), doc);
  assert.equal(validateDoc(JSON.stringify({ ...doc, v: 2 })), null);
  assert.equal(validateDoc(JSON.stringify({ ...doc, route: [] })), null);
  assert.equal(validateDoc(JSON.stringify({ ...doc, profile: { big: 'x'.repeat(600_001) } })), null);
  assert.equal(validateDoc('{'), null);
  assert.equal(validateDoc(JSON.stringify({ ...doc, rev: '' })), null);
  const body = { v: 1, owner: 'o', base: null, profile: null, route: { version: 2 } };
  assert.deepEqual(validateWrite(JSON.stringify(body)), { owner: 'o', base: null, profile: null, route: { version: 2 } });
  for (const bad of [{ base: undefined }, { base: '' }, { owner: 1 }, { v: 2 }, { route: [] }]) assert.equal(validateWrite(JSON.stringify({ ...body, ...bad })), null, JSON.stringify(bad));
});

test('хранилище: id из токена, имя файла не содержит id Google', async () => {
  assert.equal(blobStoreId(TOKEN), 'AbCdStore');
  assert.equal(blobStoreId('garbage'), '');
  const path = userPath('1234567890', SECRET);
  assert.match(path, /^users\/[0-9a-f]{40}\.json$/);
  assert.ok(!path.includes('1234567890'));
  assert.notEqual(userPath('1234567890', 'z'.repeat(40)), path);
  const calls = [];
  const fetcher = async (url, init = {}) => { calls.push({ url, init }); return url.includes('missing') ? { status: 404, ok: false } : { status: 200, ok: true, headers: new Headers({ etag: 'W/"e1"' }), text: async () => url.includes('broken') ? '{' : JSON.stringify({ v: 1, rev: 'r1', updatedAt: '2026-11-29T00:00:00Z', profile: null, route: null }) }; };
  assert.deepEqual(await blobRead(fetcher, TOKEN, 'users/missing.json'), { doc: null, etag: null });
  const found = await blobRead(fetcher, TOKEN, path);
  assert.equal(found.doc.rev, 'r1');
  assert.equal(found.etag, '"e1"');
  assert.notEqual(ownerId('1234567890', SECRET), path.slice(6, 30));
  assert.equal(calls[1].url, `https://AbCdStore.private.blob.vercel-storage.com/${path}?cache=0`);
  await blobWrite(fetcher, TOKEN, path, { v: 1 }, { etag: '"e1"' });
  assert.equal(calls[2].init.method, 'PUT');
  assert.equal(calls[2].init.headers['x-vercel-blob-access'], 'private');
  assert.equal(calls[2].init.headers['x-allow-overwrite'], '1');
  assert.equal(calls[2].init.headers['x-if-match'], '"e1"');
  assert.equal(calls[2].init.headers['x-add-random-suffix'], '0');
  await assert.rejects(blobRead(fetcher, TOKEN, 'users/broken.json'), 'битый файл — не «копии нет»');
  calls.splice(3, 1);
  await blobDelete(fetcher, TOKEN, path);
  assert.deepEqual(JSON.parse(calls[3].init.body), { urls: [`https://AbCdStore.private.blob.vercel-storage.com/${path}`] });
});

test('изменения принимаются только со своего сайта и со своим заголовком', () => {
  const config = accountConfig(ENV);
  assert.equal(sameSiteWrite({ origin: 'https://nerio.study', 'x-nerio': '1' }, config), true);
  assert.equal(sameSiteWrite({ origin: 'https://nerio-app.vercel.app', host: 'nerio-app.vercel.app', 'x-nerio': '1' }, config), true);
  assert.equal(sameSiteWrite({ origin: 'https://nerio-app.vercel.app', host: 'nerio.study', 'x-nerio': '1' }, config), false);
  assert.equal(sameSiteWrite({ origin: 'https://nerio-app.vercel.app', host: 'nerio-app.vercel.app' }, config), false);
  assert.equal(sameSiteWrite({ origin: 'https://nerio-app.vercel.app.evil.example', 'x-nerio': '1' }, config), false);
  assert.equal(sameSiteWrite({ origin: 'https://kuda-podat.vercel.app', 'x-nerio': '1' }, config), false);
  assert.equal(sameSiteWrite({ origin: 'https://evil.example', 'x-nerio': '1' }, config), false);
  assert.equal(sameSiteWrite({ origin: 'https://nerio.study' }, config), false);
  assert.equal(sameSiteWrite({ 'x-nerio': '1' }, config), false);
});

// ——— сервер целиком: настоящий обработчик и поддельное хранилище ———

const savedRoute = over => JSON.stringify({ version: 2, goals: [], hoursPerWeek: 4, scores: {}, examDates: {}, examFormats: {}, retakeBuffers: {}, done: {}, weekPlan: {}, carryTasks: [], studyStarted: null, lastReview: null, statuses: {}, ...over });
const goalsIn = storage => JSON.parse(storage.getItem(ROUTE_STATE_KEY)).goals;

function memory(initial = {}) {
  const data = { ...initial };
  return { data, getItem: key => (Object.hasOwn(data, key) ? data[key] : null), setItem: (key, value) => { data[key] = String(value); }, removeItem: key => { delete data[key]; } };
}

// Хранилище с etag и условной записью, как у Vercel Blob.
function blobStore() {
  const files = new Map();
  let etag = 0;
  const store = { files, beforeWrite: null, fetch: async (url, init = {}) => {
    const reply = (status, body = '', headers = {}) => ({ ok: status < 300, status, headers: new Headers(headers), text: async () => body, json: async () => JSON.parse(body) });
    const address = new URL(url);
    if (address.hostname.endsWith('.private.blob.vercel-storage.com')) {
      const file = files.get(address.pathname.slice(1));
      return file ? reply(200, file.body, { etag: file.etag }) : reply(404);
    }
    if (address.pathname.endsWith('/delete')) { for (const item of JSON.parse(init.body).urls) files.delete(new URL(item).pathname.slice(1)); return reply(200); }
    const path = address.searchParams.get('pathname');
    if (store.beforeWrite) { const hook = store.beforeWrite; store.beforeWrite = null; await hook(); }
    const old = files.get(path);
    if (init.headers['x-allow-overwrite'] === '0' && old) return reply(400);
    if (init.headers['x-if-match'] && init.headers['x-if-match'] !== old?.etag) return reply(412);
    files.set(path, { body: init.body, etag: `"${etag += 1}"` });
    return reply(200);
  } };
  return store;
}

function world(t) {
  const store = blobStore();
  const saved = { ...process.env };
  Object.assign(process.env, ENV);
  t.mock.method(globalThis, 'fetch', store.fetch);
  t.after(() => { for (const key of Object.keys(ENV)) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; } });
  const request = async (jar, url, init = {}) => {
    const req = Readable.from(init.body ? [Buffer.from(init.body)] : []);
    Object.assign(req, { url, method: init.method ?? 'GET', headers: { origin: 'https://nerio.study', cookie: jar.session ? `${SESSION_COOKIE}=${jar.session}` : '', ...(init.headers ?? {}) } });
    let body = '';
    const res = { statusCode: 200, setHeader(name, value) { if (name === 'Set-Cookie' && String(value).includes('Max-Age=0')) jar.session = null; }, end(text) { body = text; } };
    await accountHandler(req, res);
    return { ok: res.statusCode < 300, status: res.statusCode, json: async () => JSON.parse(body) };
  };
  const login = sub => signSession({ sub, email: `${sub}@x.y` }, SECRET);
  const doc = sub => { const file = store.files.get(userPath(sub, SECRET)); return file ? JSON.parse(file.body) : null; };
  // Браузер: общие cookie и localStorage, tab() открывает в нём вкладку.
  const browser = (sub = null, storage = memory()) => {
    const jar = { session: sub ? login(sub) : null };
    const puts = [];
    const net = { down: false };
    const tab = (options = {}) => {
      const shown = [];
      const account = createAccount({ storage, apply: data => { shown.push(data); }, ...options, fetcher: async (url, init = {}) => {
        if (net.down) throw new Error('offline');
        if (init.method === 'PUT') puts.push(JSON.parse(init.body));
        return request(jar, url, init);
      } });
      return { account, shown, save: over => account.storage.setItem(ROUTE_STATE_KEY, savedRoute(over)) };
    };
    return { jar, storage, puts, net, tab, meta: () => JSON.parse(storage.getItem(SYNC_META_KEY) ?? '{}'), enter(who) { jar.session = login(who); } };
  };
  return { store, request, browser, doc, login };
}

test('сервер: запись по устаревшей версии — 409 с текущей копией, чужая вкладка — 412', async (t) => {
  const { request, login, doc } = world(t);
  const jar = { session: login('a') };
  const put = (body, headers = { 'x-nerio': '1' }) => request(jar, '/api/account?do=data', { method: 'PUT', headers, body: JSON.stringify({ v: 1, owner: ownerId('a', SECRET), profile: null, route: { version: 2 }, ...body }) });
  const first = await (await put({ base: null })).json();
  assert.equal((await put({ base: null })).status, 409);
  assert.equal((await put({ base: first.rev, route: { version: 2, goals: ['x'] } })).status, 200);
  const stale = await put({ base: first.rev, route: { version: 2, goals: ['old'] } });
  assert.equal(stale.status, 409);
  assert.deepEqual((await stale.json()).doc.route.goals, ['x']);
  assert.deepEqual(doc('a').route.goals, ['x']);
  assert.equal((await put({ base: doc('a').rev, owner: ownerId('b', SECRET) })).status, 412);
  assert.equal((await put({ base: doc('a').rev }, {})).status, 403);
  jar.session = null;
  assert.equal((await put({ base: doc('a').rev })).status, 401);
});

test('сервер: две записи в один миг — побеждает одна, вторая получает конфликт', async (t) => {
  const { store, doc } = world(t);
  const path = userPath('a', SECRET);
  const save = (base, goals) => saveDoc(store.fetch, TOKEN, path, { base, profile: null, route: { goals } });
  for (const base of [null, 'next']) {
    let inner;
    store.beforeWrite = async () => { inner = await save(base && doc('a').rev, ['inner']); };
    const outer = await save(base && doc('a').rev, ['outer']);
    assert.equal(inner.conflict, false);
    assert.equal(outer.conflict, true);
    assert.deepEqual(outer.doc.route.goals, ['inner']);
    assert.deepEqual(doc('a').route.goals, ['inner']);
  }
});

test('сервер: принятая копия у самого предела потом читается', async (t) => {
  const { request, login, doc } = world(t);
  const jar = { session: login('a') };
  const put = size => {
    const body = fill => JSON.stringify({ v: 1, owner: ownerId('a', SECRET), base: null, profile: null, route: { fill } });
    return request(jar, '/api/account?do=data', { method: 'PUT', headers: { 'x-nerio': '1' }, body: body('x'.repeat(size - body('').length)) });
  };
  for (const size of [600_000, 599_990, 599_800]) {
    const answer = await put(size);
    if (answer.status === 200) assert.ok(validateDoc(JSON.stringify(doc('a'))), String(size));
    else assert.equal(answer.status, 400);
    const read = await request(jar, '/api/account?do=data');
    assert.equal(read.status, 200, `после записи ${size}`);
  }
});

test('слишком большой план: браузер называет причину', async (t) => {
  const { browser } = world(t);
  const one = browser('a').tab();
  await one.account.start();
  one.save({ goals: ['kaist'], done: Object.fromEntries(Array.from({ length: 4000 }, (_, at) => [`${at}:${'x'.repeat(170)}`, null])) });
  await one.account.sync();
  assert.equal(one.account.state().error, 'size');
});

// ——— устройства ———

test('без входа на сервер уходит только вопрос, кто вошёл', async (t) => {
  const { browser, store } = world(t);
  const home = browser();
  const tab = home.tab();
  await tab.account.start();
  tab.save({ goals: ['kaist'] });
  await tab.account.sync();
  assert.equal(store.files.size, 0);
  assert.equal(home.storage.getItem(SYNC_META_KEY), null);
});

test('новое устройство получает план; повторное открытие ничего не отправляет и не перерисовывает', async (t) => {
  const { browser, doc } = world(t);
  const phone = browser('a');
  const first = phone.tab();
  await first.account.start();
  first.save({ goals: ['kaist'], done: { s: null } });
  await first.account.sync();
  assert.deepEqual(doc('a').route.goals, ['kaist']);
  const laptop = browser('a');
  const tab = laptop.tab();
  await tab.account.start();
  assert.deepEqual(goalsIn(laptop.storage), ['kaist']);
  assert.equal(tab.shown[0].reset, 'first');
  for (const device of [phone, laptop]) {
    device.puts.length = 0;
    const again = device.tab();
    await again.account.start();
    again.account.storage.setItem(ROUTE_STATE_KEY, savedRoute({ goals: ['kaist'], done: { s: null }, weekPlan: { '2026-W49': [] } }));
    again.account.storage.setItem(ROUTE_STATE_KEY, savedRoute({ goals: ['kaist'], done: { s: null } }));
    await again.account.sync();
    assert.equal(device.puts.length, 0);
    assert.equal(again.shown.length, 0);
  }
});

test('старая вкладка не затирает новое: отправка сливается с копией и обновляет экран', async (t) => {
  const { browser, doc } = world(t);
  const phone = browser('a'), laptop = browser('a');
  const p = phone.tab(), l = laptop.tab();
  await p.account.start();
  p.save({ goals: ['kaist'], done: { old: null } });
  await p.account.sync();
  await l.account.start();
  // На ноутбуке добавили цель и сняли галочку; телефон об этом не знает.
  l.save({ goals: ['kaist', 'aalto'], done: {} });
  await l.account.sync();
  p.save({ goals: ['kaist'], done: { old: null, fresh: '2026-11-30' } });
  await p.account.sync();
  assert.deepEqual(doc('a').route.goals, ['kaist', 'aalto']);
  assert.deepEqual(doc('a').route.done, { fresh: '2026-11-30' });
  assert.deepEqual(goalsIn(phone.storage), ['kaist', 'aalto']);
  assert.equal(p.shown.length, 1);
  assert.equal(p.shown[0].reset, false);
  await l.account.start();
  assert.deepEqual(JSON.parse(laptop.storage.getItem(ROUTE_STATE_KEY)).done, { fresh: '2026-11-30' });
});

test('человек печатает: экран и хранилище не трогаем, потом сливаем', async (t) => {
  const { browser, doc } = world(t);
  const phone = browser('a'), laptop = browser('a');
  let typing = true;
  const p = phone.tab({ busy: () => typing }), l = laptop.tab();
  await p.account.start();
  p.save({ goals: ['kaist'] });
  await p.account.sync();
  await l.account.start();
  l.save({ goals: ['kaist', 'aalto'] });
  await l.account.sync();
  await p.account.start();
  assert.deepEqual(goalsIn(phone.storage), ['kaist']);
  p.save({ goals: ['kaist', 'elte'] });
  await p.account.sync();
  assert.equal(p.shown.length, 0);
  assert.deepEqual(doc('a').route.goals, ['kaist', 'aalto'], 'чужое не затёрто');
  typing = false;
  await p.account.start();
  assert.deepEqual(new Set(doc('a').route.goals), new Set(['kaist', 'aalto', 'elte']));
  await p.account.logout();
});

test('нет сети: правка остаётся в браузере и уходит потом', async (t) => {
  const { browser, doc } = world(t);
  const phone = browser('a');
  const tab = phone.tab();
  await tab.account.start();
  phone.net.down = true;
  tab.save({ goals: ['kaist'] });
  await tab.account.sync();
  assert.equal(tab.account.state().error, 'net');
  assert.equal(doc('a'), null);
  phone.net.down = false;
  await tab.account.start();
  assert.equal(tab.account.state().error, null);
  assert.deepEqual(doc('a').route.goals, ['kaist']);
});

test('общий компьютер: план первого не уходит второму, пока второй не решит', async (t) => {
  const { browser, doc } = world(t);
  const school = browser('first');
  const one = school.tab();
  await one.account.start();
  one.save({ goals: ['kaist'] });
  await one.account.sync();
  await one.account.logout();
  school.enter('second');
  const two = school.tab({ fresh: true });
  await two.account.start();
  assert.deepEqual(two.account.state().ask, { reason: 'other', hasServer: false });
  two.save({ goals: ['kaist', 'aalto'] });
  await two.account.sync();
  assert.equal(doc('second'), null);
  await two.account.resolve('merge');
  assert.equal(doc('second'), null, 'чужой план не объединяется');
  await two.account.resolve('account');
  assert.equal(school.storage.getItem(ROUTE_STATE_KEY), null);
  assert.equal(two.shown[0].reset, 'account');
  assert.equal(doc('second'), null);
  assert.deepEqual(doc('first').route.goals, ['kaist']);
});

test('план есть и здесь, и в аккаунте: спросить; три ответа работают', async (t) => {
  for (const [choice, expected] of [['account', ['kaist']], ['browser', ['aalto']], ['merge', ['aalto', 'kaist']]]) {
    await t.test(choice, async (inner) => {
      const { browser, doc } = world(inner);
      const phone = browser('a').tab();
      await phone.account.start();
      phone.save({ goals: ['kaist'] });
      await phone.account.sync();
      const laptop = browser('a', memory({ [ROUTE_STATE_KEY]: savedRoute({ goals: ['aalto'] }) }));
      const tab = laptop.tab();
      await tab.account.start();
      assert.equal(tab.account.state().ask.reason, 'both');
      assert.deepEqual(doc('a').route.goals, ['kaist']);
      await tab.account.resolve(choice);
      assert.equal(tab.account.state().ask, null);
      assert.deepEqual(doc('a').route.goals, expected);
      assert.deepEqual(goalsIn(laptop.storage), expected);
    });
  }
});

test('пока человек выбирал, копия изменилась: её не затираем, а спрашиваем снова', async (t) => {
  const { browser, doc } = world(t);
  const phone = browser('a').tab();
  await phone.account.start();
  phone.save({ goals: ['kaist'] });
  await phone.account.sync();
  const tab = browser('a', memory({ [ROUTE_STATE_KEY]: savedRoute({ goals: ['aalto'] }) })).tab();
  await tab.account.start();
  phone.save({ goals: ['kaist', 'elte'] });
  await phone.account.sync();
  await tab.account.resolve('browser');
  assert.equal(tab.account.state().notice, 'again');
  assert.deepEqual(doc('a').route.goals, ['kaist', 'elte']);
});

test('удалённая копия не возвращается с другого устройства', async (t) => {
  const { browser, doc } = world(t);
  const phone = browser('a'), laptop = browser('a');
  const p = phone.tab(), l = laptop.tab();
  await p.account.start();
  p.save({ goals: ['kaist'] });
  await p.account.sync();
  await l.account.start();
  assert.equal(await l.account.removeCopy(), true);
  assert.equal(doc('a'), null);
  p.save({ goals: ['kaist', 'aalto'] });
  await p.account.sync();
  assert.equal(doc('a'), null);
  assert.equal(p.account.state().user, null);
  assert.equal(p.account.state().notice, 'deleted');
  assert.deepEqual(goalsIn(phone.storage), ['kaist', 'aalto'], 'план в браузере на месте');
  assert.equal(phone.jar.session, null);
});

test('выход в одной вкладке останавливает другую; смена аккаунта не отдаёт план чужому', async (t) => {
  const { browser, doc } = world(t);
  const home = browser('a');
  const one = home.tab(), two = home.tab();
  await one.account.start();
  one.save({ goals: ['kaist'] });
  await one.account.sync();
  await two.account.start();
  await one.account.logout();
  two.save({ goals: ['hacked'] });
  await two.account.sync();
  assert.deepEqual(doc('a').route.goals, ['kaist']);
  assert.equal(two.account.state().user, null);
  // Cookie сменилась, а вкладка об этом ещё не знает.
  const other = browser('a');
  const tab = other.tab();
  await tab.account.start();
  other.enter('b');
  tab.save({ goals: ['kaist', 'secret'] });
  await tab.account.sync();
  assert.equal(doc('b'), null);
  assert.equal(tab.account.state().user, null);
});

test('соседняя вкладка записала план: экран обновляется до следующей отправки', async (t) => {
  const { browser } = world(t);
  const home = browser('a');
  const one = home.tab(), two = home.tab();
  await one.account.start();
  await two.account.start();
  one.save({ goals: ['kaist'] });
  await one.account.sync();
  await two.account.changed(ROUTE_STATE_KEY);
  assert.deepEqual(two.shown[0].route.goals, ['kaist']);
});

test('выход без сети: следующее открытие не входит само и договаривает выход', async (t) => {
  const { browser } = world(t);
  const home = browser('a');
  const one = home.tab();
  await one.account.start();
  home.net.down = true;
  await one.account.logout();
  home.net.down = false;
  assert.equal(home.meta().out, true);
  const two = home.tab();
  await two.account.start();
  assert.equal(two.account.state().user, null);
  assert.equal(home.jar.session, null);
  assert.equal(home.meta().out, undefined);
});

test('«Очистить»: браузер забывает владельца, копия в аккаунте остаётся', async (t) => {
  const { browser, doc } = world(t);
  const home = browser('a');
  const tab = home.tab();
  await tab.account.start();
  tab.save({ goals: ['kaist'] });
  await tab.account.sync();
  const done = tab.account.logout({ forget: true });
  tab.save({ goals: [] });
  await done;
  await tab.account.sync();
  assert.equal(home.storage.getItem(SYNC_META_KEY), null);
  assert.deepEqual(doc('a').route.goals, ['kaist']);
});

test('места в хранилище нет: прежний план не теряется', async (t) => {
  const { browser, doc } = world(t);
  const phone = browser('a').tab();
  await phone.account.start();
  phone.save({ goals: ['kaist'] });
  phone.account.storage.setItem(STORAGE_KEY, JSON.stringify({ citizenship: 'TJ' }));
  await phone.account.sync();
  const full = memory();
  full.setItem = () => { throw new Error('quota'); };
  const tab = browser('a', full).tab();
  await tab.account.start();
  assert.equal(tab.account.state().error, 'storage');
  assert.deepEqual(doc('a').route.goals, ['kaist']);
  assert.deepEqual(full.data, {});
});

test('сохранение само уходит через полторы секунды', async (t) => {
  const { browser, doc } = world(t);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const tab = browser('a').tab();
  await tab.account.start();
  tab.save({ goals: ['kaist'] });
  t.mock.timers.tick(1600);
  for (let turn = 0; turn < 20 && !doc('a'); turn += 1) await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(doc('a').route.goals, ['kaist']);
});

test('вышли без сети в одной вкладке: соседняя больше ничего не отправляет', async (t) => {
  const { browser } = world(t);
  const home = browser('a');
  const one = home.tab(), two = home.tab();
  await one.account.start();
  one.save({ goals: ['kaist'] });
  await one.account.sync();
  await two.account.start();
  home.net.down = true;
  await one.account.logout();
  home.net.down = false;
  home.puts.length = 0;
  two.save({ goals: ['kaist', 'aalto'] });
  await two.account.sync();
  assert.equal(home.puts.length, 0);
  assert.equal(two.account.state().user, null);
});
