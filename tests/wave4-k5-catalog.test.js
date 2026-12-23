import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkCitizenship } from '../js/catalog/rules.js';
import { deadlineState } from '../js/lib/deadline.js';

const load = id => JSON.parse(readFileSync(new URL('../data/programs/' + id + '.json', import.meta.url)));
const citizen = (id, citizenship) => checkCitizenship({ citizenship }, load(id).eligibility.citizenship).status;
test('К5: паспорт, а не страна школы, открывает гранты Cardiff и Coventry в Казахстане', () => {
  for (const id of ['cardiff-kazakhstan-state', 'coventry-kazakhstan-foundation-grant']) {
    assert.equal(citizen(id, 'KZ'), 'pass');
    assert.equal(citizen(id, 'UZ'), 'fail');
  }
  assert.equal(load('cardiff-kazakhstan-state').deadline.closes, '2027-01-25');
  assert.equal(load('coventry-kazakhstan-foundation-grant').deadline.closes, null);
});
test('К5: конкурс РФ не путать с общим отбором и не продлевать дату финалом', () => {
  assert.equal(citizen('nstu-future-of-siberia-quota', 'RU'), 'fail');
  assert.equal(citizen('nstu-future-of-siberia-quota', 'TJ'), 'pass');
  assert.equal(load('nstu-future-of-siberia-quota').deadline.closes, '2027-01-17');
  assert.equal(load('kfu-foreign-subject-olympiads').deadline.closes, '2027-01-11');
  assert.equal(load('ranepa-foreign-quota-contest').deadline.closes, '2027-01-20');
  assert.equal(load('sutd-russia-culture-art-olympiad').coverage.tuition, null);
  for (const [id, opens] of [
    ['kfu-foreign-subject-olympiads', '2026-11-24'],
    ['nstu-future-of-siberia-quota', '2026-12-04'],
    ['ranepa-foreign-quota-contest', '2026-12-01'],
    ['sutd-russia-culture-art-olympiad', '2026-10-20'],
  ]) {
    const d = load(id).deadline;
    assert.equal(d.opens, opens, id);
    assert.equal(deadlineState(d, '2026-10-19'), 'upcoming', id);
    assert.equal(deadlineState(d, '2026-12-18'), 'open', id);
    assert.equal(deadlineState(d, '2027-02-01'), 'closed', id);
  }
});
test('К5: частичная скидка или ставка на год не становится полной оплатой диплома', () => {
  for (const id of ['mmu-international-merit', 'team-university-entry-merit',
    'reading-malaysia-high-achiever', 'nottingham-malaysia-high-achiever',
    'ucsi-trust-international-undergraduate', 'dku-internal-undergraduate']) {
    assert.equal(load(id).coverage.tuition, false, id);
  }
  for (const id of ['turin-tashkent-sat-grant', 'reading-malaysia-provost'])
    assert.equal(load(id).coverage.tuition, null, id);
  assert.equal(load('mdis-tashkent-ministry').coverage.tuition, null);
  const aiu = load('albukhary-international-scholarship');
  assert.equal(aiu.coverage.tuition, true);
  assert.equal(aiu.coverage.travel, false);
  assert.equal(aiu.eligibility.age.max, 20);
  assert.match(aiu.coverage.note.ru, /5 450/);
  assert.ok(aiu.textConditions.some(c => c.evidence.includes('Security Deposit (refundable)')));
});
