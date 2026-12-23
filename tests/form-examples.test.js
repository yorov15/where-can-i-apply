import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { graduationExample, gpaExample } from '../js/profile/form.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('graduation example follows the school year', () => {
  assert.match(graduationExample('2026-11-26'), /11 классе — пиши 2027, в 10-м — 2028/);
  assert.match(graduationExample('2027-03-10'), /пиши 2027/);
  assert.match(graduationExample('2027-08-01'), /пиши 2028/);
});

test('gpa example shows the arithmetic on the five-point scale', () => {
  assert.match(gpaExample('TJ_5', '4.8'), /5, 5, 4, 5, 4 → впиши 4\.6/);
  assert.match(gpaExample('PERCENT', '85'), /Например: 85\./);
});

test('every wizard step shows an example outside the field', () => {
  const steps = html.split('<fieldset class="step').slice(1).map((part) => part.split('</fieldset>')[0]);
  assert.equal(steps.length, 5);
  steps.forEach((step, i) => assert.match(step, /Пример|id="grad-example"|id="gpa-example"/, `шаг ${i + 1}`));
  for (const name of ['graduationYear', 'gpaValue']) {
    const tag = html.match(new RegExp(`<input[^>]*name="${name}"[^>]*>`))[0];
    assert.doesNotMatch(tag, /placeholder="\d/, `${name}: число внутри поля похоже на ответ`);
  }
});
