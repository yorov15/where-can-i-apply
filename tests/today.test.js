import test from 'node:test';
import assert from 'node:assert/strict';
import { todayModel } from '../js/today/today-view.js';

const today = '2026-10-27';
const goal = (id, closes, extra = {}) => ({ id, name: `${id} — программа`, deadline: { closes, state: 'open', confidence: 'confirmed', ...extra } });
const task = (taskId, done, extra = {}) => ({ taskId, title: `Дело ${taskId}`, minutes: 45, done, day: null, url: null, ...extra });

test('submitted and answered goals disappear from countdown and application dates', () => {
  const route = { goals: [goal('sent', '2027-01-01'), goal('answered', '2027-01-02'), goal('next', '2027-01-14')] };
  const routeState = { statuses: { sent: { status: 'submitted', since: today }, answered: { status: 'answered', since: today } } };
  const model = todayModel({ route, routeState, today });
  assert.equal(model.nearest.id, 'next');
  assert.deepEqual(model.dates.map(item => item.date), ['2027-01-14']);
  assert.equal(model.applications.length, 3);
  assert.equal(model.applications[0].status, 'submitted');
  assert.match(model.applications[0].line, /Заявка подана/);
  assert.equal(todayModel({ route, today }).nearest.id, 'sent');
  assert.deepEqual(todayModel({ route, today }).applications, []);
});

test('preparing still counts toward deadlines and shows applications even without dates', () => {
  const route = { goals: [goal('a', '2027-01-14')], steps: [{ id: 'doc', programIds: ['a'], title: 'Паспорт', done: false }] };
  const model = todayModel({ route, routeState: { statuses: { a: { status: 'preparing', since: today } } }, today });
  assert.equal(model.nearest.id, 'a');
  assert.match(model.applications[0].line, /не хватает: Паспорт/);
  const sent = todayModel({ route, routeState: { statuses: { a: { status: 'submitted', since: today } } }, today });
  assert.equal(sent.nearest, null);
  assert.deepEqual(sent.dates, []);
});

test('ближайший срок — самый ранний из открытых, закрытые не считаются', () => {
  const model = todayModel({
    route: { goals: [goal('b', '2027-01-23'), goal('a', '2027-01-14'), goal('old', '2026-09-01', { state: 'closed' })] },
    weekly: null, study: null, today,
  });
  assert.equal(model.nearest.id, 'a');
  assert.equal(model.daysToNearest, 79);
});

test('«сейчас» — первое невыполненное дело недели', () => {
  const model = todayModel({
    route: { goals: [] },
    weekly: { week: { key: 'w', start: '2026-10-26', tasks: [task('1', true), task('2', false), task('3', false)] } },
    study: null, today,
  });
  assert.equal(model.next.taskId, '2');
  assert.equal(model.doneCount, 1);
  assert.equal(model.doneMinutes, 45);
});

test('даты: выбранные дни, последний день экзамена и подача, по возрастанию, не больше четырёх', () => {
  const model = todayModel({
    route: { goals: [goal('a', '2027-01-14'), goal('b', '2027-01-23', { confidence: 'expected' })] },
    weekly: { week: { key: 'w', start: '2026-10-26', tasks: [task('1', false, { day: '2026-10-28' }), task('2', true, { day: '2026-10-27' })] } },
    study: { active: [{ plan: { code: 'ielts', test: 'IELTS', current: 5, target: 6.5, lastDate: '2026-12-01' }, track: { name: 'IELTS' } }] },
    today,
  });
  assert.deepEqual(model.dates.map(item => item.date), ['2026-10-28', '2026-12-01', '2027-01-14', '2027-01-23']);
  assert.equal(model.dates[3].note, 'Ожидаемый срок');
  assert.equal(model.dates[1].note, 'Расчёт Nerio от срока подачи');
});

test('без маршрута и недели модель пустая, а не падает', () => {
  const model = todayModel({ route: null, weekly: null, study: null, today });
  assert.equal(model.nearest, null);
  assert.equal(model.next, null);
  assert.deepEqual(model.dates, []);
});

test('empty week still shows the three nearest goal steps by due date', () => {
  const steps = [
    { id: 'apply', kind: 'apply', title: 'Подать', due: '2027-01-01', done: false },
    { id: 'money', kind: 'action', title: 'Деньги', due: '2026-12-20', done: false },
    { id: 'ask', kind: 'action', title: 'Уточнить у вуза', due: '2026-12-01', done: false },
    { id: 'done', kind: 'action', title: 'Сделано', due: '2026-11-01', done: true },
    { id: 'nodate', kind: 'action', title: 'Без даты', done: false },
    { id: 'docs', kind: 'document', title: 'Аттестат', due: '2026-12-20', done: false },
  ];
  const model = todayModel({ route: { goals: [goal('a', '2027-01-01')], steps }, today });
  assert.deepEqual(model.upcoming.map(step => step.id), ['ask', 'money', 'docs']);
  assert.equal(model.openSteps, 4);
  assert.deepEqual(todayModel({ route: null, today }).upcoming, []);
});
