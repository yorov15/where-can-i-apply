import test from 'node:test';
import assert from 'node:assert/strict';
import { preparePlanCalendar, weekCalendarEvents } from '../js/today/week-calendar.js';

const today = '2026-12-15';
const now = Date.parse('2026-12-15T09:00:00Z');
const week = { start: '2026-12-14', end: '2026-12-20', tasks: [
  { taskId: 'booked', title: 'Чтение', day: '2026-12-16', minutes: 30 },
  { taskId: 'held', title: 'Аудирование', minutes: 25 },
  { taskId: 'done', title: 'Пройдено', done: true },
  { taskId: 'stale', title: 'Архив', archived: true },
  { taskId: 'personal-plan', title: 'Секретный текст личного проекта', kind: 'portfolio', experienceId: 'personal-work', day: '2026-12-17', minutes: 50, url: 'https://example.com/secret' },
  { taskId: 'offer', title: 'Номер документа TA-1000', privateAction: true, dueOn: '2026-12-19' },
  { taskId: 'expired', title: 'Старое условие из письма', privateAction: true, dueOn: '2026-12-14' },
] };
const goal = deadline => ({ id: 'jp', title: 'Подать заявку', kind: 'apply', programIds: ['jp'],
  due: '2026-12-15', dueKind: 'application', dueAt: deadline, members: [{ programId: 'jp', name: 'Программа A' }],
  detail: 'Пользовательская заметка и телефон 12345.' });

test('week calendar keeps chosen days; undated tasks are one labelled checklist, not fabricated dates', () => {
  const rows = weekCalendarEvents(week, { steps: [] }, [], today);
  assert.equal(rows.find(row => row.id === 'study-booked').date, '2026-12-16');
  assert.equal(rows.find(row => row.id === 'study-personal-plan').title, 'Шаг личной работы');
  assert.equal(rows.find(row => row.id === 'study-personal-plan').url, null);
  assert.equal(rows.find(row => row.id === 'private-week-offer').date, '2026-12-19');
  const list = rows.find(row => row.id === 'week-undated-2026-12-14');
  assert.equal(list.date, '2026-12-20');
  assert.match(list.description, /не срок отдельного дела/);
  assert.match(list.description, /Аудирование/);
  assert.doesNotMatch(JSON.stringify(rows), /Пройдено|Архив|TA-1000|example\.com|Старое условие|Секретный текст/);
});

test('local export contains official time, only current items, standard folded alarms and no private text', () => {
  const route = { steps: [goal('2026-12-15T14:00:00+02:00'), { ...goal('2026-12-15T10:00:00+02:00'), id: 'old' }] };
  const { text, events } = preparePlanCalendar({ route, plans: {}, tracks: {}, urls: { jp: 'https://example.edu/apply' }, week, today, now });
  assert.equal(events, 5);
  assert.match(text, /DTSTART:20261215T120000Z/);
  assert.doesNotMatch(text, /DTSTART:20261215T080000Z|телефон 12345|TA-1000|example\.com/);
  assert.match(text, /URL:https:\/\/example\.edu\/apply/);
  assert.match(text.replace(/\r\n /g, ''), /Программа A/);
  for (const day of [14, 7, 2]) assert.equal((text.match(new RegExp(`TRIGGER:-P${day}D`, 'g')) ?? []).length, events);
  assert.match(text, /TRANSP:TRANSPARENT/);
  for (const line of text.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75);
});

test('a chosen task does not duplicate the same dated route action', () => {
  const scheduled = { ...week, tasks: [{ taskId: 'work', routeId: 'prep', title: 'Оплатить', day: '2026-12-15' }] };
  assert.deepEqual(weekCalendarEvents(scheduled, { steps: [] }, [{ id: 'route-prep', date: '2026-12-15' }], today), []);
});
