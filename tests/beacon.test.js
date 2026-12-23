import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createBeacon, cleanReferrer } from '../js/lib/beacon.js';
import { addCounter, countStep } from '../js/lib/count.js';
import { COUNTERSCALE_URL } from '../js/lib/config.js';

const BASE = 'https://stats.example';
const place = (href) => new URL(href);
const recorder = () => {
  const sent = [];
  return { sent, request: async (url, options) => { sent.push({ url: new URL(url), options }); return { json: async () => ({ ht: 2 }) }; } };
};

test('без адреса, на своей машине и на Pages счётчика нет', () => {
  const { request } = recorder();
  const make = (base, href) => createBeacon({ base, site: 'nerio', location: place(href), request });
  assert.equal(make('', 'https://nerio.study/'), null);
  assert.equal(make(BASE, 'http://localhost:8765/'), null);
  assert.equal(make(BASE, 'https://yorov15.github.io/where-can-i-apply/'), null);
});

test('заход уносит только путь, сайт, чужой источник без запроса и метки utm', async () => {
  const { sent, request } = recorder();
  const beacon = createBeacon({ base: BASE, site: 'nerio', request, location: place('https://nerio.study/?utm_source=tg&secret=1#plan=abc') });
  await beacon.visit('https://google.com/search?q=question');
  assert.equal(sent[0].url.href, `${BASE}/cache?sid=nerio`);
  const hit = sent[1].url;
  assert.equal(hit.pathname, '/collect');
  assert.deepEqual(Object.fromEntries(hit.searchParams), { p: '/', h: 'https://nerio.study', r: 'https://google.com/search', sid: 'nerio', ht: '2', us: 'tg' });
  assert.doesNotMatch(hit.href, /secret|plan|question/);
  assert.equal(sent[1].options.headers['Content-Type'], 'text/plain');
});

test('шаг уходит без номера захода, а сбой сети не выходит наружу', async () => {
  const { sent, request } = recorder();
  await createBeacon({ base: BASE, site: 'nerio', request, location: place('https://nerio.study/') }).step('/event/check-done');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].url.searchParams.get('p'), '/event/check-done');
  assert.equal(sent[0].url.searchParams.has('ht'), false);
  const broken = createBeacon({ base: BASE, site: 'nerio', location: place('https://nerio.study/'), request: async () => { throw new Error('offline'); } });
  await broken.visit('');
  await broken.step('/event/check-done');
  assert.equal(cleanReferrer('https://nerio.study/faq.html', 'nerio.study'), '');
  assert.equal(cleanReferrer('', 'nerio.study'), '');
});

test('шаг доходит и до второго счётчика, даже когда Vercel нет', (t) => {
  t.after(() => addCounter(null));
  const paths = [];
  addCounter((path) => paths.push(path));
  const data = {};
  const storage = { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; } };
  assert.equal(countStep('plan-added', { storage }), true);
  assert.deepEqual(paths, ['/event/plan-added']);
});

test('включённый счётчик разрешён в CSP и назван в privacy.html', () => {
  if (!COUNTERSCALE_URL) return;
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  // Счётчик на своём адресе: его разрешает 'self'.
  assert.equal(new URL(COUNTERSCALE_URL).origin, 'https://nerio.study');
  assert.ok(read('index.html').match(/connect-src ([^;"]+)/)[1].split(' ').includes("'self'"));
  assert.match(read('privacy.html'), /своим счётчиком на Cloudflare/);
  assert.doesNotMatch(read('privacy.html'), /Vercel Web Analytics/);
});
