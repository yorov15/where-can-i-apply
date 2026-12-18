import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evaluate } from '../js/catalog/verdict.js';
import { deadlineState, nextIntake } from '../js/lib/deadline.js';

const catalog = JSON.parse(readFileSync(new URL('../data/index.json', import.meta.url))).programs;
const program = id => catalog.find(row => row.id === id);
const pupil = {
  citizenship: 'TJ', schoolCountry: 'TJ', schoolYears: 11, graduationYear: 2027,
  birthDate: '2009-02-01', gpa: { value: 5, scale: 'TJ_5' }, languageTests: [],
};
const checkedOn = '2026-12-18';

test('региональная стипендия не подтверждает поступление с 11-летним аттестатом', () => {
  for (const id of ['er-go-emilia-romagna', 'edisu-piemonte', 'napoli-scuola-meridionale', 'bologna-collegio-superiore']) {
    const value = evaluate(pupil, program(id), checkedOn);
    assert.equal(value.status, 'check', id);
    assert.ok(value.reasons.some(r => r.field === 'schoolYears' && r.status === 'unknown'), id);
    assert.ok(value.reasons.some(r => r.field === 'language' && r.status === 'unknown'), id);
  }
});

test('опубликованный срок гранта не продлевает закрытый вход на Global Studies', () => {
  const p = program('maastricht-global-studies');
  assert.equal(deadlineState(p.deadline, checkedOn), 'closed');
  assert.equal(p.deadline.closes, '2026-12-10');
  assert.notEqual(evaluate(pupil, p, checkedOn).status, 'yes');
});

test('зарубежный тариф UCL и польское происхождение нельзя вывести из паспорта Таджикистана', () => {
  for (const id of ['ucl-global-undergraduate', 'anders-nawa']) {
    assert.ok(evaluate(pupil, program(id), checkedOn).reasons.some(r => r.field === 'citizenship' && r.status === 'unknown'), id);
  }
});

test('первый опубликованный конкурс в Сучаве не предсказывает новый срок через год', () => {
  const p = program('suceava-study-in-bukovina');
  assert.equal(deadlineState(p.deadline, checkedOn), 'upcoming');
  assert.equal(nextIntake(p.deadline, '2027-07-01'), null);
  assert.equal(evaluate({ ...pupil, citizenship: 'FR' }, p, checkedOn).status, 'no');
  assert.ok(evaluate(pupil, p, checkedOn).reasons.some(r => r.field === 'language' && r.status === 'unknown'));
});
