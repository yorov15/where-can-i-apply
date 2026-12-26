// Сборка скриптов приложения для выкладки. Исходники не меняет: js/ остаётся
// модулями, которые работают без сборки. На выходе папка с index.html и js/app/.
//
//   node tools/bundle.mjs <папка>
//
// Папку между выкладками не чистить: вкладка, открытая до новой версии, ещё
// попросит прежние файлы js/app/. Имена с хешем, старые новым не мешают.
//
// esbuild в проект не ставим: путь к пакету, где он лежит, берём из NERIO_ESBUILD
// (папка с node_modules).
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = 'js/app';

// Точки входа: то, что index.html или early-data называют по имени.
export const ENTRIES = {
  app: 'js/app-entry.js',
  main: 'js/main.js',
  weekData: 'js/shell/week-data.js',
  weekView: 'js/today/week-start-view.js',
  route: 'js/route/route-view.js',
  glossary: 'js/guide/glossary-view.js',
  program: 'js/catalog/program-view.js',
};

function once(text, pattern, value, name) {
  const found = [...text.matchAll(new RegExp(pattern.source, 'g'))].length;
  if (found !== 1) throw new Error(`index.html: «${name}» найдено ${found} раз, нужен 1`);
  return text.replace(pattern, () => value);
}

const sha = text => `'sha256-${createHash('sha256').update(text).digest('base64')}'`;
const EARLY = /<script id="early-data">([\s\S]*?)<\/script>/;

/** Переписать index.html: files[имя] — сам файл и всё, что он импортирует сразу. */
export function rewrite(html, files) {
  const list = (...names) => JSON.stringify([...new Set(names.flatMap(name => files[name]))]);
  const before = html.match(EARLY)?.[1];
  if (before === undefined) throw new Error('index.html: нет скрипта early-data');

  let early = before;
  for (const name of ['route', 'program']) {
    early = once(early, new RegExp(`hint\\('${ENTRIES[name]}'\\);\\s*hint\\('${ENTRIES.glossary}'\\);`),
      `${list(name, 'glossary')}.forEach(hint);`, `подсказка ${name}`);
  }
  early = once(early, /import\('\.\/js\/shell\/week-data\.js'\)/, `import('./${files.weekData[0]}')`, 'загрузчик недели');
  early = once(early, /\[\s*'app-entry\.js',[^\]]*\]\.forEach\(function \(path\) \{ hint\('js\/' \+ path\); \}\);/,
    `${list('app', 'weekData', 'weekView')}.forEach(hint);`, 'модули недели');

  let out = html.replace(before, () => early);
  out = once(out, new RegExp(sha(before).replace(/[+/]/g, '\\$&')), sha(early), 'хеш early-data в CSP');
  out = once(out, /(?<=<template id="app-module-preloads">)[\s\S]*?(?=<\/template>)/,
    `\n${JSON.parse(list('main')).map(file => `<link rel="modulepreload" href="${file}">`).join('\n')}\n`, 'шаблон modulepreload');
  return once(out, /(?<=<script type="module" src=")js\/app-entry\.js(?=")/, files.app[0], 'точка входа');
}

/** Файл точки входа и его прямые импорты со вложенными, без ленивых. */
export function closure(outputs, entry) {
  const start = Object.keys(outputs).find(file => outputs[file].entryPoint === entry);
  if (!start) throw new Error(`esbuild не собрал ${entry}`);
  const seen = new Set();
  (function walk(file) {
    if (seen.has(file)) return;
    seen.add(file);
    for (const link of outputs[file].imports) if (link.kind === 'import-statement') walk(link.path);
  }(start));
  return [...seen];
}

async function main(target) {
  const base = path.join(path.resolve(process.env.NERIO_ESBUILD ?? ROOT), 'package.json');
  const esbuild = createRequire(base)('esbuild');
  const { metafile, outputFiles } = await esbuild.build({
    absWorkingDir: ROOT,
    entryPoints: Object.values(ENTRIES),
    outdir: OUT, entryNames: '[name]-[hash]', chunkNames: 'part-[hash]',
    bundle: true, splitting: true, format: 'esm', target: 'es2022',
    minify: true, charset: 'utf8', legalComments: 'none',
    metafile: true, write: false, logLevel: 'warning',
  });
  const files = Object.fromEntries(Object.entries(ENTRIES).map(([name, entry]) => [name, closure(metafile.outputs, entry)]));
  const html = rewrite(readFileSync(path.join(ROOT, 'index.html'), 'utf8'), files);

  const dir = path.resolve(target);
  mkdirSync(path.join(dir, OUT), { recursive: true });
  for (const file of outputFiles) writeFileSync(path.join(dir, OUT, path.basename(file.path)), file.contents);
  writeFileSync(path.join(dir, 'index.html'), html);
  const kb = names => Math.round(names.reduce((sum, file) => sum + metafile.outputs[file].bytes, 0) / 1024);
  console.log(`файлов ${outputFiles.length}; сразу для приложения ${files.main.length}, ${kb(files.main)} КБ; для недели ${new Set([...files.app, ...files.weekData, ...files.weekView]).size}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  if (!process.argv[2]) { console.error('node tools/bundle.mjs <папка>'); process.exit(1); }
  await main(process.argv[2]);
}
