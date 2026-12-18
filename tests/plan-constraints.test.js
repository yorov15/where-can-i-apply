import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadRouteState, setSchoolWeek, setStudyHours, setGoalStatus, exportState, importState } from '../js/route/route-state.js';
import { buildPersonalPlan } from '../js/route/personal-plan.js';
import { prepareCurrentWeek, setTaskDay, studyCalendarEvents } from '../js/today/weekly.js';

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
  assert.ok(tasks.filter(t=>['a','b'].includes(t.applicationGoalId)).every(t=>!t.routeId && /Проверь, всё ли готово/u.test(t.title)));
  assert.equal(tasks.find(t=>t.applicationGoalId==='c').routeId,'apply:c');
});

test('F: завершённая заявка не становится запасным маршрутом или вновь обязательным экзаменом', () => {
  const { route, options } = setup({ goals:[goal('a'),goal('b')],steps:[exam],options:{ examPlans:{ [exam.id]:{ tooLate:true, booked:'2027-01-04', resultDate:'2027-01-06' } } } });
  const snapshot = setGoalStatus(state,'b','submitted',today);
  const plan = buildPersonalPlan({ ...options, route, routeState:snapshot, today });
  assert.ok(plan.warnings.some(w=>w.code==='exam-too-late'&&w.goalId==='a'&&!w.text.includes('Тестовый вуз b')));
  assert.ok(!plan.warnings.some(w=>w.code==='exam-too-late'&&w.goalId==='b'));
});

test('F: unbooked shared IELTS is judged per open goal; a later window cannot hide the earlier one', () => {
  const soon = goal('a','2026-12-19');
  const distant = goal('b','2027-02-15');
  const step = { ...exam, programIds:['a','b'], due:'2027-02-13', dueKind:'exam-plan' };
  const { route, options } = setup({ goals:[soon,distant], steps:[step], options:{ examPlans:{
    [step.id]:{ waitDays:2, lastDate:'2027-02-13', hasTime:true, booked:null },
  } } });
  const plan = buildPersonalPlan({ ...options, route, routeState:state, today });
  const first = plan.warnings.find(w => w.goalId==='a' && w.code==='exam-too-late');
  const second = plan.warnings.find(w => w.goalId==='b' && w.code==='exam-result-check');
  assert.match(first.text,/результат может прийти после нужного срока.*Если до срока результата не будет/u);
  assert.match(second.text,/записи нет.*проверь ближайшую дату.*Если до срока результата не будет/u);
  assert.doesNotMatch(second.text,/результат может прийти после нужного срока/u);
  assert.match(first.freeUrl,/^https:\/\/ielts\.org\//u);
  assert.ok(!plan.weeks.flatMap(w=>w.tasks).some(t=>t.routeId==='apply:a'));
});

test('F: a confirmed closed intake gets a next-window fallback, never a fresh application task', () => {
  const closed = goal('a','2026-12-17');
  closed.deadline.state = 'closed';
  const step = { ...exam, programIds:['a','b'] };
  const { route, options } = setup({ goals:[closed,goal('b')], steps:[step], options:{ examPlans:{
    [step.id]:{ waitDays:2, lastDate:'2027-01-02', hasTime:true, booked:null },
  } } });
  const plan = buildPersonalPlan({ ...options, route, routeState:state, today });
  const notice = plan.warnings.find(w => w.goalId==='a' && w.code==='exam-closed');
  assert.match(notice.text,/Приём на этот набор закрыт.*Не отправляй заявку.*проверь условия следующего набора/u);
  assert.ok(!plan.weeks.flatMap(w=>w.tasks).some(t=>t.applicationGoalId==='a' || t.checkpointKind==='exam-fallback' && t.programIds.includes('a')));
});

test('F: an estimated date does not prove intake closed or a booked result too late', () => {
  const estimated = goal('a','2026-12-17');
  estimated.deadline.state = 'closed';
  estimated.deadline.confidence = 'expected';
  const { route, options } = setup({ goals:[estimated], steps:[exam] });
  const plan = buildPersonalPlan({ ...options, route, routeState:state, today });
  const notice = plan.warnings.find(w => w.goalId==='a' && w.code==='exam-result-check');
  assert.match(notice.text,/ожидаемой дате.*сначала проверь, открыт ли приём/u);
  assert.doesNotMatch(notice.text,/Приём на этот набор закрыт/u);
});

test('F: current qualifying certificate and optional tests must not trigger a new exam', () => {
  const step = { ...exam, programIds:['a','b'] };
  const { route, options } = setup({ goals:[goal('a'),goal('b')], steps:[step], options:{ examPlans:{
    [exam.id]:{ certifiedTargetMet:false, waitDays:10 },
  } } });
  options.programs[0].eligibility.language.anyOf[0].min = 5.5;
  options.programs[1].eligibility.language.optional = true;
  const profile = { citizenship:'TJ', languageTests:[{test:'IELTS',score:6}], exams:[] };
  const plan = buildPersonalPlan({ ...options, route, routeState:state, today, profile });
  assert.ok(!plan.warnings.some(w => w.code==='exam-result-check' || w.code==='exam-too-late'));
});

test('F: school-branch evidence can point to a scoped HSK alternative even without an HSK route step', () => {
  const { route, options } = setup({ options:{ conditions:{
    a:[{ field:'language',kind:'must',ru:'Учёба на китайском. Для одной специальности нужен HSK 4, для других специальностей HSK 5.' },
      { field:'language',kind:'workaround',ru:'Если по китайскому предмету CSCA у тебя 75 баллов или больше, отчёт HSK не нужен.' }],
  } } });
  options.programs[0].eligibility.language = { byInstitution:true };
  const profile = { citizenship:'TJ', languageTests:[{test:'HSK',score:3}], exams:[] };
  const plan = buildPersonalPlan({ ...options, route, routeState:state, today, profile });
  const notice = plan.warnings.find(w => w.goalId==='a' && w.code==='exam-result-check');
  assert.match(notice.text,/HSK.*Если до срока результата не будет.*CSCA.*75 баллов/u);
  assert.match(notice.text,/сверь специальность|проверь условия следующего набора/iu);
  assert.match(notice.freeUrl,/^https:\/\//u);
});

test('F/N: two overdue mandatory results keep separate, named actions for the same goal', () => {
  const sat = { ...exam, id:'test:sat', title:'Сдать SAT', target:{ test:'SAT', min:1300 }, testGroup:'standard' };
  const { route, options } = setup({ steps:[exam,sat], options:{ examPlans:{
    [exam.id]:{ booked:'2026-12-10', pastBooking:true }, [sat.id]:{ booked:'2026-12-11', pastBooking:true },
  } } });
  options.programs[0].eligibility.exam = { anyOf:[{ test:'SAT', min:1300 }] };
  const plan = buildPersonalPlan({ ...options, route, routeState:state, today });
  const rows = plan.week.tasks.filter(t=>t.checkpointKind==='exam-fallback');
  assert.equal(rows.length,2);
  assert.ok(rows.some(t=>t.title.includes('IELTS')));
  assert.ok(rows.some(t=>t.title.includes('SAT')));
  assert.equal(new Set(rows.map(t=>t.taskId)).size,2);
});

test('F: an accepted legacy TOEFL is an existing result, not an exam to book', () => {
  const step = { ...exam, id:'test:toefl-legacy', target:{ test:'TOEFL_IBT', min:83 } };
  const { route, options } = setup({ steps:[step] });
  options.programs[0].eligibility.language.anyOf.push({ test:'TOEFL_IBT',min:83 });
  const plan = buildPersonalPlan({ ...options, route, routeState:state, today,
    profile:{ citizenship:'TJ', languageTests:[{ test:'TOEFL_IBT',score:80 }] } });
  const notice = plan.warnings.find(w=>w.code==='exam-result-check');
  assert.match(notice.text,/примет ли вуз твой результат по старой шкале.*действующий формат/u);
  assert.doesNotMatch(notice.text,/ближайшую дату экзамена/u);
  assert.match(notice.text,/IELTS.*TOEFL по новой шкале/u);
});

test('F: a required SAT or ACT does not need a numeric admissions threshold for a fallback', () => {
  const step = { ...exam,id:'test:sat',title:'Сдать SAT',testGroup:'standard',target:{test:'SAT',min:null},
    members:[{programId:'a',options:[{test:'SAT',min:null},{test:'ACT',min:null}]}] };
  const { route, options } = setup({ steps:[step] });
  options.programs[0].eligibility.exam = { anyOf:step.members[0].options,optional:false };
  const plan = buildPersonalPlan({ ...options, route, routeState:state, today });
  const warning = plan.warnings.find(w=>w.code==='exam-result-check');
  assert.match(warning.text,/SAT.*Если до срока результата не будет.*ACT/u);
  assert.doesNotMatch(warning.text,/балл от|минимальный балл/u);
  assert.ok(!plan.weeks.flatMap(w=>w.tasks).some(t=>t.routeId==='apply:a'));
  options.programs[0].eligibility.exam.optional = true;
  const optional = buildPersonalPlan({ ...options, route, routeState:state, today });
  assert.ok(!optional.warnings.some(w=>w.code==='exam-result-check'));
});

test('F: written language certificate requirement without waiver is separate from advised scores', () => {
  const step = { ...exam, members:[{programId:'a',advisory:true,options:[{ test:'IELTS',min:7.5 },{ test:'DUOLINGO',min:130 }]}] };
  const condition = { field:'language',kind:'must',ru:'Сертификат по английскому обязателен, если английский тебе не родной. Освобождают тех, кто учился в школе на английском.' };
  const { route, options } = setup({ steps:[step], options:{ conditions:{ a:[condition] } } });
  options.programs[0].eligibility.language = { anyOf:step.members[0].options,advisory:true };
  const withProfile = languageTests => buildPersonalPlan({ ...options, route, routeState:state, today, profile:{
    citizenship:'TJ', schoolCountry:'TJ', languageTests, exams:[],
  } });
  const missing = withProfile([]).warnings.find(w=>w.code==='exam-result-check');
  assert.match(missing.text,/услови[яе] освобождения.*не обязательный минимум.*Если до срока результата не будет/u);
  assert.match(missing.text,/Duolingo|DET/u);
  assert.ok(!withProfile([{ test:'IELTS',score:6.5 }]).warnings.some(w=>w.code==='exam-result-check'));
  options.conditions.a = [{ ...condition,ru:'Сертификат по английскому рекомендуется, но не обязателен.' }];
  assert.ok(!withProfile([]).warnings.some(w=>w.code==='exam-result-check'));
  options.conditions.a = [{ ...condition,ru:'Если английский не родной и ты не проучился два года в школе с преподаванием на английском, нужен сертификат вдобавок к SAT или ACT.' ,kind:'workaround' }];
  assert.ok(withProfile([]).warnings.some(w=>w.code==='exam-result-check'));
  options.conditions.a = [{ ...condition,ru:'Сертификат по английскому обязателен, если английский не родной. Сертификат подают после зачисления.' }];
  assert.ok(!withProfile([]).warnings.some(w=>w.code==='exam-result-check'));
});
