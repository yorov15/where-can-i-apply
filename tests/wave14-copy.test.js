import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { explainWeekTask } from '../js/today/week-why.js';
import { checkpointDateText } from '../js/today/today-view.js';
import { planStepTitle } from '../js/lib/format.js';
import { essayCourseStages } from '../js/application/essay-plan.js';
import { recommendationCourse } from '../js/application/recommenders-plan.js';
import { buildPersonalPlan } from '../js/route/personal-plan.js';
import { loadRouteState, setStudyHours } from '../js/route/route-state.js';

test('недельное объяснение показывает требование, не повторяя отметку и не выдумывая условие', () => {
  const id = 'fixture-college', step = { id: 'fixture-doc', kind: 'document', taskProgramIds: [id],
    conditionText: 'Выписка оценок нужна, если вуз запросит её в кабинете.' };
  const task = { taskId: 'task', routeId: step.id, programIds: [id], kind: 'documents', done: false };
  const week = { tasks: [task] };
  const props = { route: { steps: [step], goals: [{ id, deadline: {} }] }, weekly: { week },
    details: { programs: { [id]: { source: { url: 'https://example.edu/apply', approvedBy: 'assistant', lastVerified: '2026-12-19' } } } } };
  const why = explainWeekTask(task, props);
  assert.equal(why.text, 'В списке программы: Выписка оценок нужна, если вуз запросит её в кабинете.');
  assert.equal(why.source.href, 'https://example.edu/apply');
  assert.deepEqual(why.basis, { stepId: step.id, goalId: id });
  assert.equal(explainWeekTask(task, { ...props, details: {} }).source.href, '#program/fixture-college');
});

test('рабочий глагол меняется, исходное условие и необязательный запасной канал остаются', () => {
  const step = (title) => ({ id: 'unchanged', kind: 'document', title, sourceTitle: title });
  const fallback = step('Запросить список документов на странице приёма');
  assert.equal(planStepTitle(fallback), 'Открой страницу приёма и выпиши нужные документы');
  assert.equal(fallback.sourceTitle, 'Запросить список документов на странице приёма');
  assert.equal(planStepTitle(step('Заявка через Common Application.')), 'Открой форму заявки в Common App');
  assert.notEqual(planStepTitle(step('Заявка через Common Application или сайт вуза.')), 'Открой форму заявки в Common App');
  assert.equal(planStepTitle(step('Подготовить диплом и транскрипт')), 'Подготовь диплом и выписку оценок');
  const stages = essayCourseStages(null, '2026-12-19');
  assert.match(stages[0].hint, /не угадывай тему и объём/u);
  assert.equal(stages.find(x => x.id === 'revise').title, 'Проверь, ответил ли ты на вопрос вуза');
});

test('кто пишет рекомендацию, следует из цитаты: не заменяем организации учителем', () => {
  const condition = (ru, evidence) => [{ kind: 'documents', ru, recommendationEvidence: evidence }];
  const specific = recommendationCourse(condition('Обязательно рекомендация от учителя.', 'A recommendation letter from a teacher is required.'), {}, 'a');
  assert.equal(specific.modules[0].title, 'Попроси учителя написать рекомендацию');
  const co = recommendationCourse(condition('Обязательно рекомендация от учителя или организации.', 'A recommendation letter from a teacher or organization is required.'), {}, 'b');
  assert.equal(co.modules[0].title, 'Попроси письмо заранее');
  assert.match(co.modules[0].hint, /организации/u);
  assert.equal(co.modules[1].title, 'Передай автору письма памятку');
});

test('первое дело по Hult не говорит отправить заявку и называет срок материалов, а не общего поступления', () => {
  const hult = JSON.parse(readFileSync(new URL('../data/programs/hult-boston-scholar-grant.json', import.meta.url)));
  const deadline = { ...hult.deadline, state: 'open' };
  const goal = { id: hult.id, name: hult.name.ru, deadline };
  const conditions = JSON.parse(readFileSync(new URL('../data/conditions/hult-boston-scholar-grant.json', import.meta.url))).textConditions;
  const pages = JSON.parse(readFileSync(new URL('../data/details.json', import.meta.url))).programs;
  const plan = buildPersonalPlan({ today: '2027-02-01', routeState: setStudyHours(loadRouteState(), 10),
    programs: [hult], conditions: { [hult.id]: conditions }, pages, route: { goals: [goal], steps: [{ id: `apply:${hult.id}`, kind: 'apply', links: [{ url: hult.applyUrl }] }] } });
  const task = plan.week.tasks.find(item => item.checkpointKind === 'apply');
  assert.match(task?.title, /комплект гранта/u);
  assert.equal(task?.filingMode, 'grant-supplements');
  assert.equal(task?.routeId, undefined);
  assert.match(task?.hint, /эссе, рекомендац.*CSS Profile/u);
  assert.match(checkpointDateText({ ...goal, checkpoint: { date: deadline.closes } }, task, '2027-02-01'), /^Срок материалов на грант:/u);
});

test('короткий заголовок документов не меняет точный формат, лимит и оригинал условия', () => {
  const format = {kind:'document', title:'Загружают в PDF или JPG (до 1,5 МБ на файл): портретное фото, удостоверение личности или страницу паспорта с данными.'};
  const report = {kind:'document', title:'Запросить школьный табель с печатью или подписью'};
  assert.equal(planStepTitle(format), 'Проверь формат и размер файлов');
  assert.match(format.title, /PDF или JPG.+1,5 МБ/u);
  assert.equal(planStepTitle(report), 'Попроси в школе табель с печатью или подписью');
});
