import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const program = id => JSON.parse(readFileSync(new URL('../data/programs/' + id + '.json', import.meta.url)));
test('К1: разные двусторонние конкурсы не смешивают паспорт и оплату жилья', () => {
  const az = program('kyrgyzstan-azerbaijan-treaty');
  const tj = program('kazakhstan-tajikistan-treaty');
  const vn = program('kazakhstan-vietnam-treaty');
  assert.deepEqual(az.eligibility.citizenship.allow,['KG']);
  assert.deepEqual(tj.eligibility.citizenship.allow,['KZ']);
  assert.deepEqual(vn.eligibility.citizenship.allow,['KZ']);
  assert.equal(az.coverage.living,true);
  assert.equal(tj.coverage.living,false);
  assert.equal(vn.coverage.living,null);
  assert.equal(vn.coverage.travel,false);
  assert.equal(vn.deadline.closes,null);
});
test('К1: суммы фиксированных грантов не превращаются в обещание бесплатной учёбы и жилья', () => {
  for (const id of ['chongqing-mayor-cqnu','chengdu-belt-road','zhejiang-zstu-type-b']) {
    const p=program(id); assert.equal(p.coverage.living,null); assert.equal(p.coverage.tuition,null); assert.equal(p.deadline.closes,null);
  }
  assert.equal(program('yunnan-kunming-government').deadline.closes,'2027-01-31');
  assert.equal(program('hainan-government-hnu').deadline.closes,'2027-05-01');
});
test('К1: у ICESCO члены, не наблюдатели; IUT требует номинацию, не платную заявку', () => {
  const allow = program('uzbekistan-icesco').eligibility.citizenship.allow;
  for (const code of ['KG','KZ','TJ','UZ','AZ','SA']) assert.ok(allow.includes(code));
  assert.ok(!allow.includes('TM'));
  const p=program('bangladesh-oic-iut'); assert.equal(p.coverage.living,true);
  assert.ok(p.textConditions.some(c=>c.evidence.includes('Muslim applicants')));
  assert.ok(p.textConditions.some(c=>c.evidence.includes('nominating authority')));
});
