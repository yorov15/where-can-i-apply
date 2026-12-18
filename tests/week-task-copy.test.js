import { test } from 'node:test';
import assert from 'node:assert/strict';
import { documentTitle, schoolTranscriptRequest } from '../js/route/week-task-copy.js';
import { buildPersonalPlan } from '../js/route/personal-plan.js';
import { examPlan } from '../js/exams/exam-plan.js';
import { buildStudyPlan } from '../js/exams/study-plan.js';
import { examCourse, learningContext } from '../js/exams/course-library.js';
import { loadRouteState, setStudyHours } from '../js/route/route-state.js';

const today = '2026-12-18';
const deadline = { state: 'open', closes: '2027-02-28', confidence: 'confirmed' };
const goals = [{ id: 'a', name: 'Вуз А', deadline }, { id: 'b', name: 'Вуз Б', deadline }];
const step = (goal, variant, text, title = 'Запросить официальные табели с оценками') => ({
  id: `doc:transcript:${variant}`, title, kind: 'document', phase: 'docs',
  documentCode: 'transcript', documentVariant: variant, conditionText: text, programIds: [goal],
});
const options = {
  today, routeState: setStudyHours(loadRouteState(), 2),
  programs: goals.map(goal => ({ id: goal.id, name: { ru: goal.name }, deadline })),
};

test('объект из условия: фото паспорта не становится отдельной фотографией заявителя', () => {
  const wrongCode = { title: 'Подготовить фотографию по требованиям программы', documentCode: 'photo',
    conditionText: 'Копия страницы паспорта с именем, фотографией, номером паспорта, гражданством и сроком действия.' };
  assert.equal(documentTitle(wrongCode, 'documents', 'start'), 'Проверь копию паспорта');
  assert.equal(documentTitle({ ...wrongCode, conditionText: 'Фотография заявителя на белом фоне.' }, 'documents', 'start'),
    'Подготовь фотографию заявителя');
});

test('одна просьба о школьной выписке служит двум заявкам, но проверка и галочки остаются раздельными', () => {
  const a = step('a', 'first', 'Нужны официальные выписки (транскрипты) из всех школ, где учился.');
  const b = step('b', 'second', 'Официальный табель успеваемости (Official Transcript).');
  const plan = buildPersonalPlan({ ...options, route: { goals, steps: [a,b] } });
  const requests = plan.week.tasks.filter(({ taskId }) => taskId.includes(':start:'));
  assert.equal(requests.length, 1);
  assert.deepEqual(requests[0].programIds, ['a','b']);
  assert.equal(requests[0].routeId, undefined);
  const checks = plan.weeks.flatMap(({ tasks }) => tasks).filter(({ routeId }) => [a.id,b.id].includes(routeId));
  assert.equal(checks.length, 2);
  assert.ok(checks.every(({ dependsOn }) => dependsOn.includes(requests[0].taskId)));
  assert.ok(plan.weeks.every(week => week.minutes <= 120));
});

test('перевод, заверение или передача в формате другой программы не объединяются', () => {
  const a = step('a', 'first', 'Официальный табель успеваемости за два года.');
  const b = step('b', 'second', 'Официальный табель с нотариально заверенным переводом.');
  assert.equal(schoolTranscriptRequest(a), true);
  assert.equal(schoolTranscriptRequest(b), false);
  const plan = buildPersonalPlan({ ...options, route: { goals, steps: [a,b] } });
  const requests = plan.week.tasks.filter(({ taskId }) => taskId.includes(':start:'));
  assert.equal(requests.length, 2);
  assert.equal(new Set(requests.map(({ title }) => title)).size, 2);
  assert.ok(requests.every(({ programIds }) => programIds.length === 1));
});

test('указанный балл, проба, шкала и порог не смешиваются', () => {
  const ielts = examCourse({ target: { test: 'IELTS' } });
  assert.match(learningContext(ielts, { test: 'IELTS', current: 6, target: 6.5 }), /указанный балл 6 → порог программы 6,5/);
  assert.match(learningContext(ielts, { test: 'IELTS', current: 6, target: 6.5, recent: { parts: { W:5, R:6.5 } } }), /пробник 6.*ответ.*IELTS/u);
  assert.match(learningContext(ielts, { test: 'IELTS', target: 6.5 }), /стартовый результат/);
  const hsk = examCourse({ target: { test: 'HSK' } });
  assert.equal(learningContext(hsk, { test: 'HSK', current: 3, target: 180 }), '');
  const jlpt = examCourse({ target: { test: 'JLPT' } });
  assert.match(learningContext(jlpt, { test: 'JLPT', current:3, target:4 }), /N3 → порог программы N2/);
  assert.equal(learningContext(jlpt, { test: 'JLPT', current:3, target:4.5 }), '');
});

test('достаточный настоящий сертификат не запускает курс вместо загрузки; пробник и непроверенные части не закрывают его', () => {
  const step = { id: 'test:ielts', kind: 'test', track: 'ielts', title: 'Подготовить сертификат IELTS',
    target: { test: 'IELTS', min: 6.5 }, programIds: ['a'] };
  const track = { name: 'IELTS Academic', parts: [{ code: 'W', name: 'Writing' }], weekTemplates: [{ id: 'w', part: 'W' }] };
  const profile = { languageTests: [{ test: 'IELTS', score: 7 }] };
  const state = { ...options.routeState, scores: { ielts: [{ date: today, overall: 7, test: 'IELTS' }] } };
  const planned = (step, profile) => examPlan({ step, profile, state, today, track, deadline });
  const great = planned(step, profile);
  assert.equal(great.certifiedTargetMet, true);
  assert.equal(planned(step, {}).certifiedTargetMet, false);
  assert.equal(planned({ ...step, target: { ...step.target, parts: true } }, profile).certifiedTargetMet, false);
  const study = buildStudyPlan({ steps: [step], plans: { [step.id]: great }, today, state, tracks: { ielts: track } });
  assert.equal(study.active.length, 0);
  const personal = buildPersonalPlan({ ...options, route: { goals: [goals[0]], steps: [step] }, study, examPlans: { [step.id]: great } });
  const tasks = personal.weeks.flatMap(({ tasks }) => tasks);
  assert.ok(tasks.some(({ title }) => title === 'Найди на сайте программы, как отправить результат IELTS Academic'));
  assert.ok(!tasks.some(({ kind }) => ['practice','mock'].includes(kind)));
});

test('короткий школьный табель без кода входит в общий запрос даже перед близкой подачей', () => {
  const close = { ...deadline, closes: '2026-12-19' };
  const shortGoals = [{ ...goals[0], deadline: close }, goals[1]];
  const a = { id: 'doc:school-grades-a', title: 'Школьный табель успеваемости (Academic Transcript)', kind: 'document',
    phase: 'docs', sourceTitle: 'Школьный табель успеваемости (Academic Transcript).', programIds: ['a'] };
  const b = step('b', 'second', 'Официальный табель успеваемости (Official Transcript).');
  assert.equal(schoolTranscriptRequest(a), true);
  assert.equal(schoolTranscriptRequest({ ...a, sourceTitle: 'Документы, подтверждающие школьные оценки.' }), false);
  assert.equal(schoolTranscriptRequest({ ...a, sourceTitle: 'Школьный табель успеваемости (Academic Transcript) с заверенным переводом.' }), false);
  const plan = buildPersonalPlan({ ...options, route: { goals: shortGoals, steps: [a,b] } });
  const requests = plan.week.tasks.filter(({ taskId }) => taskId.includes(':start:'));
  assert.equal(requests.length, 1);
  assert.deepEqual(requests[0].programIds, ['a', 'b']);
  assert.equal(requests[0].plannedBy, '2026-12-19');
  assert.equal(requests[0].routeId, undefined);
  const first = plan.week.tasks.find(({ routeId }) => routeId === a.id);
  assert.ok(first?.dependsOn.includes(requests[0].taskId));
  assert.ok(plan.weeks.flatMap(({ tasks }) => tasks).some(({ routeId }) => routeId === b.id));
  assert.ok(plan.week.minutes <= 120);
});

test('ответ по отправленной заявке называет нужный вуз при наличии другой активной цели', () => {
  const submitted = { ...options.routeState, statuses: { b: { status: 'submitted', since: today } } };
  const plan = buildPersonalPlan({ ...options, routeState: submitted, route: { goals, steps: [] } });
  const response = plan.week.tasks.find(({ checkpointKind }) => checkpointKind === 'response');
  assert.match(response.title, /Вуз Б/u);
  assert.deepEqual(response.programIds, ['b']);
});

test('при занятой срочными делами неделе первая реальная IELTS-сессия позже всё равно диагностика', () => {
  const close = { ...deadline, closes: '2026-12-19' };
  const shortGoals = [{ ...goals[0], deadline: close }, goals[1]];
  const papers = Array.from({ length: 4 }, (_, i) => ({
    id: `doc:urgent-${i}`, kind: 'document', phase: 'docs', title: `Подготовить обязательную справку ${i}`,
    due: close.closes, programIds: ['a'],
  }));
  const exam = { id: 'test:ielts', track: 'ielts', target: { test: 'IELTS', min: 6.5 }, kind:'test',
    phase:'tests', title:'Подготовить IELTS', programIds:['b'] };
  const track = { name:'IELTS', parts:[{ code:'R', name:'Reading' }, { code:'W', name:'Writing' }],
    weekTemplates:[{ id:'r', part:'R' }, { id:'w', part:'W' }] };
  const examPlans = { [exam.id]: { code:'ielts', test:'IELTS', target:6.5, current:null, lastDate:'2027-01-08' } };
  const study = buildStudyPlan({ steps:[exam], tracks:{ ielts:track }, plans:examPlans, state:options.routeState, today });
  const plan = buildPersonalPlan({ ...options, route:{ goals:shortGoals, steps:[...papers,exam] }, study, examPlans });
  assert.ok(papers.every(paper => plan.week.tasks.some(({ routeId }) => routeId === paper.id)));
  assert.ok(!plan.week.tasks.some(({ courseId }) => courseId === 'course:test:ielts'));
  const preparation = plan.weeks.flatMap(({ tasks }) => tasks).filter(({ courseId }) => courseId === 'course:test:ielts');
  assert.equal(preparation[0].kind, 'mock');
  assert.match(preparation[0].url, /^https:\/\/ielts\.org/u);
  assert.match(preparation[0].title, /проб.*IELTS/u);
  assert.ok(plan.weeks.every(({ minutes }) => minutes <= 120));
});

test('явный школьный табель с кодом и без него узнаётся по одному правилу', () => {
  const texts = [
    'Школьный табель успеваемости (Academic Transcript)',
    '  Школьный табель успеваемости  ( Academic Transcript ).  ',
    'Табель успеваемости из школы (School Transcript).',
  ];
  for (const conditionText of texts) {
    for (const documentCode of [undefined, 'transcript']) {
      assert.equal(schoolTranscriptRequest({ phase:'docs', documentCode, conditionText }), true, conditionText);
    }
  }
  for (const conditionText of ['Транскрипт', 'Табель успеваемости', 'Документы об оценках',
    'Школьный табель успеваемости (Academic Transcript) и аттестат',
    'Школьный табель успеваемости (Academic Transcript) с нотариальным заверением',
    'Школьный табель успеваемости (Academic Transcript) — certified translation']) {
    assert.equal(schoolTranscriptRequest({ phase:'docs', documentCode:'transcript', conditionText }), false, conditionText);
  }
});

test('запрос кодированного школьного табеля общий, проверки двух заявок и заверение отдельны', () => {
  const close = { ...deadline, closes:'2026-12-19' };
  const active = [{ ...goals[0], deadline:close }, goals[1]];
  const a = step('a', 'plain-a', ' Школьный  табель успеваемости   (Academic Transcript). ');
  const b = step('b', 'plain-b', 'Официальный табель успеваемости (Official Transcript).');
  const cert = step('a', 'certified-a', 'Заверенный перевод школьного табеля успеваемости.', 'Подготовить заверенный перевод школьного табеля');
  const plan = buildPersonalPlan({ ...options, route:{ goals:active, steps:[a,b,cert] } });
  const all = plan.weeks.flatMap(({ tasks }) => tasks);
  const request = plan.week.tasks.find(({ title }) => title.startsWith('Попроси в школе общую'));
  assert.ok(request);
  assert.equal(request.plannedBy, '2026-12-19');
  assert.deepEqual(request.programIds, ['a','b']);
  assert.equal(request.routeId, undefined);
  const checks = all.filter(({ routeId }) => routeId === a.id || routeId === b.id);
  assert.equal(checks.length, 2);
  assert.ok(checks.every(({ dependsOn, programIds }) => dependsOn.includes(request.taskId) && programIds.length === 1));
  const certified = all.find(({ routeId }) => routeId === cert.id);
  assert.ok(certified);
  assert.match(certified.title, /заверенный перевод/u);
  assert.ok(!certified.dependsOn?.includes(request.taskId));
  assert.ok(plan.weeks.every(({ minutes }) => minutes <= 120));
});
