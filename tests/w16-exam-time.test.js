import test from 'node:test';
import assert from 'node:assert/strict';
import { examPlan } from '../js/exams/exam-plan.js';
import { buildStudyPlan } from '../js/exams/study-plan.js';
import { buildPersonalPlan } from '../js/route/personal-plan.js';
import { buildCombinedRoute } from '../js/route/route-combined.js';
import { orderWeekTasks } from '../js/route/week-priority.js';
import { withDeadlineTiming } from '../js/lib/deadline.js';
import { loadRouteState } from '../js/route/route-state.js';

const today = '2027-01-21';
const state = { ...loadRouteState(), hoursPerWeek: 2 };
const ielts = { id: 'test:ielts', kind: 'test', track: 'ielts', phase: 'tests', title: 'Сдать IELTS',
  programIds: ['ubc-test'], target: { test: 'IELTS', min: 6.5, parts: true, perPart: { L: 6, R: 6, W: 6, S: 6 } } };
const track = { resultDays: { computer: [1, 5] }, name: 'IELTS Academic',
  parts: [{ code: 'L', name: 'Listening' }], weekTemplates: [{ id: 'l', part: 'L', title: 'Разбери ошибки в аудировании IELTS' }] };
const far = { state: 'open', opens: '2026-11-01', closes: '2027-03-10', confidence: 'confirmed' };

function ieltsWeek(certificate) {
  const profile = certificate ? { languageTests: [certificate] } : {};
  const routeState = { ...state, scores: { ielts: [{ date: today, overall: 5.5, test: 'IELTS', parts: { L: 5 } }] } };
  const exam = examPlan({ step: ielts, state: routeState, profile, today, track, deadline: far });
  const examPlans = { [ielts.id]: exam };
  const study = buildStudyPlan({ steps: [ielts], tracks: { ielts: track }, plans: examPlans, state: routeState, today });
  const plan = buildPersonalPlan({ profile, routeState, today, study, examPlans,
    route: { goals: [{ id: 'ubc-test', name: 'UBC', deadline: far }], steps: [ielts] } });
  return { exam, study, plan, tasks: plan.weeks.flatMap(week => week.tasks) };
}

test('IELTS: достиг общего порога, но части неизвестны — сперва сверь сертификат', () => {
  const result = ieltsWeek({ test: 'IELTS', score: 7.5 });
  assert.equal(result.exam.certifiedTargetMet, false);
  assert.equal(result.study.active.length, 0);
  assert.match(result.tasks[0]?.title ?? '', /^Сверь баллы по четырём частям IELTS/);
  assert.ok(!result.tasks.some(t => ['mock', 'practice'].includes(t.kind) || /запиши|разбери ошибки|сверь формат и дату/iu.test(t.title)));
  const filing = result.tasks.find(t => t.checkpointKind === 'apply');
  assert.ok(filing?.dependsOn.includes(result.tasks[0].taskId));
  assert.equal(result.tasks[0].routeId, undefined);
});

test('IELTS: известные проходные части не запускают занятия, известный недобор запускает', () => {
  const ready = ieltsWeek({ test: 'IELTS', score: 7.5, parts: { L: 6, R: 6, S: 7, W: 7 } });
  assert.equal(ready.exam.certifiedTargetMet, true);
  assert.ok(!ready.tasks.some(t => ['mock', 'practice'].includes(t.kind)));
  const low = ieltsWeek({ test: 'IELTS', score: 7.5, parts: { L: 5, R: 6, S: 7, W: 7 } });
  assert.equal(low.exam.certifiedTargetMet, false);
  assert.ok(low.tasks.some(t => ['mock', 'practice'].includes(t.kind)));
});

const at = (id, closesAt) => ({ id, name: { ru: id }, eligibility: {},
  deadline: { opens: '2026-11-01', closes: closesAt.slice(0, 10), closesAt, confidence: 'confirmed' } });
const sameDay = [at('поздняя', '2027-01-21T16:00:00+08:00'), at('ранняя', '2027-01-20T22:00:00-05:00')];
function filingWeek(now) {
  const programs = withDeadlineTiming(sameDay, { now, timeZone: 'Asia/Dushanbe' });
  const routeState = { ...state, hoursPerWeek: 20 / 60 };
  const route = buildCombinedRoute({ contexts: programs.map(program => ({ program, conditions: [] })), profile: {}, today, state: routeState });
  const plan = buildPersonalPlan({ route, routeState, programs, today });
  return { route, tasks: plan.week.tasks };
}

test('Душанбе: при одном свободном месте выбирается заявка с более ранним точным сроком', () => {
  const { tasks } = filingWeek('2027-01-21T02:59:59Z');
  assert.deepEqual(tasks.filter(t => t.checkpointKind === 'apply').map(t => [t.applicationGoalId, t.actionDue]), [['ранняя', today]]);
});

test('Душанбе: точный срок закрывает заявку в тот же локальный день, но поздняя остаётся', () => {
  const { route, tasks } = filingWeek('2027-01-21T03:00:00Z');
  assert.deepEqual(route.goals.map(goal => [goal.id, goal.deadline.state, goal.deadline.clock]), [['поздняя', 'open', '13:00'], ['ранняя', 'closed', '08:00']]);
  assert.deepEqual(tasks.filter(t => t.checkpointKind === 'apply').map(t => t.applicationGoalId), ['поздняя']);
});

test('очередь поднимает подтверждение перед ранней заявкой, не приравнивает её к 13:00', () => {
  const day = '2027-01-21';
  const tasks = [
    { taskId: 'late', actionDue: day, actionDueClock: '13:00' },
    { taskId: 'early', actionDue: day, actionDueClock: '08:00', dependsOn: ['proof'] },
    { taskId: 'proof' },
    { taskId: 'untimed', actionDue: day },
  ];
  assert.deepEqual(orderWeekTasks(tasks).map(t => t.taskId), ['proof', 'early', 'late', 'untimed']);
});
