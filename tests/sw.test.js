import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');

function load({ cached = null, match = async () => cached, fetchImpl, clients = {} }) {
  const handlers = {};
  const stored = new Map();
  const requests = [];
  const cache = { match, put: async (req, res) => { stored.set(req.url, res); } };
  const context = {
    self: {
      location: { origin: 'https://site.test' },
      addEventListener: (type, fn) => { handlers[type] = fn; },
      skipWaiting: () => {},
      clients: { claim: async () => {}, get: async (id) => clients[id] },
    },
    caches: {
      open: async () => cache,
      delete: async (key) => { stored.set(`deleted:${key}`, true); return true; },
    },
    fetch(request, options) {
      requests.push({ url: request.url ?? request, cache: options?.cache });
      return fetchImpl(request, options);
    },
    URL,
    Response,
    setTimeout: (fn, ms) => setTimeout(fn, ms).unref(),
  };
  vm.runInNewContext(source, context);
  return { handlers, stored, requests };
}

const response = (body, ok = true) => ({ ok, body, clone() { return { ...this }; } });
const request = (url, { method = 'GET', mode = 'cors' } = {}) => ({ url: new URL(url, 'https://site.test').href, method, mode });
const page = (url) => request(url, { mode: 'navigate' });
async function ask(handlers, req, clientId = '') {
  let answer;
  const work = [];
  handlers.fetch({ request: req, clientId, respondWith: (p) => { answer = p; }, waitUntil: (p) => work.push(p) });
  const result = await answer;
  await Promise.all(work);
  return result;
}
const offline = async () => { throw new Error('offline'); };

test('данные: живая сеть отвечает, публичная копия уходит в кэш', async () => {
  const { handlers, stored } = load({ cached: response('старое'), fetchImpl: async () => response('свежее') });
  assert.equal((await ask(handlers, request('/data/details.json'))).body, 'свежее');
  assert.equal(stored.get('https://site.test/data/details.json').body, 'свежее');
});

test('открытая вкладка без сети может читать прежние публичные данные', async () => {
  const { handlers } = load({ cached: response('старое'), fetchImpl: offline });
  assert.equal((await ask(handlers, request('/data/route.json'))).body, 'старое');
});

test('неполный кэш не отдаёт HTML приложения даже для /?login=ok', async () => {
  const { handlers, stored, requests } = load({
    match: async () => { throw new Error('кэш оболочки не читается'); },
    fetchImpl: offline,
  });
  for (const path of ['/', '/?login=ok', '/index.html', '/index.html?login=ok']) {
    const result = await ask(handlers, page(path));
    const html = await result.text();
    assert.match(html, /Нет проверенной офлайн-копии/);
    assert.match(html, /href="\/">Попробовать снова/);
    assert.doesNotMatch(html, /<script|login=ok|src=/);
    assert.equal(result.headers.get('cache-control'), 'no-store');
  }
  assert.equal(stored.size, 0);
  assert.ok(requests.every(item => item.cache === 'no-store'));
});

test('приложение онлайн отдаёт свежую оболочку; запрос входа не кешируется', async () => {
  const { handlers, stored, requests } = load({ cached: response('старое'), fetchImpl: async () => response('свежее') });
  for (const url of ['/', '/?login=ok']) assert.equal((await ask(handlers, page(url))).body, 'свежее');
  assert.deepEqual(requests.map(r => r.cache), ['no-store', 'no-store']);
  assert.equal(stored.size, 0);
});

test('даже при разрыве сети модули приложения не берутся из старого кэша', async () => {
  const { handlers } = load({ cached: response('старый файл'), fetchImpl: offline, clients: { app: { url: 'https://site.test/?login=ok' } } });
  for (const url of ['/js/main.js', '/js/theme.js', '/css/style.css']) {
    await assert.rejects(ask(handlers, request(url), 'app'), /offline/);
  }
  await assert.rejects(ask(handlers, request('/js/theme.js')), /offline/);
});

test('модули и стили сверяются с сервером, но не качаются заново, если не изменились', async () => {
  // no-store заставлял при каждом заходе качать весь код; no-cache спрашивает
  // сервер всегда и получает 304, а без сети отдаёт ошибку, не старый файл.
  const { handlers, requests } = load({ fetchImpl: async () => response('свежее'), clients: { app: { url: 'https://site.test/' } } });
  for (const url of ['/js/main.js', '/js/today/home-view.js', '/css/style.css']) await ask(handlers, request(url), 'app');
  assert.deepEqual(requests.map(r => r.cache), ['no-cache', 'no-cache', 'no-cache']);
});

test('справочные страницы и их стили можно открыть из своей сохранённой копии', async () => {
  const { handlers } = load({ cached: response('справка'), fetchImpl: offline, clients: { ref: { url: 'https://site.test/glossary.html' } } });
  assert.equal((await ask(handlers, page('/glossary.html'))).body, 'справка');
  assert.equal((await ask(handlers, request('/css/style.css'), 'ref')).body, 'справка');
  assert.equal((await ask(handlers, request('/js/glossary-page.js'), 'ref')).body, 'справка');
});

test('сервер ответил ошибкой: данные можно взять из кэша, оболочку нельзя', async () => {
  const bad = async () => response('502', false);
  const { handlers } = load({ cached: response('старое'), fetchImpl: bad });
  assert.equal((await ask(handlers, request('/data/index.json'))).body, 'старое');
  assert.equal((await ask(handlers, page('/'))).body, '502');
  assert.equal((await ask(load({ fetchImpl: bad }).handlers, request('/data/index.json'))).body, '502');
});

test('перенаправление сервера проходит, даже когда копия есть', async () => {
  const moved = async () => ({ ...response('', false), type: 'opaqueredirect' });
  const { handlers } = load({ cached: response('старое'), fetchImpl: moved });
  assert.equal((await ask(handlers, page('/'))).type, 'opaqueredirect');
  assert.equal((await ask(handlers, page('/opportunities.html'))).type, 'opaqueredirect');
});

test('чужие адреса, приватные запросы и не-GET воркер не кеширует', async () => {
  const { handlers, stored, requests } = load({ cached: response('чужое'), fetchImpl: async () => response('x') });
  for (const path of ['https://other.test/data/index.json', '/api', '/api/account?do=status', '/api/account?do=data', '/api/auth', '/data/index.json?profile=test']) {
    assert.equal(await ask(handlers, request(path)), undefined, path);
  }
  assert.equal(await ask(handlers, request('/data/index.json', { method: 'POST' })), undefined);
  assert.equal(await ask(handlers, page('/opportunities.html?session=test')), undefined);
  assert.equal(stored.size, 0);
  assert.equal(requests.length, 0);
});

test('медленный кэш не задерживает сеть', async () => {
  const { handlers } = load({ match: () => new Promise(() => {}), fetchImpl: async () => response('свежее') });
  assert.equal((await ask(handlers, request('/data/index.json'))).body, 'свежее');
});

test('при активации удаляются только старые кэши Nerio', async () => {
  const { handlers, stored } = load({ fetchImpl: async () => response('x') });
  let done;
  handlers.activate({ waitUntil: (p) => { done = p; } });
  await done;
  assert.deepEqual([...stored.keys()].sort(), ['deleted:kuda-podat-v1', 'deleted:nerio-v2']);
});

test('холодная Неделя использует отдельный полный выпуск, но URL входа его не получает', async () => {
  const { handlers, requests } = load({
    match: async key => ({ body: `локальный выпуск ${key.url ?? key}` }),
    fetchImpl: offline,
  });
  assert.match((await ask(handlers, page('/'))).body, /локальный выпуск .*offline-week\.html/);
  assert.match((await ask(handlers, request('/js/today/offline-week-view.js?offline=1'))).body, /offline=1/);
  assert.match(await (await ask(handlers, page('/?login=ok'))).text(), /Нет проверенной офлайн-копии/);
  assert.equal(requests.length, 2);
});

test('если утрачен хотя бы один файл офлайн-выпуска, отображается независимая заглушка', async () => {
  const { handlers } = load({
    match: async key => String(key).endsWith('offline-week.html') ? response('неполный выпуск') : null,
    fetchImpl: offline,
  });
  assert.match(await (await ask(handlers, page('/'))).text(), /Нет проверенной офлайн-копии/);
});
