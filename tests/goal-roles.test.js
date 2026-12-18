import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildPersonalPlan } from '../js/route/personal-plan.js';
import { loadRouteState, setGoalStatus, setGoals } from '../js/route/route-state.js';
import { withDeadlineTiming } from '../js/lib/deadline.js';

const today = '2026-12-18';
const noLimit = { noLimit:true, checkedBy:'assistant' };
const standardRule = Object.fromEntries(['citizenship','schoolCountry','schoolYears','graduationYear','age','gpa','language','exam'].map(field=>[field,noLimit]));
const profile = { citizenship:'TJ', schoolCountry:'TJ', schoolYears:11, graduationYear:2027,
  birthDate:'2009-06-25', gpa:{ value:4.6, scale:'TJ_5' }, languageTests:[], exams:[], priorityMajors:['cs'] };
const program = (id, changes={}) => ({ id, name:{ ru:id,orig:id }, hostCountry:'US', kind:'need-aid', level:'bachelor', majors:['cs'],
  eligibility:standardRule, deadline:{ closes:'2027-01-31',confidence:'confirmed' }, coverage:{ tuition:true,living:true }, ...changes });
const page = id => ({applyUrl:`https://${id}.example/apply`,
  source:{ url:`https://${id}.example/rules`, approvedBy:'assistant', lastVerified:'2026-12-01' } });
const setup = ({ selected, catalog = [], steps = [], school = profile, budgetUsd=null, pages, date=today,
  snapshot=setGoals(loadRouteState(),selected.map(p=>p.id)), conditions={}, requireLivingCoverage=false }) => buildPersonalPlan({
  profile:school, routeState:snapshot, today:date, budgetUsd, conditions, requireLivingCoverage,
  route:{goals:selected.map(p=>({id:p.id,name:p.name.ru,deadline:{state:'due',...p.deadline}})),steps},
  programs:[...selected,...catalog],
  pages:pages ?? Object.fromEntries([...selected,...catalog].map(p=>[p.id,page(p.id)])),
});

test('1.12 R/G: 11-year uncertainty, a hard score gap and an unconfirmed cycle never become realistic by position', () => {
  const school = program('school', {eligibility:{...standardRule,schoolYears:{askBelow:12,notMeasured:true}}});
  const exam = program('exam', {eligibility:{...standardRule,language:{anyOf:[{test:'IELTS',min:6.5}]}}});
  const expected = program('expected', {deadline:{closes:null,confidence:'expected'}});
  const result = setup({selected:[school,exam,expected],school:{...profile,languageTests:[{test:'IELTS',score:5.5}]}});
  assert.deepEqual(result.goals.map(g=>g.role),['dream','dream','dream']);
  assert.match(result.goals[0].reason,/12 лет.*у тебя 11.*не отказ/u);
  assert.match(result.goals[1].reason,/IELTS от 6.5.*ниже/u);
  assert.match(result.goals[2].reason,/объявлен ли срок/u);
});

test('1.12 R/G: sourced reasons distinguish eligibility from limited selection, a confirmed deadline and closure', () => {
  const admissible = program('ready', { eligibility:{...standardRule,schoolYears:{min:11}} });
  const limited = program('limited');
  const closed = program('closed',{deadline:{state:'closed',closes:'2026-12-17',confidence:'confirmed'}});
  const result = setup({selected:[admissible,limited,closed],conditions:{ limited:[{kind:'must',ru:'Число мест ограничено.'}] }});
  assert.equal(result.goals[0].role,'realistic');
  assert.match(result.goals[0].reason,/срок школы.*Подтверждённый срок.*не обещание/u);
  assert.equal(result.goals[1].role,'dream');
  assert.match(result.goals[1].reason,/опубликованным условиям/u);
  assert.equal(result.goals[2].role,null);
  assert.match(result.goals[2].reason,/закрыт.*следующий/u);
});

test('1.12 B: zero-budget backup needs signed source, independent suitable course, known coverage/fee and a real window', () => {
  const primary = program('primary',{eligibility:{...standardRule,language:{anyOf:[{test:'IELTS',min:8}]}}});
  const same = program('second-primary',{name:{ru:'Другой комплект',orig:'primary — Another admissions path'},feeFree:true});
  const unknown = program('unknown');
  const partial = program('partial',{feeFree:true,coverage:{tuition:true,living:null}});
  const otherMajor = program('other-major',{feeFree:true,majors:['arts']});
  const valid = program('verified',{feeFree:true,deadline:{opens:'2027-01-05',closes:'2027-02-05',confidence:'confirmed'}});
  const snapshot = setGoals(loadRouteState(),['primary']);
  const result = setup({selected:[primary],catalog:[same,unknown,partial,otherMajor,valid],snapshot,budgetUsd:0,requireLivingCoverage:true});
  assert.deepEqual(snapshot.goals,['primary']);
  assert.equal(result.backup.id,'verified');
  assert.match(result.backup.reason,/Сейчас можно готовить документы.*Взноса за подачу нет.*не обещание/u);
  assert.ok(!result.weeks.some(w=>w.tasks.some(t=>t.programIds.includes('verified'))));
  const no = setup({selected:[primary],catalog:[same,unknown,partial,otherMajor],snapshot,budgetUsd:0,requireLivingCoverage:true});
  assert.equal(no.backup.status,'unavailable');
  assert.match(no.backup.reason,/не найден.*страны и направления/u);
});

test('1.12 B/G: exact deadline and already sent goal stay closed for selection', () => {
  const selected = program('primary');
  const exact = program('time',{feeFree:true,deadline:{closes:'2026-12-18',closesAt:'2026-12-18T20:00:00+09:00',confidence:'confirmed'}});
  const [expired] = withDeadlineTiming([exact],{now:'2026-12-18T11:00:00Z',timeZone:'Asia/Dushanbe'});
  const snapshot = setGoalStatus(setGoals(loadRouteState(),['primary']),'primary','submitted',today);
  const result = setup({selected:[selected],catalog:[expired],snapshot});
  assert.equal(result.goals[0].role,null);
  assert.match(result.goals[0].reason,/Ты отметил подачу.*не готовь.*повторно/iu);
  assert.equal(result.backup.status,'unavailable');
});

test('1.12 B: zero means no application fee, not an unspoken housing requirement', () => {
  const primary=program('primary');
  const tuition=program('tuition-only',{ feeFree:true,kind:'scholarship',coverage:{tuition:true,living:null} });
  const snapshot=setGoals(loadRouteState(),['primary']);
  const proposal=setup({selected:[primary],catalog:[tuition],snapshot,budgetUsd:0}).backup;
  assert.equal(proposal.id,'tuition-only');
  assert.equal(proposal.status,'conditional');
  assert.match(proposal.reason,/покрытие проживания не подтверждено/u);
  assert.doesNotMatch(proposal.reason,/покрытие обучения и проживания/u);
  const strict=setup({selected:[primary],catalog:[tuition],snapshot,budgetUsd:0,requireLivingCoverage:true}).backup;
  assert.equal(strict.status,'unavailable');
  assert.match(strict.reason,/оплат[аыу] проживания/u);
});

test('1.12 R/G/B: signed missing CSCA and per-part HSK are checks, not a refusal or clearance', () => {
  const reqs = [
    {kind:'must',field:'exam',ru:'Обязателен экзамен CSCA: профессиональный китайский (STEM), математика и на выбор физика или химия. Результат прикладывают к онлайн-заявке.'},
    {kind:'must',field:'language',ru:'Нужен китайский HSK нового образца, 5-й уровень или выше, по каждой части больше 60 баллов. Об освобождении могут просить носители китайского.'},
  ];
  const university=program('manual-proof',{ feeFree:true,eligibility:{...standardRule,exam:null,language:{anyOf:[{test:'HSK',min:5}]}} });
  const school={...profile,languageTests:[{test:'HSK',score:5}]};
  const route=setup({selected:[university],conditions:{'manual-proof':reqs},school});
  assert.equal(route.goals[0].role,'dream');
  assert.match(route.goals[0].reason,/CSCA.*больше 60 баллов по каждой части HSK/u);
  assert.doesNotMatch(route.goals[0].reason,/не можешь подать|отказано/u);
  const filing=route.weeks.flatMap(week=>week.tasks).find(task=>task.applicationGoalId==='manual-proof');
  assert.equal(filing.routeId,undefined);
  assert.match(filing.hint,/CSCA.*HSK/u);

  const primary=program('primary');
  const unopened=setup({selected:[primary],catalog:[university],school});
  assert.equal(unopened.backup.status,'unavailable');
  const recommendation=reqs.map(requirement=>({...requirement,kind:'note'}));
  const advised=setup({selected:[university],conditions:{'manual-proof':recommendation},school});
  assert.equal(advised.goals[0].role,'realistic');
  const later = { ...reqs[0], ru:'Нужен экзамен CSCA. Результат нужно загрузить до итогового интервью; если ещё нет, достаточно подтверждения регистрации на экзамен.' };
  const laterPlan=setup({selected:[university],conditions:{'manual-proof':[later]},school});
  assert.doesNotMatch(laterPlan.goals[0].reason,/Подтверди отчёт CSCA/u);
  assert.equal(laterPlan.weeks.flatMap(w=>w.tasks).find(t=>t.applicationGoalId==='manual-proof').routeId,'apply:manual-proof');
});

test('1.12 B: a signed explicit no-exam statement can resolve a blank structured rule', () => {
  const primary=program('primary');
  const alternate=program('no-exam',{ feeFree:true,eligibility:{...standardRule,exam:null} });
  const noExam={kind:'note',field:'exam',ru:'Вступительный экзамен не требуется.'};
  const withEvidence=setup({selected:[primary],catalog:[alternate],conditions:{'no-exam':[noExam]},budgetUsd:0});
  assert.equal(withEvidence.backup.id,'no-exam');
  assert.equal(withEvidence.backup.status,'suggested');
  const unavailable=setup({selected:[primary],catalog:[alternate],budgetUsd:0});
  assert.equal(unavailable.backup.status,'unavailable');
});
