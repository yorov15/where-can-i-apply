// Записи ученика не пропадают молча: битый раздел, старый формат, полная или
// запрещённая память браузера, две вкладки.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAccount, SYNC_META_KEY } from '../js/account/account.js';
import { loadRouteState, saveRouteState, setGoals, ROUTE_STATE_KEY } from '../js/route/route-state.js';
import { BROKEN_ROUTE_KEY } from '../js/route/route-state-core.js';
import { loadProfile, saveProfile, emptyProfile, STORAGE_KEY } from '../js/profile/profile.js';
import { clearOwn, safeStorage } from '../js/lib/storage.js';
import { evaluate } from '../js/catalog/verdict.js';
import { weekKey } from '../js/exams/study-plan.js';
import { pendingReview, reviewWeeks } from '../js/today/weekly-core.js';

function memory(initial = {}) {
  const data = { ...initial };
  return { data, getItem: key => (Object.hasOwn(data, key) ? data[key] : null), setItem: (key, value) => { data[key] = String(value); }, removeItem: key => { delete data[key]; } };
}
const route = over => ({ version: 2, goals: [], hoursPerWeek: 4, scores: {}, examDates: {}, examFormats: {}, retakeBuffers: {}, done: {}, weekPlan: {}, carryTasks: [], studyStarted: null, lastReview: null, statuses: {}, ...over });
const goalsIn = storage => JSON.parse(storage.getItem(ROUTE_STATE_KEY)).goals;
const profileIn = storage => JSON.parse(storage.getItem(STORAGE_KEY));
const offline = async () => ({ ok: false, status: 503 });
const tab = (storage, options = {}) => {
  const shown = [];
  return { shown, account: createAccount({ storage, fetcher: offline, apply: data => { shown.push(data); }, ...options }) };
};
const settle = () => new Promise(resolve => setTimeout(resolve, 5));

test('битый раздел не стирает цели, отметки и остальные записи', () => {
  const story = { id: 's', prompt: 'initiative', title: 'История', createdOn: '2026-12-01', updatedOn: '2026-12-01' };
  for (const broken of [
    { portfolio: { version: 9, experiences: [] } },
    { applications: { version: 1, materials: 'x', decisions: [] } },
    { applicationNotes: { version: 1, stories: [{ ...story, prompt: 'нет такого' }] } },
    { spotlight: { version: 1, goals: [] } },
  ]) {
    const text = JSON.stringify(route({ goals: ['kaist'], done: { 'doc:passport': '2026-12-01' }, ...broken }));
    const storage = memory({ [ROUTE_STATE_KEY]: text });
    tab(storage);
    const state = loadRouteState(storage);
    assert.deepEqual(state.goals, ['kaist'], Object.keys(broken)[0]);
    assert.deepEqual(state.done, { 'doc:passport': '2026-12-01' });
    assert.equal(saveRouteState(state, storage), true);
    assert.equal(storage.getItem(BROKEN_ROUTE_KEY), text, 'исходная запись отложена целиком');
  }
});

test('маршрут от более новой версии и нечитаемый текст откладываются, а не затираются', () => {
  for (const text of [JSON.stringify({ version: 3, goals: ['kaist'], done: {} }), '{"version":2,"goals":["ka']) {
    const storage = memory({ [ROUTE_STATE_KEY]: text });
    tab(storage);
    saveRouteState(loadRouteState(storage), storage);
    assert.equal(storage.getItem(BROKEN_ROUTE_KEY), text);
  }
});

test('после входа битый маршрут берётся из последней копии аккаунта', () => {
  const good = route({ goals: ['kaist'], done: { 'doc:passport': null } });
  const storage = memory({
    [ROUTE_STATE_KEY]: JSON.stringify(route({ goals: ['kaist'], portfolio: { version: 9 } })),
    [SYNC_META_KEY]: JSON.stringify({ owner: 'o', on: true, base: { rev: 'r', at: '2026-12-01T00:00:00Z', profile: null, route: good } }),
  });
  tab(storage);
  assert.deepEqual(loadRouteState(storage).done, { 'doc:passport': null });
});

test('анкета старого формата не роняет загрузку', () => {
  const load = value => loadProfile(memory({ [STORAGE_KEY]: JSON.stringify(value) }));
  assert.deepEqual(load({ citizenship: 'TJ', gpa: null, languageTests: null, exams: 'x', priorityCountries: {} }), { ...emptyProfile(), citizenship: 'TJ' });
  assert.deepEqual(load([1]), emptyProfile());
  assert.deepEqual(load({ languageTests: [null, { test: 'IELTS', overall: 6 }] }).languageTests, [{ test: 'IELTS', overall: 6 }]);
});

test('полная память: запись анкеты сообщает о неудаче, а не бросает', () => {
  const storage = { getItem: () => null, setItem() { throw new DOMException('full', 'QuotaExceededError'); }, removeItem() {} };
  assert.equal(saveProfile(emptyProfile(), storage), false);
  assert.equal(saveProfile(emptyProfile(), memory()), true);
});

test('память браузера запрещена или отсутствует: сайт работает до закрытия вкладки', () => {
  const thrower = {}; Object.defineProperty(thrower, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError'); } });
  for (const scope of [thrower, { localStorage: null }, {}]) {
    const storage = safeStorage(scope);
    assert.equal(storage.getItem('a'), null);
    storage.setItem('a', 1);
    assert.equal(storage.getItem('a'), '1');
    storage.removeItem('a');
    assert.equal(storage.getItem('a'), null);
    assert.equal(storage.temporary, true);
  }
  const real = memory();
  assert.equal(safeStorage({ localStorage: real }), real);
});

test('две вкладки без входа: правка соседней вкладки видна и не затирается', async () => {
  const storage = memory({ [ROUTE_STATE_KEY]: JSON.stringify(route({ goals: ['kaist'] })) });
  const first = tab(storage), second = tab(storage);
  first.account.storage.setItem(ROUTE_STATE_KEY, JSON.stringify(route({ goals: ['kaist', 'eth'] })));
  await second.account.changed(ROUTE_STATE_KEY);
  assert.deepEqual(second.shown.at(-1).route.goals, ['kaist', 'eth']);
});

test('вкладка спала и не видела события: запись объединяется, а не затирает', async () => {
  const start = route({ goals: ['kaist'], done: { a: '2026-12-01' } });
  const storage = memory({ [ROUTE_STATE_KEY]: JSON.stringify(start), [STORAGE_KEY]: JSON.stringify({ ...emptyProfile(), citizenship: 'TJ' }) });
  const first = tab(storage), second = tab(storage);
  first.account.storage.setItem(ROUTE_STATE_KEY, JSON.stringify(setGoals(start, ['kaist', 'eth'])));
  first.account.storage.setItem(STORAGE_KEY, JSON.stringify({ ...emptyProfile(), citizenship: 'TJ', schoolYears: 11 }));
  second.account.storage.setItem(ROUTE_STATE_KEY, JSON.stringify({ ...start, done: { ...start.done, b: '2026-12-02' } }));
  second.account.storage.setItem(STORAGE_KEY, JSON.stringify({ ...emptyProfile(), citizenship: 'TJ', birthDate: '2009-01-01' }));
  const merged = JSON.parse(storage.getItem(ROUTE_STATE_KEY));
  assert.deepEqual(merged.goals, ['kaist', 'eth']);
  assert.deepEqual(merged.done, { a: '2026-12-01', b: '2026-12-02' });
  assert.equal(profileIn(storage).schoolYears, 11);
  assert.equal(profileIn(storage).birthDate, '2009-01-01');
  // Экран догоняет, и следующая правка тоже ничего не теряет.
  second.account.storage.setItem(ROUTE_STATE_KEY, JSON.stringify({ ...start, done: { ...start.done, b: '2026-12-02', c: '2026-12-02' } }));
  assert.deepEqual(goalsIn(storage), ['kaist', 'eth']);
  await settle();
  assert.deepEqual(second.shown.at(-1).route.goals, ['kaist', 'eth']);
});

test('без связи отправка повторяется сама', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const storage = memory({ [SYNC_META_KEY]: JSON.stringify({ owner: 'o', on: true, base: null }) });
  let calls = 0;
  const account = createAccount({ storage, fetcher: async () => { calls += 1; throw new Error('offline'); } });
  await account.start();
  assert.equal(calls, 1);
  t.mock.timers.tick(31_000);
  await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
  assert.equal(calls, 2);
  account.logout();
});

test('анкета с мусором внутри полей не роняет подбор', () => {
  const storage = memory({ [STORAGE_KEY]: JSON.stringify({ citizenship: 'TJ', schoolCountry: 7, schoolYears: '11', birthDate: 20090505,
    gpa: { value: 4.8, scale: 'OLD_12' }, languageTests: ['IELTS', { test: 'IELTS', score: 6.5 }, { test: 'TOEFL_IBT', score: 'сто' }], exams: { SAT: 1400 } }) });
  const profile = loadProfile(storage);
  assert.equal(profile.citizenship, 'TJ');
  assert.deepEqual(profile.languageTests, [{ test: 'IELTS', score: 6.5 }]);
  assert.doesNotThrow(() => evaluate(profile, { eligibility: { gpa: { min: 70, scale: 'PERCENT' }, age: { max: 25 }, exam: { anyOf: [{ test: 'SAT', min: 1200 }] } } }, '2026-12-23'));
});

test('«Очистить» стирает все записи ученика, но не чужие ключи и не дневной предел', () => {
  const temporary = safeStorage({});
  for (const storage of [memory(), temporary]) {
    const own = ['eligibility-profile', 'eligibility-route', 'nerio-chat', 'nerio-activity-path-v1', 'nerio-essay-device', 'nerio-mentor'];
    for (const key of [...own, 'theme', 'nerio-chat-usage']) storage.setItem(key, '1');
    clearOwn(storage.data ? { ...storage, keys: () => Object.keys(storage.data) } : storage);
    for (const key of own) assert.equal(storage.getItem(key), null, key);
    assert.equal(storage.getItem('theme'), '1');
    assert.equal(storage.getItem('nerio-chat-usage'), '1');
  }
});

test('большой план не роняет итоги недели', () => {
  const task = { taskId: 'a', title: 'Перевод аттестата', kind: 'action', minutes: 30, done: false };
  const scores = Object.fromEntries(Array.from({ length: 4000 }, (_, at) => [`doc:${at}:${'x'.repeat(130)}`, null]));
  const storage = memory({ [ROUTE_STATE_KEY]: JSON.stringify(route({ goals: ['kaist'], done: scores, weekPlan: { [weekKey('2026-12-14')]: [task] } })) });
  const state = loadRouteState(storage);
  assert.ok(JSON.stringify(state).length > 500_000);
  assert.equal(pendingReview(state, '2026-12-23').unfinished.length, 1);
  assert.equal(reviewWeeks(state, '2026-12-23', ['a']).carryTasks.length, 1);
});
