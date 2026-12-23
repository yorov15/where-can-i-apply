import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPersonalPlan } from '../js/route/personal-plan.js';
import { importState, exportState, loadRouteState, setPlanBudget, setStudyHours, setGoals, setGoalStatus, toggleStudyTask } from '../js/route/route-state.js';
import { saveDecision } from '../js/application/application.js';
import { runEvaluation } from './paired-learner-eval.mjs';

const today = '2026-12-18';
const state = setGoals(setStudyHours(loadRouteState(), 2), ['one', 'two']);
const deadline = (closes, confidence = 'confirmed') => ({ closes, confidence, state: closes ? 'open' : 'unknown' });
const makeGoal = (id, when = deadline('2027-01-15')) => ({ id, name: id, country: 'ZZ', deadline: when });
const makeProgram = (goal) => ({ id: goal.id, name: { ru: goal.name }, deadline: goal.deadline, coverage: { tuition: true, living: null } });
const makeStep = (id, opts = {}) => ({ id, title: 'Запросить табель', phase: 'docs', kind: 'document', due: '2027-01-15',
  programIds: ['one'], ...opts });
const apply = (goal) => ({ id: `apply:${goal.id}`, title: 'Подать заявку', phase: 'apply', kind: 'apply', due: goal.deadline.closes, programIds: [goal.id] });
const makePlan = ({ goals, steps = [], ...options }) => buildPersonalPlan({
  today, routeState: state, route: { goals, steps: [...steps, ...goals.map(apply)] },
  programs: goals.map(makeProgram), ...options,
});

test('one queue reserves the same minutes for application, preparation and a private checkpoint', () => {
  const goal = makeGoal('one');
  const plan = makePlan({ goals: [goal], steps: [
    makeStep('doc:essay', { title: 'Личное эссе', documentCode: 'essay' }),
    makeStep('doc:recommendation', { title: 'Две рекомендации', documentCode: 'recommendation' }),
    makeStep('doc:transcript'),
    makeStep('doc:optional', { title: 'Видео необязательно', referenceOnly: true }),
  ] });
  assert.ok(plan.weeks.length > 1);
  assert.ok(plan.weeks.every((week) => week.minutes === week.tasks.reduce((sum, task) => sum + task.minutes, 0)
    && week.minutes <= 120));
  const all = plan.weeks.flatMap((week) => week.tasks);
  assert.ok(all.some((task) => task.taskId.includes(':start:doc:essay') && !task.routeId));
  assert.ok(all.some((task) => task.routeId === 'doc:essay'));
  assert.ok(all.some((task) => task.routeId === 'apply:one' && task.officialDue && task.plannedBy === goal.deadline.closes));
  assert.ok(all.every((task) => !task.taskId.includes('optional')));
  const practiceCourses = plan.courses.filter(course => course.kind !== 'application-money');
  assert.deepEqual(practiceCourses.map(course => course.kind).sort(), ['documents', 'essay', 'recommendation']);
  assert.ok(practiceCourses.every(({ modules, checkpointId }) => modules.length >= 3 && all.some(task => task.taskId === checkpointId)));
  assert.ok(plan.courses.some(course => course.kind === 'application-money'));
  assert.match(plan.goals[0].checkpoint.title, /^Выбери|^Проверь|^Запроси|^Подготовь/u);
});

test('unknown dates and blocked or expired goals do not produce a false submission', () => {
  const goals = [makeGoal('one', deadline(null)), makeGoal('two', { closes: '2026-12-17', confidence: 'confirmed', state: 'closed' })];
  const plan = makePlan({ goals, steps: [makeStep('doc:expired', { programIds: ['two'] })] });
  assert.equal(plan.weeks.length, 1);
  assert.deepEqual(plan.week.tasks.map((task) => task.kind), ['verify']);
  assert.equal(plan.goals[1].role, null);
  assert.ok(plan.warnings.some(({ code }) => code === 'blocked'));
  assert.equal(plan.facts.some(({ id }) => id === 'one:deadline'), false);
});

test('advisory date and an exam that cannot report in time give a verification checkpoint, not a submission mark', () => {
  const goals = [makeGoal('one', deadline('2027-01-15', 'expected')), makeGoal('two')];
  const plan = makePlan({ goals, steps: [makeStep('test:ielts', { kind: 'test', phase: 'tests', programIds: ['two'],
    target: { test: 'IELTS', min: 7 } })], examPlans: { 'test:ielts': { tooLate: true } } });
  const applications = plan.weeks.flatMap((week) => week.tasks).filter((task) => task.checkpointKind === 'apply');
  assert.equal(applications.length, 2);
  assert.ok(applications.every((task) => !task.routeId && task.title.startsWith('Проверь, всё ли готово для подачи')));
  assert.equal(applications.find((task) => task.applicationGoalId === 'one').officialDue, false);
  assert.equal(applications.find((task) => task.applicationGoalId === 'two').officialDue, true);
  assert.ok(plan.courses.some(({ kind, resourceUrl }) => kind === 'exam' && resourceUrl.startsWith('https://ielts.org/')));
  assert.ok(plan.weeks.flatMap((week) => week.tasks).every((task) => task.routeId !== 'test:ielts'));
});

test('budget zero survives transfer; unknown and waiver are not free, and simultaneous USD fees share one ceiling', () => {
  const goals = [makeGoal('one'), makeGoal('two')];
  const fee = (amount, extras = {}) => [{ fee: { amount, currency: 'USD', source: { url: 'https://example.org/fee' }, ...extras } }];
  const routeState = setPlanBudget(state, 0);
  assert.equal(importState(exportState(routeState)).planBudgetUsd, 0);
  assert.equal(setPlanBudget(routeState, null).planBudgetUsd, undefined);
  assert.equal(setPlanBudget(routeState, -1).planBudgetUsd, 0);
  const noCash = makePlan({ goals, routeState, conditions: { one: fee(60, { waivedForAid: true }) },
    pages: { one: { feeWaiver: { mode: 'request' } } } });
  assert.deepEqual(noCash.goals.map(({ budget }) => budget), ['over', 'unknown']);
  const both = makePlan({ goals, budgetUsd: 100, conditions: { one: fee(60), two: fee(60) } });
  assert.ok(both.warnings.some(({ code }) => code === 'budget-plan-over'));
  assert.ok(both.weeks.flatMap((week) => week.tasks).every((task) => task.checkpointKind !== 'apply' || !task.routeId));
});

test('prepared work is kept on the chosen day only in its week; unanswered goals never get a made-up date', () => {
  const goals = [makeGoal('one')];
  const steps = [makeStep('doc:transcript')];
  const original = makePlan({ goals, steps });
  const draft = original.week.tasks.find((task) => task.taskId.includes(':start:doc:transcript'));
  const saved = { ...state, weekPlan: { [original.week.key]: [{ ...draft, day: today }] } };
  const same = makePlan({ goals, steps, routeState: saved });
  assert.equal(same.week.tasks.find(({ taskId }) => taskId === draft.taskId).day, today);
  const next = makePlan({ goals, steps, routeState: saved, today: '2026-12-21' });
  assert.ok(next.week.tasks.every(({ day }) => day !== today));
  assert.equal(next.week.start, '2026-12-21');
  const sent = setGoalStatus(state, 'one', 'submitted', today);
  const awaiting = makePlan({ goals, steps, routeState: sent });
  assert.equal(awaiting.week.tasks[0].kind, 'followup');
  assert.equal(awaiting.week.tasks[0].officialDue, undefined);
  assert.equal(awaiting.weeks.some((week) => week.tasks.some(({ routeId }) => routeId === 'apply:one')), false);
  const answered = saveDecision(sent, { goalId: 'one', kind: 'conditional', receivedOn: today, responseBy: '2027-01-04',
    funding: 'unknown', choice: 'undecided', conditions: [{ id: 'synthetic-condition', text: 'Секретная деталь', done: false }] }, today);
  const offer = makePlan({ goals, steps, routeState: answered });
  assert.ok(offer.week.tasks.some((task) => task.checkpointKind === 'offer' && task.privateAction));
  assert.ok(!JSON.stringify(offer).includes('Секретная деталь'));
});

test('a legacy completion restored from a file keeps its title without breaking the two-hour budget', () => {
  const goals = [makeGoal('one', deadline('2026-12-19'))];
  const steps = Array.from({ length: 10 }, (_, index) =>
    makeStep(`doc:paper-${index}`, { title: `Запросить справку ${index}`, due: '2026-12-19' }));
  const taskId = 'week:2026-W51:doc:paper-0';
  const routeState = importState(exportState(toggleStudyTask(state, '2026-W51', taskId, today)));
  assert.deepEqual(routeState.weekPlan['2026-W51'], [{ taskId, done: true }]);
  const { week } = makePlan({ goals, steps, routeState });
  assert.ok(Number.isFinite(week.minutes));
  assert.ok(week.tasks.filter((task) => !task.done).reduce((sum, task) => sum + task.minutes, 0) <= 120);
  assert.ok(week.minutes <= 120);
  const restored = week.tasks.find((task) => task.taskId === taskId);
  assert.equal(restored.done, true);
  assert.equal(restored.title, 'Запросить справку 0');
  assert.equal(restored.durationUnknown, true);
  assert.equal(restored.minutes, 0); // Нет записи о длительности, не считаем это измеренным временем.
});

test('saved offer reply and condition use exact private due dates in chronological order', () => {
  const goals = [makeGoal('one')];
  const answered = saveDecision(state, { goalId: 'one', kind: 'conditional', receivedOn: today, responseBy: today,
    funding: 'unknown', choice: 'undecided', conditions: [
      { id: 'later', text: 'Личная формулировка 2', dueOn: '2027-01-04', done: false },
      { id: 'tomorrow', text: 'Личная формулировка 1', dueOn: '2026-12-19', done: false },
    ] }, today);
  const routeState = importState(exportState(answered));
  const plan = makePlan({ goals, routeState });
  const tasks = plan.week.tasks.filter((task) => task.checkpointKind === 'offer');
  assert.deepEqual(tasks.map((task) => task.dueOn), [today, '2026-12-19', '2027-01-04']);
  assert.ok(tasks.every((task) => task.privateAction && !task.officialDue));
  assert.deepEqual(tasks.map((task) => task.plannedBy), [today, today, '2027-01-02']); // До двух дней запаса, не раньше сегодняшнего дня.
  assert.deepEqual([plan.goals[0].checkpoint.date, plan.goals[0].checkpoint.estimated, plan.goals[0].checkpoint.privateDue], [today, false, true]);
  assert.ok(!JSON.stringify(plan).includes('Личная формулировка'));
  const exported = importState(exportState({ ...routeState, weekPlan: { [plan.week.key]: tasks } }));
  assert.deepEqual(exported.applications, routeState.applications);
  for (const task of exported.weekPlan[plan.week.key]) {
    assert.equal(task.dueOn, undefined);
    assert.equal(task.plannedBy, undefined);
    assert.equal(task.privateAction, undefined);
  }
  const again = makePlan({ goals, routeState, today: '2026-12-21' });
  assert.equal(again.goals[0].checkpoint.date, today);
  assert.equal(again.week.tasks[0].plannedBy, '2026-12-21');
});

test('the same 30 profile rubric improves each dimension without claiming extra facts', () => {
  const before = runEvaluation();
  const after = runEvaluation('after');
  assert.equal(before.profiles, 30);
  assert.deepEqual(before.rows.map(({ id }) => id), after.rows.map(({ id }) => id));
  assert.equal(before.factualErrors, 0);
  assert.equal(after.factualErrors, 0);
  for (const dimension of Object.keys(before.totals)) {
    const left = before.totals[dimension], right = after.totals[dimension];
    assert.equal(left.measured, right.measured, dimension);
    assert.ok(right.passed > left.passed && right.passed * 5 >= 4 * right.measured, dimension);
  }
});

test('essay module marks stay separate, and the official application follows the essay final', () => {
  const step = makeStep('doc:essay', { title: 'Личное эссе', documentCode: 'essay' });
  const plan = makePlan({ goals: [makeGoal('one')], steps: [step] });
  const tasks = plan.weeks.flatMap(week => week.tasks);
  const essay = tasks.filter(task => task.checkpointKind === 'essay');
  assert.deepEqual(essay.map(task => task.moduleId), ['choose', 'draft', 'revise', 'final']);
  assert.ok(essay.slice(0, 3).every(task => !task.routeId));
  assert.equal(essay[3].routeId, step.id);
  for (let i = 1; i < essay.length; i++) assert.deepEqual(essay[i].dependsOn, [essay[i-1].taskId]);
  assert.ok(tasks.find(task => task.checkpointKind === 'apply').dependsOn.includes(essay[3].taskId));
});

test('signed count can supply a course without pretending that a catalogue task exists', () => {
  const goal = makeGoal('one');
  const program = { id: 'one', name: { ru: 'Пример' } };
  const plan = buildPersonalPlan({ today: '2026-12-18', route: { goals: [goal], steps: [] },
    routeState: setStudyHours(loadRouteState(), 2), programs: [program],
    essaySpecs: { one: { essayCycle: { year: 2027, count: 1, label: 'Набор 2027' }, essays: [] } } });
  const work = plan.weeks.flatMap(week => week.tasks).filter(task => task.checkpointKind === 'essay');
  assert.deepEqual(work.map(task => task.moduleId), ['choose', 'draft', 'revise', 'final']);
  assert.ok(work.every(task => !task.routeId));
  assert.deepEqual(plan.facts.filter(item => item.field === 'essay'), []);
});

test('a scoped DKU count is not a universal essay obligation for the shared Duke route', async () => {
  const { readFileSync } = await import('node:fs');
  const source = JSON.parse(readFileSync(new URL('../data/prep/duke-kunshan.json', import.meta.url), 'utf8'));
  const goal = makeGoal('duke-kunshan');
  const evidence = makeStep('doc:dku-essay', { title: 'Эссе Duke Kunshan', documentCode: 'essay',
    programIds: ['duke-kunshan'] });
  const plan = makePlan({ goals: [goal], steps: [evidence], essaySpecs: { 'duke-kunshan': source } });
  const tasks = plan.weeks.flatMap(week => week.tasks);
  assert.ok(tasks.some(task => task.checkpointKind !== 'essay' && /способ подачи/u.test(task.title)));
  assert.ok(tasks.every(task => task.checkpointKind !== 'essay' && task.routeId !== evidence.id));
  assert.ok(tasks.find(task => task.checkpointKind === 'apply')?.routeId);
});

test('план говорит, что набор закончится раньше школы, и оставляет дела', () => {
  const goal = makeGoal('one');
  const plan = (graduationYear) => makePlan({ goals: [goal], steps: [makeStep('doc:transcript')], profile: { graduationYear } });
  const early = plan(2029);
  const note = early.warnings.find(({ code }) => code === 'before-finish');
  assert.equal(note?.goalId, 'one');
  assert.match(note.text, /2027.*2029/u);
  assert.match(early.goals[0].reason, /2029/u);
  assert.equal(early.goals[0].role, 'dream');
  assert.ok(early.weeks.flatMap((week) => week.tasks).length > 0);
  assert.equal(plan(2027).warnings.some(({ code }) => code === 'before-finish'), false);
});
