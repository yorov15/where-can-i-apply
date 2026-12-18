import test from 'node:test';
import assert from 'node:assert/strict';
import { askMentor, savedMentorPlan, MENTOR_KEY } from '../js/nero/mentor.js';
import { askChat } from '../js/nero/nero-chat.js';
import { mentorBlock } from '../js/nero/mentor-view.js';
import { neroLink } from '../js/nero/week-view.js';
import { planCopyInput } from '../js/nero/personal-copy.js';

const today = '2026-11-25';
const key = '2026-W48';
const options = { url: 'https://nero.invalid', today, randomId: () => '11111111-2222-4333-8444-555555555555' };
const memory = () => { const map = new Map(); return { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)) }; };
const response = (value) => ({ ok: true, status: 200, json: async () => value });
const ordinary = { taskId: 'ordinary-step', title: 'Запроси табель', kind: 'action', minutes: 30, day: today, done: false };
const privateTasks = [
  { taskId: `plan:${key}:offer:test-college:private-record-id`, title: 'Личное условие: резервная копия', kind: 'followup', minutes: 15, day: '2026-11-26' },
  { taskId: 'missing-offer-prefix', privateAction: true, title: 'Личное условие: текущий ответ', kind: 'followup', day: '2026-11-27', dueOn: '2026-12-18' },
  { taskId: 'legacy-marker', checkpointKind: 'offer', title: 'Личное условие: без даты' },
  { taskId: 'malformed-condition', conditionId: 'private-condition-id', title: 'Личное условие: без признака приватности', day: '2026-11-28' },
  { taskId: `plan:${key}:offer:test-college:private-completed-id`, title: 'Личное условие: уже отмечено', day: '2026-11-29', done: true },
];
const week = (tasks) => ({ key, start: '2026-11-23', end: '2026-11-29', tasks });
const dates = [
  { title: 'Личная дата без категории', date: '2026-12-19' },
  { title: 'Личная дата с признаком приватности', date: '2026-12-20', note: 'Подтверждённый срок', privateDue: true },
  { title: 'Личная дата из условия', date: '2026-12-21', note: 'Подтверждённый срок', type: 'condition' },
  { title: 'Личная дата из календаря', date: '2026-11-26', note: 'Выбранный день' },
  { title: 'Подача в Test College', date: '2026-12-08', note: 'Подтверждённый срок' },
  { title: 'Последний день сдать TOEFL', date: '2026-12-01', note: 'Расчёт Nerio от срока подачи' },
];
const planItem = { taskId: ordinary.taskId, day: today, why: 'Есть время.', firstStep: 'Попроси выписку.' };
const plan = { focus: 'Сначала документы.', days: [planItem] };
const privateBytes = /Личное условие|Личная дата|private-(record|condition|completed)-id|missing-offer-prefix|legacy-marker|malformed-condition|2026-11-2[6-9]|2026-12-(18|19|20|21)/;

test('mentor-week: сырой POST не содержит приватных дел, ID, дат и выбранных дней', async () => {
  let raw;
  const decorated = [];
  const request = askMentor({ week: week([...privateTasks, ordinary]), dates, today, hoursPerWeek: 4,
    programsOf: (task) => { decorated.push(task.taskId); return 'Test College'; } }, {
    ...options, storage: memory(), fetchImpl: async (_url, init) => { raw = init.body; return response({ plan }); },
  }).catch((error) => error.kind);
  const received = await request;
  assert.doesNotMatch(raw, privateBytes);
  assert.deepEqual(received, plan);
  assert.deepEqual(decorated, [ordinary.taskId]);
  const sent = JSON.parse(raw);
  assert.equal(sent.mode, 'mentor-week');
  assert.deepEqual(sent.tasks, [{ taskId: ordinary.taskId, title: 'Запроси табель · Test College', kind: 'action', minutes: 30, day: today }]);
  assert.deepEqual(sent.deadlines, dates.slice(-2).map(({ title, date }) => ({ title, date })));
});

test('chat: сырой POST оставляет обычные дела и историю, но исключает все приватные дела', async () => {
  let raw;
  const history = [{ q: 'Где табель?', a: 'В школьной канцелярии.' }];
  const answer = await askChat({ question: 'С чего начать?', screen: 'program', programId: privateTasks[0].taskId,
    goalIds: ['test-college', privateTasks[0].taskId],
    week: week([null, ...privateTasks, ordinary, { title: 'Личное условие: нет ID', day: '2026-11-29' }]), history,
    applications: { note: 'Личное условие: неподдерживаемое поле' } }, {
    ...options, storage: memory(), fetchImpl: async (_url, init) => { raw = init.body; return response({ answer: 'Начни с табеля.' }); },
  });
  assert.equal(answer, 'Начни с табеля.');
  assert.doesNotMatch(raw, privateBytes);
  const sent = JSON.parse(raw);
  assert.equal(sent.mode, 'chat');
  assert.deepEqual(sent.week, [{ title: ordinary.title, minutes: 30, done: false, day: today }]);
  assert.deepEqual(sent.history, history);
  assert.deepEqual(sent.goalIds, ['test-college']);
  assert.equal(sent.programId, undefined);
});

test('наставник не показывает устаревший ответ с оффером и не удаляет запись', () => {
  const storage = memory();
  const oldPlan = { ...plan, days: [...plan.days, { ...planItem, taskId: privateTasks[0].taskId }] };
  const raw = JSON.stringify({ week: key, plan: oldPlan });
  storage.setItem(MENTOR_KEY, raw);
  assert.equal(savedMentorPlan(storage, week([ordinary, privateTasks[0]])), null);
  assert.equal(savedMentorPlan(storage, week([ordinary])), null);
  assert.equal(storage.getItem(MENTOR_KEY), raw);
  storage.setItem(MENTOR_KEY, JSON.stringify({ week: key, plan }));
  assert.deepEqual(savedMentorPlan(storage, week([ordinary, privateTasks[0]])).days, [{ ...planItem, title: ordinary.title }]);
});

test('на неделе только личные дела: кнопки и POST наставника не появляются', async () => {
  const source = week(privateTasks);
  const model = { week: source, tasks: source.tasks, dates };
  const props = { mentor: { left: 5 }, handlers: {} };
  const calls = [];
  await assert.rejects(askMentor({ week: source, dates, today }, {
    ...options, storage: memory(), fetchImpl: async (...args) => { calls.push(args); return response({ plan }); },
  }), { kind: 'empty' });
  assert.equal(calls.length, 0);
  assert.equal(mentorBlock(model, props), null);
  assert.equal(neroLink(model, props), null);
  assert.deepEqual(planCopyInput({ week: source }).tasks, []);
  assert.equal(source.tasks[0].title, 'Личное условие: резервная копия');
});
