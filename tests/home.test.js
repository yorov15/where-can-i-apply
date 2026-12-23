import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { homeStage, homePlan, homeChoose } from '../js/today/home.js';
import { todayModel } from '../js/today/today-view.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const { programs } = JSON.parse(read('data/index.json'));
const today = '2026-12-01';
const goal = (id, closes, extra = {}) => ({ id, name: `${id} — программа`, deadline: { closes, state: 'due', confidence: 'confirmed', ...extra } });
const step = (id, goalId, extra = {}) => ({ id, kind: 'action', title: `Дело ${id}`, done: false, programIds: [goalId], members: [{ programId: goalId, name: `${goalId} — программа` }], ...extra });
const plan = (route, rest = {}) => homePlan(todayModel({ route, today, ...rest }), { route, routeState: rest.routeState, today });
const sentA = { routeState: { statuses: { a: { status: 'submitted', since: today } } } };

test('стадия Главной: ждём аккаунт, грузим, ошибка, начало, выбор, план', () => {
  const none = { waiting: false, loading: false, failed: false, hasAnswers: false, hasGoals: false, hasTasks: false };
  assert.equal(homeStage(none), 'start');
  assert.equal(homeStage({ ...none, loading: true }), 'start');
  assert.equal(homeStage({ ...none, waiting: true }), 'wait');
  assert.equal(homeStage({ ...none, hasAnswers: true }), 'choose');
  assert.equal(homeStage({ ...none, hasAnswers: true, loading: true }), 'loading');
  assert.equal(homeStage({ ...none, hasGoals: true }), 'plan');
  assert.equal(homeStage({ ...none, hasTasks: true }), 'plan');
  assert.equal(homeStage({ ...none, hasGoals: true, loading: true }), 'loading');
  assert.equal(homeStage({ ...none, hasGoals: true, failed: true }), 'failed');
  // Свои цели уже здесь: ждать аккаунт незачем.
  assert.equal(homeStage({ ...none, hasGoals: true, waiting: true }), 'plan');
});

test('заголовок — дни до ближайшего срока, ожидаемая дата названа ожидаемой', () => {
  const head = plan({ goals: [goal('b', '2027-01-15'), goal('a', '2027-01-01')], steps: [step('s', 'a')] });
  assert.equal(head.title, 'До ближайшего срока 31 день');
  assert.equal(head.line, 'a · подать до 1 января 2027');
  assert.match(plan({ goals: [goal('a', '2027-01-01', { confidence: 'expected' })], steps: [] }).line, /ожидаемо, дата ещё не подтверждена/);
  assert.equal(plan({ goals: [goal('a', today)], steps: [] }).title, 'Ближайший срок сегодня');
});

test('срока нет, срок прошёл, всё отправлено — сказано прямо, без выдуманных дней', () => {
  const unknown = plan({ goals: [goal('a', null, { state: 'unknown' })], steps: [step('s', 'a')] });
  assert.equal(unknown.title, 'Мой план');
  assert.equal(unknown.line, 'Срок программы пока не известен. Проверь на её сайте.');
  const past = plan({ goals: [goal('a', '2026-11-01', { state: 'closed' })], steps: [step('s', 'a')] });
  assert.deepEqual(past.past, [{ id: 'a', name: 'a', closes: '2026-11-01' }]);
  const sent = plan({ goals: [goal('a', '2027-01-01')], steps: [step('s', 'a')] }, sentA);
  assert.equal(sent.title, 'Заявки отправлены');
  assert.deepEqual(sent.past, []);
});

test('«Дальше» не повторяет карточку и не берёт дела отправленной цели', () => {
  const route = { goals: [goal('a', '2027-01-01'), goal('b', '2027-01-15')],
    steps: [step('1', 'a', { due: '2026-12-05' }), step('2', 'a', { due: '2026-12-06' }), step('3', 'b', { due: '2026-12-07' }), step('4', 'b', { due: '2026-12-08' })] };
  const view = plan(route);
  assert.equal(view.now.id, '1');
  assert.deepEqual(view.next.map(item => item.id), ['2', '3', '4']);
  const sent = plan(route, sentA);
  assert.equal(sent.now.id, '3');
  assert.deepEqual(sent.next.map(item => item.id), ['4']);
});

test('все дела сделаны — остаётся подать до срока', () => {
  const view = plan({ goals: [goal('a', '2027-01-01')], steps: [step('1', 'a', { done: true }), step('p', 'a', { kind: 'apply' })] });
  assert.equal(view.now, null);
  assert.deepEqual(view.finish, { id: 'a', name: 'a', text: 'Все дела отмечены. Осталось подать заявку до 1 января 2027.' });
});

test('выбор программы: только открытые, сроки по порядку', () => {
  const profile = { citizenship: 'TJ', schoolCountry: 'TJ', schoolYears: 11, graduationYear: 2027, birthDate: '2009-03-01',
    gpa: { value: 4.7, scale: 'TJ_5' }, languageTests: [{ test: 'IELTS', score: 6.5 }], exams: [{ test: 'SAT', score: 1400 }], priorityCountries: [], priorityMajors: [] };
  const view = homeChoose(profile, programs, today);
  assert.ok(view.yes > 0 && view.likely > 0);
  assert.ok(view.rows.length <= 3 && view.rows.every(row => row.closes >= today));
  assert.deepEqual(view.rows.map(row => row.closes), view.rows.map(row => row.closes).sort());
  assert.equal(homeChoose(profile, programs, '2035-01-01').rows.length, 0);
});

test('заготовка Главной рисуется до модулей: ключи и адреса те же', () => {
  const early = read('index.html').match(/<script id="early-data">([\s\S]*?)<\/script>/)[1];
  const paint = read('js/home-early.js');
  const html = read('index.html');
  for (const text of ['data/index.json', 'data/route.json', 'data/conditions/', '/api/account?do=status']) assert.ok(early.includes(text), text);
  assert.ok(paint.includes('nerio-home') && paint.includes('eligibility-route'));
  assert.ok(html.indexOf('src="js/home-early.js"') > html.indexOf('id="today-body"'));
  // Скрипты, которых ждёт разбор страницы, идут раньше сотни модулей: иначе первый экран ждёт их все.
  const modules = html.indexOf('rel="modulepreload"');
  for (const part of ['id="early-data"', 'src="js/theme.js"', 'rel="preload" href="js/home-early.js"']) assert.ok(html.indexOf(part) > 0 && html.indexOf(part) < modules, part);
  assert.doesNotMatch(paint, /innerHTML/);
  assert.match(paint, /account\.user !== null/);
  assert.match(paint, /shot\.state === state\(\)/);
});

test('первый экран: ссылки лендинга работают до загрузки кода, а у своих экран ждёт', () => {
  const run = (known) => {
    const main = { inert: true }, note = { hidden: false }, body = { dataset: {} };
    let later = () => {};
    const document = { body, getElementById: (id) => ({ main, 'app-boot': note })[id] ?? null, documentElement: { hasAttribute: (name) => known && name === 'data-known' } };
    vm.runInNewContext(read('js/home-early.js'), { document, setTimeout: (task) => { later = task; } });
    const first = note.hidden;
    later();
    return { inert: main.inert, first, slow: note.hidden };
  };
  // Ссылка меняет адрес сразу, приложение откроет этот экран, как только загрузится.
  // Совет проверить интернет появляется, только если код так и не доехал.
  assert.deepEqual(run(false), { inert: false, first: true, slow: false });
  assert.deepEqual(run(true), { inert: true, first: false, slow: false });
});

test('переход из работы открывает её реальное дело и не меняет порядок общего плана',()=>{
  const tasks=[{taskId:'apply',done:false},{taskId:'work',experienceId:'own-work',done:false}];
  const props={route:null,routeState:{goals:[]},weekly:{week:{tasks}},today:'2026-10-30'};
  assert.equal(todayModel(props).next.taskId,'apply');
  assert.equal(todayModel({...props,todayFocus:'own-work'}).next.taskId,'work');
  assert.equal(todayModel({...props,todayFocus:'not-in-week'}).next,null);
  assert.deepEqual(tasks.map(task=>task.taskId),['apply','work']);
});
