import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const early = readFileSync(new URL('../js/early.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

function start(hash, goals) {
  const requested = [];
  const data = {
    'data/route.json': { prepared: [{id: 'chosen', tests: ['ielts'], hasEssays: true}, {id: 'other', tests: ['sat']}], essayPrograms: [] },
    'data/conditions/chosen.json': { textConditions: [{ doc: 'passport', docExtras: [{code: 'photo'}, {code: 'passport'}] }] },
  };
  const effects = {
    fetch(path) {
      requested.push(path);
      return Promise.resolve({ ok: true, clone: () => ({ json: async () => data[path] }) });
    },
    document: { documentElement: { setAttribute() {} } },
    localStorage: { getItem: key => key === 'eligibility-route' ? JSON.stringify({ goals }) : null },
    sessionStorage: { getItem: () => null },
    location: { hash, search: '' },
  };
  runInNewContext(early, effects);
  return { effects, requested };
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
  assert.ok(preload > 0 && preload < html.indexOf('src="js/early.js"'));
});

test('ранний индекс сохраняет no-cache и обычный CSP без unsafe-inline', () => {
  const script = html.match(/<script>(globalThis\.__nerioBootIndex[^<]+)<\/script>/)?.[1];
  assert.match(script, /fetch\('data\/index.json',\{cache:'no-cache'/);
  assert.ok(html.indexOf(script) < html.indexOf('src="js/early.js"'));
  assert.ok(html.includes(`'sha256-${createHash('sha256').update(script).digest('base64')}'`));
  assert.doesNotMatch(html, /unsafe-inline/);
});
