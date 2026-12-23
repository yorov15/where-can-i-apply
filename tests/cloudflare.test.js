import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import worker, { PAGE_HEADERS } from '../cloudflare/worker.js';
import { toNodeRequest, runNodeHandler } from '../cloudflare/node-adapter.js';

const ORIGIN = 'https://nerio.study';
const ENV = { GOOGLE_CLIENT_ID: 'cid.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 's', SESSION_SECRET: 'x'.repeat(40),
  BLOB_READ_WRITE_TOKEN: 'vercel_blob_rw_AbCdStore_secretpart' };
const call = (path, init, env = ENV) => worker.fetch(new Request(`${ORIGIN}${path}`, init), env);

const FILES = { '/index.html': 'home', '/faq.html': 'faq', '/countries/index.html': 'countries', '/404.html': 'missing' };
const ASSETS = { fetch: async (request) => {
  const body = FILES[new URL(request.url).pathname];
  return body === undefined ? new Response(null, { status: 404 }) : new Response(body, { status: 200 });
} };

test('адрес клиента берётся только от Cloudflare, подделки вырезаются', () => {
  const node = toNodeRequest(new Request(`${ORIGIN}/api/explain`, { headers: {
    'x-vercel-forwarded-for': '1.1.1.1', 'x-real-ip': '2.2.2.2', 'x-forwarded-for': '3.3.3.3', 'cf-connecting-ip': '9.9.9.9' } }));
  assert.equal(node.headers['x-real-ip'], '9.9.9.9');
  assert.equal(node.headers['x-vercel-forwarded-for'], undefined);
  assert.equal(node.headers['x-forwarded-for'], undefined);
  const bare = toNodeRequest(new Request(`${ORIGIN}/api/explain`, { headers: { 'x-real-ip': '2.2.2.2' } }));
  assert.equal(bare.headers['x-real-ip'], undefined);
});

test('тело запроса доходит до обработчика частями, адрес — путём с запросом', async () => {
  const response = await runNodeHandler(async (req, res) => {
    const parts = [];
    for await (const part of req) parts.push(part);
    res.statusCode = 201;
    res.end(`${req.method} ${req.url} ${Buffer.concat(parts)}`);
  }, new Request(`${ORIGIN}/api/x?do=1`, { method: 'PUT', body: 'план' }));
  assert.equal(response.status, 201);
  assert.equal(await response.text(), 'PUT /api/x?do=1 план');
});

test('вход: уводит в Google с одной cookie, на возврате ставит две отдельные', async (t) => {
  const start = await call('/api/auth');
  assert.equal(start.status, 302);
  assert.match(start.headers.get('location'), /^https:\/\/accounts\.google\.com\//);
  assert.equal(start.headers.getSetCookie().length, 1);

  const claims = { iss: 'https://accounts.google.com', aud: ENV.GOOGLE_CLIENT_ID, sub: '42', exp: Math.floor(Date.now() / 1000) + 600 };
  const idToken = `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`;
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ id_token: idToken })));
  const back = await call('/api/auth?code=c&state=abc', { headers: { cookie: 'nerio_oauth=abc' } });
  assert.equal(back.headers.get('location'), `${ORIGIN}/?login=ok#me`);
  const cookies = back.headers.getSetCookie();
  assert.equal(cookies.length, 2);
  assert.ok(cookies.some((item) => item.startsWith('nerio_session=')));
});

test('аккаунт отвечает через обёртку, ИИ на Cloudflare нет', async () => {
  const status = await call('/api/account?do=status');
  assert.deepEqual(await status.json(), { enabled: true, user: null });
  // ИИ остаётся на Vercel: даже с ключом здесь по этому адресу никто не отвечает.
  const ask = await call('/api/explain', { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' },
    body: JSON.stringify({ mode: 'essay-status' }) }, { ...ENV, OPENCODE_API_KEY: 'oc_sk_test' });
  assert.equal(ask.status, 404);
  assert.equal((await call('/api/_account-core')).status, 404);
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
