import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadRouteState, setSchoolWeek, setStudyHours, setGoalStatus, exportState, importState } from '../js/route/route-state.js';
import { buildPersonalPlan } from '../js/route/personal-plan.js';
import { prepareCurrentWeek, setTaskDay, studyCalendarEvents } from '../js/today/weekly.js';
import { examTimingRisk } from '../js/route/plan-constraints.js';

const today = '2026-12-18';
const start = '2026-12-14';
const key = '2026-W51';
const close = (day) => ({ state:'open', closes:day, confidence:'confirmed' });
const goal = (id, due = '2027-01-04') => ({ id, name:`Тестовый вуз ${id}`, deadline:close(due) });
const doc = (id, who, due = '2026-12-20') => ({ id:`doc:${id}`, kind:'document', phase:'docs', title:`Запросить справку ${id}`, due, programIds:[who] });
const exam = { id:'test:ielts', kind:'test', phase:'tests', title:'Сдать IELTS', target:{ test:'IELTS', min:6.5 }, testGroup:'english', programIds:['a'] };
const state = setStudyHours(loadRouteState(),4);

function setup({ goals = [goal('a')], steps = [], snapshot = state, options = {} } = {}) {
  const programs = goals.map(item => ({ id:item.id, name:{ ru:item.name }, deadline:item.deadline,
    eligibility:{ language:{ anyOf:[{ test:'IELTS', min:6.5 }, { test:'TOEFL_IBT_2026', min:4.5 }] } } }));
  const route = { goals, steps, week:steps };
  return { route, options: { programs, ...options }, snapshot };
}

test('E: явные 35 минут и закрытая пятница не превращаются в обычные 4 часа, срок подачи не сдвигается', () => {
  const near = goal('a','2026-12-20');
  const snap = setSchoolWeek(state,{ start, minutes:35, blockedDays:[today,'2026-12-21'] });
  const saved = importState(exportState(snap));
  assert.deepEqual(saved.schoolWeek,{ start, minutes:35, blockedDays:[today] });
  const { route, options } = setup({ goals:[near,goal('b')],steps:[doc('school','a')], snapshot:saved });
  const first = prepareCurrentWeek(saved,route,null,today,options);
  assert.equal(first.week.budget,35);
  assert.ok(first.week.minutes<=35);
  assert.ok(!first.week.availableDays.includes(today));
  const filing = first.week.tasks.find(task => task.applicationGoalId === 'a');
  assert.equal(filing.plannedBy,near.deadline.closes);
  assert.equal(filing.actionDue,near.deadline.closes);
  assert.match(first.personalPlan.warnings.find(w => w.code==='school-exam-week').text,/35 мин вместо обычных 240/u);
  assert.equal(first.personalPlan.weeks[1].budget,240);
  assert.equal(setTaskDay(first.state,key,filing.taskId,today,today).weekPlan[key].find(t=>t.taskId===filing.taskId).day,undefined);
  const allowed = setTaskDay(first.state,key,filing.taskId,'2026-12-19',today);
  assert.ok(studyCalendarEvents(allowed,today).some(item => item.date === '2026-12-19'));
});

test('E: после уменьшения лимита зачтённое остаётся в журнале, произвольных минут и новых дел нет', () => {
  const saved = { ...setSchoolWeek(state,{ start, minutes:10, blockedDays:[] }), weekPlan:{ [key]:[
    { taskId:'historic', title:'Проверено раньше', minutes:25, kind:'action', done:true },
  ] } };
  const { route, options } = setup({ steps:[doc('school','a')] });
  const planned = prepareCurrentWeek(saved,route,null,today,options);
  assert.equal(planned.week.budget,10);
  assert.equal(planned.week.minutes,0);
  assert.equal(planned.week.historyOutsideBudget,1);
  assert.ok(planned.state.weekPlan[key].some(task => task.taskId==='historic' && task.done && task.minutes===25));
});

test('E: занятые оставшиеся дни дают нулевой лимит и проверку близкого срока без новой даты', () => {
  const saved = setSchoolWeek(state,{ start, minutes:60, blockedDays:[today,'2026-12-19','2026-12-20'] });
  const close = '2026-12-20';
  const { route, options } = setup({ goals:[goal('a',close)], steps:[doc('report','a')] });
  const planned = prepareCurrentWeek(saved,route,null,today,options);
  assert.equal(planned.week.budget,0);
  assert.equal(planned.week.tasks.length,0);
  assert.ok(planned.personalPlan.warnings.some(w => w.code === 'application-capacity' && w.actionDue === close));
});

test('F: пропущенный IELTS ведёт к проверке результата и только к подтверждённому TOEFL', () => {
  const page = { source:{ url:'https://example.org/admissions' } };
  const { route, options } = setup({ steps:[exam], options:{ pages:{ a:page },
    examPlans:{ [exam.id]:{ booked:'2026-12-10', pastBooking:true, hasTime:false } } } });
  const plan = buildPersonalPlan({ ...options, route, routeState:state, today });
  const warning = plan.warnings.find(w => w.code==='exam-too-late');
  assert.match(warning.text,/IELTS: Записанная дата уже прошла.*проверь в кабинете/u);
  assert.match(warning.text,/условиях указаны также TOEFL/u);
  assert.match(warning.text,/проверь|сверь условия следующего набора/u);
  assert.doesNotMatch(warning.text,/Duolingo|\d{2}\.\d{2}/u);
  assert.equal(warning.url,page.source.url);
  assert.match(warning.freeUrl,/^https:\/\/ielts\.org\//u);
  assert.ok(!plan.weeks.flatMap(w=>w.tasks).some(t=>t.routeId==='apply:a'));
  assert.equal(examTimingRisk(exam,{ pastBooking:true, certifiedTargetMet:true },today),null);
});

test('B: ноль не открывает платную или непроверенную подачу; известный взнос и бесплатная работа видны', () => {
  const goals = [goal('a'),goal('b'),goal('c')];
  const { route, options } = setup({ goals, steps:[exam], options:{ conditions:{
    a:[{fee:{amount:50,currency:'USD',source:{url:'https://example.org/fee'}}}],
    c:[{fee:{amount:0,currency:'USD'}}],
  } } });
  const plan = buildPersonalPlan({ ...options, route, routeState:state, today, budgetUsd:0 });
  const byGoal = goalId => plan.warnings.find(w=>w.goalId===goalId&&w.code.startsWith('budget-'));
  assert.match(byGoal('a').text,/50.*При бюджете 0 не оплачивай/u);
  assert.match(byGoal('a').freeUrl,/^https:\/\/ielts\.org\//u);
  assert.match(byGoal('b').text,/Цена подачи не подтверждена.*собери копии/u);
  assert.match(byGoal('c').text,/Подача без взноса.*не означает бесплатные экзамены/u);
  const tasks = plan.weeks.flatMap(week=>week.tasks);
  assert.ok(tasks.filter(t=>['a','b'].includes(t.applicationGoalId)).every(t=>!t.routeId && /Сверь, получится/u.test(t.title)));
  assert.equal(tasks.find(t=>t.applicationGoalId==='c').routeId,'apply:c');
});

test('F: завершённая заявка не становится запасным маршрутом или вновь обязательным экзаменом', () => {
  const { route, options } = setup({ goals:[goal('a'),goal('b')],steps:[exam],options:{ examPlans:{ [exam.id]:{ tooLate:true } } } });
  const snapshot = setGoalStatus(state,'b','submitted',today);
  const plan = buildPersonalPlan({ ...options, route, routeState:snapshot, today });
  assert.ok(plan.warnings.some(w=>w.code==='exam-too-late'&&w.goalId==='a'&&!w.text.includes('Тестовый вуз b')));
  assert.ok(!plan.warnings.some(w=>w.code==='exam-too-late'&&w.goalId==='b'));
});
