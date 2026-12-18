import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { emptyProfile } from '../js/profile/profile.js';
import { buildCombinedRoute } from '../js/route/route-combined.js';
import { orderWeekTasks } from '../js/route/week-priority.js';
import { scheduleRoute } from '../js/catalog/agenda.js';
import { examPlan } from '../js/exams/exam-plan.js';
import { buildStudyPlan } from '../js/exams/study-plan.js';
import { loadRouteState, setGoals, setStudyHours, toggleStudyTask } from '../js/route/route-state.js';
import { prepareCurrentWeek } from '../js/today/weekly.js';
import { todayModel } from '../js/today/today-view.js';

const read = (relative) => JSON.parse(readFileSync(new URL(`../data/${relative}`, import.meta.url), 'utf8'));
const catalog = read('index.json').programs;
const routeData = read('route.json');
const docs = Object.fromEntries(routeData.documents.map((id) => [id, read(`prep/docs/${id}.json`)]));
const profile = { ...emptyProfile(), citizenship: 'TJ', schoolCountry: 'TJ', schoolYears: 11,
  graduationYear: 2027, gpa: { value: 4.5, scale: 'TJ_5' } };

function weekAt(goals, today, initial = null, person = profile) {
  const state = initial ?? setStudyHours(setGoals(loadRouteState(), goals), 4);
  const contexts = goals.map((id) => ({
    program: catalog.find((program) => program.id === id),
    conditions: read(`conditions/${id}.json`).textConditions,
    prepared: routeData.prepared.find((row) => row.id === id),
  }));
  const tracks = Object.fromEntries([...new Set(contexts.flatMap(({ prepared }) => prepared?.tests ?? []))]
    .map((id) => [id, read(`prep/exams/${id}.json`)]));
  let route = buildCombinedRoute({ contexts, profile: person, today, state, tracks, documents: docs });
  const plans = Object.fromEntries(route.steps.filter((step) => tracks[step.track]).map((step) => {
    const goal = route.goals.filter((item) => step.programIds.includes(item.id) && item.deadline.closes)
      .sort((a, b) => a.deadline.closes.localeCompare(b.deadline.closes))[0];
    return [step.id, examPlan({ step, track: tracks[step.track], profile: person, state, today, deadline: goal?.deadline })];
  }));
  route = scheduleRoute(route, plans, docs, today);
  const study = buildStudyPlan({ steps: route.steps, tracks, plans, state, today });
  const weekly = prepareCurrentWeek(state, route, study, today, { profile: person, programs: contexts.map(({ program }) => program),
    examPlans: plans, conditions: Object.fromEntries(contexts.map(({ program, conditions }) => [program.id, conditions])) });
  return { route, plan: weekly.personalPlan, weekly, model: todayModel({ route, routeState: state, weekly, study, today }) };
}

test('AUCA: выбор вступительного до формы заявки и заметный ориентир 1 мая', () => {
  const { plan, route, model } = weekAt(['auca'], '2027-04-26');
  assert.equal(route.steps.find(({ id }) => id === 'test:sat').due, '2027-05-01');
  assert.match(model.next.title, /выбери вступительный/iu);
  assert.equal(model.next.priorityDate, '2027-05-01');
  const form = plan.week.tasks.findIndex(({ routeId }) => routeId === 'doc:application:auca-15');
  assert.ok(form > plan.week.tasks.indexOf(model.next));
  const submission = plan.weeks.flatMap(({ tasks }) => tasks).find(({ applicationGoalId }) => applicationGoalId === 'auca');
  assert.ok(submission.dependsOn.includes(model.next.taskId));
  assert.equal(submission.routeId, undefined);
  assert.match(submission.title, /Проверь, всё ли готово для подачи/u);
});

test('галочка у выбора экзамена не закрывает требование о результате; готовый SAT не просим выбирать повторно', () => {
  const today = '2027-04-26';
  const { weekly, model } = weekAt(['auca'], today);
  assert.match(model.next.title, /выбери вступительный/iu);
  const updated = toggleStudyTask(weekly.state, weekly.week.key, model.next.taskId, today);
  assert.equal(updated.done['test:sat'], undefined);
  const next = weekAt(['auca'], '2027-05-03', updated);
  assert.equal(next.weekly.week.tasks.some(({ title }) => /выбери вступительный/iu.test(title)), false);
  const satReady = { ...profile, exams: [{ test: 'SAT', score: 1300 }] };
  const alreadyHasExam = weekAt(['auca'], today, null, satReady);
  assert.equal(alreadyHasExam.weekly.week.tasks.some(({ title }) => /выбери вступительный/iu.test(title)), false);
});

test('необязательный и постподачный экзамены не создают зависимости для подачи', () => {
  const { plan, route } = weekAt(['nazarbayev', 'auca', 'dgist'], '2027-01-25');
  const all = plan.weeks.flatMap(({ tasks }) => tasks);
  const nu = all.find(({ applicationGoalId }) => applicationGoalId === 'nazarbayev');
  assert.ok(nu);
  assert.equal(nu.dependsOn?.length ?? 0, 0);
  assert.equal(all.some(({ examBeforeApplyFor }) => examBeforeApplyFor?.includes('dgist')), false);
  assert.equal(route.steps.some(({ members }) => members?.some(({ programId, requirement }) =>
    programId === 'nazarbayev' && /после оплаты заявки и подачи/u.test(requirement))), true);
});

test('факт срока важнее выбранного дня; раннее продолжение повышает приоритет только своего предшественника', () => {
  const tasks = [
    { taskId: 'ordinary', day: '2027-05-01' },
    { taskId: 'other-goal', priorityDate: '2027-05-02' },
    { taskId: 'apply', priorityDate: '2027-05-04', dependsOn: ['choice'] },
    { taskId: 'choice' },
    { taskId: 'done', done: true },
    { taskId: 'document', priorityDate: '2027-05-05', day: '2027-05-01' },
  ];
  assert.deepEqual(orderWeekTasks(tasks).map(({ taskId }) => taskId), ['done', 'other-goal', 'choice', 'apply', 'document', 'ordinary']);
  assert.deepEqual(tasks[3], { taskId: 'choice' });
  assert.equal(tasks[0].day, '2027-05-01');
});

test('испорченная циклическая зависимость не скрывает несвязанные дела', () => {
  const tasks = [{ taskId: 'loop-a', dependsOn: ['loop-b'] }, { taskId: 'loop-b', dependsOn: ['loop-a'] },
    { taskId: 'free', dependsOn: ['old-completed-key'] }];
  assert.deepEqual(orderWeekTasks(tasks).map(({ taskId }) => taskId), ['free', 'loop-a', 'loop-b']);
});

test('реальный срок раньше необязательного пробника; зависимость не задерживает конкурирующую заявку', () => {
  const x = [
    { taskId: 'mock', priorityDate: '2027-05-01', checkpointKind: 'exam' },
    { taskId: 'later-apply', actionDue: '2027-05-04', priorityDate: '2027-05-04', dependsOn: ['choice'] },
    { taskId: 'earlier-apply', actionDue: '2027-05-02', priorityDate: '2027-05-02' },
    { taskId: 'choice', priorityDate: '2027-05-03' },
  ];
  assert.deepEqual(orderWeekTasks(x).map(({ taskId }) => taskId), ['earlier-apply', 'choice', 'later-apply', 'mock']);
  assert.equal(x[3].actionDue, undefined);
});

test('уменьшение часов не скрывает зачтённую работу и не добавляет сверх неё новых минут', () => {
  const today = '2027-04-26';
  const state = setStudyHours(setGoals(loadRouteState(), ['auca']), 2);
  state.weekPlan['2027-W17'] = [{ taskId: 'early-completed', title: 'Готовый табель', minutes: 140, done: true }];
  const { weekly } = weekAt(['auca'], today, state);
  assert.equal(weekly.week.budget, 120);
  assert.equal(weekly.week.minutes, 140);
  assert.deepEqual(weekly.week.tasks.map(({ taskId }) => taskId), ['early-completed']);
});
