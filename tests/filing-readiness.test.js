import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { emptyProfile } from '../js/profile/profile.js';
import { withDeadlineTiming } from '../js/lib/deadline.js';
import { buildPersonalPlan } from '../js/route/personal-plan.js';
import { buildCombinedRoute } from '../js/route/route-combined.js';
import { exportState, importState, loadRouteState, setGoals } from '../js/route/route-state.js';
import { readinessProgress, readinessSchedule, saveReadinessCheck } from '../js/route/filing-readiness.js';
import { saveMaterialVersion, markMaterialSubmitted } from '../js/application/application.js';
import { saveRecommender, setRecommenderStatus } from '../js/application/recommenders.js';

const load = name => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url), 'utf8'));
const program = (id, closes, attrs) => ({ id, name: { ru: id }, deadline: { closes, confidence: 'confirmed', ...attrs } });
const goal = (program, extra) => ({ id: program.id, name: program.name.ru, program, ...extra });
const stateOf = (...ids) => setGoals(loadRouteState(), ids);
const today = '2027-01-07';
const portal = 'https://admission.kaist.ac.kr/intl-undergraduate/application/ApplicationGuide/ApplicationTimeline';
const recSource = { url: portal };
const required = { kind: 'documents', ru: 'Рекомендательные письма', recommendationEvidence: 'Two recommendation letters are required.' };
const separate = { confidence: 'confirmed', closes: '2027-01-21', closesAt: '2027-01-21T18:00:00+09:00' };
const kaist = program('kaist', '2027-01-14', { opens: '2026-11-10', supporting: separate });
const optional = { kind: 'documents', ru: 'Рекомендации по желанию', recommendationEvidence: 'Optional letters of recommendation' };

test('exact D−14/7/2, no invented trigger before/after, and goals do not merge', () => {
  const goals = [goal(program('one', '2027-01-09')), goal(program('two', '2027-01-21')), goal(program('three', '2027-01-14')),
    goal(program('too-soon', '2027-01-08')), goal(program('too-early','2027-01-22')),
    goal(program('expected','2027-01-14',{ confidence: 'expected' })), goal(program('open', null)),
    goal(program('submitted','2027-01-14'), { status:'submitted', sent:true }),
    goal(program('blocked','2027-01-14'), { profileBlocked: true }),
    goal(program('already-closed','2027-01-06'))];
  const schedule = readinessSchedule({ goals, today });
  assert.deepEqual(schedule.filter(item => item.on === today).map(({ goalId, daysBefore }) => [goalId, daysBefore]),
    [['one', 2], ['three', 7], ['two', 14]]);
  assert.deepEqual(schedule.filter(item => item.goalId === 'too-early').map(item => item.daysBefore), [14, 7, 2]);
  assert.equal(schedule.some(item => ['too-soon','expected','open','submitted','blocked','already-closed'].includes(item.goalId)), false);
});

test('a known instant uses local calendar day, not UTC or the campus calendar; date-only stays unchanged', () => {
  const [crosses, dateOnly] = withDeadlineTiming([
    program('crosses', '2027-01-15', { closesAt: '2027-01-15T02:30:00+14:00' }),
    program('date-only', '2027-01-15'),
  ], { now: Date.parse('2027-01-07T23:05:00Z'), timeZone: 'Asia/Dushanbe' });
  const schedule = readinessSchedule({ goals: [goal(crosses), goal(dateOnly)], today });
  const audit = schedule.find(item => item.goalId === 'crosses' && item.on === today);
  assert.deepEqual([audit.closes, audit.clock, audit.daysBefore], ['2027-01-14', '17:30', 7]);
  assert.equal(schedule.find(item => item.goalId === 'date-only').on, '2027-01-08');
});

test('one application and separate supported recommendation round; sent application does not close teacher step', () => {
  const options = { goals: [goal(kaist)], conditions: { kaist: [optional] }, pages: { kaist: { deadlineSources: { supporting: recSource } } }, today };
  const coincident = readinessSchedule(options).filter(item => item.on === today);
  assert.deepEqual(coincident.map(item => [item.stage, item.daysBefore]), [['application', 7], ['recommendation', 14]]);
  assert.equal(coincident[0].recommendation.need, 'separate');
  assert.equal(coincident[1].recommendation.need, 'optional');
  assert.equal(coincident[1].source, portal);
  assert.equal(readinessSchedule({ ...options, pages: {} }).some(item => item.stage === 'recommendation'), false);
  assert.deepEqual(readinessSchedule({ ...options, goals: [goal(kaist, { status:'submitted', sent:true })], today: '2027-01-19' })
    .map(item => [item.stage, item.daysBefore]), [['recommendation', 2]]);
  assert.deepEqual(readinessSchedule({ ...options, goals: [goal(kaist, { status:'answered', sent:true })] }), []);
});

test('readiness is separate from ordinary work budgets; downstream signed deadline inferred nowhere', () => {
  const today = '2026-12-31', programs = [program('alpha', '2027-01-14')];
  const routeState = stateOf('alpha');
  const route = buildCombinedRoute({ contexts: [{ program: programs[0] }], state: routeState, profile: emptyProfile(), today });
  const plan = buildPersonalPlan({ route, routeState, programs, today });
  assert.equal(plan.readiness.find(item => item.on === today).daysBefore, 14);
  assert.equal(plan.week.tasks.some(item => item.kind === 'readiness'), false);
});

test('explicit save is scoped, survives export/import and the next audit without auto-completing', () => {
  const goals = [goal(program('one','2027-01-21')), goal(program('two','2027-01-21'))];
  let state = stateOf('one','two');
  const [audit, other] = readinessSchedule({ goals, today }).filter(item => item.on === today);
  assert.equal(saveReadinessCheck(state, audit, { fields: { files: { status: 'done' } } }, '2027-01-06'), null);
  assert.equal(saveReadinessCheck(state, audit, { fields: { files: { status: 'invented' } } }, today), null);
  state = importState(exportState(saveReadinessCheck(state, audit, {
    fields: { files: { status: 'partial', note: 'Выписка' }, signatures: { status: 'na' } } }, today)));
  assert.deepEqual(readinessProgress(audit, state, today).check.fields,
    { files: { status: 'partial', note: 'Выписка' }, signatures: { status: 'na' } });
  assert.equal(readinessProgress(other, state, today).check, null);
  const next = readinessSchedule({ goals, today: '2027-01-14' }).find(item => item.goalId === 'one');
  assert.equal(readinessProgress(next, state, '2027-01-14').check.checkedOn, today);
  const revised = readinessSchedule({ goals: [goal(program('one','2027-01-22'))], today })[0];
  assert.equal(readinessProgress(revised, state, today).check, null);
});

test('saved draft ≠ submitted version ≠ confirmed portal upload; requested ≠ actually sent', () => {
  const goals = [goal(program('alpha','2027-01-21',{ opens: '2026-12-01' })), goal(program('beta','2027-01-21'))];
  const audit = readinessSchedule({ goals, today, conditions:{ alpha:[required] } })[0];
  let state = stateOf('alpha','beta');
  for (const [id, goalId] of [['draft','alpha'],['done','alpha'],['foreign','beta']]) {
    state = saveMaterialVersion(state, { id, goalId, versionId:id, title:id, kind:'essay', text:'Private essay' }, today);
  }
  state = markMaterialSubmitted(state,'done','done',today);
  state = markMaterialSubmitted(state,'foreign','foreign',today);
  for (const [id, name, goalIds] of [['1','Учитель 1',['alpha','beta']], ['2','Учитель 2',['alpha']], ['3','Учитель 3',['beta']]]) {
    state = saveRecommender(state, { id, name, goalIds });
  }
  state = setRecommenderStatus(state,'1','alpha','agreed',today);
  state = setRecommenderStatus(state,'2','alpha','sent',today);
  state = setRecommenderStatus(state,'3','beta','sent',today);
  const progress = readinessProgress(audit,state,today);
  assert.deepEqual(progress.materials.map(({ title, status }) => [title,status]), [['draft','draft'],['done','marked-sent']]);
  assert.deepEqual(progress.recommenders.map(({ name, status }) => [name,status]), [['Учитель 1','agreed'],['Учитель 2','sent']]);
  assert.equal(progress.check,null);
  assert.equal(JSON.stringify(progress).includes('Private essay'),false);
});

test('Brunei only checks the applicant’s referee email; Birmingham UCAS reference remains route-specific', () => {
  const brunei = program('brunei-bdgs','2027-01-21');
  const birmingham = program('birmingham','2027-01-21');
  const condition = id => load(`conditions/${id}`).textConditions;
  const schedule = readinessSchedule({ goals:[goal(brunei),goal(birmingham)], today, conditions: {
    'brunei-bdgs':condition('brunei-bdgs'), birmingham:condition('birmingham'),
  } });
  const a = schedule.find(item => item.goalId === 'brunei-bdgs');
  const b = schedule.find(item => item.goalId === 'birmingham');
  assert.equal(a.recommendation.need,'referee-contact');
  assert.equal(b.recommendation.need,'school-reference');
  const state = stateOf('brunei-bdgs');
  assert.equal(saveReadinessCheck(state, a, { fields: { contact: { status:'na' } } }, today), null);
  assert.equal(saveReadinessCheck(state, a, { fields: { contact: { status:'done' } } }, today)
    .readinessChecks[0].fields.contact.status,'done');
});
