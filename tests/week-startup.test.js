import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

const early = html.match(/<script id="early-data">([\s\S]*?)<\/script>/)[1];

test('ранний загрузчик разрешён лишь с точным хешем CSP', () => {
  const hash = createHash('sha256').update(early).digest('base64');
  const policy = html.match(/script-src ([^;]+)/)[1];
  assert.ok(policy.split(' ').includes(`'sha256-${hash}'`));
  assert.doesNotMatch(policy, /unsafe-inline|unsafe-eval|\*/);
});

function start(hash, goals, local = {}) {
  const requested = [];
  const optionsByPath = new Map();
  const data = {
    'data/route.json': { prepared: [{id: 'chosen', tests: ['ielts'], hasEssays: true}, {id: 'other', tests: ['sat']}], essayPrograms: [] },
    'data/conditions/chosen.json': { textConditions: [{ doc: 'passport', docExtras: [{code: 'photo'}, {code: 'passport'}] }] },
  };
  const effects = {
    URLSearchParams, AbortController, setTimeout,
    fetch(path, options) {
      requested.push(path);
      optionsByPath.set(path,options);
      return Promise.resolve({ ok: true, clone: () => ({ json: async () => data[path] }) });
    },
    document: { addEventListener() {}, createElement: () => ({}), head: { append() {} }, documentElement: { setAttribute() {} } },
    localStorage: { getItem: key => key in local ? local[key] : key === 'eligibility-route' ? JSON.stringify({ goals }) : null },
    sessionStorage: { getItem: () => null },
    location: { hash, search: '' },
  };
  runInNewContext(early, effects);
  return { effects, requested, optionsByPath };
}

test('неделя запрашивает материалы только выбранной цели, не дожидаясь main.js', async () => {
  const { effects, requested } = start('#week', ['chosen']);
  await new Promise(setImmediate);
  for (const path of ['data/prep/exams/ielts.json', 'data/prep/chosen.json', 'data/prep/docs/passport.json', 'data/prep/docs/photo.json']) {
    assert.equal(requested.filter(url => url === path).length, 1, path);
    assert.ok(effects.__nerioEarly[path], path);
  }
  assert.ok(!requested.includes('data/prep/exams/sat.json'));
  assert.deepEqual([...start('#week', []).requested], ['data/index.json']);
  const offWeek = start('#programs', ['chosen']);
  await new Promise(setImmediate);
  assert.ok(!offWeek.requested.some(path => path.startsWith('data/prep/')));
});

test('стили первого экрана обнаруживаются раньше модулей', () => {
  const firstModule = html.indexOf('rel="modulepreload"');
  for (const path of ['css/style.css', 'css/landing.css']) {
    const hint = html.indexOf(`rel="preload" href="${path}" as="style"`);
    assert.ok(hint > 0 && hint < firstModule, path);
  }
});

test('гостевой снимок обнаруживается до скриптов, блокирующих разбор страницы', () => {
  const preload = html.indexOf('rel="preload" href="js/home-early.js" as="script" fetchpriority="high"');
  assert.ok(preload > 0 && preload < html.indexOf('id="early-data"'));
});

test('отдельный вход на Неделю запрашивает публичный пакет и проверяет гостя до каталога', () => {
  const local = {'eligibility-route': JSON.stringify({version:2,goals:['chosen']}),
    'eligibility-profile': JSON.stringify({citizenship:'TJ'})};
  const fast = start('#week',['chosen'],local);
  const packet = 'data/week/v1/chosen.json?fresh=1';
  assert.deepEqual(fast.requested, [packet,'/api/account?do=status']);
  assert.equal(fast.optionsByPath.get(packet).credentials,'omit');
  assert.equal(fast.optionsByPath.get(packet).cache,'no-store');
  fast.effects.__nerioFastWeek.legacyData();
  assert.equal(fast.optionsByPath.get('data/index.json').cache,'no-cache');
  const signed = start('#week',['chosen'],{...local,'nerio-sync':'{"on":true}'});
  assert.ok(signed.requested.includes('data/index.json'));
  assert.ok(!signed.requested.includes(packet));
  const sent = start('#week',['chosen'],{...local,'eligibility-route': JSON.stringify({
    version:2,goals:['chosen'],statuses:{chosen:{status:'submitted'}},
  })});
  assert.ok(sent.requested.includes('data/index.json'));
  assert.ok(!sent.requested.includes(packet));
  assert.match(html, /<template id="app-module-preloads">[\s\S]*href="js\/main\.js"[\s\S]*<\/template>/);
  assert.match(html, /src="js\/app-entry\.js"/);
  assert.doesNotMatch(html, /unsafe-inline/);
});
