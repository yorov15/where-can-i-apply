import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildCombinedRoute } from '../js/route/route-combined.js';
import { buildPersonalPlan } from '../js/route/personal-plan.js';
import { applicationMoneyCourse } from '../js/application/application-money.js';

const today = '2026-12-18';
const zero = { hoursPerWeek: 4, weekPlan: {}, done: {}, statuses: {}, planBudgetUsd: 0 };
const profile = { citizenship: 'TJ', schoolCountry: 'TJ', schoolYears: 11 };
const full = url => ({ url, lastVerified: today });
const pool = (id, date, exam) => ({ id, hostCountry: 'KR', name: { ru: id }, kind: 'university',
  eligibility: exam ? { exam: { anyOf: exam.map(test => ({ test, min: null })) } } : {},
  deadline: { closes: date, confidence: 'confirmed' },
});
const payment = (amount, currency, source, extras) => ({ kind: 'money', ru: 'Проверь опубликованный взнос.',
  fee: { amount, currency, source, ...extras } });
const src = id => full(`https://admissions.example.edu/${id}`);
const examTracks = Object.fromEntries(['sat', 'act'].map(track => [track,
  JSON.parse(readFileSync(new URL(`../data/prep/exams/${track}.json`, import.meta.url), 'utf8'))]));
function scenario(programs, conditions, pages = {}, state = zero) {
  const contexts = programs.map(program => ({ program, conditions: conditions[program.id], page: pages[program.id] }));
  const route = buildCombinedRoute({ contexts, profile, today, state, tracks: examTracks });
  return buildPersonalPlan({ route, routeState: state, profile, programs, today, conditions, pages, examTracks })
    .courses.find(course => course.kind === 'application-money');
}

test('деньги: месяцы, валюты, одна оплата UCAS, неподтверждённая сумма не становится нулём', () => {
  const programs = [
    pool('mit', '2027-01-10'), pool('hk', '2027-01-08'),
    pool('ucas-a', '2027-01-13'), pool('ucas-b', '2027-01-13'),
    pool('no-proof', '2027-02-01'), pool('later', '2027-02-08'),
  ];
  const conditions = { mit: [payment(75, 'USD', src('mit'))], hk: [payment(500,'HKD',src('hk'))],
    'ucas-a': [payment(34.5, 'GBP', src('ucas-a'), { budgetKind: 'ucas' })],
    'ucas-b': [payment(34.5, 'GBP', src('ucas-b'), { budgetKind: 'ucas' })],
    'no-proof': [payment(1, 'USD')], later: [payment(90, 'USD', src('later'))] };
  const course = scenario(programs, conditions);
  assert.equal(course.zero, true);
  assert.deepEqual(course.months.find(bucket => bucket.month === '2027-01').totals,
    [{ currency: 'GBP', amount: 34.5 }, { currency: 'HKD', amount: 500 }, { currency: 'USD', amount: 75 }]);
  assert.deepEqual(course.months.find(bucket => bucket.month === '2027-02').totals, [{ currency: 'USD', amount: 90 }]);
  const unknown = course.months.find(bucket => !bucket.month);
  const missed = unknown.rows.find(row => row.id === 'fee:no-proof:0');
  assert.equal(missed.status, 'Сумма не опубликована');
  assert.equal(missed.amount, null);
  assert.deepEqual(unknown.totals, []);
  for (const kind of ['translation', 'authentication', 'shipping'])
    assert.equal(unknown.rows.find(row => row.id === `${kind}:mit`).amount, null);
});

test('освобождение на запрос не обнуляет опубликованный взнос; бесплатная подача не обещает бесплатный тест', () => {
  const programs = [pool('mit','2027-01-13'), {...pool('uca','2027-02-13'), feeFree:true}, pool('conditional','2027-02-17')];
  const conditions = { mit: [payment(75, 'USD', src('mit'))], conditional: [payment(0, null, src('conditional'), { unconditional: false })],
    uca: [payment(0, null, src('uca'), { unconditional: true }),
      { ru:'Вступительный тест — 15 долларов, если он нужен.', kind:'money', examExpense:{kind:'test',amount:15,currency:'USD',source:src('uca')} }] };
  const pages = { mit: { feeWaiver: { mode:'request',scope:'international',ru:'Можно запросить снятие взноса',action:'Напиши до оплаты.',source:src('mit-waiver') } } };
  const course = scenario(programs, conditions, pages);
  const rows = course.months.flatMap(bucket => bucket.rows);
  assert.equal(rows.find(row => row.id === 'fee:mit:0').waiver.mode, 'request');
  assert.ok(course.months.some(bucket => bucket.totals.some(total => total.amount === 75)));
  assert.equal(rows.find(row => row.id === 'exam-expense:uca:test').amount, 15);
  assert.equal(rows.find(row => row.id === 'fee:conditional:0').free, false);
  assert.ok(course.zeroPlan[0].includes('uca') && !course.zeroPlan[0].includes('conditional'));
  assert.match(course.zeroPlan[0], /не значит/u);
});

test('курс не складывает SAT с альтернативой и не превращает дату теста в дату оплаты', () => {
  const programs = [pool('choice','2027-02-03',['SAT','ACT'])];
  const conditions = {choice:[]};
  const course = scenario(programs, conditions);
  const rows = course.months.flatMap(bucket => bucket.rows);
  const exam = rows.find(row => row.id.startsWith('exam:test:'));
  assert.match(exam.title, /выбери/u);
  assert.equal(exam.amount, null);
  assert.equal(exam.prep.url, 'https://satsuite.collegeboard.org/practice');
  const price = rows.find(row => row.id.startsWith('exam-option:'));
  assert.equal(price.amount, 111);
  assert.equal(price.month, null);
  assert.equal(price.source.date, '2026-12-18');
});

test('закрытые или отправленные заявки не засоряют будущий бюджет; устаревшие тарифы непубличны', () => {
  const programs = [pool('done', '2027-01-01'), pool('old', '2026-12-01')];
  assert.equal(scenario(programs, { done:[],old:[] }, {}, { ...zero, statuses:{done:{status:'submitted'}} }), undefined);
  const course = applicationMoneyCourse({ goals:[{ id:'next', program:programs[0], deadline:programs[0].deadline }],
    conditions:{next:[]}, pages:{}, exams:[{id:'sat',goalIds:['next'],labels:['SAT'],track:'sat'}], examTracks,
    today:'2027-07-01', budgetUsd:0 });
  const exam = course.months.flatMap(x => x.rows).find(row => row.id === 'exam:sat');
  assert.equal(exam.amount, null);
  assert.equal(exam.status, 'Сумма не опубликована');
});
