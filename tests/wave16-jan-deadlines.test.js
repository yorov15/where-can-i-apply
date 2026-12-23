import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const dir = new URL('../data/programs/', import.meta.url);
const program = id => JSON.parse(readFileSync(new URL(id + '.json', dir), 'utf8'));

test('Stipendium: новый срок центральной подачи, точный час не объявлен', () => {
  const ids = readdirSync(dir).filter(name => /^sh-.*\.json$/.test(name)).map(name => name.slice(0, -5));
  ids.push('elte', 'stipendium-hungaricum');
  assert.equal(ids.length, 12);
  for (const id of ids) {
    const row = program(id);
    assert.equal(row.deadline.closes, '2027-02-01', id);
    assert.equal(row.deadline.closesAt, undefined, id);
    assert.ok(row.textConditions.some(x => x.ru.includes('направляющего партнёра')), id);
  }
});

test('Princeton: на осень 2027 SAT/ACT не обязательны', () => {
  const exam = program('princeton').eligibility.exam;
  assert.equal(exam.optional, true);
  assert.match(exam.evidence, /fall 2027 entry/);
});
