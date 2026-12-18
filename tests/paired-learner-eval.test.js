import test from 'node:test';
import assert from 'node:assert/strict';
import { cases, runEvaluation, factErrors } from './paired-learner-eval.mjs';

test('офлайн-оценка: 15 пар, по шесть синтетических профилей из каждой страны', () => {
  assert.equal(cases.length, 30);
  assert.equal(new Set(cases.map(({ id }) => id)).size, 30);
  const countries = {};
  for (let i = 0; i < cases.length; i += 2) {
    const [a, b] = cases.slice(i, i + 2);
    assert.equal(a.pair, b.pair);
    const keys = new Set([...Object.keys(a.input), ...Object.keys(b.input)]);
    assert.deepEqual([...keys].filter((key) => JSON.stringify(a.input[key]) !== JSON.stringify(b.input[key])), [a.varied]);
    countries[a.input.country] = (countries[a.input.country] ?? 0) + 2;
  }
  assert.deepEqual(countries, { TJ: 6, UZ: 6, KG: 6, KZ: 6, TM: 6 });
});

test('офлайн-оценка: каждый профиль даёт повторяемый результат, баллы не заменяют проверку фактов', () => {
  const result = runEvaluation();
  assert.deepEqual(runEvaluation(), result);
  assert.equal(result.rows.length, 30);
  assert.equal(result.rows.filter((row) => row.checks.realism.weeklyMinutes).length, 30);
  assert.equal(result.factualErrors, 0);
  assert.ok(result.totals.personal.measured > 30);
  assert.ok(result.totals.complete.measured > 0);
});

test('проверка фактов отличает даты, поддержку и обязательные баллы от выдуманных', () => {
  const result = factErrors({
    picked: [{ id: 'kaist', deadline: { closes: '2037-02-01', confidence: 'confirmed' }, coverage: { tuition: false } }],
    choose: [{ id: 'unknown-id', closes: null }],
    route: { steps: [{ id: 'ielts', programIds: ['kaist'], target: { test: 'IELTS', min: 6.5 } }] },
  });
  assert.match(result.join('\n'), /дата не из каталога/);
  assert.match(result.join('\n'), /изменено покрытие/);
  assert.match(result.join('\n'), /нет программы/);
  assert.match(result.join('\n'), /минимум не из обязательного правила/);
});
