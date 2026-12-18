import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { deadlineState } from '../js/lib/deadline.js';

const program = id => JSON.parse(readFileSync(
  fileURLToPath(new URL('../data/programs/' + id + '.json', import.meta.url)), 'utf8',
));

test('ICCR A1206: соглашение о сотрудничестве не обещает квоту и билет на новый набор', () => {
  const p = program('iccr-radhakrishnan-cultural-exchange');
  assert.equal(p.eligibility.citizenship.notMeasured, true);
  assert.equal(p.coverage.tuition, true);
  assert.equal(p.coverage.living, false);
  assert.equal(p.coverage.travel, null);
  assert.equal(p.deadline.closes, null);
  assert.ok(p.textConditions.some(c => c.evidence.includes('Cultural Exchange Program from 2026-2030')));
  assert.notEqual(p.id, 'iccr-india');
});

test('Саудовская Аравия: полное обучение не превращается в гарантированное покрытие любых расходов', () => {
  for (const id of ['qassim-external-sharia', 'king-khalid-usul-al-din', 'northern-borders-islamic-studies']) {
    const p = program(id);
    assert.equal(p.coverage.tuition, true);
    assert.equal(p.coverage.travel, true);
    assert.notEqual(p.coverage.living, true);
    assert.equal(p.deadline.closes, null);
  }
  assert.match(program('king-khalid-usul-al-din').eligibility.language.evidence, /Language : Arabic/);
  assert.equal(program('northern-borders-islamic-studies').eligibility.language, null);
});

test('Словакия: язык, отдельный сбор и окончание приёма проверяются по выбранной специальности', () => {
  const p = program('trnava-social-work');
  assert.match(p.eligibility.language.evidence, /graduation exam in Slovak or Czech/);
  assert.ok(p.textConditions.some(c => c.evidence.includes('minimum score of 60%')));
  assert.equal(p.textConditions.find(c => c.fee).fee.amount, 51);
  assert.equal(p.coverage.tuition, true);
  assert.notEqual(p.coverage.living, true);
  assert.equal(p.deadline.closes, '2027-03-31');
  assert.match(program('kosice-veterinary-nursing').eligibility.language.evidence, /minimum level of B1/);
  assert.equal(deadlineState(program('banska-arts-theatre').deadline, '2026-12-18'), 'open');
});

test('Чехия: срок основного тура в Йиглаве не сдвигается на дополнительный; в Опаве срока нет', () => {
  const p = program('jihlava-applied-engineering');
  assert.equal(p.deadline.closes, '2027-05-12');
  assert.ok(p.textConditions.some(c => c.evidence.includes('Round 2 (supplemental)')));
  assert.match(p.eligibility.language.evidence, /prove their knowledge of the Czech language/);
  assert.equal(program('silesian-opava-czech-literature').deadline.closes, null);
  assert.equal(program('vse-prague-international-relations').deadline.closes, '2027-04-30');
});
