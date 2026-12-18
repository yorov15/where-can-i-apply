import test from 'node:test';
import assert from 'node:assert/strict';
import { applicationActions, applicationsOf, saveAfterSubmission, saveDecision, setAfterSubmissionDone } from '../js/application/application.js';
import { afterSubmissionActions } from '../js/application/after-submission.js';
import { visaGuide } from '../js/application/visa-guides.js';
import { buildPersonalPlan } from '../js/route/personal-plan.js';
import { exportState, importState, loadRouteState, setGoals, setGoalStatus } from '../js/route/route-state.js';
import { checkpointDateText, privateDueText } from '../js/today/today-view.js';
import { weekTaskWhy } from '../js/today/week-why.js';
import { chatRequest } from '../js/lib/nero-chat.js';
import { saveOfflineWeek, loadOfflineWeek } from '../js/today/offline-week-view.js';

const today = '2026-12-21', id = 'verified-target';
const program = { id, name: { ru:'Выбранный университет' }, hostCountry:'KR',
  deadline:{ closes:'2026-12-20', confidence:'confirmed' } };
const goal = { id, name:program.name.ru, country:'KR', deadline:{ ...program.deadline, state:'closed' } };
const route = { goals:[goal], steps:[], week:[] };
const fresh = () => setGoals(loadRouteState(),[id]);
const submitted = () => setGoalStatus(fresh(),id,'submitted','2026-12-18');
const ask = (state, { date = today, citizenship = 'TJ', target = goal } = {}) => buildPersonalPlan({
  routeState:state, route:{ ...route, goals:[target] }, profile:{ citizenship },
  programs:[{ ...program, hostCountry:target.country }], today:date,
});
const offer = (changes = {}, state = submitted()) => saveDecision(state,{ goalId:id, kind:'offer', receivedOn:today,
  responseBy:'2026-12-25', funding:'unknown', choice:'undecided', conditions:[], ...changes },today);
const tasks = plan => plan.week.tasks.filter(task=>!task.done);
const action = (plan,name) => tasks(plan).find(task=>task.afterAction===name);
const prepareInterview = (interviewOn = null, state = submitted()) =>
  saveAfterSubmission(state,{goalId:id,interviewInvited:true,interviewOn},today);
const mock = () => { const map=new Map();return {getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,value),removeItem:key=>map.delete(key)}; };

test('после подачи ожидаем ответ без выдуманного срока; закрытие приёма этому не мешает', () => {
  assert.ok(!tasks(ask(fresh())).some(task=>task.checkpointKind==='response'));
  const plan=ask(submitted()), response=tasks(plan).find(task=>task.checkpointKind==='response');
  assert.ok(response);
  assert.equal(response.dueOn,undefined);
  assert.equal(response.actionDue,undefined);
  assert.equal(response.plannedBy,undefined);
  assert.equal(plan.goals[0].checkpoint.date,null);
  assert.match(response.hint,/Если пришёл ответ.*Дата ответа не назначена/);
});

test('приглашение после подачи: точная дата из записи, работа раньше в той же неделе', () => {
  const state=prepareInterview('2026-12-26'),plan=ask(state),task=action(plan,'interview');
  assert.equal(task.dueOn,'2026-12-26');
  assert.equal(task.plannedBy,'2026-12-25');
  assert.equal(task.actionDue,undefined);
  assert.equal(privateDueText(task.dueOn,today,false,task.checkpointKind),'Дата из приглашения: 26 декабря 2026');
  assert.match(checkpointDateText(plan.goals[0],task,today),/^Дата из приглашения/u);
  assert.equal(weekTaskWhy(task,{route,routeState:state,today},plan.week).code,'interview-invite');
  assert.ok(tasks(ask(prepareInterview())).some(task=>task.afterAction==='interview'&&!task.dueOn&&!task.plannedBy));
  assert.equal(prepareInterview('2026-02-30'),null);
  assert.equal(prepareInterview('2026-12-26',fresh()),null);
});

test('отмеченный шаг подготовки к встрече остаётся отмеченным, но новая дата требует новой сверки', () => {
  let state=prepareInterview('2026-12-26');
  const item=action(ask(state),'interview');
  state=setAfterSubmissionDone(state,id,item.afterAction,item.afterScope,true);
  const saved=importState(exportState(state));
  assert.equal(action(ask(saved),'interview'),undefined);
  assert.equal(applicationsOf(saved).followups[0].completed.interview,item.afterScope);
  assert.ok(action(ask(prepareInterview('2026-12-27',saved)),'interview'));
});

test('работа по офферу с указанными датами: ответ, депозит и справки с запасом, остальное без срока', () => {
  const state=offer({ depositRequired:true, depositBy:'2026-12-26', documentsBy:'2026-12-27' });
  const plan=ask(state), reply=tasks(plan).find(task=>task.taskId.endsWith(':reply'));
  assert.deepEqual([reply.dueOn,reply.plannedBy],['2026-12-25','2026-12-23']);
  assert.deepEqual([action(plan,'deposit').dueOn,action(plan,'deposit').plannedBy],['2026-12-26','2026-12-24']);
  assert.deepEqual([action(plan,'documents').dueOn,action(plan,'documents').plannedBy],['2026-12-27','2026-12-25']);
  for (const key of ['visa','housing','travel']) {
    const item=action(plan,key); assert.ok(item,key);
    assert.equal(item.dueOn,undefined,key); assert.equal(item.actionDue,undefined,key); assert.equal(item.plannedBy,undefined,key);
  }
  assert.ok(plan.weeks.slice(1).every(week=>week.tasks.every(task=>!task.afterAction)));
  assert.ok(plan.week.minutes<=plan.week.budget);
  assert.match(action(plan,'travel').hint,/Не покупай невозвратный билет.*правила въезда/u);
  assert.match(action(plan,'housing').hint,/Не бронируй.*зачисления и въезда/u);
});

test('записанный депозит без даты не превращается в крайний срок; неуказанный депозит не создаёт шаг', () => {
  assert.equal(action(ask(offer()),'deposit'),undefined);
  assert.ok(action(ask(offer({ depositRequired:true })),'deposit'));
  assert.equal(action(ask(offer({ depositRequired:true })),'deposit').dueOn,undefined);
  assert.equal(action(ask(offer({ depositBy:'2026-12-26' })),'deposit'),undefined);
  assert.equal(offer({ depositRequired:true,depositBy:'2026-12-32' }),null);
});

test('виза только из проверенной пары; неподдержанная пара ничего не утверждает', () => {
  const exact=action(ask(offer()),'visa'), source=visaGuide('TJ','KR');
  assert.ok(source);
  assert.equal(exact.url,source.url);
  assert.match(exact.hint,/консульства|миграционной службы/u);
  const unsupported=action(ask(offer(),{ target:{ ...goal,country:'XX' } }),'visa');
  assert.equal(unsupported.url,null);
  assert.match(unsupported.hint,/нет проверенной инструкции/u);
  assert.doesNotMatch(unsupported.hint,/виза обязательна|выдадут|[0-9]+ дней/u);
  assert.equal(action(ask(offer(),{ citizenship:'KR' }),'visa'),undefined);
});

test('лист ожидания и отказ не создают подготовку к зачислению; просроченное предложение надо уточнить', () => {
  for (const changes of [{ kind:'waitlist' },{ kind:'rejected' },{ choice:'declined' }]) {
    assert.ok(tasks(ask(offer(changes))).every(task=>!task.afterAction));
  }
  const late=ask(offer({ responseBy:'2026-12-20' }));
  const reply=tasks(late).find(task=>task.taskId.endsWith(':reply'));
  assert.equal(reply.dueOn,'2026-12-20');
  assert.equal(reply.plannedBy,today);
  assert.ok(tasks(late).every(task=>!task.afterAction));
  assert.ok(action(ask(offer({ choice:'accepted',responseBy:'2026-12-20' })),'documents'));
});

test('отметку депозита не переносим на новые условия; виза пересчитывается для нового гражданства', () => {
  let state=offer({ choice:'accepted', depositRequired:true, depositBy:'2026-12-26' });
  for (const key of ['deposit','visa']) {
    const task=action(ask(state),key);
    state=setAfterSubmissionDone(state,id,key,task.afterScope,true);
    assert.ok(state);
  }
  state=importState(exportState(state));
  assert.ok(!action(ask(state),'deposit')&&!action(ask(state),'visa'));
  assert.ok(action(ask(offer({ choice:'accepted',depositRequired:true,depositBy:'2026-12-27' },state)),'deposit'));
  assert.ok(action(ask(state,{ citizenship:'KZ' }),'visa'));
  assert.equal(setAfterSubmissionDone(submitted(),id,'visa','x',true),null);
});

test('если запас уже невозможен, не заменяем срок плановой датой', () => {
  const plan=ask(offer({ responseBy:today,depositRequired:true,depositBy:today }));
  const dep=action(plan,'deposit');
  assert.equal(dep.dueOn,today);
  assert.equal(dep.plannedBy,today);
  assert.match(dep.hint,/Предварительного запаса уже нет/u);
});

test('визы и другие дела по сохранённому ответу не уходят Nero и не появляются в офлайн-копии', () => {
  const state=offer({ depositRequired:true,depositBy:'2026-12-26',note:'Секретный оффер' }),plan=ask(state);
  assert.ok(tasks(plan).some(task=>task.afterAction==='visa'));
  assert.ok(tasks(plan).every(task=>task.privateAction));
  const context=chatRequest({ question:'Как дела?',screen:'today',week:plan.week,goalIds:[id] });
  assert.deepEqual(context.week??[],[]);
  assert.doesNotMatch(JSON.stringify(context),/Секретный|2026-12-26|after-visa/u);
  const storage=mock();assert.equal(saveOfflineWeek(storage,plan.week,item=>item.title),false);
  assert.equal(loadOfflineWeek(storage),null);
});

test('пустые и снятые с плана записи не вскрывают шаги зачисления', () => {
  const state=offer({ kind:'conditional',conditions:[{ id:'private-proof',text:'Личный текст',dueOn:'2026-12-23' }] });
  assert.ok(applicationActions(state,today).some(x=>x.type==='condition'));
  assert.ok(afterSubmissionActions({state,goals:[goal],profile:{ citizenship:'TJ' },today,visaGuide}).length);
  const removed=setGoals(state,[]);
  assert.deepEqual(afterSubmissionActions({state:removed,goals:[goal],profile:{ citizenship:'TJ' },today,visaGuide}),[]);
});

test('новая отправка не повторяет оффер или приглашение прежней отправки', () => {
  const resend = state => setGoalStatus(setGoalStatus(state,id,'preparing',today),id,'submitted','2026-12-22');
  const asked = state => ask(resend(state),{date:'2026-12-22'});
  assert.ok(tasks(asked(offer())).every(task=>!task.afterAction&&task.checkpointKind!=='offer'));
  assert.ok(tasks(asked(prepareInterview('2026-12-26'))).every(task=>task.afterAction!=='interview'));
  assert.ok(tasks(asked(offer())).some(task=>task.checkpointKind==='response'));
});

test('личные условия оффера различимы и сохраняют собственные даты', () => {
  const plan=ask(offer({kind:'conditional',conditions:[
    {id:'verify-record',text:'Личная справка',dueOn:'2026-12-27'},
    {id:'other-record',text:'Личный документ',dueOn:'2026-12-23'}
  ]}));
  const conditions=tasks(plan).filter(task=>task.title==='Сверь условие оффера');
  assert.deepEqual(conditions.map(task=>[task.taskId.split(':').at(-1),task.dueOn]),[
    ['other-record','2026-12-23'],['verify-record','2026-12-27']
  ]);
  assert.ok(conditions.every(task=>task.privateAction));
  assert.doesNotMatch(JSON.stringify(chatRequest({question:'План?',screen:'today',week:plan.week})),/2026-12-23|2026-12-27|Личный документ/u);
});
