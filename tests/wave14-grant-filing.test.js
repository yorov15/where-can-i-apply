import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { grantSupplementCheck } from '../js/route/plan-constraints.js';
import { explainWeekTask } from '../js/today/week-why.js';
import { buildCase } from './paired-learner-eval.mjs';

const id = 'hult-boston-scholar-grant';
const source = 'https://www.hult.edu/undergraduate/admissions/hult-scholar-grant/';
const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url)));
const pages = read('data/details.json').programs;
const conditions = read(`data/conditions/${id}.json`).textConditions;
const applicant = { id: 'signed-hult-supplements', today: '2027-02-02',
  input: { country: 'TJ', grade: 11, hours: 8, goals: [id], gpa: { value: 4.8, scale: 'TJ_5' },
    languageTests: [{ test: 'IELTS', score: 7.5 }], exams: [] } };

test('Hult: проверка комплекта гранта не выдаётся за отправленную обычную заявку', () => {
  const { week, route } = buildCase(applicant);
  const grant = week.tasks.find(task => task.applicationGoalId === id);
  assert.equal(grant?.filingMode, 'grant-supplements');
  assert.match(grant.title, /комплект.*гранта/i);
  assert.match(grant.hint, /эссе, рекомендаци[яю] и CSS Profile/);
  assert.match(grant.hint, /отдельно от обычной заявки/);
  assert.equal(grant.routeId, undefined);
  assert.equal(grant.actionDue, '2027-02-03');
  assert.equal(grant.url, source);
  const why = explainWeekTask(grant, { route, today: applicant.today, pages }, week);
  assert.equal(why.code, 'grant-supplements');
  assert.equal(why.source.href, source);
  assert.equal(why.ruleLink.href, 'faq.html#plan-order');
});

test('по желанию, неполная цитата и неподписанная карточка не ограничивают обычную заявку', () => {
  const optional = conditions.map(row => row.recommendationEvidence ? { ...row,
    recommendationEvidence: row.recommendationEvidence.replace('require supplemental', 'may optionally include supplemental') } : row);
  const incomplete = conditions.map(row => row.recommendationEvidence ? { ...row,
    recommendationEvidence: row.recommendationEvidence.split('including')[1] } : row);
  assert.ok(grantSupplementCheck(conditions, pages[id]));
  assert.equal(grantSupplementCheck(optional, pages[id]), null);
  assert.equal(grantSupplementCheck(incomplete, pages[id]), null);
  assert.equal(grantSupplementCheck(conditions, { source: { url: source } }), null);
  const sent = buildCase({ ...applicant, input: { ...applicant.input, submitted: id } });
  assert.ok(!sent.week.tasks.some(task => task.applicationGoalId === id));
});
