import test from 'node:test';
import assert from 'node:assert/strict';
import { toInternal, homeHash } from '../js/shell/routes.js';

test('новые разделы переводятся в нынешние внутренние адреса', () => {
  assert.equal(toInternal('#plan'), '#today');
  assert.equal(toInternal('#me'), '#route/files');
  assert.equal(toInternal('#me/что-угодно'), '#route/files');
  assert.equal(toInternal('#check'), '#profile');
});

test('цели и интервью', () => {
  assert.equal(toInternal('#plan/goals'), '#route/applications');
  assert.equal(toInternal('#plan/goal/kaist-ug'), '#route/applications');
  assert.equal(toInternal('#plan/goal/kaist%20ug/interview'), '#route/interview/kaist%20ug');
});

test('материалы', () => {
  assert.equal(toInternal('#plan/materials'), '#route');
  assert.equal(toInternal('#plan/materials/works'), '#route/work');
  assert.equal(toInternal('#plan/materials/stories'), '#route/stories');
  assert.equal(toInternal('#plan/materials/school'), '#route/school');
  assert.equal(toInternal('#plan/materials/recommenders'), '#route/recommenders');
});

test('неизвестный подадрес плана ведёт в «Сегодня»', () => {
  assert.equal(toInternal('#plan/xyz'), '#today');
});

test('старые и чужие адреса не трогаются', () => {
  for (const h of ['#today/work/a%20b', '#route/interview/x', '#program/x', '#country/KR', '#programs', '']) {
    assert.equal(toInternal(h), h);
  }
});

test('homeHash: куда вести с пустого адреса', () => {
  assert.equal(homeHash({ hasAnswers: false, hasGoals: false }), '');
  assert.equal(homeHash({ hasAnswers: true, hasGoals: false }), '#programs');
  assert.equal(homeHash({ hasAnswers: true, hasGoals: true }), '');
  assert.equal(homeHash({ hasAnswers: false, hasGoals: true }), '');
  assert.equal(homeHash({ hasAnswers: false, hasGoals: false, signedIn: true }), '#welcome');
});

test('запасные ветки: неизвестный материал, лишний хвост цели, косые черты на конце', () => {
  assert.equal(toInternal('#plan/materials/xyz'), '#route');
  assert.equal(toInternal('#plan/goal/kaist-ug/other'), '#route/applications');
  assert.equal(toInternal('#plan/'), '#today');
  assert.equal(toInternal('#me/'), '#route/files');
});

test('имена из Object.prototype не считаются материалами', () => {
  for (const name of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
    assert.equal(toInternal(`#plan/materials/${name}`), '#route');
  }
});
