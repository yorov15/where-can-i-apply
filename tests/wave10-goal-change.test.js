import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCombinedRoute } from '../js/route/route-combined.js';
import { goalProgress } from '../js/lib/goal-status.js';
import { scheduleRoute, routeCalendarEvents } from '../js/catalog/agenda.js';
import { buildPersonalPlan } from '../js/route/personal-plan.js';
import { acknowledgeGoalChange, exportState, goalChangeSummary, importState,
  isStepDone, reconcileProgress, replaceGoal, setGoals, toggleStep } from '../js/route/route-state.js';
import { pendingReview, prepareCurrentWeek, studyCalendarEvents } from '../js/today/weekly.js';
import { balancePlan, balanceWarnings } from '../js/route/balance.js';
import { setInterviewTrack } from '../js/application/interview.js';

const today = '2026-12-21', key = '2026-W52';
const old = 'old-university', fresh = 'new-university', keep = 'keep-university';
const input = over => importState(JSON.stringify({ version: 2, goals: [old], done: {}, ...over }));
const portable = { id: 'doc:transcript', kind: 'document', documentCode: 'transcript', programIds: [old] };
const translation = { id: 'doc:translation', kind: 'document', documentCode: 'translation', programIds: [old] };
const exam = { id: 'test:ielts', kind: 'test', track: 'ielts', programIds: [old] };
const retired = { taskId: `week:${key}:apply:${old}`, routeId: `apply:${old}`, title: 'Отправь старую заявку',
  programIds: [old], kind: 'action', minutes: 10, day: '2026-12-22', done: false };
const opts = { today, steps: [portable, translation, exam] };
const switchTo = state => replaceGoal(state, old, fresh, opts);
const marks = { [portable.id]: today, [translation.id]: today, [exam.id]: today };
const withGoal = (step, id) => ({ ...step, programIds: [id] });

test('P10.2 международная смена: подлинник остаётся, перевод для другого вуза не подтверждён', () => {
  const switched = switchTo(input({ done: marks }));
  assert.equal(isStepDone(switched, withGoal(portable, fresh)), true);
  assert.equal(isStepDone(switched, withGoal(translation, fresh)), false);
  assert.equal(isStepDone(switched, translation), true);
  assert.equal(switched.done[translation.id], today);
});

test('P10.2 любимый английский трек и результаты остаются, галочка подготовки не равна новому порогу', () => {
  const brackets = { ielts: [{ date: today, overall: 6.5, mock: true }] };
  const before = input({ done: marks, scores: brackets, examDates: { ielts: '2027-02-01' } });
  const after = switchTo(before);
  assert.deepEqual(after.scores, brackets);
  assert.equal(after.examDates.ielts, '2027-02-01');
  assert.equal(isStepDone(after, withGoal(exam, fresh)), false);
  assert.equal(isStepDone(after, exam), true);
  const current = toggleStep(after, exam.id, today, [], withGoal(exam, fresh));
  assert.equal(isStepDone(current, withGoal(exam, fresh)), true);
  assert.equal(isStepDone(current, exam), true);
  const undone = toggleStep(current, exam.id, today, [], withGoal(exam, fresh));
  assert.equal(isStepDone(undone, withGoal(exam, fresh)), false);
  assert.equal(isStepDone(undone, exam), true);
});

test('P10.2 смена программы сохраняет старый текст эссе и отправленную версию, не выдавая их за новую подачу', () => {
  const draft = { id: 'draft', number: 1, kind: 'essay', title: 'Эссе', text: 'Мой пример', savedOn: today, references: [] };
  const before = input({ applications: { version: 1, materials: [{ id: 'essay', goalId: old, createdOn: today,
    versions: [draft], sourceKey: 'topic', submittedVersionId: 'draft', submittedOn: today }], decisions: [] } });
  const after = switchTo(before);
  assert.deepEqual(after.applications, before.applications);
  assert.deepEqual(after.applications.materials.filter(m => m.goalId === fresh), []);
  assert.ok(!Object.hasOwn(after.statuses, fresh));
  assert.deepEqual(importState(exportState(after)), after);
});

test('P10.2 прежние сроки не попадают в календарь или обзор переноса; замечание переживает перезагрузку', () => {
  const before = input({ weekPlan: { [key]: [retired] }, carryTasks: [retired] });
  assert.equal(studyCalendarEvents(before, today).length, 1);
  const after = importState(exportState(switchTo(before)));
  assert.deepEqual(studyCalendarEvents(after, today), []);
  assert.deepEqual(pendingReview(after, '2026-12-29').unfinished, []);
  const summary = goalChangeSummary(after, { steps: [] });
  assert.deepEqual(summary.removed, [old]);
  assert.deepEqual(summary.added, [fresh]);
  assert.deepEqual(summary.tasks.map(task => task.title), [retired.title]);
  const reviewed = acknowledgeGoalChange(after);
  assert.equal(goalChangeSummary(reviewed), null);
  // Other-device edits can merge back a row from this week's removed goal.
  const synced = { ...reviewed, weekPlan: { [key]: [retired] }, carryTasks: [retired] };
  assert.deepEqual(studyCalendarEvents(synced, today), []);
  assert.deepEqual(pendingReview(synced, '2026-12-29').unfinished, []);
});

test('P10.2 оставшаяся цель сохраняет общее дело; отчёт не выдаёт его за исчезнувшее', () => {
  const shared = { ...retired, routeId: portable.id, taskId: 'common', programIds: [old, keep] };
  const before = input({ goals: [old, keep], weekPlan: { [key]: [shared, retired] } });
  const after = switchTo(before);
  assert.deepEqual(after.goals, [fresh, keep]);
  assert.deepEqual(studyCalendarEvents(after, today).map(task => task.id), ['study-common']);
  assert.deepEqual(goalChangeSummary(after, { steps: [portable] }).tasks.map(task => task.taskId), [retired.taskId]);
});

test('P10.2 смена в занятую неделю сохраняет часы и старую галочку как историю, пересобирая новое дело', () => {
  const before = input({ done: marks, weekPlan: { [key]: [{ ...retired, routeId: translation.id,
    taskId: `plan:${key}:${translation.id}`, title: 'Сделал перевод для старого вуза', done: true, completedAt: today }] } });
  const after = switchTo(before);
  const step = { ...withGoal(translation, fresh), done: false, title: 'Подготовить перевод', phase: 'docs' };
  const route = { goals: [{ id: fresh, name: 'Новый вуз', deadline: { confidence: 'expected', closes: null, state: 'unknown' } }], week: [step], steps: [step] };
  const model = prepareCurrentWeek(after, route, null, today, {});
  const history = model.state.weekPlan[key].find(task => task.archived);
  assert.ok(history?.done);
  assert.equal(history.minutes, 10);
  assert.equal(history.completedAt, today);
  assert.ok(model.week.tasks.some(task => !task.done && task.programIds.includes(fresh)));
});

test('P10.2 снятие затем добавление, отмена выбора, отправленные цели и лимит проходят без молчаливой потери', () => {
  const before = input({ done: marks, weekPlan: { [key]: [retired] } });
  const removed = setGoals(before, [], opts);
  assert.deepEqual(removed.goalChange.removed, [old]);
  const after = setGoals(removed, [fresh], opts);
  assert.deepEqual(after.goalChange.added, [fresh]);
  assert.equal(isStepDone(after, withGoal(exam, fresh)), false);
  assert.equal(setGoals(removed, [old], opts).goalChange, undefined);
  for (const id of [old, fresh]) {
    const sent = input({ statuses: { [id]: { status: 'submitted', since: today } } });
    assert.deepEqual(switchTo(sent).goals, [old]);
  }
  const atLimit = input({ goals: [old, ...'1234567'] });
  assert.equal(switchTo(atLimit).goals.length, 8);
  assert.equal(switchTo(atLimit).goals[0], fresh);
});

test('P10.2 миграция старого id сохраняет привязку отметки и не закрывает требование новой цели', () => {
  const alias = `${old}:document:t`;
  const cached = input({ done: { [alias]: today } });
  const after = replaceGoal(cached, old, fresh, { today, steps: [{ ...translation, legacyIds: [alias] }] });
  const merged = reconcileProgress(after, [{ ...withGoal(translation, fresh), legacyIds: [alias] }]);
  assert.equal(merged.done[translation.id], today);
  assert.equal(merged.done[alias], undefined);
  assert.equal(isStepDone(merged, withGoal(translation, fresh)), false);
  assert.equal(isStepDone(merged, translation), true);
});

test('P10.2 цель с аттестатом и новом документом пересобирает реальный combined route', () => {
  const docs = [
    { kind: 'documents', doc: 'transcript', ru: 'Выписка оценок обязательна.' },
    { kind: 'documents', doc: 'translation', ru: 'Перевод обязателен.' },
  ];
  const route = buildCombinedRoute({ contexts: [{ program: { id: fresh, name: { ru: 'Новый вуз' } }, conditions: docs, prepared: {} }],
    state: switchTo(input({ done: marks })), profile: {}, today });
  assert.equal(route.steps.find(step => step.documentCode === 'transcript')?.done, true);
  assert.equal(route.steps.find(step => step.documentCode === 'translation')?.done, false);
});

test('P10.2 замена при иной школе не переносит заверение, даже если тот же код в каталоге', () => {
  const legal = { id: 'doc:legalization:school-tj', kind: 'document', documentCode: 'legalization',
    documentVariant: 'school-tj', programIds: [old] };
  const before = input({ done: { [legal.id]: today } });
  const after = replaceGoal(before, old, fresh, { today, steps: [legal] });
  assert.equal(isStepDone(after, withGoal(legal, fresh)), false);
  assert.equal(isStepDone(after, { ...withGoal(legal, fresh), id: 'doc:legalization:school-uz' }), false);
  assert.ok(isStepDone(after, legal));
});

test('P10.1 ICU показывает двухнедельный добровольный путь, а очередь и подача не меняются без Type B', () => {
  const id = 'icu-japan';
  const proof = { interviewTrack: 'B', interviewEvidence: 'Type B applicants must be interviewed online.', ru: 'Собеседование только Type B.' };
  const program = { id, name: 'ICU', deadline: { state: 'unknown', confidence: 'expected', closes: null } };
  const make = routeState => buildPersonalPlan({ routeState, today, route: { goals: [program], steps: [] }, conditions: { [id]: [proof] } });
  const unknown = make(input({ goals: [id] }));
  assert.deepEqual(unknown.courses.find(course => course.kind === 'interview-track').modules.map(module => module.id),
    ['track', 'practice-preview', 'rehearse-preview']);
  assert.equal(unknown.weeks.flatMap(week => week.tasks.filter(task => task.checkpointKind === 'interview')).length, 0);
  const a = make(setInterviewTrack(input({ goals: [id] }), id, 'A'));
  assert.equal(a.courses.some(course => course.kind.startsWith('interview')), false);
  const b = make(setInterviewTrack(input({ goals: [id] }), id, 'B'));
  const weeks = b.weeks.filter(week => week.tasks.some(task => task.checkpointKind === 'interview'));
  assert.ok(weeks.length >= 2);
  assert.ok(weeks.flatMap(week => week.tasks).filter(task => task.checkpointKind === 'interview').every(task => !task.officialDue && !task.actionDue));
});

const open = { closes: '2027-01-06', opens: null, confidence: 'confirmed' };
const noLimits = Object.fromEntries(['citizenship','schoolCountry','schoolYears','graduationYear','age','gpa','language','exam'].map(field => [field, { noLimit: true }]));
const candidate = (id, hostCountry, closes, extra = {}) => ({ id, name: { ru: id, orig: id }, level: 'bachelor', majors: ['cs'], feeFree: true,
  hostCountry, coverage: { tuition: true, living: true }, deadline: { ...open, closes }, eligibility: noLimits, ...extra });
test('P10.3 одинаковый риск, месяц и страна: предложи до двух подходящих альтернатив, не меняя план', () => {
  const goals = [candidate(old, 'KR', open.closes), candidate(keep, 'KR', '2027-01-29')];
  const profile = { citizenship: 'TJ', schoolCountry: 'TJ', priorityMajors: ['cs'], priorityCountries: ['KR', 'JP'] };
  const state = input({ goals: [old, keep], planBudgetUsd: 0, dismissed: ['no'] });
  const planGoals = goals.map(({ id }) => ({ id, role: 'dream' }));
  const options = [candidate('alt2', 'GB', '2027-02-16'), candidate('alt1', 'JP', '2027-03-01'),
    candidate('same', 'KR', '2027-01-15'), candidate('no', 'JP', '2027-02-01'),
    candidate('fee', 'JP', '2027-02-02', { feeFree: false }),
    candidate('medicine', 'JP', '2027-02-03', { majors: ['medicine'] }),
    candidate('unknown', 'JP', '2027-02-04', { deadline: { closes: '2027-02-04', confidence: 'expected' } }),
    candidate('not-fit', 'JP', '2027-02-05', { eligibility: { ...noLimits, citizenship: { include: ['US'] } } })];
  const prior = exportState(state);
  const result = balancePlan({ goals, programs: [...goals, ...options], profile, state, planGoals, today });
  assert.deepEqual(result.warnings.map(item => item.rule), ['deadlines', 'country', 'risk']);
  assert.deepEqual(result.options.map(item => item.id), ['alt1', 'alt2']);
  assert.ok(result.options.every(item => item.diversifies.length === 3));
  assert.equal(exportState(state), prior);
});

test('P10.3 месяцы из ожидаемых сроков и тип риска по неполной информации не придумываем', () => {
  const goals = [candidate(old, 'KR', open.closes), candidate(keep, 'JP', '2027-01-29', { deadline: { closes: '2027-01-29', confidence: 'expected' } })];
  const planGoals = [{ id: old, role: 'dream' }, { id: keep, role: null }];
  assert.deepEqual(balanceWarnings({ goals, planGoals, today, state: input({ goals: [old, keep] }) }), []);
});

test('P10.3 реалистичный перекос не исчезает из-за другой страны или условного запаса', () => {
  const goals = [candidate(old, 'KR', open.closes), candidate(keep, 'JP', '2027-03-29')];
  const program = candidate('backup', 'TR', '2027-02-10');
  const source = { goals, programs: [...goals, program], profile: { citizenship: 'TJ' },
    planGoals: goals.map(({ id }) => ({ id, role: 'realistic' })), state: input({ goals: [old, keep] }), today };
  assert.deepEqual(balancePlan(source).warnings.map(item => item.rule), ['risk']);
  assert.deepEqual(balancePlan(source).options, []);
  assert.deepEqual(balancePlan({ ...source, backup: { id: 'backup', status: 'conditional' } }).options, []);
  assert.deepEqual(balancePlan({ ...source, backup: { id: 'backup', status: 'suggested' } }).options.map(p => p.id), ['backup']);
});

test('P10.3 широкое направление помечается отдельно и не подтверждает медицину', () => {
  const goals = [candidate(old, 'KR', open.closes), candidate(keep, 'KR', '2027-03-29')];
  const program = candidate('general', 'TR', '2027-02-10', { majors: ['any'] });
  const source = { goals, programs: [...goals, program],
    planGoals: goals.map(({ id }) => ({ id, role: 'dream' })), state: input({ goals: [old, keep] }), today };
  assert.equal(balancePlan({ ...source, profile: { citizenship: 'TJ', priorityMajors: ['cs'] } }).options[0].broadMajor, true);
  assert.deepEqual(balancePlan({ ...source, profile: { citizenship: 'TJ', priorityMajors: ['medicine'] } }).options, []);
});

test('P10.2 даты миграции берутся из входного снимка, и общий alias не съедает актуальный шаг', () => {
  const before = input({ done: { one: '2026-12-22', two: '2026-12-20', alias: '2026-12-21' } });
  const after = reconcileProgress(before, [{ id: 'one', legacyIds: ['two'] }, { id: 'third', legacyIds: ['one', 'alias'] }]);
  assert.deepEqual(after.done, { one: '2026-12-20', third: '2026-12-21' });
});

test('P10.2 копия паспорта абитуриента переносится между вузами; копии родителей не считаются той же бумагой', () => {
  const applicant = { id: 'doc:passport:applicant-copy', kind: 'document', documentCode: 'passport',
    documentVariant: 'applicant-copy', programIds: [old] };
  const parent = { ...applicant, id: 'doc:passport:parent-copy', documentVariant: 'parent-copy' };
  const before = input({ done: { [applicant.id]: today, [parent.id]: today } });
  for (const steps of [[applicant, parent], []]) {
    const after = replaceGoal(before, old, fresh, { today, steps });
    assert.equal(isStepDone(after, withGoal(applicant, fresh)), true);
    assert.equal(isStepDone(after, withGoal(parent, fresh)), false);
    assert.equal(isStepDone(after, parent), true);
  }
});

test('P10.2 остающаяся цель не теряет свой зачёт, когда общий шаг для новой цели ещё открыт', () => {
  const condition = { kind: 'documents', doc: 'translation', ru: 'Перевод обязателен.' };
  const program = (id, closes) => ({ id, name: { ru: id }, deadline: { closes, confidence: 'confirmed' } });
  const combined = [old, keep].map(id => ({ program: program(id, '2026-12-23'), prepared: {}, conditions: [condition] }));
  const original = input({ goals: [old, keep] });
  const before = buildCombinedRoute({ contexts: combined, profile: {}, today, state: original });
  const step = before.steps.find(task => task.documentCode === 'translation');
  const completed = toggleStep(original, step.id, '2026-12-20', step.legacyIds, step);
  const after = replaceGoal(completed, old, fresh, { today, steps: before.steps });
  const contexts = [{ program: program(fresh, '2027-01-20'), conditions: [condition], prepared: {} }, combined[1]];
  const route = scheduleRoute(buildCombinedRoute({ contexts, profile: {}, today, state: after }), {}, {}, today);
  const partial = route.steps.find(task => task.documentCode === 'translation');
  assert.equal(partial.done, false);
  assert.deepEqual(partial.doneProgramIds, [keep]);
  assert.ok(!goalProgress(route, keep).missing.some(item => item.id === partial.id));
  assert.ok(goalProgress(route, fresh).missing.some(item => item.id === partial.id));
  assert.equal(partial.due, '2027-01-20');
  const event = routeCalendarEvents(route, {}, {}, {}, today).find(row => row.id === 'route-doc:translation');
  assert.match(event.description, /Цели: new-university/u);
  const weekly = buildPersonalPlan({ route, routeState: after, today,
    conditions: { [keep]: [condition], [fresh]: [condition] } });
  const tasks = weekly.weeks.flatMap(week => week.tasks.filter(task => task.routeId === partial.id));
  assert.ok(tasks.length && tasks.every(task => !task.programIds.includes(keep)));
  const scoped = { ...partial, taskProgramIds: [fresh] };
  const both = toggleStep(after, partial.id, today, partial.legacyIds, scoped);
  assert.equal(both.done[partial.id], '2026-12-20');
  const next = toggleStep(both, partial.id, today, partial.legacyIds, scoped);
  assert.deepEqual(next.doneScope[partial.id], [old, keep]);
});
