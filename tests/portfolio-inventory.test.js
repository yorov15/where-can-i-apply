import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadRouteState, exportState, importState } from '../js/route/route-state.js';
import { saveExperience, answerSurvey, normalizePortfolio, portfolioOf } from '../js/portfolio/portfolio.js';
import { INVENTORY, nextQuestion, surveyProgress, recordStatus, inventoryOf } from '../js/portfolio/portfolio-inventory.js';
import { materialScreen, materialRows } from '../js/materials/portfolio-steps-view.js';

const TODAY = '2026-11-25';
const empty = () => loadRouteState({ getItem: () => null });
const draft = { id:'exp-d', title:'Учу младших математике', kind:'community', period:'2025 — сейчас', role:'Объясняю', proof:'person', goals:[] };

test('survey answers are stored, survive export and can be reset', () => {
  let state = answerSurvey(empty(), 'teach', 'yes');
  state = answerSurvey(state, 'family', 'no');
  assert.deepEqual(portfolioOf(state).survey, { teach:'yes', family:'no' });
  assert.deepEqual(importState(exportState(state)).portfolio.survey, { teach:'yes', family:'no' });
  const reset = answerSurvey(state, null);
  assert.equal(portfolioOf(reset).survey, undefined);
});

test('survey rejects unknown answers and broken ids', () => {
  assert.equal(answerSurvey(empty(), 'teach', 'maybe'), null);
  assert.equal(answerSurvey(empty(), '', 'yes'), null);
  assert.equal(normalizePortfolio({ version:1, experiences:[], survey:{ teach:'maybe' } }), null);
  assert.equal(normalizePortfolio({ version:1, experiences:[], survey:[] }), null);
});

test('proof kind is optional and must be known', () => {
  const saved = saveExperience(empty(), draft, TODAY);
  assert.equal(portfolioOf(saved).experiences[0].proof, 'person');
  const noProof = saveExperience(empty(), { ...draft, proof:'' }, TODAY);
  assert.equal(portfolioOf(noProof).experiences[0].proof, undefined);
  assert.equal(saveExperience(empty(), { ...draft, proof:'diploma' }, TODAY), null);
});

test('next question skips answered and postponed ones', () => {
  assert.equal(nextQuestion(undefined).id, 'teach');
  const portfolio = { survey:{ teach:'yes', family:'no' } };
  assert.equal(nextQuestion(portfolio).id, 'made');
  assert.equal(nextQuestion(portfolio, new Set(['made'])).id, 'award');
  const all = Object.fromEntries(INVENTORY.map(item => [item.id, 'no']));
  assert.equal(nextQuestion({ survey:all }), null);
  assert.deepEqual(surveyProgress(portfolio), { answered:2, total:INVENTORY.length });
});

test('inventory questions have unique ids and known kinds', () => {
  assert.equal(new Set(INVENTORY.map(item => item.id)).size, INVENTORY.length);
  for (const item of INVENTORY) {
    const saved = saveExperience(empty(), { ...draft, id:`exp-${item.id}`, kind:item.kind }, TODAY);
    assert.ok(saved, item.id);
  }
});

test('record status tells drafts and proof apart', () => {
  assert.deepEqual(recordStatus({ title:'x', proof:'none' }), { draft:true, proof:false });
  assert.deepEqual(recordStatus({ title:'x', result:'Сделал' }), { draft:false, proof:false });
  assert.deepEqual(recordStatus({ title:'x', url:'https://example.org' }), { draft:true, proof:true });
  assert.deepEqual(recordStatus({ title:'x', proof:'certificate' }), { draft:true, proof:true });
  const { records } = inventoryOf(saveExperience(empty(), draft, TODAY));
  assert.equal(records.length, 1);
  assert.equal(records[0].proof, true);
});

test('materials screen follows the address', () => {
  assert.equal(materialScreen('#route'), 'list');
  assert.equal(materialScreen('#route/needs'), 'gaps');
  assert.equal(materialScreen('#route/gaps'), 'gaps');
  assert.equal(materialScreen('#route/work'), 'work');
  assert.equal(materialScreen('#route/new'), 'work');
  assert.equal(materialScreen('#route/pack'), 'pack');
  assert.equal(materialScreen('#route/unknown'), 'list');
});

test('materials list counts what the student already has', () => {
  assert.deepEqual(materialRows(empty()).map(row => row[1]).slice(0, 3), ['Пока пусто', 'Что просят вузы и как написать', 'Пока пусто']);
  const [first] = materialRows(saveExperience(empty(), draft, TODAY));
  assert.deepEqual(first, ['Опыт и достижения', '1 запись', '#route/work']);
});
