import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deadlineState } from '../js/lib/deadline.js';

const load = id => JSON.parse(readFileSync(new URL(`../data/programs/${id}.json`, import.meta.url), 'utf8'));

test('К8: срок и цена подготовки в Праге не становятся сроком и ценой бакалавриата', () => {
  const p = load('ctu-prague-czech');
  assert.equal(deadlineState(p.deadline, '2027-04-30'), 'unknown');
  assert.equal(p.coverage.tuition, true);
  assert.equal(p.coverage.living, false);
  assert.ok(p.textConditions.some(c => c.ru.includes('4150 евро') && c.ru.includes('150 евро')));
  assert.ok(p.textConditions.some(c => c.ru.includes('30 августа') && c.ru.includes('ВНЖ')));
});

test('К8: сроки программы, языкового теста и визовой подачи различаются', () => {
  assert.equal(load('ostrava-czech-foreigners').deadline.closes, '2027-03-15');
  assert.equal(load('pardubice-biomaterials').deadline.closes, '2027-03-31');
  const visa = load('sua-nitra-agriculture');
  assert.equal(visa.deadline.closes, '2027-03-30');
  assert.ok(visa.textConditions.some(c => c.ru.includes('30 апреля')));
  const p = load('uniza-informatics');
  assert.equal(p.deadline.closes, '2027-03-31');
  assert.ok(p.textConditions.some(c => c.ru.includes('3 июня')));
});

test('К8: Жилина сохраняет разные правила факультетов и стоимость заявления', () => {
  const fees = { 'computer-design': 20, 'biomedical-engineering': 25, geodesy: 35,
    'crisis-management': 30, informatics: 20, 'cultural-heritage': 20 };
  const sources = new Set();
  for (const [route, fee] of Object.entries(fees)) {
    const p = load('uniza-' + route);
    assert.equal(p.textConditions.find(c => c.fee)?.fee.amount, fee);
    assert.equal(p.coverage.tuition, true);
    assert.notEqual(p.coverage.living, true);
    sources.add(p.source.url);
  }
  assert.equal(sources.size, 6);
  assert.match(load('uniza-biomedical-engineering').eligibility.language.evidence, /B1/);
  assert.ok(load('uniza-rail-transport').textConditions.some(c => c.ru.includes('50 евро') && c.ru.includes('40 евро')));
});
