import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { evaluate } from '../js/catalog/verdict.js';
import { headline, bucketOf, reasonText } from '../js/catalog/wording.js';
import { validateRequest } from '../api/_explain-core.js';
import { matchesFilter } from '../js/catalog/filter.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8'));
const index = read('index.json');
const byId = (id) => index.programs.find((p) => p.id === id);
const me = {
  citizenship: 'TJ', schoolCountry: 'TJ', schoolYears: 11, graduationYear: 2027, birthDate: '2009-03-01',
  gpa: { value: 4.7, scale: 'TJ_5' }, languageTests: [{ test: 'IELTS', score: 6.5 }], exams: [{ test: 'SAT', score: 1400 }],
};
const today = '2026-12-07';
const WOMEN = ['barnard-college', 'bryn-mawr-college', 'ewha', 'mount-holyoke-college', 'princess-nourah-external', 'smith-college', 'sookmyung', 'wellesley-college'];

test('женский вуз никогда не «Подходишь», и это сказано в заголовке', () => {
  for (const id of WOMEN) {
    const program = byId(id);
    const verdict = evaluate(me, program, today);
    assert.notEqual(verdict.status, 'yes', id);
    assert.ok(verdict.reasons.some((r) => r.code === 'gender.women-only'), id);
    assert.notEqual(bucketOf(verdict), 'likely', id);
    if (verdict.status !== 'no') assert.match(headline(verdict, program), /^Женский вуз/, id);
  }
  assert.deepEqual(index.programs.filter((p) => p.womenOnly).map((p) => p.id).sort(), WOMEN);
});

test('11 лет школы там, где источник называет 12: «спроси», а не «похоже, можно»', () => {
  for (const id of ['kaist', 'snu-korea', 'yonsei', 'washu', 'um-malaya', 'nucb', 'chung-ang', 'dgist', 'gist-korea', 'solbridge']) {
    const program = byId(id);
    const verdict = evaluate(me, program, today);
    const reason = verdict.reasons.find((r) => r.field === 'schoolYears');
    assert.equal(reason?.code, 'schoolYears.ask-school', id);
    assert.equal(bucketOf(verdict), verdict.status, id);
    assert.match(reasonText(reason).detail, /не отказ/);
    const twelve = evaluate({ ...me, schoolYears: 12 }, program, today);
    assert.ok(!twelve.reasons.some((r) => r.field === 'schoolYears'), id);
  }
});

test('объяснялка принимает причины по экзамену и женскому вузу', () => {
  const details = read('details.json');
  for (const id of ['barnard-college', 'kaist']) {
    const program = byId(id);
    const { reasons } = evaluate({ ...me, exams: [] }, program, today);
    const got = validateRequest({ programId: id, reasons }, index, details);
    assert.equal(got.ok, true, id);
  }
  for (const program of index.programs) {
    const { reasons } = evaluate({ ...me, exams: [], languageTests: [] }, program, today);
    if (reasons.length > 8) continue;
    assert.equal(validateRequest({ programId: program.id, reasons }, index, details).ok, true, program.id);
  }
});

test('ни одна корейская программа не выглядит «похоже, можно» после 11 лет школы', () => {
  const korea = index.programs.filter((p) => p.hostCountry === 'KR');
  for (const program of korea) assert.notEqual(bucketOf(evaluate(me, program, today)), 'likely', program.id);
});

test('К16: Hanseo и Utah Asia Campus не выдают 12 лет за условие вуза', () => {
  for (const id of ['hanseo-aviation-languages','hanseo-it','hanseo-korean-studies','hanseo-robotics',
    'utah-asia-horizon-film','utah-asia-horizon-electrical']) {
    const prog = byId(id);
    const issue = evaluate(me, prog, today).reasons.find(r => r.field === 'schoolYears');
    assert.equal(issue?.code, 'schoolYears.verify-recognition', id);
    assert.match(reasonText(issue).detail, /требует|просит/);
    assert.doesNotMatch(reasonText(issue).detail, /12/u);
    assert.ok(!evaluate({...me, schoolYears:12}, prog, today).reasons.some(r => r.code === issue.code), id);
  }
});

test('поиск понимает страну по-английски и вуз по-русски', () => {
  const find = (query) => index.programs.filter((p) => matchesFilter({ title: p.name.ru, orig: p.name.orig ?? '', country: p.hostCountry, kind: p.kind, bucket: 'all' }, { query, bucket: 'all' }));
  assert.equal(find('Korea').length >= index.programs.filter((p) => p.hostCountry === 'KR').length, true);
  assert.equal(find('Japan').length >= index.programs.filter((p) => p.hostCountry === 'JP').length, true);
  assert.deepEqual(find('кайст').map((p) => p.id), ['kaist']);
});
