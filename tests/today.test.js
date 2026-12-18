import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { goalProgress } from '../js/lib/goal-status.js';
import { emptyProfile } from '../js/profile/profile.js';
import { buildCombinedRoute } from '../js/route/route-combined.js';
import { homePlan } from '../js/today/home.js';
import { todayModel } from '../js/today/today-view.js';

const today = '2026-10-27';
const goal = (id, closes, extra = {}) => ({ id, name: `${id} — программа`, deadline: { closes, state: 'open', confidence: 'confirmed', ...extra } });
const task = (taskId, done, extra = {}) => ({ taskId, title: `Дело ${taskId}`, minutes: 45, done, day: null, url: null, ...extra });

test('submitted and answered goals disappear from countdown and application dates', () => {
  const route = { goals: [goal('sent', '2027-01-01'), goal('answered', '2027-01-02'), goal('next', '2027-01-14')] };
  const routeState = { statuses: { sent: { status: 'submitted', since: today }, answered: { status: 'answered', since: today } } };
  const model = todayModel({ route, routeState, today });
  assert.equal(model.nearest.id, 'next');
  assert.deepEqual(model.dates.map(item => item.date), ['2027-01-14']);
  assert.equal(model.applications.length, 3);
  assert.equal(model.applications[0].status, 'submitted');
  assert.match(model.applications[0].line, /Заявка подана/);
  assert.equal(todayModel({ route, today }).nearest.id, 'sent');
  assert.deepEqual(todayModel({ route, today }).applications, []);
});

test('preparing still counts toward deadlines and shows applications even without dates', () => {
  const route = { goals: [goal('a', '2027-01-14')], steps: [{ id: 'doc', programIds: ['a'], title: 'Паспорт', done: false }] };
  const model = todayModel({ route, routeState: { statuses: { a: { status: 'preparing', since: today } } }, today });
  assert.equal(model.nearest.id, 'a');
  assert.match(model.applications[0].line, /не хватает: Паспорт/);
  const sent = todayModel({ route, routeState: { statuses: { a: { status: 'submitted', since: today } } }, today });
  assert.equal(sent.nearest, null);
  assert.deepEqual(sent.dates, []);
});

test('ближайший срок — самый ранний из открытых, закрытые не считаются', () => {
  const model = todayModel({
    route: { goals: [goal('b', '2027-01-23'), goal('a', '2027-01-14'), goal('old', '2026-09-01', { state: 'closed' })] },
    weekly: null, study: null, today,
  });
  assert.equal(model.nearest.id, 'a');
  assert.equal(model.daysToNearest, 79);
});

test('«сейчас» — первое невыполненное дело недели', () => {
  const model = todayModel({
    route: { goals: [] },
    weekly: { week: { key: 'w', start: '2026-10-26', tasks: [task('1', true), task('2', false), task('3', false)] } },
    study: null, today,
  });
  assert.equal(model.next.taskId, '2');
  assert.equal(model.doneCount, 1);
  assert.equal(model.doneMinutes, 45);
});

test('даты: выбранные дни, последний день экзамена и подача, по возрастанию, не больше четырёх', () => {
  const model = todayModel({
    route: { goals: [goal('a', '2027-01-14'), goal('b', '2027-01-23', { confidence: 'expected' })] },
    weekly: { week: { key: 'w', start: '2026-10-26', tasks: [task('1', false, { day: '2026-10-28' }), task('2', true, { day: '2026-10-27' })] } },
    study: { active: [{ plan: { code: 'ielts', test: 'IELTS', current: 5, target: 6.5, lastDate: '2026-12-01' }, track: { name: 'IELTS' } }] },
    today,
  });
  assert.deepEqual(model.dates.map(item => item.date), ['2026-10-28', '2026-12-01', '2027-01-14', '2027-01-23']);
  assert.equal(model.dates[3].note, 'Ожидаемый срок');
  assert.equal(model.dates[1].note, 'Расчёт Nerio от срока подачи');
});

test('без маршрута и недели модель пустая, а не падает', () => {
  const model = todayModel({ route: null, weekly: null, study: null, today });
  assert.equal(model.nearest, null);
  assert.equal(model.next, null);
  assert.deepEqual(model.dates, []);
});

test('empty week still shows the three nearest goal steps by due date', () => {
  const steps = [
    { id: 'apply', kind: 'apply', title: 'Подать', due: '2027-01-01', done: false },
    { id: 'money', kind: 'action', title: 'Деньги', due: '2026-12-20', done: false },
    { id: 'ask', kind: 'action', title: 'Уточнить у вуза', due: '2026-12-01', done: false },
    { id: 'done', kind: 'action', title: 'Сделано', due: '2026-11-01', done: true },
    { id: 'nodate', kind: 'action', title: 'Без даты', done: false },
    { id: 'docs', kind: 'document', title: 'Аттестат', due: '2026-12-20', done: false },
  ];
  const model = todayModel({ route: { goals: [goal('a', '2027-01-01')], steps }, today });
  assert.deepEqual(model.upcoming.map(step => step.id), ['ask', 'money', 'docs']);
  assert.equal(model.openSteps, 4);
  assert.deepEqual(todayModel({ route: null, today }).upcoming, []);
});

test('«осталось дел» считает действия, а не справку, даже если её уже отметили', () => {
  const context = {
    program: { id: 'a', deadline: { closes: '2027-01-14', confidence: 'confirmed' },
      eligibility: { language: { anyOf: [{ test: 'IELTS', min: 6.5 }] } } },
    prepared: { tests: ['sat'] },
    conditions: [
      { kind: 'workaround', ru: 'Вуз допускает эквивалентный диплом.' },
      { kind: 'documents', ru: 'Копия паспорта' },
      { kind: 'documents', ru: 'Дополнительные сертификаты по желанию.' },
      { kind: 'documents', ru: 'Итоговый табель только для зачисленных.' },
      { kind: 'money', ru: 'Обучение покрывает стипендия.' },
      { kind: 'money', ru: 'Плата за подачу — 25 долларов.', fee: { amount: 25, currency: 'USD' } },
    ],
  };
  const modelOf = (state) => {
    const route = buildCombinedRoute({ contexts: [context], profile: emptyProfile(), today, state, tracks: { sat: { name: 'SAT' } } });
    return { route, model: todayModel({ route, today }) };
  };
  const { route, model } = modelOf();
  const reference = route.steps.find(step => step.title.startsWith('Разобраться с деньгами'));
  const passport = route.steps.find(step => step.title === 'Копия паспорта');
  assert.ok(reference && passport && route.steps.some(step => step.referenceOnly && step.track === 'sat'));
  assert.equal(model.goals[0].left, 4); // IELTS, паспорт, взнос, подача.
  assert.equal(model.openSteps, 3); // Без подачи; ей выделен отдельный срок.
  const next = modelOf({ done: { [reference.id]: today, [passport.id]: today } });
  const progress = goalProgress(next.route, 'a');
  assert.deepEqual([progress.done, progress.total], [1, 4]);
  assert.equal(next.model.goals[0].left, 3);
});

test('закрытая или неназванная подача не становится делом; справка не мешает закончить подготовку', () => {
  const contexts = ['2027-01-14', '2026-09-01', null].map((closes, i) => ({
    program: { id: `p${i}`, deadline: { closes, confidence: 'confirmed' } },
    conditions: [
      { kind: 'documents', ru: 'Итоговый табель только для зачисленных.' },
      { kind: 'money', ru: 'Взноса за подачу нет.', fee: { amount: 0, currency: 'USD' } },
    ],
  }));
  const route = buildCombinedRoute({ contexts, profile: emptyProfile(), today });
  const model = todayModel({ route, today });
  assert.deepEqual(model.goals.map(goal => [goal.id, goal.left]), [['p0', 1], ['p1', 0], ['p2', 0]]);
  assert.equal(homePlan(model, { route, today }).finish?.id, 'p0');
});

test('«осталось дел» учитывает оговорку даже за коротким заголовком, но сохраняет обязательную часть', () => {
  const cases = [
    ['colgate-university', 'Собеседование через InitialView или Vericant', false],
    ['duke-kunshan', 'Результаты SAT или ACT — необязательно', false],
    ['duke-kunshan', 'Дополнительная рекомендация', false],
    ['duke-kunshan', 'Видео-дополнение', false],
    ['hufs', 'Справка о корейском языке', false],
    ['hufs', 'Справка об английском языке', false],
    ['anu', 'Официальное удостоверение личности', false],
    ['utoronto-pearson', 'После подачи заявки загрузи полные транскрипты', false],
    ['bryn-mawr-college', 'Форма Declaration of Finances', false],
    ['uc-berkeley', 'Результаты внешних экзаменов и квалификаций', false],
    ['uc-berkeley', 'Рекомендательные письма: отдельным абитуриентам', false],
    ['toronto', 'Другие документы по запросу', false],
    ['vilnius', 'Прочие документы (по запросу)', false],
    ['lmu', 'При подаче в International Office экспертные заключения', false],
    ['duke-kunshan', 'Эссе: одно общее эссе Common App и два эссе', true],
    ['ewha', 'Отчёты или сертификаты о сдаче языкового теста', true],
    ['nyu-shanghai', 'Одна рекомендация от учителя', true],
    ['kyoto-iup', 'Решить, прикладывать ли подтверждения достижений', true],
    ['tufts-university', 'Если просишь помощь по нужде — один из двух документов', true],
    ['konkuk', 'Портфолио — только для поступающих', true],
    ['yonsei', 'Аттестат о среднем образовании или справка об ожидаемом выпуске', true],
    ['davidson-college', 'Financial Verification Form обязаны подать', true],
  ];
  const contexts = [...new Set(cases.map(([id]) => id))].map((id) => {
    const program = JSON.parse(readFileSync(new URL(`../data/programs/${id}.json`, import.meta.url), 'utf8'));
    return { program, conditions: program.textConditions };
  });
  const route = buildCombinedRoute({ contexts, profile: emptyProfile(), today });
  const results = cases.map(([goal, title]) => {
    const step = route.steps.find((step) => step.programIds.includes(goal) && step.sourceTitle?.startsWith(title));
    assert.ok(step, title); // Условие осталось доступно в маршруте.
    return [goal, title, goalProgress(route, goal).missing.some((item) => item.id === step.id)];
  });
  assert.deepEqual(results, cases);
});
