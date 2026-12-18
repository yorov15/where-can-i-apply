import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evaluate } from '../js/catalog/verdict.js';
import { costText, feeCell, feeOf, planCost } from '../js/catalog/cost.js';
import { validateRequest, verdictWord } from '../api/_explain-core.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8'));
const id = 'ntu-science-technology-scholarship';
const index = read('index.json');
const program = index.programs.find((entry) => entry.id === id);
const extra = read(`conditions/${id}.json`);
const regular = index.programs.find((entry) => entry.id === 'ntu-singapore');
const baseDetails = read('details.json');
const details = {
  ...baseDetails,
  conditions: { [id]: extra.textConditions, [regular.id]: read(`conditions/${regular.id}.json`).textConditions },
  programs: { ...baseDetails.programs, [id]: { ...baseDetails.programs[id], textConditions: extra.textConditions } },
};

test('NTU: сингапурское гражданство исключено, регион не сводится к пяти школам', () => {
  for (const citizenship of ['CN', 'MN', 'TJ', 'UZ', 'KG', 'KZ', 'TM', 'US', 'SG']) {
    const expected = citizenship === 'SG';
    const verdict = evaluate({ citizenship, schoolCountry: 'KZ', schoolYears: 12, graduationYear: 2027 }, program);
    assert.equal(verdict.status, expected ? 'no' : 'check', citizenship);
    const reason = verdict.reasons.find((item) => item.field === 'citizenship');
    assert.equal(reason.code, expected ? 'citizenship.denied' : 'citizenship.not-measured', citizenship);
    const result = validateRequest({ programId: id, reasons: verdict.reasons }, index, details);
    assert.equal(result.ok, true, citizenship);
    assert.equal(verdictWord(result.value.reasons), expected ? 'сейчас нельзя' : 'можно, но сначала надо проверить условия', citizenship);
  }
});

test('NTU: общий срок не подменяет разные окна; NIS не подменяет обычный аттестат', () => {
  assert.equal(program.deadline.closes, null);
  const texts = extra.textConditions.map((entry) => entry.ru);
  assert.ok(texts.some((t) => /NIS Grade 12/.test(t) && /все предметы с оценкой A/.test(t) && /без дополнительных AP/.test(t)));
  assert.ok(texts.some((t) => /NIS Grade 12/.test(t) && /20 января 2027/.test(t)));
  assert.ok(texts.some((t) => /IB/.test(t) && /19 марта 2027/.test(t)));
});

test('NTU: 25 SGD за бакалавриат не превращаются в второй взнос за стипендию', () => {
  assert.equal(feeCell(feeOf(extra)), 'Не указан');
  assert.ok(extra.textConditions.some((item) => item.kind === 'steps' && /S\$25/.test(item.ru) && /не второй платёж/.test(item.ru)));
  assert.equal(planCost([program], details).unknown.length, 1);
  const cost = planCost([regular, program], details);
  assert.deepEqual(cost.totals, [{ currency: 'SGD', amount: 25 }]);
  assert.match(costText(cost), /Плата за подачу: 25\s+сингапурских долл/);
});
