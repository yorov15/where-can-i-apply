import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildWeek } from '../js/today/week-kernel.js';
import { buildPersonalPlan } from '../js/route/personal-plan.js';
import { loadRouteState } from '../js/route/route-state.js';
import { isTask } from '../js/lib/goal-status.js';
import { buildCombinedRoute } from '../js/route/route-combined.js';
import { withDeadlineTiming } from '../js/lib/deadline.js';

const today = '2027-01-03';
const p = (id, closes, extra = {}) => ({
  id, name: { ru: id }, hostCountry: 'US', level: 'bachelor',
  deadline: { opens: null, closes, confidence: closes ? 'confirmed' : 'expected', ...extra },
  coverage: { tuition: true, living: true }, eligibility: {},
});
const a = (ru, kind='steps') => ({ kind, field:null, ru });
const signed = id => ({ source:{url:`https://example.edu/${id}`, approvedBy:'assistant',lastVerified:'2026-12-23'} });
const make = ({ programs, graduationYear, dates = {}, conditions = {}, pages = {}, statuses = {}, weekPlan={}, now }) => {
  if (now) programs = withDeadlineTiming(programs, {now, timeZone:'Asia/Dushanbe'});
  const profile = { citizenship:'TJ', schoolCountry:'TJ', schoolYears:11, graduationYear, languageTests:[], exams:[] };
  const state = { ...loadRouteState(), goals:programs.map(g => g.id), hoursPerWeek:3, weekPlan, statuses };
  const contexts = programs.map(program => ({program, conditions:conditions[program.id] ?? [], page:pages[program.id]}));
  return buildWeek({ contexts, profile, today:dates.today ?? today, tracks:{}, documents:{}, state, programs,
    pages, conditions, essaySpecs:{}, planner:buildPersonalPlan }).weeklySnapshot.personalPlan;
};
const all = plan => plan.weeks.flatMap(w => w.tasks);
const sent = { status:'submitted', since:'2027-01-02' };

test('grade 9 or 10: prepare for own intake; no form or filing check for this intake', () => {
  const programs = [p('next-plan','2027-01-15'),p('no-calendar',null)];
  const conditions = {'next-plan':[a('Заявка через Common Application (Common App).', 'documents')]};
  for (const graduationYear of [2028,2029]) {
    const plan = make({ programs, graduationYear, conditions });
    assert.equal(all(plan).some(t => t.checkpointKind === 'apply' || /Открой форму заявки|всё ли готово для подачи/u.test(t.title)), false);
    assert.deepEqual(all(plan).filter(t => t.checkpointKind === 'prepare-cycle').flatMap(t => t.programIds).sort(), programs.map(g => g.id).sort());
    assert.equal(plan.readiness.length, 0);
    assert.deepEqual(plan.goals.map(g => g.decision.rule), ['prepare-next-cycle','prepare-next-cycle']);
  }
});

test('a projected later date cannot revive the current-intake form or fallback queue', () => {
  const profile = { citizenship:'TJ', schoolCountry:'TJ', schoolYears:11, graduationYear:2028 };
  const program = p('projected','2027-12-03',{confidence:'expected'});
  const conditions = [a('Заявка через Common Application (Common App).','documents')];
  const route = buildCombinedRoute({contexts:[{ program, conditions }], profile, today, state:loadRouteState()});
  assert.ok(route.steps.some(s => s.kind === 'apply'));
  assert.equal(route.steps.some(isTask), false);
  assert.deepEqual(route.week, []);
  assert.ok(!all(make({programs:[program], graduationYear:2028, conditions:{projected:conditions}})).some(t => t.checkpointKind === 'apply'));
});

test('school completion this year and explicitly later published intake still get real deadlines', () => {
  const program = p('good-window','2027-04-15');
  assert.ok(all(make({ programs:[program], graduationYear:2027 })).some(t => t.checkpointKind === 'apply'));
  const conditions = { 'good-window':[a('Набор 2028. Первый этап по документам.')] };
  assert.ok(all(make({ programs:[program], graduationYear:2028, conditions })).some(t => t.checkpointKind === 'apply'));
});

test('sent only: aid, bank confirmation, letters, grades and portal are separate unsent items; no assumed round', () => {
  const id = 'example-uni', program = p(id,'2027-01-02');
  const conditions = {[id]:[
    a('В ED II подай бесплатную форму JHU International Student Financial Aid Application.'),
    a('Финпомощь: ED II до 15 января 2027, обычный тур до 15 февраля 2027.'),
    a('Форма Certification of Finances (COF): всем иностранным заявителям подтвердить средства.', 'must'),
    a('Нужны две рекомендации учителей.', 'documents'),
    a('Оценки за середину года досылают, когда появятся.', 'documents'),
    a('Если вуз запросит налоговые документы, загрузи их в кабинет поступающего.', 'note'),
  ]};
  const plan = make({ programs:[program], graduationYear:2027, conditions, pages:{[id]:signed(id)}, statuses:{[id]:sent} });
  const kinds = new Set(all(plan).map(t => t.checkpointKind));
  for (const kind of ['aid','finance-confirmation','recommendations','grades','portal']) assert.ok(kinds.has(`submitted-${kind}`),kind);
  const aid = all(plan).find(t => t.checkpointKind === 'submitted-aid');
  assert.match(aid.hint,/15 января 2027.+15 февраля 2027/u);
  assert.equal(aid.actionDue, undefined, 'no confirmed application round');
  assert.equal(kinds.has('apply'),false);
  const done = { ...aid, done:true };
  const later = make({ programs:[program], graduationYear:2027, conditions, pages:{[id]:signed(id)}, statuses:{[id]:sent},
    dates:{today:'2027-01-11'}, weekPlan:{[plan.week.key]:[done]} });
  assert.ok(!all(later).some(t => t.checkpointKind === 'submitted-aid' && !t.done), 'not recreated after marking');
});

test('drops passed aid, keeps an independent official recommendation window until its real cutoff', () => {
  const id = 'clock-uni', program = p(id,'2027-01-02',{ supporting:{ closes:'2027-01-03', closesAt:'2027-01-03T18:00:00+09:00',confidence:'confirmed' } });
  const options = { programs:[program], graduationYear:2027, statuses:{[id]:sent},
    conditions:{[id]:[a('Подай CSS Profile.'), a('Финпомощь: до 2 января 2027.')]},
    pages:{[id]:{...signed(id), deadlineSources:{supporting:{url:'https://example.edu/references'}}}} };
  const before = all(make({ ...options, now:'2027-01-03T08:59:59Z'}));
  assert.equal(before.some(t => t.checkpointKind === 'submitted-aid'),false);
  assert.equal(before.find(t => t.checkpointKind === 'submitted-recommendations')?.publicDue,'2027-01-03');
  const after = all(make({ ...options, now:'2027-01-03T09:00:01Z'}));
  assert.equal(after.some(t => t.checkpointKind === 'submitted-recommendations'),false);
});

test('signed Cornell card: RD aid stays to March 1, January supporting documents expire, grades stay separate', () => {
  const id = 'cornell';
  const read = name => JSON.parse(readFileSync(new URL(`../data/${name}/${id}.json`, import.meta.url), 'utf8'));
  const program = read('programs');
  const conditions = {[id]:read('conditions').textConditions};
  const pages = {[id]:{source:program.source}};
  const options = { programs:[program], graduationYear:2027, conditions, pages, statuses:{[id]:sent} };
  const on = today => all(make({...options, dates:{today}}));
  const january = on('2027-01-03');
  assert.match(january.find(t => t.checkpointKind === 'submitted-aid')?.hint ?? '', /1 марта 2027/u);
  const letters = january.find(t => t.checkpointKind === 'submitted-recommendations');
  assert.match(letters?.hint ?? '', /19 января/u);
  assert.equal(letters.actionDue, undefined, 'round unselected');
  const afterDocs = on('2027-01-20');
  assert.ok(!afterDocs.some(t => t.checkpointKind === 'submitted-recommendations'));
  assert.ok(afterDocs.some(t => t.checkpointKind === 'submitted-grades'));
  assert.ok(afterDocs.some(t => t.checkpointKind === 'submitted-aid'));
  assert.ok(!on('2027-03-02').some(t => t.checkpointKind === 'submitted-aid'));
});

test('signed NYUAD card: February 1 23:59 EST aid remains until February 2 09:59 in Dushanbe', () => {
  const id = 'nyuad';
  const read = name => JSON.parse(readFileSync(new URL(`../data/${name}/${id}.json`, import.meta.url), 'utf8'));
  const program = read('programs');
  const options = { programs:[program], graduationYear:2027, conditions:{[id]:read('conditions').textConditions},
    pages:{[id]:{ source:program.source }}, statuses:{[id]:sent}, dates:{today:'2027-02-02'} };
  const before = all(make({...options, now:'2027-02-02T04:58:59Z'})).find(t => t.checkpointKind === 'submitted-aid');
  assert.match(before?.hint ?? '', /2 февраля.+09:59/u);
  assert.equal(before.actionDue, undefined, 'round unselected');
  assert.ok(!all(make({...options, now:'2027-02-02T04:59:01Z'})).some(t => t.checkpointKind === 'submitted-aid'));
});

test('signed JHU card: keep the free form instruction as well as dated alternatives', () => {
  const id = 'jhu';
  const read = name => JSON.parse(readFileSync(new URL(`../data/${name}/${id}.json`, import.meta.url), 'utf8'));
  const program = read('programs');
  const plan = make({ programs:[program], graduationYear:2027, conditions:{[id]:read('conditions').textConditions},
    pages:{[id]:{ source:program.source }}, statuses:{[id]:sent} });
  const aid = all(plan).find(t => t.checkpointKind === 'submitted-aid');
  assert.match(aid?.hint ?? '', /бесплатную форму JHU International Student Financial Aid Application/u);
  assert.match(aid?.hint ?? '', /15 января 2027.+15 февраля 2027/u);
});
