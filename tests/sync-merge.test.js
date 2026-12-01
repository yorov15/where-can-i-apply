import { test } from 'node:test';
import assert from 'node:assert/strict';
import { same, sameData, isEmptyLocal, merge3, mergeRoute, mergeProfile, decideSync } from '../js/account/sync-merge.js';
import { importState } from '../js/route/route-state.js';

const route = over => ({ version: 2, goals: [], hoursPerWeek: 4, scores: {}, examDates: {}, examFormats: {}, retakeBuffers: {}, done: {}, weekPlan: {}, carryTasks: [], studyStarted: null, lastReview: null, statuses: {}, ...over });
const EMPTY = { profile: null, route: null };
const W = '2026-W49';

test('сравнение: порядок ключей не важен, отметка без даты — не пустота', () => {
  assert.equal(same({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 }), true);
  assert.equal(same({ done: { a: null } }, { done: {} }), false);
  assert.equal(same([1, 2], [2, 1]), false);
  assert.equal(sameData({ profile: undefined, route: null }, EMPTY), true);
});

test('пустой браузер: анкета по умолчанию и автоматическая неделя пустоты не отменяют', () => {
  assert.equal(isEmptyLocal(EMPTY), true);
  assert.equal(isEmptyLocal({ profile: { citizenship: null, gpa: { value: null, scale: 'TJ_5' }, languageTests: [], exams: [], priorityCountries: [] },
    route: route({ studyStarted: '2026-11-30', weekPlan: { [W]: [] } }) }), true);
  assert.equal(isEmptyLocal({ profile: { gpa: { value: 4.5 } }, route: null }), false);
  assert.equal(isEmptyLocal({ profile: null, route: route({ examDates: { ielts: '2027-01-10' } }) }), false);
  assert.equal(isEmptyLocal({ profile: null, route: route({ portfolio: { version: 1, experiences: [], outcomes: [] } }) }), false);
});

test('снятая галочка и удалённая цель не возвращаются, чужие правки остаются', () => {
  const base = route({ goals: ['kaist', 'aalto'], done: { a: '2026-11-01', b: null } });
  const local = route({ goals: ['kaist'], done: { a: '2026-11-01', c: '2026-11-30' } });
  const server = route({ goals: ['kaist', 'aalto', 'elte'], done: { a: '2026-11-01', b: null, d: null }, hoursPerWeek: 6 });
  const merged = mergeRoute(base, local, server);
  assert.deepEqual(merged.goals, ['kaist', 'elte']);
  assert.deepEqual(merged.done, { a: '2026-11-01', c: '2026-11-30', d: null });
  assert.equal(merged.hoursPerWeek, 6);
});

test('галочка снята на другом устройстве: старый браузер её не возвращает', () => {
  const base = route({ done: { a: '2026-11-01' } });
  assert.deepEqual(mergeRoute(base, route({ done: { a: '2026-11-01' }, hoursPerWeek: 10 }), route()).done, {});
});

test('опыт в портфолио: правки разных записей и разных полей сливаются по id', () => {
  const exp = (id, title, extra = {}) => ({ id, title, ...extra });
  const base = { experiences: [exp('1', 'A', { text: 'x' }), exp('2', 'B')] };
  const local = { experiences: [exp('1', 'A!', { text: 'x' }), exp('2', 'B'), exp('3', 'C')] };
  const server = { experiences: [exp('1', 'A', { text: 'y' }), exp('4', 'D')] };
  assert.deepEqual(merge3(base, local, server).experiences, [exp('1', 'A!', { text: 'y' }), exp('3', 'C'), exp('4', 'D')]);
});

test('удалили здесь, а там правили — правка остаётся', () => {
  const base = { experiences: [{ id: '1', title: 'A' }] };
  assert.deepEqual(merge3(base, { experiences: [] }, { experiences: [{ id: '1', title: 'A2' }] }).experiences, [{ id: '1', title: 'A2' }]);
  assert.deepEqual(merge3(base, { experiences: [] }, base).experiences, []);
});

test('неделя: пустая неделя при открытии сайта не стирает задачи и отметки другого устройства', () => {
  const task = (id, over) => ({ taskId: id, title: id, done: false, ...over });
  const base = route({ weekPlan: { [W]: [task('t1'), task('t2')] } });
  const server = route({ weekPlan: { [W]: [task('t1', { done: true, completedAt: '2026-11-30' }), task('t2')] } });
  const during = mergeRoute(base, route({ weekPlan: { [W]: [] } }), server).weekPlan[W];
  assert.deepEqual(during, [task('t1', { done: true, completedAt: '2026-11-30' })]);
  // Новую неделю оба устройства собрали сами, общей истории у неё нет.
  const fresh = mergeRoute(route(), route({ weekPlan: { [W]: [task('t1')] } }), server).weekPlan[W];
  assert.deepEqual(fresh.map(item => [item.taskId, item.done]), [['t1', true], ['t2', false]]);
  // Снятая отметка задачи остаётся снятой.
  assert.equal(mergeRoute(server, route({ weekPlan: { [W]: [task('t1'), task('t2')] } }), server).weekPlan[W][0].done, false);
});

test('анкета: разные поля сливаются, одно и то же поле — из этого браузера, пустое не затирает', () => {
  const base = { citizenship: 'TJ', schoolYears: 11, birthDate: null, languageTests: [{ test: 'IELTS', score: 6 }] };
  const local = { ...base, schoolYears: 12, languageTests: [{ test: 'IELTS', score: 6 }, { test: 'SAT', score: 1300 }] };
  const server = { ...base, birthDate: '2009-01-01', languageTests: [{ test: 'IELTS', score: 7 }] };
  assert.deepEqual(mergeProfile(base, local, server), { citizenship: 'TJ', schoolYears: 12, birthDate: '2009-01-01',
    languageTests: [{ test: 'IELTS', score: 7 }, { test: 'SAT', score: 1300 }] });
  assert.equal(mergeProfile(null, { citizenship: null }, { citizenship: 'TJ' }).citizenship, 'TJ');
  assert.equal(mergeProfile(null, null, null), null);
});

test('первый вход: объединение без общей истории ничего не теряет', () => {
  const merged = mergeRoute(null, route({ goals: ['aalto'], done: { a: '2026-11-20', b: null }, dismissed: ['x'] }),
    route({ goals: ['kaist', 'aalto'], done: { a: '2026-11-10', c: '2026-11-25' }, dismissed: ['y'] }));
  assert.deepEqual(merged.goals, ['aalto', 'kaist']);
  assert.deepEqual(merged.done, { a: '2026-11-10', b: null, c: '2026-11-25' });
  assert.deepEqual(merged.dismissed, ['x', 'y']);
  assert.ok(importState(JSON.stringify(merged)), 'результат проходит проверку маршрута');
});

test('слияние не портит входные данные и устойчиво к повтору', () => {
  const base = route({ goals: ['a'] }), local = route({ goals: ['a', 'b'] }), server = route({ goals: ['a', 'c'], done: { x: null } });
  const before = JSON.stringify([base, local, server]);
  const once = mergeRoute(base, local, server);
  assert.equal(JSON.stringify([base, local, server]), before);
  assert.ok(same(mergeRoute(server, once, server), once));
});

test('решение: все исходы', () => {
  const user = 'me';
  const A = { profile: { citizenship: 'TJ' }, route: route({ goals: ['aalto'] }) };
  const B = { profile: { citizenship: 'TJ' }, route: route({ goals: ['aalto', 'kaist'] }) };
  const doc = (data, rev) => ({ ...data, rev });
  const decide = options => { const { action, reason } = decideSync({ user, ...options }); return reason ? `${action}:${reason}` : action; };
  assert.equal(decide({ local: EMPTY, server: null }), 'none');
  assert.equal(decide({ local: A, server: null }), 'push');
  assert.equal(decide({ local: EMPTY, server: doc(A, '1') }), 'adopt');
  assert.equal(decide({ local: A, server: doc(A, '1') }), 'none');
  assert.equal(decide({ local: A, server: doc(B, '1') }), 'ask:both');
  assert.equal(decide({ local: A, server: null, owner: 'other' }), 'ask:other');
  assert.equal(decide({ local: A, server: doc(A, '1'), owner: 'other' }), 'ask:other');
  assert.equal(decide({ local: EMPTY, server: doc(A, '1'), owner: 'other', base: doc(B, '0') }), 'adopt');
  assert.equal(decide({ local: B, server: doc(A, '1'), owner: user, base: doc(A, '1') }), 'push');
  assert.equal(decide({ local: A, server: doc(B, '2'), owner: user, base: doc(A, '1') }), 'adopt');
  assert.equal(decide({ local: { ...A, profile: { citizenship: 'UZ' } }, server: doc(B, '2'), owner: user, base: doc(A, '1') }), 'merge');
  assert.equal(decide({ local: A, server: null, owner: user, base: doc(A, '1') }), 'deleted');
  assert.equal(decide({ local: { profile: A.profile, route: null }, server: doc(A, '1'), owner: user, base: doc(A, '1') }), 'adopt');
});
