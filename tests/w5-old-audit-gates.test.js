import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deadlineState } from '../js/lib/deadline.js';

const data = id => JSON.parse(readFileSync(new URL('../data/programs/' + id + '.json', import.meta.url)));
const notes = p => p.textConditions.map(c => c.ru).join(' ');

test('завершённый конкурс и последний из двух туров не объявляются будущей подачей', () => {
  for (const [id, close] of [['barry-stamps', '2026-12-15'], ['kwansei-gakuin', '2026-11-12']]) {
    const p = data(id);
    assert.equal(p.deadline.closes, close);
    assert.equal(deadlineState(p.deadline, '2026-12-18'), 'closed');
    assert.equal(p.deadline.recurring, null);
  }
  assert.equal(deadlineState(data('kwansei-gakuin').deadline, '2026-10-15'), 'upcoming');
});

test('неизвестный день или срок факультета не превращаются в дату всего вуза', () => {
  const w = data('warsaw-university-of-technology');
  assert.equal(w.deadline.opens, null); assert.equal(w.deadline.closes, null);
  const s = data('slovak-university-of-technology');
  assert.equal(s.deadline.closes, null);
  assert.match(notes(s), /28 февраля 2027/);
  assert.match(notes(s), /31 марта 2027/);
  assert.match(s.applyUrl, /admission-process/);
});

test('срок помощи и срок поступления отдельно; поздние документы не продлевают приём', () => {
  const m = data('macalester-college');
  assert.equal(m.deadline.closes, '2027-01-15');
  assert.match(notes(m), /9 ноября/);
  assert.doesNotMatch(notes(m), /10 ноября/);
  const c = data('copenhagen');
  assert.equal(deadlineState(c.deadline, '2027-02-01'), 'open');
  assert.equal(deadlineState(c.deadline, '2027-03-16'), 'closed');
  assert.match(notes(c), /15 августа/);
  assert.doesNotMatch(notes(c), /отдельно до марта/);
});
