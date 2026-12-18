import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkCitizenship } from '../js/catalog/rules.js';
import { deadlineState } from '../js/lib/deadline.js';

const read = id => JSON.parse(readFileSync(new URL('../data/programs/' + id + '.json', import.meta.url)));
const citizens = (p, country) => checkCitizenship({ citizenship: country }, p.eligibility.citizenship).status;

test('К8С: межгосударственные квоты не открыты гражданам соседней страны', () => {
  for (const [id, eligible] of [
    ['kazakhstan-azerbaijan-bilateral', 'KZ'], ['belarus-kazakhstan-exchange', 'KZ'],
    ['belarus-presidential-grants-kg', 'KG'], ['mongolia-num-kyrgyz-grants', 'KG'],
    ['mongolia-kazakhstan-bilateral', 'KZ'],
  ]) {
    const p = read(id);
    assert.equal(citizens(p, eligible), 'pass');
    assert.equal(citizens(p, 'TJ'), 'fail');
    assert.equal(p.deadline.closes, null);
    assert.notEqual(p.coverage.living, true);
  }
});
test('К8С: у закрытых туров срок проверяют по набору, не по началу учёбы', () => {
  for (const id of ['thammasat-tisr-international', 'kmutt-pisp-architecture', 'siit-efs-u', 'mongolia-citi-international']) {
    assert.equal(deadlineState(read(id).deadline, '2026-12-18'), 'closed');
  }
  assert.equal(deadlineState(read('ubon-undergraduate-international').deadline, '2026-12-18'), 'open');
  assert.equal(read('ubon-undergraduate-international').coverage.travel, false);
  assert.equal(read('ubon-undergraduate-international').coverage.living, false);
});
test('К8С: помощь после зачисления не становится бесплатным входом, смешанные пакеты не дают обещания 100%', () => {
  for (const id of ['mongolia-glu-presidential', 'siit-need-undergraduates', 'bangkok-digital-gen-z', 'bangkok-buca-talent', 'kmutt-pisp-architecture']) {
    assert.notEqual(read(id).coverage.tuition, true);
  }
  const semi = read('chula-semi-tuition');
  assert.equal(semi.coverage.living, false);
  assert.equal(semi.coverage.travel, false);
  assert.equal(citizens(semi, 'TH'), 'fail');
  assert.equal(citizens(semi, 'KG'), 'pass');
  assert.equal(citizens(read('kmutt-international-kisp'), 'VN'), 'fail');
});
test('К8С: ежемесячная выплата без подтверждённого срока не означает полного покрытия проживания', () => {
  const bba = read('bangkok-super-bba');
  assert.equal(bba.coverage.living, null);
  assert.equal(bba.deadline.closes, '2027-02-28');
  assert.ok(bba.textConditions.some(({ evidence }) => evidence === 'a full one-year accommodation scholarship'));
  assert.ok(bba.textConditions.some(({ evidence }) => evidence === 'monthly allowance of 12,000 Baht'));
  const kisp = read('kmutt-international-kisp');
  assert.equal(kisp.coverage.living, null);
  assert.ok(kisp.textConditions.some(({ evidence }) => evidence.includes('8,000 THB/Month')));
});
test('К8С: девять конкурсов Bangkok University имеют девять отдельных официальных объявлений', () => {
  const entries = ['super-bba','creative','buca-talent','digital-cinema-dna','professional-excellence','digital-gen-z','esports','societal-environmental','global-talent'].map(x => read('bangkok-' + x));
  assert.equal(new Set(entries.map(p => p.applyUrl)).size, entries.length);
  assert.ok(entries.every(p => citizens(p, 'UZ') === 'pass' && p.level === 'bachelor'));
  assert.equal(read('bangkok-buca-talent').deadline.closes, null);
});
