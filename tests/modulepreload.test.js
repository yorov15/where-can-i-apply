import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { brotliCompressSync, constants } from 'node:zlib';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

// Все модули, до которых main.js доходит через import, со вложенными.
function reachable(entry) {
  const seen = new Set();
  const walk = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const match of read(file).matchAll(/(?:^|\n)\s*(?:import|export)\b[^;]*?from\s+'(\.[^']+)'/g)) {
      walk(relative(root, join(root, dirname(file), match[1])).split(sep).join('/'));
    }
  };
  walk(entry);
  return seen;
}

test('index.html заранее называет все модули: иначе они грузятся ступенями', () => {
  // Без этого браузер узнаёт о каждом следующем уровне импортов только после
  // загрузки предыдущего, и на медленной связи это четыре круга ожидания подряд.
  const html = read('index.html');
  const hinted = new Set([...html.matchAll(/<link rel="modulepreload" href="([^"]+)"/g)].map((m) => m[1]));
  const needed = reachable('js/main.js');
  assert.deepEqual([...needed].filter((file) => !hinted.has(file)), [], 'не хватает modulepreload');
  assert.deepEqual([...hinted].filter((file) => !needed.has(file)), [], 'лишний modulepreload (файла нет в дереве импортов)');
});

test('быстрый вход называет только своё дерево и бережёт бюджет до первого дела', () => {
  const early = read('index.html').match(/<script id="early-data">([\s\S]*?)<\/script>/)[1];
  const needed = new Set([...reachable('js/app-entry.js'), ...reachable('js/today/week-start-view.js')]);
  const hinted = [...early.matchAll(/^\s*'([a-z][a-z0-9/-]+\.js)',$/gm)].map(([,file])=>'js/'+file);
  assert.deepEqual(hinted.sort(), [...needed].sort());
  for (const file of ['js/home-early.js','js/theme.js']) needed.add(file);
  const br = brotliCompressSync(early, {params:{[constants.BROTLI_PARAM_QUALITY]:11}}).length + [...needed].reduce((total,file)=>total+brotliCompressSync(read(file),
    {params:{[constants.BROTLI_PARAM_QUALITY]:11}}).length,0);
  assert.ok(br <= 180000, `${br} Б Brotli-11`);
  // Сжатие на сервере надо измерять отдельно, а не принимать Brotli-11 за сеть.
  assert.ok(!hinted.some(file=>/main\.js|account\/|form\.js|catalog\/plan\.js|catalog\/render\.js/.test(file)));
});
