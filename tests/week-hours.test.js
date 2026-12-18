import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPersonalPlan } from '../js/route/personal-plan.js';
import { importState, exportState, loadRouteState, setGoals, setStudyHours, setSchoolWeek } from '../js/route/route-state.js';
import { prepareCurrentWeek } from '../js/today/weekly.js';

const today = '2026-12-21';
const weekKey = '2026-W52';
const goalId = 'example';
const goal = (when) => ({ id: goalId, name: 'Проверочный вуз', country: 'ZZ',
  deadline: { closes: when, state: 'open', confidence: 'confirmed' } });
const papers = (count, when) => Array.from({ length: count }, (_, i) =>
  ({ id: `doc:paper-${i}`, title: `Запросить справку ${i}`, phase: 'docs', kind: 'document', due: when, programIds: [goalId] }));
const planned = (hours, count, closes = '2026-12-25', routeState = setGoals(setStudyHours(loadRouteState(), hours), [goalId])) =>
  buildPersonalPlan({ today, routeState, route: { goals: [goal(closes)], steps: papers(count, closes) } });

test('all Week choices round-trip through route storage; old saved 2/4 are not rewritten', () => {
  for (const hours of [2, 3, 4, 6, 10, 15]) {
    assert.equal(importState(exportState(setStudyHours(loadRouteState(), hours))).hoursPerWeek, hours);
  }
  assert.equal(setStudyHours(loadRouteState(), 16).hoursPerWeek, 4);
});

test('same dense queue serves more needed work at each limit, without invented work or exceeding the selected hours', () => {
  let previous = 0;
  for (const hours of [3, 6, 10, 15]) {
    const { week } = planned(hours, 42);
    assert.equal(week.budget, hours * 60);
    assert.ok(week.minutes <= week.budget);
    assert.equal(week.minutes, week.tasks.reduce((sum, row) => sum + row.minutes, 0));
    assert.ok(week.tasks.length > previous, `expected more real tasks at ${hours} h`);
    assert.ok(week.capacity.outside.length > 0);
    for (const row of week.capacity.outside) {
      assert.ok(!week.tasks.some(task => task.taskId === row.taskId));
      assert.ok(row.minutes > 0);
      assert.equal(row.officialDue, '2026-12-25');
    }
    previous = week.tasks.length;
  }
  const { week } = planned(15, 1);
  assert.ok(week.minutes < week.budget);
  assert.equal(week.capacity.outside.length, 0);
});

test('smaller hours preserve completed history; never put new work above exhausted time', () => {
  const base = setGoals(setStudyHours(loadRouteState(), 3), [goalId]);
  base.weekPlan[weekKey] = [
    { taskId: 'past-one', title: 'Первое сделанное дело', minutes: 110, done: true },
    { taskId: 'past-two', title: 'Второе сделанное дело', minutes: 90, done: true },
  ];
  const route = { goals: [goal('2026-12-25')], steps: papers(5, '2026-12-25'), week: [] };
  const snapshot = prepareCurrentWeek(base, route, null, today, {});
  assert.ok(snapshot.week.tasks.every(task => task.done));
  assert.equal(snapshot.week.minutes, 200);
  assert.deepEqual(snapshot.week.tasks.map(task => task.taskId), ['past-one', 'past-two']);
  assert.equal(snapshot.week.capacity.completedMinutes, 200);
  assert.equal(snapshot.week.capacity.spareMinutes, 0);
  assert.equal(snapshot.state.weekPlan[weekKey].filter(task => task.done).length, 2);
});

test('school-week exception cannot increase normal time or plant a task on a blocked day', () => {
  const routeState = setSchoolWeek(setGoals(setStudyHours(loadRouteState(), 15), [goalId]), {
    start: today, minutes: 135, blockedDays: [today, '2026-12-22'],
  });
  const { week } = planned(15, 24, '2026-12-25', routeState);
  assert.equal(week.budget, 135);
  assert.ok(week.minutes <= 135);
  assert.ok(week.tasks.every(task => !task.day || task.day > '2026-12-22'));
});

test('no-goal week never stretches a lone 30-minute check to fill 15 hours', () => {
  const state = setStudyHours(loadRouteState(), 15);
  const route = { steps: [{ id: 'doc:a' }], week: [{ id: 'doc:a', title: 'Подготовь копию паспорта' }] };
  const { week } = prepareCurrentWeek(state, route, null, today);
  assert.equal(week.budget, 900);
  assert.equal(week.minutes, 30);
  assert.equal(week.capacity.outside.length, 0);
});

test('capacity uses the signed date source where one is recorded, without turning a weekly estimate into a deadline', () => {
  const pages = { [goalId]: { deadlineSources: { primary: { url: 'https://example.org/dates' } },
    source: { url: 'https://example.org/admissions' } } };
  const sourcePlan = buildPersonalPlan({ today, pages, routeState: setStudyHours(loadRouteState(), 3),
    route: { goals: [goal('2026-12-25')], steps: papers(30, '2026-12-25') } });
  assert.ok(sourcePlan.week.capacity.outside.length);
  assert.ok(sourcePlan.week.capacity.outside.every(row => row.source === 'https://example.org/dates'
    && row.officialDue === '2026-12-25' && row.deadlineSource === true));
  const pending = { ...goal('2026-12-25'), deadline: { closes: '2026-12-25', state: 'open', confidence: 'expected' } };
  const uncertain = buildPersonalPlan({ today, pages, routeState: setStudyHours(loadRouteState(), 3),
    route: { goals: [pending], steps: papers(30, '2026-12-25') } });
  assert.ok(uncertain.week.capacity.outside.length);
  assert.ok(uncertain.week.capacity.outside.every(row => row.officialDue === null && row.source === null));
});
