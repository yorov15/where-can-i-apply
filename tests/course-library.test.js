import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { applicationCourse, examCourse, mockAdvice } from '../js/exams/course-library.js';
import { buildPersonalPlan } from '../js/route/personal-plan.js';
import { buildStudyPlan } from '../js/exams/study-plan.js';
import { exportState, importState, loadRouteState, setStudyHours, toggleStudyTask } from '../js/route/route-state.js';

const today = '2026-12-18';
const have = setStudyHours(loadRouteState(), 3);
const open = { state: 'open', closes: '2027-02-28', confidence: 'confirmed' };
const goals = [{ id: 'target', name: 'Условная программа', deadline: open }];
const step = (test, extra = {}) => ({
  id: `test:${test.toLowerCase()}`, kind: 'test', phase: 'tests', title: 'Сверить экзамен',
  target: { test, min: 4 }, programIds: ['target'], ...extra,
});
const plan = (steps, options = {}) => buildPersonalPlan({
  today, routeState: have, route: { goals, steps }, ...options,
});

const tests = ['IELTS', 'TOEFL_IBT_2026', 'DUOLINGO', 'SAT', 'ACT', 'TOPIK', 'JLPT', 'HSK', 'GOETHE', 'TESTDAF'];
const app = ['essay', 'documents', 'recommendation'];
const expectMaterial = (source) => {
  assert.ok(source?.title && source.access);
  const url = new URL(source.url);
  assert.equal(url.protocol, 'https:');
  assert.equal(url.username + url.password, '');
};

test('десять экзаменов и три прикладных курса: отдельные модули, оценка, материал, контроль и повтор', () => {
  const ids = new Set();
  for (const course of [...tests.map((id) => examCourse(step(id))), ...app.map(applicationCourse)]) {
    assert.ok(course?.name);
    assert.ok(!ids.has(course.id));
    ids.add(course.id);
    assert.ok(course.modules.length >= 2);
    assert.equal(new Set(course.modules.map(({ id }) => id)).size, course.modules.length);
    for (const { minutes, title, source } of course.modules) {
      assert.ok(title && minutes > 0 && minutes <= 240);
      expectMaterial(source);
    }
    const { title, minutes, check, retry, source } = course.checkpoint;
    assert.ok(title && check && retry && minutes > 0 && minutes <= 240);
    expectMaterial(source);
    if (course.alternate) expectMaterial(course.alternate);
  }
  assert.equal(examCourse(step('PTE', { track: 'ielts' })), null, 'не подменять принимаемый экзамен чужим');
  assert.equal(examCourse(step('TOEFL_IBT')), null, 'не использовать новую шкалу для старого требования');
  assert.ok(!examCourse(step('TOPIK', { target: { test: 'TOPIK', min: 2 } })).modules.some(({ part }) => part === 'W'));
  assert.ok(examCourse(step('TOPIK')).modules.some(({ part }) => part === 'W'));
});

test('без старых шаблонов каждый экзамен попадает в недельную очередь из библиотеки', () => {
  for (const testCode of tests) {
    const exam = step(testCode);
    const course = examCourse(exam);
    const personal = plan([exam]);
    const queue = personal.weeks.flatMap(({ tasks }) => tasks);
    assert.deepEqual(personal.courses[0].modules, course.modules, testCode);
    assert.ok(queue.some((task) => task.kind === 'mock' && task.url === course.checkpoint.source.url), testCode);
    assert.ok(queue.some((task) => course.modules.some(({ title, source }) => title === task.title && source.url === task.url)), testCode);
    assert.ok(personal.weeks.every((week) => week.minutes <= 180), testCode);
    assert.ok(queue.every((task) => task.routeId !== exam.id), 'проба не закрывает требование вуза');
    assert.ok(queue.every((task) => !course.modules.some(({ id, only }) => id === task.moduleId && only === 'optional')));
  }
});

test('известный пробник планируется только до возможной даты сдачи, при опоздании остаётся проверка', () => {
  const exam = step('ACT');
  const near = plan([exam], { examPlans: { [exam.id]: { booked: today } } });
  assert.ok(near.weeks.flatMap(({ tasks }) => tasks).some(({ kind }) => kind === 'mock'));
  assert.ok(near.weeks.flatMap(({ tasks }) => tasks).filter(({ moduleId }) => moduleId).every(({ plannedBy }) => plannedBy <= today));
  for (const extra of [{ tooLate: true }, { lastDate: '2026-12-16' }]) {
    const late = plan([exam], { examPlans: { [exam.id]: extra } });
    const tasks = late.weeks.flatMap(({ tasks }) => tasks);
    assert.ok(tasks.some(({ title }) => title === 'Сверь формат и дату экзамена'));
    assert.ok(tasks.every(({ kind }) => kind !== 'mock' && kind !== 'practice'));
  }
});

test('слабая часть и низкий балл дают конкретный повтор без пересчёта сертификата', () => {
  const ielts = examCourse(step('IELTS'));
  const near = mockAdvice(ielts, { target: 6.5, current: 6, recent: { parts: { W: 5, R: 6.5 } } });
  assert.match(near, /ниже цели/);
  assert.match(near, /Напиши ответ и сверь его с образцом IELTS/);
  const old = mockAdvice(ielts, { knownCertificate: true, target: 6.5, current: 6 });
  assert.match(old, /сертификат ниже цели/);
  assert.match(mockAdvice(ielts, { target: 6, current: 6.5, parts: true }), /минимумы по частям/);
  assert.match(mockAdvice(ielts, { tooLate: true }), /разрешённая программой замена/);
  const hsk = examCourse(step('HSK', { target: { test: 'HSK', min: 180 } }));
  assert.doesNotMatch(mockAdvice(hsk, { target: 180, current: 5, knownCertificate: true }), /сертификат ниже цели/);
});

test('старые id занятий, галочки и лимит 3 часов остаются после импорта', () => {
  const exam = step('IELTS', { id: 'test:ielts', track: 'ielts' });
  const track = JSON.parse(readFileSync(new URL('../data/prep/exams/ielts.json', import.meta.url)));
  const options = { steps: [exam], tracks: { ielts: track }, plans: {
    [exam.id]: { code: 'ielts', test: 'IELTS', current: null, lastDate: '2027-02-28' },
  }, today };
  const first = buildStudyPlan({ ...options, state: have }).weeks[0];
  assert.equal(first.minutes, 180);
  assert.ok(first.tasks.every(({ url, estimateMinutes }) => url.startsWith('https://ielts.org/') && estimateMinutes > 0));
  assert.ok(first.tasks.some(({ id }) => id === 'study:2026-12-14:ielts:mock'));
  const done = first.tasks[0].id;
  const roundtrip = importState(exportState(toggleStudyTask(have, first.key, done, today)));
  assert.equal(roundtrip.hoursPerWeek, 3);
  assert.ok(buildStudyPlan({ ...options, state: roundtrip }).weeks[0].tasks.find(({ id }) => id === done).done);
  assert.match(readFileSync(new URL('../index.html', import.meta.url), 'utf8'), /<option value="3">3 часа<\/option>/);
});

test('явный выбор экзамена заменяет общую проверку, но не убирает упражнения из библиотеки', () => {
  const exam = step('ACT', { members: [{ programId: 'target', examChoice: 'Выбрать вступительный экзамен' }] });
  const personal = plan([exam]);
  const tasks = personal.weeks.flatMap(({ tasks }) => tasks);
  const choice = tasks.find(({ checkpointKind }) => checkpointKind === 'exam-choice');
  const mock = tasks.find(({ kind }) => kind === 'mock');
  assert.ok(choice);
  assert.ok(mock && mock.dependsOn.includes(choice.taskId));
  assert.ok(tasks.indexOf(choice) < tasks.indexOf(mock));
  assert.ok(!tasks.some(({ title }) => title === 'Сверь формат и дату экзамена'));
});
