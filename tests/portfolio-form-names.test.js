import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

// Экран «Опыт» падал целиком: portfolio-view.js звал openSections, а
// form-view.js его не отдавал. Имя, взятое из общего файла форм, должно
// быть либо импортировано, либо объявлено в самом модуле.
const dir = new URL('../js/portfolio/', import.meta.url);
const shared = [...readFileSync(new URL('form-view.js', dir), 'utf8').matchAll(/^(?:export )?(?:const|let|function) (\w+)/gm)].map(m => m[1]);

test('общие имена форм портфолио импортированы там, где используются', () => {
  assert.ok(shared.includes('openSections'));
  for (const file of readdirSync(dir).filter(name => name.endsWith('-view.js') && name !== 'form-view.js')) {
    const code = readFileSync(new URL(file, dir), 'utf8').replace(/\/\/.*$/gm, '').replace(/'(?:\\.|[^'\\\n])*'/g, "''");
    const imports = [...code.matchAll(/^import \{([^}]*)\}/gm)].flatMap(m => m[1].split(',').map(s => s.trim().split(' as ').pop()));
    for (const name of shared) {
      if (!new RegExp(`(?<![.\\w-])${name}\\b(?!\\s*:)`).test(code)) continue;
      const declared = new RegExp(`(?:const|let|function|,)\\s*${name}\\b|[({,]\\s*${name}\\s*[,)}]`).test(code);
      assert.ok(imports.includes(name) || declared, `${file}: ${name} не импортирован`);
    }
  }
});
