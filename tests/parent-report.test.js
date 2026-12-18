import test from 'node:test';
import assert from 'node:assert/strict';
import { parentReport } from '../js/today/parent-report.js';
import { applicationMoneyCourse } from '../js/application/application-money.js';

const source = { url: 'https://example.edu/apply', lastVerified: '2026-12-18' };
const goal = (id, closes, confidence = 'confirmed') => ({
  id, name: id, deadline: { closes, confidence, state: 'upcoming' },
});
const fee = (amount, currency, budgetKind = null) => ({ fee: { amount, currency, source, budgetKind }, kind: 'money' });
const doc = (code, goals, conditionText = '') => ({
  documentCode: code, kind: 'document', programIds: goals, conditionText,
});
const today = '2026-12-19';
const fixture = () => ({
  today, route: { goals: [
    goal('KAIST', '2027-01-14'), goal('ICU', '2027-02-25'), goal('Future', '2027-07-19', 'expected'),
    goal('After', null), goal('Old', '2026-12-18'),
  ], steps: [] }, state: {},
});

test('known, expected, unpublished, passed and already marked deadlines stay distinct', () => {
  const input = fixture();
  input.route.goals[0].deadline.clock = '14:00';
  input.state.statuses = { After: { status: 'submitted' } };
  input.route.goals.push(goal('Unknown', null));
  input.programs = { KAIST: { deadline: { supporting: { confidence: 'confirmed', closes: '2027-01-21' } } } };
  input.pages = { KAIST: { deadlineSources: { supporting: source } } };
  const sheet = parentReport(input);
  assert.match(sheet.goals[0].text, /14\.01\.2027 в 14:00; материалы до 21\.01\.2027/);
  assert.match(sheet.goals[2].text, /19\.07\.2027 \(ожидаемая дата\)/);
  assert.match(sheet.goals[3].text, /подача отмечена/);
  assert.match(sheet.goals[4].text, /прошлый срок: 18\.12\.2026/);
  assert.match(sheet.goals[5].text, /дата подачи не опубликована/);
  assert.deepEqual(sheet.budget.map(bucket => bucket.period), ['2027-01', '2027-02']);
  assert.match(sheet.budget[0].text, /нет подтверждённых взносов/);
  input.pages = {};
  assert.doesNotMatch(parentReport(input).goals[0].text, /материалы/);
});

test('monthly estimate uses the existing fee course incl. shared and conditional costs, not payment deadlines', () => {
  const input = fixture();
  input.route.goals.push(goal('UCAS a','2027-01-13'),goal('UCAS b','2027-01-13'),goal('Other','2027-01-01'));
  const conditions = { KAIST: [fee(80,'USD')], ICU: [fee(30000,'JPY')],
    'UCAS a':[fee(34.5,'GBP','ucas')], 'UCAS b':[fee(34.5,'GBP','ucas')], Other:[fee(40,'EUR')],
    Future:[fee(65,'USD','variant')], After:[], Old:[] };
  const pages = { Other: { feeWaiver: { source, mode: 'request' } } };
  const active = input.route.goals.filter(goal => goal.id !== 'Old');
  input.plan = { courses: [applicationMoneyCourse({ goals:active, today, conditions, pages, exams:[], examTracks:{} })] };
  const { budget } = parentReport(input);
  assert.deepEqual(budget.map(row => row.period), ['2027-01','2027-02',null]);
  assert.match(budget[0].text, /40\sEUR \+ 34,5\sGBP \+ 80\sUSD/);
  assert.match(budget[0].text, /снять взнос/);
  assert.match(budget[1].text, /30\s000\sJPY/);
  assert.match(budget[2].text, /вне итога: 65\sUSD/);
  assert.match(budget[2].text, /сумма или необходимость не ясны/);
  assert.doesNotMatch(budget.map(row=>row.text).join(' '), /оплатить до|69\sGBP|0\sTJS/);
});

test('teacher and parent requests are scoped; referee contact is not a letter upload; no private strings leave the model', () => {
  const input = fixture();
  input.conditions = { KAIST: [{ kind:'documents', ru:'Укажи email рекомендателя',
    recommendationEvidence:"You are only required to provide their referee's email address in the online application form. No need to upload or submit the recommendation letter", }],
    ICU: [{ kind:'documents', ru:'Два рекомендательных письма', recommendationEvidence:'Two Letters of Recommendation' }] };
  input.route.steps = [
    doc('transcript',['ICU']), doc('passport',['KAIST']), doc('consent',['ICU']),
    { ...doc('financial-proof',['KAIST','ICU']), doneProgramIds:['KAIST'] },
    { ...doc('consent',['Future']), phase:'after', referenceOnly:true },
    doc('transcript',['After']),
  ];
  const privateText = 'PRIVATE-DO-NOT-PRINT';
  input.state = { statuses:{After:{status:'submitted'}}, recommenders:{ people:[{name:privateText,email:privateText}] },
    applications:{followups:[{responseBy:'2027-06-24', note:privateText}]}, profile:{ name:privateText },
    planBudgetUsd:937, weekPlan:{taken: [{title:privateText}]}, interview:{answer:privateText} };
  const sheet = parentReport(input), output = JSON.stringify(sheet);
  assert.match(sheet.teacher.join(' '), /рекомендательных писем \(цели: 2\)/);
  assert.match(sheet.teacher.join(' '), /загружать письмо при подаче не нужно \(цели: 1\)/);
  assert.match(sheet.teacher.join(' '), /справки.*\(цели: 2\)/);
  assert.match(sheet.parents.join(' '), /документы.*\(цели: 1, 2\)/);
  assert.match(sheet.parents.join(' '), /опекун \(цели: 2\)/);
  assert.doesNotMatch(output, /PRIVATE|937|24\.06\.2027|2027-06-24/);
});

test('all eight supported goals render and broken headings cannot inject a section', () => {
  const input = fixture();
  input.route.goals = Array.from({ length: 8 }, (_, index) => goal(index + '\n' + 'Длинное название '.repeat(50), '2027-01-01'));
  const output = parentReport(input);
  assert.equal(output.goals.length, 8);
  assert.ok(output.goals.every(row => !row.text.includes('\n') && row.text.length < 130));
});
