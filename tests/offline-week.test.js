import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saveOfflineWeek, loadOfflineWeek, clearOfflineWeek } from '../js/today/offline-week-view.js';

const start = '2027-01-04', end = '2027-01-10';
const week = { start, end, tasks: [
  { taskId: 'a', title: 'Запросить табель', minutes: 25, done: true, day: start, note: 'Чужой текст из материалов' },
  { taskId: 'b', title: 'Проверить подачу', minutes: 30, done: false },
  { taskId: 'plan:a:offer:condition', title: 'Личные условия оффера', minutes: 5 },
  { taskId: 'unfamiliar', privateAction: true, title: 'Закрытая заметка', minutes: 5 },
] };
const mock = () => {
  const items = new Map();
  return { items, setItem: items.set.bind(items), getItem: key => items.get(key) ?? null, removeItem: key => items.delete(key) };
};
test('снимок воспроизводит точные заголовки, минуты, дни и галочки; остальное не сохраняет', () => {
  const store = mock();
  assert.equal(saveOfflineWeek(store, week, task => task.title), true);
  assert.deepEqual(loadOfflineWeek(store), { v: 1, start, end, tasks: [
    { title: 'Запросить табель', minutes: 25, done: true, day: start },
    { title: 'Проверить подачу', minutes: 30, done: false, day: null },
  ] });
  assert.doesNotMatch(JSON.stringify([...store.items]), /Чужой текст|оффера|Закрытая заметка|condition/);
  clearOfflineWeek(store);
  assert.equal(loadOfflineWeek(store), null);
});
test('вход, выход и испорченная запись аккаунта не раскрывают чужую или старую копию', () => {
  for (const meta of [{ owner: 'old' }, { owner: 'active', on: true }, { out: true }, null, false, ['bad']]) {
    const storage = mock();
    saveOfflineWeek(storage, week, task => task.title);
    storage.setItem('nerio-sync', JSON.stringify(meta));
    assert.equal(loadOfflineWeek(storage), null);
    assert.equal(storage.items.has('nerio-offline-week'), false);
    assert.equal(saveOfflineWeek(storage, week, task => task.title), false);
  }
});
test('пустая и повреждённая копии не выдаются за сохранённый план', () => {
  const storage = mock();
  saveOfflineWeek(storage, week, task => task.title);
  assert.equal(saveOfflineWeek(storage, { start, end, tasks: [] }, task => task.title), false);
  assert.equal(loadOfflineWeek(storage), null);
  storage.setItem('nerio-offline-week', '{"v":1,"start":"2027-01-04","end":"2027-01-10","tasks":[{"title":"Текст","minutes":-1,"done":true}]}');
  assert.equal(loadOfflineWeek(storage), null);
});
