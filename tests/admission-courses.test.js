import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPersonalPlan } from '../js/route/personal-plan.js';
import { importState } from '../js/route/route-state.js';
import { getInterviewTrack, interviewCourse, interviewFor, setInterviewTrack } from '../js/application/interview.js';
import { recommendationCourse } from '../js/application/recommenders.js';

const id = 'sample';
const today = '2026-12-21';
const closes = '2027-01-25';
const rec = { kind: 'documents', doc: 'recommendation',
  ru: 'Нужно рекомендательное письмо от учителя математики.',
  recommendationEvidence: 'One recommendation letter from a mathematics teacher is required.' };
const interview = { kind: 'steps',
  ru: 'Собеседование только для приглашённых.',
  interviewEvidence: 'Shortlisted applicants may be invited for an interview.' };
function plan(conditions, { deadline = closes, state = {}, steps = [], goalId = id } = {}) {
  return buildPersonalPlan({
    today,
    routeState: importState(JSON.stringify({ version: 2, goals: [goalId], done: {}, ...state })),
    route: { goals: [{ id: goalId, name: 'Пример', deadline: { closes: deadline,
      confidence: deadline ? 'confirmed' : 'expected', state: deadline ? 'open' : 'unknown' } }], steps },
    conditions: { [goalId]: conditions }, pages: { [goalId]: { source: { url: 'https://example.edu/apply' } } },
  });
}
const rows = (model, kind) => model.weeks.flatMap(week => week.tasks.filter(task => task.checkpointKind === kind)
  .map(task => ({ ...task, week: week.key })));

test('P8.3 recommendation: teacher, brief, status; recommended ask time is not a university deadline', () => {
  const result = plan([rec]);
  const course = result.courses.find(row => row.kind === 'recommendation');
  assert.ok(course);
  assert.match(course.note, /совет/u);
  assert.match(course.modules[0].hint, /учителя математики/u);
  assert.match(course.modules[1].hint, /примера/u);
  const tasks = rows(result, 'recommendation');
  assert.deepEqual(tasks.map(task => task.moduleId), ['ask', 'brief', 'status']);
  assert.ok(tasks.every(task => !task.officialDue && task.plannedBy <= closes));
  assert.ok(new Set(tasks.map(task => task.week)).size >= 2);
  assert.ok(tasks[1].dependsOn.includes(tasks[0].taskId));
  assert.ok(tasks[2].dependsOn.includes(tasks[1].taskId));
});

test('P8.3: no interview without evidence, and an invitation never creates a prerequisite for filing', () => {
  assert.equal(rows(plan([{ ...interview, interviewEvidence: undefined }]), 'interview').length, 0);
  const result = plan([interview], { steps: [
    { id: `apply:${id}`, kind: 'apply', due: closes, programIds: [id], title: 'Подать заявку' },
  ] });
  assert.deepEqual(rows(result, 'interview').map(task => task.moduleId), ['check', 'practice', 'rehearse']);
  assert.match(result.courses.find(row => row.kind === 'interview').note, /дату|дата/iu);
  assert.equal(Boolean(result.weeks.flatMap(week => week.tasks).find(task => task.checkpointKind === 'apply')
    ?.dependsOn?.some(taskId => taskId.includes('interview-prep'))), false);
});

test('P8.3: unknown deadline does not turn into a confirmed date; recommendations after submission do not restart', () => {
  const noDate = plan([rec, interview], { deadline: null });
  assert.ok(noDate.courses.some(course => course.kind === 'recommendation' && /не объявлен/u.test(course.note)));
  assert.ok(rows(noDate, 'interview').every(task => !task.officialDue));
  const after = plan([rec, interview], { state: { statuses: { [id]: { status: 'submitted', since: today } } } });
  assert.equal(rows(after, 'recommendation').length, 0);
  assert.ok(rows(after, 'interview').length);
  const answered = plan([interview], { state: { statuses: { [id]: { status: 'answered', since: today } } } });
  assert.equal(rows(answered, 'interview').length, 0);
});

test('P8.3 optional letter does not create work for a teacher until the learner picks one', () => {
  const optional = { ...rec, ru: 'Рекомендательное письмо можно добавить по желанию.',
    recommendationEvidence: 'A recommendation letter is optional.' };
  assert.deepEqual(rows(plan([optional]), 'recommendation').map(task => task.moduleId), ['ask']);
  const people = [{ id: 'mentor', name: 'Учитель', goals: [{ goalId: id, status: 'asked' }] }];
  assert.deepEqual(rows(plan([optional], { state: { recommenders: { people } } }), 'recommendation')
    .map(task => task.moduleId), ['brief', 'status']);
});

test('P8.3 a letter gates filing only with explicit submission sequence', () => {
  const steps = [{ id: `apply:${id}`, kind: 'apply', due: closes, programIds: [id], title: 'Подать заявку' }];
  const deps = condition => {
    const result = plan([condition], { steps });
    return result.weeks.flatMap(week => week.tasks).find(task => task.checkpointKind === 'apply').dependsOn ?? [];
  };
  assert.equal(deps(rec).length, 0, 'mere evidence of a letter is not a pre-filing rule');
  assert.equal(deps({ ...rec, recommendationEvidence: 'The recommendation letter is required with your completed application.' }).length, 1);
  assert.equal(deps({ ...rec, recommendationEvidence: 'After submitting the application, the recommendation letter must be sent.' }).length, 0);
});

test('P8.3 ICU: unknown type only offers a check, Type A none, explicit Type B enables practice', () => {
  const goalId = 'icu-japan';
  const quote = 'Type B applicants must be interviewed online in addition to the documentary screening.';
  const conditions = [{ kind: 'steps', ru: 'Только Type B.', interviewTrack: 'B', interviewEvidence: quote }];
  const entry = interviewFor({ programs: { [goalId]: { requiredTrack: 'B', quotes: [{ evidence: quote }] } } }, goalId);
  assert.equal(entry.requiredTrack, 'B');
  const unknown = plan(conditions, { goalId });
  assert.equal(rows(unknown, 'interview').length, 0);
  assert.equal(rows(unknown, 'interview-track').length, 1);
  const a = setInterviewTrack({}, goalId, 'A'), b = setInterviewTrack(a, goalId, 'B');
  assert.equal(getInterviewTrack(b, goalId), 'B');
  assert.equal(interviewCourse(conditions, 'A', goalId), null);
  assert.equal(rows(plan(conditions, { goalId, state: a }), 'interview').length, 0);
  assert.equal(rows(plan(conditions, { goalId, state: b }), 'interview').length, 3);
  assert.equal(setInterviewTrack({}, 'foreign-id', 'B'), null);
});

test('P8.3 Brunei email and Birmingham school-linked reference stay narrow', () => {
  const brunei = [{ kind: 'steps', ru: 'Укажи email рекомендателя. Не загружай письмо.',
    recommendationEvidence: "Applicants are only required to provide their referee's email address in the online application form. There is no need to upload or submit the recommendation letter themselves at the application stage." }];
  const contact = plan(brunei);
  assert.deepEqual(rows(contact, 'recommendation').map(task => task.title),
    ['Согласуй email рекомендателя', 'Сверь email рекомендателя в заявке']);
  assert.match(contact.courses[0].note, /не нужно/u);
  assert.match(rows(contact, 'recommendation')[1].hint, /укажет срок ответа.*отдельный срок ответа не подтверждён/iu);
  assert.equal(recommendationCourse([{ ...brunei[0], recommendationEvidence: "Add your referee's name." }], {}, id), null);

  const birmingham = [{ kind: 'documents', ru: 'Если школа сопровождает заявку UCAS, она добавит рекомендацию.',
    recommendationEvidence: 'this will link your application to your school/college so that they can provide support, including adding your reference' }];
  const school = plan(birmingham, { deadline: null });
  assert.deepEqual(rows(school, 'recommendation').map(task => task.title), ['Уточни у школы, как добавить рекомендацию в UCAS']);
  assert.match(school.courses[0].note, /отдельный срок рекомендации не назван/u);
  assert.equal(rows(school, 'recommendation')[0].officialDue, undefined);
  const partial = recommendationCourse([{ ...birmingham[0], recommendationEvidence: 'adding your reference' }], {}, id);
  assert.notEqual(partial?.mode, 'school-reference');
});

test('P9.1: interview with no published date can span weeks without a filing dependency', () => {
  const result = plan([interview], { deadline: null });
  const tasks = rows(result, 'interview');
  assert.deepEqual(tasks.map(task => task.moduleId), ['check', 'practice', 'rehearse']);
  assert.ok(new Set(tasks.map(task => task.week)).size > 1);
  assert.ok(tasks.every(task => !task.officialDue));
});

test('P9.1: contact-only and school-linked references explain optional brief and school confirmation', () => {
  const email = { recommendationEvidence: "Applicants are only required to provide their referee's email address in the online application form. There is no need to upload or submit the recommendation letter themselves at the application stage." };
  const ucas = { recommendationEvidence: 'link your application to your school/college so that they can provide support, including adding your reference' };
  assert.match(recommendationCourse([email], {}, id).modules[1].hint, /только по запросу.*два примера/iu);
  assert.match(recommendationCourse([ucas], {}, id).modules[0].hint, /два примера.*подтверд/iu);
});

test('подготовка ICU Type B распределяется после срочных документов, не блокируя подачу', () => {
  const goalId = 'icu-japan', filing = '2027-03-01';
  const conditions = [{ kind: 'steps', ru: 'Только Type B.', interviewTrack: 'B',
    interviewEvidence: 'Type B applicants must be interviewed online in addition to the documentary screening.' }];
  const urgent = Array.from({ length: 16 }, (_, i) => ({
    id: `doc:example-${i}`, title: `Запросить справку ${i}`, kind: 'document', phase: 'docs',
    programIds: [goalId], due: '2027-01-17',
  }));
  const apply = { id: `apply:${goalId}`, kind: 'apply', phase: 'apply', title: 'Подать заявку', programIds: [goalId], due: filing };
  const result = plan(conditions, { goalId, deadline: filing,
    state: { ...setInterviewTrack({}, goalId, 'B'), hoursPerWeek: 3 }, steps: [...urgent, apply] });
  const tasks = rows(result, 'interview');
  assert.deepEqual(tasks.map(task => task.moduleId), ['check', 'practice', 'rehearse']);
  assert.ok(new Set(tasks.map(task => task.week)).size > 1);
  assert.ok(tasks.every(task => task.plannedBy <= filing && !task.officialDue && !task.actionDue));
  assert.ok(result.weeks.every(week => week.minutes <= week.budget));
  const filingTask = result.weeks.flatMap(week => week.tasks).find(task => task.checkpointKind === 'apply');
  assert.ok(filingTask);
  assert.ok(!filingTask.dependsOn?.some(id => id.includes(':interview-prep:')));
});
