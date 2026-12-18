import test from 'node:test';
import assert from 'node:assert/strict';
import { firstPathStep, toInternal } from '../js/shell/routes.js';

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

test('новый адрес недели и прежние первые экраны — тот же #today', () => {
  for (const hash of ['#week', '#welcome', '#start']) assert.equal(toInternal(hash), '#today');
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

test('первый путь идёт от анкеты к делу и не захватывает старые ссылки', () => {
  const start = { guiding: true, hasGoals: false };
  const planned = { ...start, hasGoals: true };
  assert.equal(firstPathStep('profile', '#profile', start), 1);
  assert.equal(firstPathStep('answer', '#programs', start), 2);
  assert.equal(firstPathStep('program', '#program/a', start), 2);
  assert.equal(firstPathStep('program', '#country/jp', start), 0);
  assert.equal(firstPathStep('route', '#route/preparation', start), 0);
  assert.equal(firstPathStep('route', '#route/preparation', planned), 3);
  assert.equal(firstPathStep('route', '#route/nero', planned), 0);
  assert.equal(firstPathStep('today', '#today/work/a', planned), 0);
  assert.equal(firstPathStep('today', '#today', planned), 4);
  assert.equal(firstPathStep('today', '', { ...planned, guiding: false }), 0);
});
