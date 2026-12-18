import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deadlineState } from '../js/lib/deadline.js';
import { checkCitizenship } from '../js/catalog/rules.js';

const read = id => JSON.parse(readFileSync(new URL('../data/programs/' + id + '.json', import.meta.url)));

test('Cambridge: разные конкурсы, общий оффер и прошедший UCAS, не две заявки в фонд', () => {
  const a = read('cambridge-trust-global-impact');
  const b = read('cambridge-trust-big');
  assert.notEqual(a.applyUrl, b.applyUrl);
  for (const p of [a, b]) {
    assert.equal(deadlineState(p.deadline, '2026-12-18'), 'closed');
    assert.equal(p.coverage.tuition, true);
    assert.equal(p.coverage.living, true);
    assert.equal(p.coverage.travel, null);
    assert.ok(p.textConditions.some(x => x.ru.includes('общую форму Cambridge Trust')));
  }
  assert.ok(b.textConditions.some(c => c.evidence.includes('Romanian Master of Mathematics')));
  assert.ok(!a.textConditions.some(c => c.evidence.includes('Olympiad')));
});

test('Манчестер: только иностранный гуманитарный конкурс, отдельная подача с оффером', () => {
  const p = read('manchester-humanitarian');
  assert.equal(deadlineState(p.deadline, '2026-12-18'), 'upcoming');
  assert.equal(deadlineState(p.deadline, '2027-06-30'), 'open');
  assert.equal(deadlineState(p.deadline, '2027-07-01'), 'closed');
  assert.equal(p.eligibility.citizenship.deny.length, 4);
  assert.equal(checkCitizenship({ citizenship: 'AF' }, p.eligibility.citizenship).status, 'fail');
  assert.equal(checkCitizenship({ citizenship: 'TJ' }, p.eligibility.citizenship).status, 'pass');
  assert.ok(p.textConditions.some(c => c.ru.includes('доход не даёт права подать')));
  assert.ok(p.textConditions.some(c => c.ru.includes('13 января 2027')));
});
