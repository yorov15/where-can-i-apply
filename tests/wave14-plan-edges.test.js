import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { emptyProfile, profileConflict, profileReady } from '../js/profile/profile.js';
import { homePlan, homeChoose, missingPlanAnswers } from '../js/today/home.js';

const { programs } = JSON.parse(readFileSync(new URL('../data/index.json', import.meta.url)));
const profile = { ...emptyProfile(), citizenship: 'TJ', schoolCountry: 'TJ', schoolYears: 11,
  graduationYear: 2027, birthDate: '2009-01-01', gpa: { value: 4.8, scale: 'TJ_5' } };

test('пустая или частичная анкета просит только основные поля', () => {
  assert.equal(profileReady(emptyProfile()), false);
  assert.deepEqual(missingPlanAnswers(emptyProfile()), ['гражданство', 'страна школы', 'число лет школы', 'год выпуска']);
  assert.deepEqual(missingPlanAnswers({ ...emptyProfile(), graduationYear: 2027 }), ['гражданство', 'страна школы', 'число лет школы']);
  assert.deepEqual(missingPlanAnswers({ ...profile, birthDate: null }), []);
});

test('показываем только действительное противоречие, не ошибку для выпускника', () => {
  assert.match(profileConflict({ ...profile, birthDate: '2014-01-01', graduationYear: 2024 }), /лет от рождения меньше/);
  assert.equal(profileConflict({ ...profile, graduationYear: 2025, citizenship: 'KZ' }), null);
  assert.equal(profileConflict({ ...profile, birthDate: null }), null);
});

const goal = (id, closes, confidence = 'confirmed', state = 'closed') => ({ id, name: id, deadline: { closes, confidence, state } });
const modelAt = (goals, routeState = {}) => homePlan({ steps: [] }, { route: { goals }, today: '2027-07-01', routeState });
test('2028 — ориентир только когда все несданные цели имеют прошедший подтверждённый срок', () => {
  const past = [goal('a', '2027-01-14'), goal('b', '2027-06-11')];
  assert.deepEqual(modelAt(past).nextCycle, { year: 2028, goals: [{ id: 'a', name: 'a' }, { id: 'b', name: 'b' }] });
  for (const unresolved of [goal('c', null, null, 'unknown'), goal('c', '2027-04-08', 'expected'), goal('c', '2027-09-08', 'confirmed', 'due')]) {
    assert.equal(modelAt([...past, unresolved]).nextCycle, null);
  }
  const sent = { statuses: { a: { status: 'submitted' }, b: { status: 'answered' } } };
  assert.equal(modelAt(past, sent).nextCycle, null);
  assert.equal(modelAt([goal('a', '2027-07-01', 'confirmed', 'due')]).nextCycle, null);
  assert.equal(modelAt([goal('a', '2027-07-01')]).nextCycle.year, 2028);
});

test('нет подходящего варианта: реальное требование и следующий шаг, не обещание', () => {
  const catalog = programs.filter(pr => pr.id === 'bit');
  const before = homeChoose(profile, catalog, '2026-12-19');
  assert.equal(before.yes, 0);
  assert.equal(before.changes.length, 1);
  assert.match(before.changes[0].reason, /IELTS от 6/);
  assert.match(before.changes[0].action, /сертификат/);
  const after = homeChoose({ ...profile, languageTests: [{ test: 'IELTS', score: 6 }] }, catalog, '2026-12-19');
  assert.equal(after.yes, 1);
  assert.deepEqual(after.changes, []);
  const changedCountry = homeChoose(profile, [{ ...catalog[0], eligibility: { ...catalog[0].eligibility, citizenship: { anyOf: ['US'], only: ['US'] } } }], '2026-12-19');
  assert.equal(changedCountry.changes.length, 0);
});
