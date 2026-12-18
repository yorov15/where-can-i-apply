// Границы кода. Правила словами — в AGENTS.md, раздел «Как устроен код».
// Идея проверки взята из scripts/architecture-check.mjs проекта vibe.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

// Раздел может брать код только из разделов, стоящих в списке раньше него.
const ORDER = ['lib', 'profile', 'exams', 'portfolio', 'application', 'materials', 'catalog',
  'nero', 'route', 'account', 'start', 'today', 'shell', 'guide'];
// В корне js/ — только файлы, которые подключает HTML.
const ENTRIES = ['app-entry.js', 'early.js', 'glossary-page.js', 'home-early.js', 'main.js', 'opportunities-page.js', 'theme.js'];
// Экраны без -view в имени. Новый экран называть <имя>-view.js, сюда не дописывать.
const SCREENS = ['catalog/render.js', 'catalog/priority.js', 'profile/form.js', 'profile/steps.js',
  'today/parent-report.js', 'guide/offline-page.js',
  'shell/tabbar.js', 'shell/screen-tips.js'];

const files = readdirSync(join(root, 'js'), { recursive: true }).map((name) => String(name).replaceAll('\\', '/'))
  .filter((name) => name.endsWith('.js'));
const sectionOf = (file) => (file.includes('/') ? file.split('/')[0] : null);
const isScreen = (file) => file.endsWith('-view.js') || SCREENS.includes(file);
const noComments = (source) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');

function importsOf(file, source) {
  const found = [...noComments(source).matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)['"](\.[^'"]+)['"]/g)];
  return found.map((match) => posix.normalize(posix.join(posix.dirname(file), match[1])));
}
const graph = new Map(files.map((file) => [file, importsOf(file, read(`js/${file}`))]));

function sectionProblem(from, to) {
  const a = sectionOf(from);
  const b = sectionOf(to);
  // HTML-оболочка запускает полный вход только после готовности Недели.
  if (from === 'app-entry.js' && to === 'main.js') return null;
  if (b === null) return `${from} берёт код из входного файла ${to}`;
  if (a === null || a === b) return null;
  return ORDER.indexOf(b) < ORDER.indexOf(a) ? null : `${from} берёт код из ${to}: раздел ${b} стоит не ниже ${a}`;
}

function findCycle(edges) {
  const done = new Set();
  const walk = (file, path) => {
    if (path.includes(file)) return [...path.slice(path.indexOf(file)), file].join(' → ');
    if (done.has(file)) return null;
    for (const next of edges.get(file) ?? []) {
      const cycle = walk(next, [...path, file]);
      if (cycle) return cycle;
    }
    done.add(file);
    return null;
  };
  for (const file of edges.keys()) {
    const cycle = walk(file, []);
    if (cycle) return cycle;
  }
  return null;
}

test('каждый модуль лежит в известном разделе', () => {
  assert.deepEqual(files.filter((file) => !sectionOf(file)).sort(), ENTRIES);
  assert.deepEqual([...new Set(files.map(sectionOf))].filter((name) => name && !ORDER.includes(name)), []);
});

test('все импорты ведут на существующие файлы', () => {
  const broken = [...graph].flatMap(([from, list]) => list.filter((to) => !graph.has(to)).map((to) => `${from} → ${to}`));
  assert.deepEqual(broken, []);
});

test('разделы зависят только от нижних разделов', () => {
  const problems = [...graph].flatMap(([from, list]) => list.map((to) => sectionProblem(from, to)).filter(Boolean));
  assert.deepEqual(problems, []);
});

test('модули не ходят по кругу', () => {
  assert.equal(findCycle(graph), null);
});

test('логика не трогает экран и не берёт из него код', () => {
  const logic = files.filter((file) => sectionOf(file) && !isScreen(file));
  assert.deepEqual(logic.filter((file) => /\b(document|window)\.|\bcreateElement\(/.test(noComments(read(`js/${file}`)))), [], 'DOM в файле без -view');
  assert.deepEqual(logic.flatMap((file) => graph.get(file).filter(isScreen).map((to) => `${file} → ${to}`)), []);
  assert.deepEqual(SCREENS.filter((file) => !files.includes(file)), [], 'в списке экранов файл, которого нет');
});

test('серверные функции не берут код экранов', () => {
  const api = readdirSync(join(root, 'api')).filter((name) => name.endsWith('.js'));
  const bad = api.flatMap((name) => importsOf(`api/${name}`, read(`api/${name}`))
    .filter((to) => to.startsWith('js/') && (isScreen(to.slice(3)) || !files.includes(to.slice(3))))
    .map((to) => `${name} → ${to}`));
  assert.deepEqual(bad, []);
});

test('лишних модулей нет: до каждого доходит хотя бы одна страница', () => {
  const seen = new Set();
  const walk = (file) => { if (seen.has(file)) return; seen.add(file); (graph.get(file) ?? []).forEach(walk); };
  ENTRIES.forEach(walk);
  assert.deepEqual(files.filter((file) => !seen.has(file)), []);
});

test('офлайн-страницы называют существующие файлы и кладут их в кэш воркера', () => {
  const cache = read('sw.js').match(/const CACHE = '([^']+)'/)[1];
  assert.ok(read('js/guide/offline-page.js').includes(`caches.open('${cache}')`), cache);
  const named = ['js/guide/offline-page.js', 'js/glossary-page.js', 'js/opportunities-page.js']
    .flatMap((file) => [...read(file).matchAll(/'(\/(?:js|css|data|icons)\/[^'$]+)'/g)].map((match) => match[1]));
  assert.ok(named.length >= 8);
  assert.deepEqual(named.filter((path) => !existsSync(join(root, path))), []);
  for (const page of ['glossary-page.js', 'opportunities-page.js']) {
    const need = [page, ...graph.get(page)].map((file) => `/js/${file}`);
    const have = named.concat('/js/guide/offline-page.js');
    assert.deepEqual(need.filter((path) => !have.includes(path)), [], page);
  }
});

test('правила короткие и называют те же разделы, что и проверка', () => {
  const rules = read('AGENTS.md');
  assert.ok(Buffer.byteLength(rules) <= 12 * 1024, 'AGENTS.md распух: историю — в docs/archive, работу — в tasks/');
  assert.deepEqual([...rules.matchAll(/^\d+\. `([a-z]+)` — /gm)].map((match) => match[1]), ORDER);
});

test('в tasks и docs/decisions номера не повторяются', () => {
  for (const dir of ['tasks', 'docs/decisions']) {
    const names = readdirSync(join(root, dir)).filter((name) => name !== 'README.md');
    assert.deepEqual(names.filter((name) => !/^\d{4}-[a-z0-9-]+(\.done)?\.md$/.test(name)), [], dir);
    const numbers = names.map((name) => name.slice(0, 4));
    assert.equal(new Set(numbers).size, numbers.length, dir);
  }
});

test('документы, на которые ссылаются правила и указатель, на месте', () => {
  const index = read('docs/README.md');
  const named = [...index.matchAll(/`([A-Za-z0-9_./-]+\.(?:md|json))`/g)].map((match) => `docs/${match[1]}`)
    .concat([...(read('AGENTS.md') + read('PRODUCT.md')).matchAll(/`((?:docs|tests)\/[A-Za-z0-9_./-]+\.(?:md|js|json))`/g)].map((match) => match[1]));
  assert.ok(named.length > 15);
  assert.deepEqual(named.filter((path) => !existsSync(join(root, path))), []);
  const listed = readdirSync(join(root, 'docs')).filter((name) => !['README.md', 'archive', 'superpowers'].includes(name));
  assert.deepEqual(listed.filter((name) => !index.includes(name)), [], 'документа нет в docs/README.md');
});

test('сама проверка замечает нарушения', () => {
  assert.match(sectionProblem('lib/a.js', 'route/b.js'), /не ниже/);
  assert.match(sectionProblem('route/a.js', 'main.js'), /входного/);
  assert.equal(sectionProblem('route/a.js', 'lib/b.js'), null);
  assert.equal(findCycle(new Map([['a', ['b']], ['b', ['c']], ['c', ['a']]])), 'a → b → c → a');
  assert.deepEqual(importsOf('route/a.js', "import { x } from '../lib/x.js';\n// from './нет.js'\nexport { y } from './y.js';"),
    ['lib/x.js', 'route/y.js']);
});
