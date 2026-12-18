import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPersonalPlan } from '../js/route/personal-plan.js';
import { loadRouteState, exportState, importState, setSchoolWeek, setGoalStatus } from '../js/route/route-state.js';
import { homePlan } from '../js/today/home.js';
import { todayModel } from '../js/today/today-view.js';
import { weekKey } from '../js/exams/study-plan.js';
import { recoverPlan } from '../js/route/plan-recovery.js';

const today = '2027-01-19';
const goal = (id, closes, confidence = 'confirmed', state = 'open', extra = {}) =>
  ({ id, name: id, deadline: { closes, confidence, state, ...extra } });
const task = (key, id, extras = {}) => ({
  taskId: `week:${key}:${id}`, routeId: id, kind: 'action', title: id, done: false, minutes: 15, ...extras,
});
const make = (goals, steps, weekPlan, extras = {}, options = {}) => {
  const state = importState(exportState({ ...loadRouteState(), goals: goals.map(x => x.id), weekPlan, ...extras }));
  return buildPersonalPlan({ today, route: { goals, steps }, routeState: state, ...options });
};
const paper = (id, ids, extra) => ({
  id, title: 'Запросить справку', kind: 'document', phase: 'docs', programIds: ids, ...extra,
});
const all = p => p.weeks.flatMap(w => w.tasks);

test('return after two weeks explains both missed and reachable goals without moving their official dates', () => {
  const k = '2027-W01';
  const goals = [goal('closed', '2027-01-10', 'confirmed', 'closed', { clock: '22:30' }), goal('open', '2027-01-28')];
  const steps = [paper('doc:shared', ['closed','open']), paper('doc:done', ['open'], { done: true })];
  const plan = make(goals, steps, { [k]: [task(k,'apply:closed'), task(k,'doc:shared'),
    task(k,'doc:done',{done:true,completedAt:'2027-01-05'}),
    { taskId: `study:${k}:ielts:L`, kind:'practice', title:'Разобрать пробник', done:false, minutes:30 },
  ] });
  const { recovery } = plan;
  assert.equal(recovery.done, 1);
  assert.deepEqual(recovery.weeks, [k]);
  assert.deepEqual(recovery.goals.map(g => [g.id,g.outcome,g.closes,g.clock ?? null]),
    [['closed','closed','2027-01-10','22:30'], ['open','continue','2027-01-28',null]]);
  assert.equal(recovery.items.find(i => i.routeId === 'apply:closed').outcome, 'drop');
  assert.equal(recovery.items.find(i => i.routeId === 'doc:shared').outcome, 'later-week');
  assert.equal(recovery.items.find(i => i.title === 'Разобрать пробник').outcome, 'drop');
  assert.ok(recovery.items.every(i => i.reason));
  assert.equal(recovery.items.some(i => i.routeId === 'doc:done'), false);
  assert.equal(all(plan).some(x => x.applicationGoalId === 'closed'), false);
  assert.equal(all(plan).find(x => x.applicationGoalId === 'open').actionDue, '2027-01-28');
});

test('a passed projected date is distinct from actual closure and offers verification', () => {
  const k = '2027-W01';
  const g = goal('uncertain', '2027-01-08','expected','closed');
  const plan = make([g],[],{[k]:[task(k,'apply:uncertain')]});
  assert.equal(plan.recovery.goals[0].outcome, 'verify');
  assert.equal(plan.recovery.goals[0].confidence, 'expected');
  assert.ok(plan.week.tasks.some(t => t.kind === 'verify' && t.programIds.includes('uncertain')));
  assert.ok(!all(plan).some(t => t.routeId === 'apply:uncertain'));
  const route = { goals:[g] }, routeState = loadRouteState();
  const view = homePlan(todayModel({route,routeState,today}),{route,routeState,today});
  assert.equal(view.past[0].expected, true);
});

test('a past chosen weekday is released, not a fabricated cutoff; it remains explainable after storage', () => {
  const k = weekKey(today);
  const g = goal('open', '2027-01-24');
  const s = paper('doc:only',['open']);
  const result = make([g],[s],{[k]:[task(k,s.id,{day:'2027-01-18'})]});
  const replaced = result.week.tasks.find(t=>t.routeId===s.id);
  assert.equal(replaced.day, undefined);
  assert.equal(replaced.missedDay, '2027-01-18');
  assert.equal(result.recovery.items[0].outcome, 'today-week');
  const repeat = make([g],[s],{[k]:result.week.tasks});
  assert.equal(repeat.recovery.items[0].outcome, 'today-week');
  const reviewed = make([g],[s],{[k]:result.week.tasks},{lastReview:today});
  assert.equal(reviewed.recovery.reviewedOn,today);
  const item = reviewed.recovery.items.find(item => item.chosenDay === '2027-01-18');
  assert.equal(item.outcome,'queued');
  assert.equal(reviewed.week.tasks.find(t => t.routeId === s.id).day,undefined);
  assert.equal(reviewed.weeks.find(w => w.tasks.some(t => t.applicationGoalId === 'open'))
    .tasks.find(t => t.applicationGoalId === 'open').actionDue,'2027-01-24');
});

test('an earlier confirmed date removed from the catalogue is still visible as last recorded', () => {
  const k = '2027-W01';
  const g = goal('updated',null,null,'unknown');
  const result = make([g],[],{[k]:[task(k,'apply:updated',{checkpointKind:'apply',actionDue:'2027-01-11',programIds:['updated']})]});
  const row = result.recovery.items[0];
  assert.equal(row.actionDue,'2027-01-11');
  assert.match(row.reason,/проверь|сверь/iu);
  assert.equal(result.recovery.goals[0].closes,null);
  assert.equal(result.recovery.goals[0].outcome,'verify');
});

test('cannot schedule into a full school week; sent and closed dates have distinct reasons', () => {
  const k = '2027-W01';
  const a = goal('school',today);
  const b = goal('sent',today);
  const state = setSchoolWeek(setGoalStatus(loadRouteState(),'sent','submitted','2027-01-05'),
    {start:'2027-01-18',minutes:0,blockedDays:[]});
  const plan = make([a,b],[paper('doc:urgent',['school'])],
    {[k]:[task(k,'doc:urgent'),task(k,'apply:sent')]},
    {schoolWeek:state.schoolWeek,statuses:state.statuses});
  assert.equal(plan.recovery.goals.find(g=>g.id==='school').outcome,'verify');
  assert.equal(plan.recovery.items.find(i=>i.routeId==='doc:urgent').outcome,'verify');
  assert.equal(plan.recovery.goals.find(g=>g.id==='sent').outcome,'sent');
  assert.equal(plan.week.minutes,0);
  assert.ok(plan.warnings.some(w=>w.code==='application-capacity' && w.actionDue===today));
});

test('the previous public deadline survives a new cycle even if its filing task was only in a future week', async () => {
  const { prepareCurrentWeek } = await import('../js/today/weekly.js');
  const before = '2027-01-06';
  const old = goal('updated','2027-01-12','confirmed','open',{clock:'18:15'});
  const step = paper('doc:certificate',['updated']);
  const state = {...loadRouteState(),goals:['updated']};
  const oldPlan = prepareCurrentWeek(state,{goals:[old],steps:[step],week:[step]},null,before,{});
  assert.ok(!oldPlan.week.tasks.some(t=>t.applicationGoalId==='updated'));
  const fresh = goal('updated','2027-02-04','confirmed','open',{clock:'19:00'});
  const newPlan = prepareCurrentWeek(importState(exportState(oldPlan.state)),
    {goals:[fresh],steps:[step],week:[step]},null,today,{});
  const expected = [{closes:'2027-01-12',clock:'18:15'}];
  assert.deepEqual(newPlan.personalPlan.recovery.goals[0].formerDeadlines,expected);
  const rebuilt = prepareCurrentWeek(importState(exportState(newPlan.state)),
    {goals:[fresh],steps:[step],week:[step]},null,today,{});
  assert.deepEqual(rebuilt.personalPlan.recovery.goals[0].formerDeadlines,expected);
  assert.equal(rebuilt.personalPlan.recovery.goals[0].closes,'2027-02-04');
});

test('a dated missed task removed while recalculating the same week remains in the review', async () => {
  const { prepareCurrentWeek } = await import('../js/today/weekly.js');
  const key = weekKey(today), oldId = 'doc:removed';
  const g = goal('same','2027-01-24');
  const state = {...loadRouteState(),goals:['same'],weekPlan:{[key]:[task(key,oldId,{day:'2027-01-18',programIds:['same']})]}};
  const route = {goals:[g],steps:[],week:[]};
  const first = prepareCurrentWeek(state,route,null,today,{});
  assert.ok(first.personalPlan.recovery.items.some(x=>x.routeId===oldId));
  const rebuilt = prepareCurrentWeek(importState(exportState(first.state)),route,null,today,{});
  assert.ok(rebuilt.personalPlan.recovery.items.some(x=>x.routeId===oldId));
  assert.ok(!rebuilt.week.tasks.some(x=>x.routeId===oldId));
});


test('a saved review compares only real history, active schedule and carry queue, without implying a fresh review', () => {
  const past = '2027-W01', current = weekKey(today);
  const old = [task(past,'doc:done',{done:true}), task(past,'doc:in',{day:'2027-01-05',programIds:['a']}),
    task(past,'doc:carry',{programIds:['a']}), task(past,'doc:out',{actionDue:'2027-01-08'}),
    { taskId:`study:${past}:ielts:L`,kind:'practice',title:'Проба',done:false }];
  const routeState = { lastReview: '2027-01-18', weekPlan:{ [past]:old }, carryTasks:[
    task(past,'doc:carry',{programIds:['a']}), task(past,'doc:other-carry'),
  ] };
  const tasks = [task(current,'doc:in',{programIds:['a']}),
    { taskId:`study:${current}:ielts:L`,kind:'practice',title:'Другая проба',done:false }];
  const base = { history:{weeks:[],pending:[]}, goals:[], weeks:[{ key:current, tasks }], routeState, routeSteps:[], warnings:[], today };
  const saved = recoverPlan(base);
  assert.equal(saved.reviewedOn,'2027-01-18');
  assert.equal(saved.done,1);
  assert.deepEqual(saved.items.map(item => item.outcome), ['completed','queued','held','outside','outside','held']);
  assert.equal(saved.items[1].chosenDay,'2027-01-05');
  assert.equal(saved.items[3].actionDue,'2027-01-08');
  assert.equal(tasks[0].day,undefined);
  assert.equal(recoverPlan({ ...base, routeState:{...routeState,lastReview:undefined} }),null);
  assert.equal(recoverPlan({ ...base, routeState:{...routeState,lastReview:'2027-01-20'} }),null);
  assert.deepEqual(recoverPlan({ ...base, routeState:{lastReview:today} }).items,[]);
  const scoped = recoverPlan({ ...base, weeks:[{key:current,tasks:[task(current,'doc:in',{programIds:['b']})]}] });
  assert.equal(scoped.items[1].outcome,'outside');
  const newCycle = recoverPlan({ ...base, weeks:[{ key:current,
    tasks:[task(current,'doc:out',{actionDue:'2027-02-05'})] }] });
  assert.equal(newCycle.items[3].outcome,'outside');
  assert.equal(newCycle.items[3].actionDue,'2027-01-08');
  const live = recoverPlan({ ...base, history:{ weeks:[past], pending:[] } });
  assert.equal(live.reviewedOn,undefined);
});
