import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { cardModel } from '../js/catalog/card-model.js';
import { evaluate } from '../js/catalog/verdict.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8'));
const { programs } = read('index.json');
const details = read('details.json');
const byId = new Map(programs.map((p) => [p.id, p]));
const profile = {
  citizenship: 'TJ', schoolCountry: 'TJ', schoolYears: 11, graduationYear: 2027, birthDate: '2009-03-01',
  gpa: { value: 4.7, scale: 'TJ_5' }, languageTests: [{ test: 'IELTS', score: 6.5 }], exams: [{ test: 'SAT', score: 1400 }],
};
const day = '2026-12-17';

function card(program) {
  const path = `conditions/${program.id}.json`;
  const generated = existsSync(new URL(`../data/${path}`, import.meta.url)) ? read(path) : {};
  return cardModel({ program, verdict: evaluate(profile, program, day) }, { ...details.programs[program.id], ...generated }, day);
}

test('карточки без порога в России, Беларуси, Казахстане и Азербайджане не отправляют уточнять 11 лет', () => {
  const countries = new Set(['RU', 'BY', 'KZ', 'AZ']);
  const misleading = /(?:11-летн[^.!?]*(?:уточнят|вопрос к при[её]мной))/i;
  const regional = programs.filter((program) => countries.has(program.hostCountry) && program.eligibility.schoolYears?.noLimit);
  assert.ok(regional.length > 30);
  assert.deepEqual(regional.filter((program) => card(program).more.attested.some((line) => misleading.test(line)))
    .map((program) => program.id), []);
  assert.ok(card(byId.get('amgu')).more.attested.some((line) => line.includes('аттестат о полном среднем образовании')));
  assert.ok(card(byId.get('bteu')).more.attested.some((line) => line.includes('9-летнего курса')));
});

test('явное требование 12 лет остаётся видимым, в том числе у региональной программы', () => {
  const kaist = byId.get('kaist');
  const rule = { notMeasured: true, askBelow: 12 };
  const program = { ...byId.get('amgu'), eligibility: { ...byId.get('amgu').eligibility, schoolYears: rule } };
  for (const example of [kaist, program]) {
    const reason = card(example).reasons.find((item) => item.field === 'schoolYears');
    assert.equal(reason?.code, 'schoolYears.ask-school', example.id);
    assert.match(reason.detail, /12 лет школы/);
  }
  const hard = { ...program, eligibility: { ...program.eligibility, schoolYears: { min: 12 } } };
  assert.equal(card(hard).reasons.find((item) => item.field === 'schoolYears')?.code, 'schoolYears.below-min');
});
