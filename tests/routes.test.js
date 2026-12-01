import test from 'node:test';
import assert from 'node:assert/strict';
import { toInternal } from '../js/shell/routes.js';

test('новые разделы переводятся в нынешние внутренние адреса', () => {
  assert.equal(toInternal('#plan'), '#route/preparation');
  assert.equal(toInternal('#nero'), '#route/nero');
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

test('неизвестный подадрес плана ведёт в «План»', () => {
  assert.equal(toInternal('#plan/xyz'), '#route/preparation');
});

test('старые и чужие адреса не трогаются', () => {
  for (const h of ['#today/work/a%20b', '#route/interview/x', '#program/x', '#country/KR', '#programs', '']) {
    assert.equal(toInternal(h), h);
  }
});

test('прежние первые экраны — теперь Главная', () => {
  for (const hash of ['#welcome', '#start']) assert.equal(toInternal(hash), '#today');
});

test('запасные ветки: неизвестный материал, лишний хвост цели, косые черты на конце', () => {
  assert.equal(toInternal('#plan/materials/xyz'), '#route');
  assert.equal(toInternal('#plan/goal/kaist-ug/other'), '#route/applications');
  assert.equal(toInternal('#plan/'), '#route/preparation');
  assert.equal(toInternal('#me/'), '#route/files');
});

test('имена из Object.prototype не считаются материалами', () => {
  for (const name of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
    assert.equal(toInternal(`#plan/materials/${name}`), '#route');
  }
});
