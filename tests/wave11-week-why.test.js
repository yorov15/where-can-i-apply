import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { needsTaskForGoal } from '../js/lib/goal-status.js';
import { buildCase, cases } from './paired-learner-eval.mjs';
import { weekTaskWhy } from '../js/today/week-why.js';

const today = '2026-12-21';
const goalId = 'test-university';
const university = { id: goalId, name: 'Выбранный вуз', deadline: { closes: '2026-12-24', confidence: 'confirmed', state: 'open', clock: '13:45' } };
const step = { id: 'test:ielts', kind: 'test', programIds: [goalId], taskProgramIds: [goalId], target: { test: 'IELTS', min: 7 } };
const basic = { taskId: 't', minutes: 20, programIds: [goalId], title: 'Дело', kind: 'action', done: false };
const view = (task, patch = {}, other = [], dates = {}) => {
  const week = { key: '2026-W52', start: today, end: '2026-12-27', tasks: [task, ...other], ...dates };
  return weekTaskWhy(task, { today, route: { goals: [university], steps: [step] }, weekly: { week }, ...patch }, week);
};
const exam = { ...basic, kind: 'mock', code: 'ielts', checkpointKind: 'exam' };
const study = (patch = {}) => ({ active: [{ step, plan: { code: 'ielts', test: 'IELTS', current: null, target: 7, ...patch } }] });

test('официальный срок из выбранной программы, точные часы в локальном представлении', () => {
  const got = view({ ...basic, checkpointKind: 'apply' });
  assert.equal(got.code, 'filing-deadline');
  assert.deepEqual(got.basis, { goalId, field: 'deadline.closes', day: university.deadline.closes, clock: university.deadline.clock });
  assert.match(got.text, /Выбранный вуз.+24 декабря 2026 в 13:45/);
});

test('не подтверждённая дата, частный срок и ориентир не выдаются за срок подачи', () => {
  const goal = { ...university, deadline: { ...university.deadline, confidence: 'expected' } };
  const verify = view({ ...basic, kind: 'verify', priorityDate: goal.deadline.closes }, { route: { goals: [goal] } });
  const regular = view({ ...basic, checkpointKind: 'apply', actionDue: '2026-12-24', officialDue: true }, { route: { goals: [goal] } });
  const future = view({ ...basic, checkpointKind: 'apply' }, {}, [], { start: '2026-12-28', end: '2027-01-03' });
  assert.equal(verify.code, 'unknown-deadline');
  assert.doesNotMatch(verify.text + regular.text + future.text, /24 декабря|13:45/);
  assert.equal(verify.basis.field, 'deadline.confidence');
});

test('ответ по заявке опирается на отметку ученика, а не сообщение университета', () => {
  const response = { ...basic, checkpointKind: 'response', kind: 'followup' };
  assert.equal(view(response).code, 'scheduled');
  const got = view(response, { routeState: { statuses: { [goalId]: { status: 'submitted' } } } });
  assert.deepEqual(got.basis, { goalId, status: 'submitted' });
  assert.match(got.text, /Ты отметил подачу/);
  assert.doesNotMatch(got.text, /ответ пришёл/);
});

test('из ответа не повторяется ни личный текст, ни даты, ни локальные идентификаторы', () => {
  const task = { ...basic, title: 'личная формулировка', taskId: 'secret-uuid', checkpointKind: 'offer', privateAction: true, dueOn: '2026-12-25' };
  const value = view(task);
  assert.deepEqual(value.basis, { field: 'privateAction' });
  assert.doesNotMatch(JSON.stringify(value), /secret|формулировка|2026|25 декабря/);
});

test('одного выполненного из двух обязательных шагов недостаточно', () => {
  const a = { taskId: 'done', done: true }, b = { taskId: 'unfinished', done: false };
  const task = { ...basic, dependsOn: [a.taskId, b.taskId] };
  assert.equal(view(task, {}, [a, b]).code, 'scheduled');
  const previous = view(task, {}, [a, { ...b, done: true }]);
  assert.equal(previous.code, 'previous-done');
  assert.deepEqual(previous.basis.previousTaskIds, [a.taskId, b.taskId]);
  assert.equal(view(task, {}, [a, { ...b, done: true, archived: true }]).code, 'scheduled');
});

test('точно та же шкала, только сохранённый балл и цель плана', () => {
  const actual = { test: 'IELTS', score: 5.5 };
  const mock = { date: today, test: 'IELTS', overall: 6, mock: true };
  const profile = { languageTests: [actual] };
  const a = view(exam, { profile, study: study({ current: 5.5 }) });
  const m = view(exam, { profile, study: study({ current: 6, recent: mock }), routeState: { scores: { ielts: [mock] } } });
  assert.deepEqual(a.basis, { exam: 'IELTS', track: 'ielts', source: 'profile', current: actual.score, target: 7 });
  assert.match(a.text, /Твой балл из анкеты: IELTS 5,5; ориентир в плане — 7/);
  assert.deepEqual(m.basis, { exam: 'IELTS', track: 'ielts', source: 'journal', current: mock.overall, target: 7, date: today });
  assert.match(m.text, /Твой пробник: IELTS 6/);
  const fabricated = view(exam, { study: study({ current: 6, recent: mock }), routeState: { scores: { ielts: [{ ...mock, test: 'TOEFL_IBT' }] } } });
  assert.doesNotMatch(fabricated.text, /IELTS 6|пробник:/);
  assert.equal(view(exam, { study: study(), profile: {} }).code, 'exam-diagnostic');
});

test('только личная запись о дате, а не расчётная дата или возможный слот экзамена', () => {
  const day = '2026-12-28';
  const inactive = view(exam, { study: study({ lastDate: day, booked: day }) });
  const recorded = view(exam, { study: study({ booked: day }), routeState: { examDates: { ielts: day } } });
  assert.doesNotMatch(inactive.text, /28 декабря/);
  assert.deepEqual(recorded.basis, { exam: 'IELTS', track: 'ielts', day });
  assert.match(recorded.text, /Ты указал дату экзамена IELTS/);
});

test('основание из маршрута не считается готовностью новой цели', () => {
  const task = { ...basic, routeId: 'doc:transcript', checkpointKind: 'documents' };
  const doc = { id: task.routeId, kind: 'document', documentCode: 'transcript', programIds: [goalId, 'old'],
    taskProgramIds: [goalId, 'old'], doneProgramIds: ['old'], done: false };
  const route = { goals: [{ ...university, deadline: {} }], steps: [doc] };
  assert.deepEqual(view(task, { route }).basis, { stepId: doc.id, goalId });
  assert.equal(view(task, { route: { ...route, steps: [{ ...doc, doneProgramIds: [goalId] }] } }).code, 'scheduled');
});

test('отмеченное и снятое с плана дело не получает новой причины', () => {
  for (const patch of [{ done: true }, { archived: true }]) assert.equal(view({ ...basic, ...patch }), null);
  assert.equal(weekTaskWhy(basic, { weekly: { week: { tasks: [] } } }), null);
});

test('день ученика не подменяет официальный срок программы; портфолио не цитируется', () => {
  const day = '2026-12-23', chosen = view({ ...basic, day });
  assert.deepEqual(chosen.basis, { day, field: 'day' });
  assert.match(chosen.text, /Ты выбрал день/);
  const p = view({ ...basic, kind: 'portfolio', experienceId: 'private-work-id', workStepId: 'test', programIds: [] }, { routeState: {
    portfolio: { experiences: [{ id: 'private-work-id', title: 'секретное название', workPlan: { steps: [{ id: 'test', done: false }] } }] },
  } });
  assert.equal(p.code, 'portfolio');
  assert.doesNotMatch(JSON.stringify(p), /секретное название|private-work-id/);
});

test('в реальных программах каждое открытое дело имеет строку с проверяемым основанием', async (t) => {
  let total = 0, specific = 0;
  const distribution = {};
  for (const scenario of cases) {
    const data = buildCase(scenario);
    const profile = { languageTests: scenario.input.languageTests ?? [], exams: scenario.input.exams ?? [] };
    const { mock, submitted } = scenario.input;
    const histories = mock ? { [mock.code]: [{ ...mock, date: scenario.today }] } : {};
    const routeState = { scores: histories, statuses: submitted ? { [submitted]: { status: 'submitted' } } : {} };
    if (scenario.input.work) routeState.portfolio = { experiences: [{ id: 'school-reads', workPlan: { steps: data.week.tasks
      .filter(task => task.experienceId === 'school-reads')
      .map(task => ({ id: task.workStepId, done: task.done })) } }] };
    const view = { route: data.route, weekly: { week: data.week, personalPlan: data.plan }, study: data.study,
      today: scenario.today, profile, routeState };
    for (const week of data.plan.weeks) for (const task of week.tasks) {
      const why = weekTaskWhy(task, view, week);
      if (task.done || task.archived) { assert.equal(why, null, scenario.id); continue; }
      const where = `${scenario.id}/${week.key}/${task.taskId}`;
      assert.ok(why?.text && why.text.length < 235 && !/[\r\n]/.test(why.text), where);
      assert.doesNotMatch(why.text, /undefined|null|NaN|https?:|%/i, where);
      distribution[why.code] = (distribution[why.code] ?? 0) + 1;
      total++;
      if (why.code !== 'scheduled') specific++;
      const { basis } = why;
      const goal = data.route.goals.find(goal => goal.id === basis.goalId);
      if (basis.goalId) assert.ok(goal && (task.programIds ?? []).includes(basis.goalId), where);
      if (why.code === 'filing-deadline') {
        assert.equal(goal.deadline.confidence, 'confirmed', where);
        assert.equal(goal.deadline.closes, basis.day, where);
        assert.ok(week.start <= basis.day && basis.day <= week.end && basis.day >= scenario.today, where);
        assert.equal(goal.deadline.clock ?? null, basis.clock ?? null, where);
      } else if (why.code === 'unknown-deadline' || why.code === 'conditional-filing') {
        assert.ok(!goal.deadline.closes || goal.deadline.confidence !== 'confirmed', where);
      } else if (why.code === 'essay-scope') {
        assert.equal(task.checkpointKind, 'essay-scope', where);
        assert.equal(task.kind, 'verify', where);
      } else if (why.code === 'exam-check') {
        assert.equal(task.checkpointKind, 'exam', where);
        assert.equal(task.preparesRouteId, basis.stepId, where);
        assert.ok(data.route.steps.some(step => step.id === basis.stepId && step.kind === 'test'), where);
      } else if (why.code === 'route-action') {
        assert.ok(data.route.steps.some(step => step.id === basis.stepId && needsTaskForGoal(step, basis.goalId)), where);
      } else if (why.code === 'prepare-cycle') {
        assert.equal(task.checkpointKind, 'prepare-cycle', where);
        assert.equal(basis.field, 'graduationYear', where);
        assert.ok(task.taskId.endsWith(':' + (2027 + (scenario.input.schoolYears ?? 11) - scenario.input.grade)), where);
        assert.match(why.text, /подготовка.*не дело по текущей заявке/u, where);
      } else if (why.code === 'submitted') {
        assert.equal(submitted, basis.goalId, where);
      } else if (why.code === 'chosen-day') assert.equal(task.day, basis.day, where);
      else if (why.code === 'course') {
        assert.ok(basis.goalIds.every(id => task.programIds.includes(id)), where);
        assert.ok(data.plan.courses.some(course => course.id === task.courseId), where);
      } else if (why.code === 'exam-progress') {
        const source = basis.source === 'journal' ? histories[basis.track] : [...profile.languageTests, ...profile.exams];
        assert.ok(source.some(row => (row.overall ?? row.score) === basis.current), where);
        assert.ok(data.study.active.some(({ plan }) => plan.code === basis.track && plan.test === basis.exam && plan.target === basis.target), where);
      } else if (why.code === 'exam-diagnostic') {
        assert.ok(data.study.active.some(({ plan }) => plan.code === basis.track && plan.test === basis.exam && plan.current == null), where);
      } else if (why.code === 'exam-module') {
        assert.equal(basis.courseId, task.courseId, where);
        const entry = data.study.active.find(({ plan }) => plan.code === basis.track && plan.test === basis.exam);
        assert.ok(entry, where);
        if (basis.part) assert.ok(entry.track.parts.some(part => part.code === basis.part && why.text.includes(part.name)), where);
      } else if (why.code === 'exam-choice') {
        assert.ok(basis.goalIds.every(id => task.examBeforeApplyFor.includes(id)), where);
      } else if (why.code === 'exam-fallback') assert.equal(task.checkpointKind, 'exam-fallback', where);
      else if (why.code === 'fee-check') assert.equal(task.checkpointKind, 'fees', where);
      else if (why.code === 'portfolio') assert.ok(scenario.input.work && task.experienceId, where);
      else if (why.code === 'scheduled') assert.equal(basis.week, week.key, where);
      else assert.fail(`Непроверяемый источник ${why.code} в ${where}`);
    }
  }
  assert.ok(total >= 100, JSON.stringify(distribution));
  assert.equal(specific, total, JSON.stringify(distribution));
  t.diagnostic(`Проверено ${cases.length} анкет / ${total} дел: ${specific} с конкретным основанием. ${JSON.stringify(distribution)}`);
});
