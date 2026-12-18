import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { diagnosticSource, DIAGNOSTIC_TESTS, planExamCourse } from '../js/exams/exam-diagnostic.js';
import { comparisonOf, nextCourseStep, weeklyExamCourse } from '../js/exams/exam-course-v2.js';
import { examCourseTargets, optionsWithoutExam } from '../js/route/exam-course-targets.js';

const make = (patch = {}) => planExamCourse({ test: 'IELTS', target: 6.5, current: 5.5, confidence: 'mixed', hours: 3, ...patch });
const read = path => JSON.parse(readFileSync(new URL(`../data/${path}.json`, import.meta.url)));

test('v2 budget balances each possible exam and stays useful when the first week is short', () => {
  const examTargets = [6.5, 5, 120, 1400, 4, 5, 4, 4, 4, 400];
  for (const [i, test] of DIAGNOSTIC_TESTS.entries()) {
    for (const hours of [0.5, 2, 15]) {
      for (const daysAvailable of [null, 11, 1]) {
        const plan = make({ test, current: null, target: examTargets[i], hours, daysAvailable });
        const weeks = weeklyExamCourse(plan);
        assert.equal(weeks.length, plan.weeks);
        assert.equal(weeks.reduce((sum, w) => sum + w.minutes, 0), plan.allocatedMinutes);
        for (const week of weeks) {
          assert.ok(week.minutes <= plan.weeklyMinutes);
          assert.equal(week.tasks.reduce((sum, t) => sum + t.minutes, 0), week.minutes);
          assert.ok(week.tasks.every(t => t.minutes > 0 && t.minutes % 15 === 0 && t.source.url.startsWith('https://')));
        }
      }
    }
  }
  const short = make({ hours: 0.5, daysAvailable: 7, focus: 'W' });
  const [week] = weeklyExamCourse(short);
  assert.equal(week.tasks[0].part, 'W');
  assert.ok(week.tasks[1].checkpoint);
  const jlpt = weeklyExamCourse(make({ test: 'JLPT', target: 4, current: null }));
  assert.ok(jlpt.flatMap(w => w.tasks).every(t => t.source.url.includes('irodori')));
  assert.match(jlpt.at(-1).tasks.at(-1).title, /не пробник JLPT/u);
  assert.match(diagnosticSource('TESTDAF', 4, 'paper').url, /papierbasierten/u);
  assert.match(diagnosticSource('TESTDAF', 4, 'digital').url, /digitalen/u);
  assert.match(diagnosticSource('GOETHE', 4).url, /^https:\/\/www\.goethe\.de/u);
  assert.match(diagnosticSource('TRYOS', 400).note, /10%.*не полный пробник/u);
  assert.equal(make({test: 'TRYOS', target: 550, current: null}), null);
});

test('practices, unscored tasks, range and genuine result are not conflated', () => {
  const det = make({ test: 'DUOLINGO', current: null, target: 120 });
  assert.equal(comparisonOf(det, { mark: 'scored', score: 115, upper: 125 }).state, 'uncertain');
  assert.equal(comparisonOf(det, { mark: 'scored', score: 125, upper: 115 }), null);
  assert.equal(comparisonOf(det, { mark: 'scored', score: 110, upper: 115 }).state, 'below');
  assert.equal(comparisonOf(det, { mark: 'scored', score: 120, upper: 135 }).state, 'meets');
  assert.equal(comparisonOf(det, { mark: 'done', score: 150 }).score, undefined);
  const core = make();
  const result = comparisonOf(core, { mark: 'scored', score: 6 });
  assert.equal(result.state, 'below');
  assert.match(nextCourseStep(core, result).extension, /когда придёт результат/u);
  assert.equal(nextCourseStep(core, result, { daysAvailable: 77, dateKind: 'exam' }).minutes, core.weeklyMinutes);
  assert.match(nextCourseStep(core, result, { daysAvailable: 1, dateKind: 'exam' }).extension, /до расчётной даты нет/u);
  assert.equal(nextCourseStep(core, comparisonOf(core, { mark: 'done' })), null);
  assert.equal(comparisonOf(make({ test: 'TESTDAF', current: null, target: 4 }), { mark: 'scored', score: 4 }), null);
});

test('only signed accepting goals and explicit optional-test programs get a suggestion', () => {
  const ids = ['itu', 'lmu', 'zurich', 'koc-university', 'giessen-mittelhessen-path', 'washington-and-lee'];
  const programs = read('index').programs;
  const details = { ...read('details'), conditions: Object.fromEntries(ids.map(id => [id, read(`conditions/${id}`).textConditions])) };
  const ctx = { programs, details, routeState: { goals: ids, statuses: {} }, today: '2026-12-19' };
  const goal = id => examCourseTargets(ctx).find(goal => goal.id === id);
  assert.equal(goal('itu').exams.TRYOS.target, 400);
  assert.ok(goal('itu').exams.TRYOS.alternatives.some(row => row.name === 'SAT'));
  assert.ok(goal('itu').exams.TRYOS.alternatives.every(row => !row.name.includes('IELTS')));
  assert.equal(goal('lmu').exams.TESTDAF.target, 4);
  assert.ok(goal('lmu').exams.TESTDAF.alternatives.find(row => row.name === 'Goethe-Zertifikat' || row.name.includes('Goethe')));
  assert.equal(goal('zurich').exams.TESTDAF.target, null);
  assert.equal(goal('koc-university').exams.TRYOS.target, null);
  assert.equal(goal('giessen-mittelhessen-path').exams.GOETHE.target, 4);
  assert.equal(examCourseTargets({ ...ctx, details: { programs: {}, conditions: details.conditions } }).some(g => Object.keys(g.exams).length), false);
  assert.equal(examCourseTargets({ ...ctx, details: { ...details, conditions: {} } }).find(g => g.id === 'itu').exams.TRYOS, undefined);
  const other = optionsWithoutExam('SAT', { ...ctx, profile: { citizenship: 'TJ', schoolCountry: 'TJ', schoolYears: 11, grade: 11 } }, 'washington-and-lee');
  assert.ok(other.length > 0);
  assert.ok(other.every(row => !ids.includes(row.id) && row.official.startsWith('https://')));
  assert.deepEqual(optionsWithoutExam('SAT', ctx, 'washington-and-lee'), []);
});
