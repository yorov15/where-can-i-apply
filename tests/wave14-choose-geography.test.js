import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { homeChoose } from '../js/today/home.js';
import { profileConflict, rememberProfileProblem } from '../js/profile/profile.js';

const { programs } = JSON.parse(readFileSync(new URL('../data/index.json', import.meta.url)));
const profile = { citizenship: 'TJ', schoolCountry: 'TJ', schoolYears: 11, graduationYear: 2027, birthDate: '2009-01-01',
  gpa: { value: 4.8, scale: 'TJ_5' }, languageTests: [], exams: [] };
const today = '2026-12-19';
const real = (...ids) => ids.map(id => programs.find(program => program.id === id));

test('география отделяет точные совпадения от вариантов, где надо уточнять условия', () => {
  const candidates = real('bowdoin-college', 'bit', 'duke-kunshan');
  const before = homeChoose({ ...profile, priorityCountries: ['CN', 'CN', 'JP'] }, candidates, today);
  assert.deepEqual(before.preferences.countries.map(({ country }) => country), ['CN', 'JP']);
  assert.equal(before.preferences.yes, 1);
  assert.deepEqual(before.preferences.rows.map(({ id }) => id), ['duke-kunshan']);
  assert.deepEqual(before.rows.map(({ id }) => id), ['duke-kunshan']);
  assert.equal(before.preferences.elsewhere.yes, 1);
  assert.deepEqual(before.preferences.elsewhere.rows.map(({ id }) => id), ['bowdoin-college']);

  const blocked = homeChoose({ ...profile, priorityCountries: ['CN'] }, candidates.filter(({ id }) => id !== 'duke-kunshan'), today);
  assert.equal(blocked.preferences.yes, 0);
  assert.deepEqual(blocked.rows, []);
  assert.equal(blocked.preferences.countries[0].check, 1);
  assert.equal(blocked.preferences.elsewhere.yes, 1);
  assert.deepEqual(blocked.preferences.changes.map(({ id }) => id), ['bit']);
});

test('прошедший срок не даёт совпадения, неизвестный не выдумывается', () => {
  const [x] = real('duke-kunshan');
  const target = { ...profile, priorityCountries: ['CN'] };
  assert.equal(homeChoose(target, [{ ...x, deadline: { closes: '2026-12-01', confidence: 'confirmed' } }], today).preferences.yes, 0);
  const res = homeChoose(target, [{ ...x, deadline: null }], today);
  assert.equal(res.preferences.yes, 1);
  assert.equal(res.preferences.rows[0].closes, null);
});

test('проверка невозможной даты не теряется при нормализации и не сохраняется в анкету', () => {
  assert.match(profileConflict({ ...profile, birthDate: '2018-07-01' }, today), /Проверь дату рождения/);
  const presented = { ...profile, birthDate: null };
  rememberProfileProblem(presented, 'Проверь дату рождения: год от 1985 до 2016');
  assert.match(profileConflict(presented, today), /1985 до 2016/);
  assert.equal(profileConflict(JSON.parse(JSON.stringify(presented)), today), null);
});
