import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ENTRIES, closure, rewrite } from '../tools/bundle.mjs';

// esbuild на CI нет: проверяем, что переписывание подходит к нынешнему index.html.
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const files = Object.fromEntries(Object.keys(ENTRIES).map(name => [name, [`js/app/${name}-X.js`, 'js/app/part-S.js']]));

test('сборка: страница зовёт только собранные файлы приложения', () => {
  const out = rewrite(html, files);
  const early = out.match(/<script id="early-data">([\s\S]*?)<\/script>/)[1];
  assert.doesNotMatch(early, /js\/(?!app\/)[\w/-]+\.js['"]/);
  assert.match(early, /import\('\.\/js\/app\/weekData-X\.js'\)/);
  assert.match(out, /<script type="module" src="js\/app\/app-X\.js">/);
  const hints = [...out.matchAll(/<link rel="modulepreload" href="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(hints, files.main);
  new Function(early.replace(/\bimport\(/g, 'load(')); // синтаксис цел
});

test('сборка: CSP разрешает переписанный early-data и не разрешает прежний', () => {
  const hash = text => createHash('sha256').update(text.match(/<script id="early-data">([\s\S]*?)<\/script>/)[1]).digest('base64');
  const out = rewrite(html, files);
  assert.ok(out.includes(`'sha256-${hash(out)}'`));
  assert.ok(!out.includes(`'sha256-${hash(html)}'`));
});

test('сборка: незнакомый index.html останавливает её', () => {
  assert.throws(() => rewrite(html.replace('js/app-entry.js"', 'js/other.js"'), files), /точка входа/);
});

test('сборка: ленивые импорты не попадают в ранние подсказки', () => {
  const outputs = {
    a: { entryPoint: 'js/a.js', imports: [{ path: 'b', kind: 'import-statement' }, { path: 'c', kind: 'dynamic-import' }] },
    b: { imports: [{ path: 'a', kind: 'import-statement' }] }, c: { imports: [] },
  };
  assert.deepEqual(closure(outputs, 'js/a.js'), ['a', 'b']);
});
