import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planStepTitle } from '../js/lib/format.js';
import { savedStatusText } from '../js/lib/goal-status.js';
import { explainWeekTask } from '../js/today/week-why.js';
import { examTargetSource } from '../js/route/week-priority.js';
import { buildWeek } from '../js/today/week-kernel.js';
import { completePersonalPlan } from '../js/route/personal-plan.js';
import { loadRouteState } from '../js/route/route-state.js';

const load = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));
const today = '2026-12-19';
test('сокращения Harvard и Türkiye не теряют документ, варианты каналов или исходный текст', () => {
  const harvard = load('data/programs/harvard-college.json');
  const item = (program,prefix) => program.textConditions.find(c => c.kind === 'documents' && c.ru.startsWith(prefix));
  const step = (item) => ({kind:'document', title:'Заявка через Common Application', sourceTitle:item.ru,
    conditionText:item.ru, documentCode:item.doc});
  assert.equal(planStepTitle(step(item(harvard,'Заявка через Common Application:'))),'Открой форму заявки в Common App');
  assert.match(planStepTitle(step(item(harvard,'School Report ('))), /школьный отчёт \(School Report\)/u);
  const turkiye = item(load('data/programs/turkiye-burslari.json'),'Диплом или временная');
  assert.equal(planStepTitle(step(turkiye)), 'Подготовь документ об окончании школы и выписку оценок');
  assert.match(step(turkiye).conditionText, /временная справка/u);
  assert.notEqual(planStepTitle(step({ru:'Заявка через Common Application или на сайте вуза.'})), 'Открой форму заявки в Common App');
});

test('отметка о подаче хранится у ученика, а основание открывает сохранённую цель', () => {
  const goalId='jwu-global-full-tuition', routeState={statuses:{[goalId]:{status:'submitted',since:'2026-12-17'}}};
  const task = { taskId:'answer', checkpointKind:'response', programIds:[goalId] };
  const result = explainWeekTask(task, {routeState,today,route:{goals:[{id:goalId}]},weekly:{week:{tasks:[task]}}});
  assert.match(result.text,/Ты отметил подачу 17 декабря 2026/u);
  assert.deepEqual(result.source,{href:'#route/applications',label:'Открыть сохранённую заявку',applicationId:goalId});
  assert.equal(savedStatusText({status:'submitted', since:'2026-12-31'},today),'Ты отметил подачу.');
});

test('числовой ориентир одного вуза не превращается в порог другой цели', () => {
  const shared = { members:[
    { name:'GIST', advisory:false, options:[{test:'SAT',min:null}] },
    { name:'Tohoku University', advisory:true, options:[{test:'SAT',min:1400}] },
  ] };
  assert.equal(examTargetSource(shared,{test:'SAT',target:1400,recommended:true}),'Tohoku University');
  assert.equal(examTargetSource(shared,{test:'SAT',target:1400,recommended:false}),'');
});

test('при нулевых свободных часах список не скрывает два отдельных требования GIST и не планирует новых дел', () => {
  const ids=['gist-korea','tohoku-gateway-college','nagoya-g30'];
  const packets=ids.map(id=>load(`data/week/v1/${id}.json`));
  const programs=packets.map(p=>p.program);
  const profile={citizenship:'TJ',schoolCountry:'TJ',schoolYears:11,graduationYear:2027};
  const statuses={'nagoya-g30':{status:'submitted',since:today}};
  const state={...loadRouteState(),goals:ids,hoursPerWeek:2,planBudgetUsd:0,statuses,
    schoolWeek:{start:'2026-12-14',minutes:0,blockedDays:[]}};
  const pages=Object.fromEntries(packets.map(p=>[p.program.id,p.details]));
  const conditions=Object.fromEntries(packets.map(p=>[p.program.id,p.conditions]));
  const contexts=packets.map(p=>({program:p.program,prepared:p.prepared,page:p.details,conditions:p.conditions}));
  const view=buildWeek({contexts,profile,today,programs,state,pages,conditions,tracks:{},documents:{}});
  const plan=completePersonalPlan(view.weeklySnapshot.personalPlan);
  const gist=plan.essentialOutside.filter(row=>row.goalId==='gist-korea' && /сертификат английского|по учебным предметам/u.test(row.title));
  assert.equal(gist.length,2);
  assert.match(gist[0].hint,/Общего минимального балла нет/u);
  assert.match(gist[1].title,/отдельное подтверждение/u);
  assert.doesNotMatch(JSON.stringify(gist),/1400|нужно оплатить/u);
  assert.ok(plan.essentialOutside.filter(row=>row.goalId==='tohoku-gateway-college').some(row=>/рекомендация Tohoku/u.test(row.hint)));
  assert.ok(!plan.essentialOutside.some(row=>row.goalId==='nagoya-g30'));
  assert.equal(plan.week.minutes,0);
});
