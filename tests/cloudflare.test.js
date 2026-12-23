import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import worker, { PAGE_HEADERS, passToVercel } from '../cloudflare/worker.js';
import { cleanHit, dayOf, isToday, statsPage } from '../cloudflare/stat-core.js';
import { AI_ORIGIN } from '../js/lib/site.js';

const ORIGIN = 'https://nerio.study';
const call = (path, init, env) => worker.fetch(new Request(`${ORIGIN}${path}`, init), env);
const pass = (path, init, send) => passToVercel(new Request(`${ORIGIN}${path}`, init), new URL(`${ORIGIN}${path}`), send);

const FILES = { '/index.html': 'home', '/faq.html': 'faq', '/countries/index.html': 'countries', '/404.html': 'missing' };
const ASSETS = { fetch: async (request) => {
  const body = FILES[new URL(request.url).pathname];
  return body === undefined ? new Response(null, { status: 404 }) : new Response(body, { status: 200 });
} };

test('запись плана уходит на Vercel целиком: метод, тело, cookie, origin и x-nerio', async () => {
  let seen;
  const reply = await pass('/api/account?do=data', { method: 'PUT', body: 'план', headers: { origin: ORIGIN, 'x-nerio': '1',
    cookie: 'nerio_session=a', 'x-forwarded-for': '1.1.1.1', 'x-vercel-forwarded-for': '1.1.1.1', 'cf-connecting-ip': '9.9.9.9' } },
  async (url, init) => { seen = { url, ...init, text: Buffer.from(init.body).toString('utf8') }; return new Response('{"ok":true}', { status: 409 }); });
  assert.equal(seen.url, `${AI_ORIGIN}/api/account?do=data`);
  assert.equal(seen.method, 'PUT');
  assert.equal(seen.text, 'план');
  assert.equal(seen.redirect, 'manual');
  assert.equal(seen.headers.get('origin'), ORIGIN);
  assert.equal(seen.headers.get('x-nerio'), '1');
  assert.equal(seen.headers.get('cookie'), 'nerio_session=a');
  for (const name of ['x-forwarded-for', 'x-vercel-forwarded-for', 'cf-connecting-ip', 'host']) assert.equal(seen.headers.get(name), null, name);
  assert.equal(reply.status, 409);
  assert.equal(reply.headers.get('cache-control'), 'no-store');
});

test('вход: перенаправление и обе cookie доходят до браузера', async () => {
  const headers = new Headers({ Location: 'https://accounts.google.com/x', 'X-Vercel-Id': 'a' });
  headers.append('Set-Cookie', 'nerio_session=a; Path=/');
  headers.append('Set-Cookie', 'nerio_oauth=; Path=/api/auth');
  const reply = await pass('/api/auth?code=1', undefined, async () => new Response(null, { status: 302, headers }));
  assert.equal(reply.status, 302);
  assert.equal(reply.headers.get('location'), 'https://accounts.google.com/x');
  assert.equal(reply.headers.getSetCookie().length, 2);
  assert.equal(reply.headers.get('x-vercel-id'), null);
});

test('Vercel недоступен: вход и план отвечают 502, а не падают', async () => {
  const reply = await pass('/api/account?do=status', undefined, async () => { throw new Error('net'); });
  assert.equal(reply.status, 502);
  assert.deepEqual(await reply.json(), { error: 'storage' });
});

test('остальных адресов /api/ у воркера нет: ИИ браузер зовёт напрямую', async () => {
  for (const path of ['/api/explain', '/api/_account-core', '/api/']) {
    assert.equal((await call(path, { method: 'POST', body: '{}' }, { ASSETS })).status, 404, path);
  }
});

test('счётчик: берёт путь, страну и сайт-источник, остальное отбрасывает', () => {
  const at = (query) => cleanHit(new URLSearchParams(query), { host: 'nerio.study', country: 'TJ' });
  assert.deepEqual(at({ p: '/programs/cornell.html', r: 'https://www.google.com/search?q=имя', ht: '1' }),
    { path: '/programs/cornell.html', step: false, ref: 'www.google.com', country: 'TJ', fresh: true });
  assert.equal(at({ p: '/', r: 'https://nerio.study/faq.html', ht: '2' }).ref, '');
  assert.equal(at({ p: '/', ht: '2' }).fresh, false);
  assert.equal(at({ p: '/event/plan-added', ht: '1' }).fresh, false);
  for (const p of ['', 'x', '/event/wrong', '/<script>', `/${'a'.repeat(200)}`, '/?email=a']) assert.equal(at({ p }), null, p);
  assert.equal(cleanHit(new URLSearchParams({ p: '/' }), { host: 'nerio.study' }).country, '??');
});

test('счётчик: новый день начинается в полночь по Душанбе', () => {
  const now = Date.parse('2026-12-23T19:30:00Z');
  assert.equal(dayOf(now), '2026-12-24');
  assert.equal(isToday('Wed, 23 Dec 2026 19:05:00 GMT', now), true);
  assert.equal(isToday('Wed, 23 Dec 2026 18:55:00 GMT', now), false);
  assert.equal(isToday(null, now), false);
});

test('страница посещений экранирует чужой текст и живёт без данных', () => {
  const empty = { days: [], paths: [], countries: [], refs: [], steps: [] };
  assert.match(statsPage(empty), /Пока пусто/);
  const page = statsPage({ ...empty, refs: [{ name: '<b>x</b>', people: 1, views: 2 }], steps: [{ name: 'plan-added', views: 3 }] });
  assert.ok(!page.includes('<b>x</b>'));
  assert.match(page, /Добавили программу в план/);
});

test('страницы: адреса папок, .html без переписывания, переезды и 404', async () => {
  const env = { ASSETS };
  assert.equal(await (await call('/', undefined, env)).text(), 'home');
  assert.equal(await (await call('/countries/', undefined, env)).text(), 'countries');
  assert.equal(await (await call('/faq.html', undefined, env)).text(), 'faq');
  const moved = await call('/countries/index.html', undefined, env);
  assert.equal(moved.status, 308);
  assert.equal(moved.headers.get('location'), `${ORIGIN}/countries/`);
  const missing = await call('/nothing', undefined, env);
  assert.equal(missing.status, 404);
  assert.equal(await missing.text(), 'missing');
  assert.equal((await call('/faq.html', { method: 'POST', body: 'x' }, env)).status, 405);
});

test('адрес папки без черты уводит на адрес с чертой, заголовки как на Vercel', async () => {
  const env = { ASSETS };
  const bare = await call('/countries?utm_source=a', undefined, env);
  assert.equal(bare.status, 308);
  assert.equal(bare.headers.get('location'), `${ORIGIN}/countries/?utm_source=a`);
  const written = readFileSync(new URL('../_headers', import.meta.url), 'utf8');
  for (const path of ['/', '/nothing']) {
    const page = await call(path, undefined, env);
    for (const [name, value] of Object.entries(PAGE_HEADERS)) {
      assert.equal(page.headers.get(name), value);
      assert.ok(written.includes(`  ${name}: ${value}`), name);
    }
    assert.equal(page.headers.get('x-robots-tag'), null);
  }
  const trial = await worker.fetch(new Request('https://nerio.someone.workers.dev/'), env);
  assert.equal(trial.headers.get('x-robots-tag'), 'noindex');
});

test('каждый адрес из sitemap.xml отвечает 200 без перенаправления', async () => {
  // Хранилище статики из настоящих файлов: путь совпадает буквально (html_handling: none).
  const root = new URL('../', import.meta.url);
  const env = { ASSETS: { fetch: async (request) => {
    const file = fileURLToPath(new URL(`.${new URL(request.url).pathname}`, root));
    return existsSync(file) && statSync(file).isFile() ? new Response(readFileSync(file)) : new Response(null, { status: 404 });
  } } };
  const locs = [...readFileSync(new URL('sitemap.xml', root), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  assert.ok(locs.length > 300);
  const bad = [];
  for (const path of locs) {
    const reply = await call(path, undefined, env);
    if (reply.status !== 200 || reply.headers.has('location') || /^\/(raw|tools|tests|docs|manual|tasks|api)\//.test(path)) bad.push(`${path} ${reply.status}`);
  }
  assert.deepEqual(bad, []);
});

test('служебные папки не становятся страницами Cloudflare', () => {
  const ignored = readFileSync(new URL('../.assetsignore', import.meta.url), 'utf8').split(/\r?\n/);
  const need = ['/raw', '/tools', '/tests', '/docs', '/manual', '/tasks', '/api', '/cloudflare', '/.git', '/.github', '*.md',
    '.env*', '.dev.vars*', 'package.json', 'requirements.txt', 'wrangler.jsonc'];
  assert.deepEqual(need.filter((line) => !ignored.includes(line)), []);
});

test('страницу нельзя открыть в чужой рамке: заголовки одинаковы на Vercel и Cloudflare', () => {
  const vercel = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  const everywhere = Object.fromEntries((vercel.headers.find((rule) => rule.source === '/(.*)' && !rule.has)?.headers ?? []).map(({ key, value }) => [key, value]));
  assert.equal(everywhere['X-Content-Type-Options'], 'nosniff');
  assert.equal(everywhere['Content-Security-Policy'], "frame-ancestors 'none'");
  for (const [name, value] of Object.entries(everywhere)) assert.equal(PAGE_HEADERS[name], value, name);
});
