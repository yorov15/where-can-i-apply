import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const program = id => JSON.parse(readFileSync(new URL(`../data/programs/${id}.json`, import.meta.url), 'utf8'));

test('А5: целевой этап не получает дату из другого сезона или конкурса', () => {
  const qu = program('qatar-university');
  assert.equal(qu.deadline.closes, null);
  assert.equal(qu.eligibility.schoolYears.min, 12);
  assert.ok(qu.textConditions.some(x => x.ru.includes('весне 2027')));
  const hse = program('hse');
  assert.equal(hse.deadline.closes, null);
  assert.ok(hse.textConditions.some(x => x.ru.includes('Только для Международной олимпиады') && x.ru.includes('2 февраля 2027')));
});

test('А5: месяц первого этапа не превращается в день или фильтр из старых правил', () => {
  const d = program('durakshondagon');
  assert.equal(d.deadline.closes, null);
  assert.equal(d.eligibility.age?.min ?? null, null);
  assert.equal(d.eligibility.gpa?.min ?? null, null);
  assert.equal(d.coverage.living, null);
  assert.ok(d.textConditions.some(x => x.ru.includes('до конца февраля 2027')));
  assert.equal(new URL(d.applyUrl).hostname, 'maorif.tj');
});
