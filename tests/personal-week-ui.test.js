import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planStepTitle } from '../js/lib/format.js';
import { saveDecision } from '../js/application/application.js';
import { planCopyHints, planCopyInput } from '../js/nero/personal-copy.js';
import { emptyProfile } from '../js/profile/profile.js';
import { buildCombinedRoute } from '../js/route/route-combined.js';
import { exportState, importState, loadRouteState, setGoals, setPlanBudget, toggleStudyTask } from '../js/route/route-state.js';
import { prepareCurrentWeek, setTaskDay, studyCalendarEvents } from '../js/today/weekly.js';
import { checkpointDateText, privateDueText, weekTaskTitle } from '../js/today/today-view.js';

const data = (id) => JSON.parse(readFileSync(new URL(`../data/programs/${id}.json`, import.meta.url), 'utf8'));

test('вариант Б отрабатывает на десяти реальных строках и не меняет исходное условие или id', () => {
  for (const [id, prefix, expected] of [
    ['toronto', 'Нужны полные транскрипты', 'Собери выписки за всю среднюю и послешкольную учёбу'],
    ['toronto', 'Форму самооценки', 'Внеси оценки в личном кабинете, если вуз запросит форму'],
    ['toronto', 'Подтверждение владения английским языком:', 'Подготовь результат принятого теста или основание для освобождения'],
    ['yale-college', 'Заявка через Common Application', 'Выбери одну из трёх систем подачи'],
    ['yale-college', 'Рекомендации от двух учителей', 'Попроси рекомендации у двух учителей и школьного консультанта'],
    ['yale-college', 'Анкета CSS Profile', 'Заполни CSS Profile, если подаёшь на финансовую помощь'],
    ['harvard-college', 'Личное эссе по темам', 'Напиши личное эссе по темам Common Application'],
    ['harvard-college', 'School Report (включая', 'Попроси школьный отчёт (School Report) с письмом консультанта. Выписку оценок запроси отдельно.'],
    ['university-of-debrecen', 'Краткое резюме', 'Укажи в резюме образование, опыт, языки и навыки'],
    ['korea-university', 'Копия онлайн-заявки:', 'Распечатай заявку из системы подачи и приложи копию'],
  ]) {
    const ru = data(id).textConditions.find((item) => item.kind === 'documents' && item.ru.startsWith(prefix)).ru;
    const step = { id: `doc:${id}:stable`, kind: 'document', title: ru, sourceTitle: ru };
    const before = structuredClone(step);
    assert.equal(planStepTitle(step), expected);
    assert.deepEqual(step, before);
  }
});

test('личное дело недели принимает день и галочку в прежнем сохранении', () => {
  const today = '2026-12-14', program = data('russia-quota');
  const state = setPlanBudget(loadRouteState(), 0);
  const profile = { ...emptyProfile(), citizenship: 'TJ', schoolCountry: 'TJ', schoolYears: 11, graduationYear: 2027 };
  const route = buildCombinedRoute({ contexts: [{ program, conditions: program.textConditions }], profile, today, state });
  const options = { programs: [program], profile, conditions: { [program.id]: program.textConditions } };
  const initial = prepareCurrentWeek(state, route, null, today, options);
  const item = initial.week.tasks.find((task) => task.kind === 'verify');
  assert.ok(item?.taskId.startsWith('plan:'));
  assert.equal(initial.personalPlan.goals.length, 1);
  const moved = setTaskDay(initial.state, initial.week.key, item.taskId, '2026-12-17', today);
  const marked = toggleStudyTask(moved, initial.week.key, item.taskId, today);
  const restored = importState(exportState(marked));
  const next = prepareCurrentWeek(restored, route, null, today, options);
  const kept = next.week.tasks.find((task) => task.taskId === item.taskId);
  assert.equal(kept.day, '2026-12-17');
  assert.equal(kept.done, true);
  assert.equal(restored.planBudgetUsd, 0);
});

test('экран не выдаёт условную подачу и проверку взноса за подтверждённое действие', () => {
  const props = { route: { steps:[{ id: 'a', kind: 'apply', title: 'Подать заявку' }, { id: 'b', kind: 'fee', title: 'Оплатить взнос' }] } };
  assert.equal(weekTaskTitle({ routeId: 'a', checkpointKind: 'apply', title: 'Сверь, получится ли подать заявку' }, props), 'Сверь, получится ли подать заявку');
  assert.equal(weekTaskTitle({ routeId: 'b', checkpointKind: 'fees', title: 'Сверь плату за подачу' }, props), 'Сверь плату за подачу');
});

test('снятая в маршруте галочка не остаётся в личной неделе', () => {
  const today = '2026-12-14', key = '2026-W51', program = data('russia-quota');
  const profile = { ...emptyProfile(), citizenship: 'TJ', schoolCountry: 'TJ', schoolYears: 11, graduationYear: 2027 };
  const state = loadRouteState();
  state.weekPlan[key] = [{ taskId: `week:${key}:doc:test`, routeId: 'doc:test', title: 'Попроси табель', done: true, minutes: 20, completedAt: today }];
  const step = { id: 'doc:test', kind: 'document', title: 'Запросить табель', phase: 'docs', programIds: [program.id], done: false };
  const goal = { id: program.id, name: 'Квота', deadline: { closes: '2027-01-10', confidence: 'confirmed', state: 'open' } };
  const week = prepareCurrentWeek(state, { goals: [goal], steps: [step], week:[step] }, null, today, { programs: [program], profile });
  const finished = week.state.weekPlan[key].find((task) => task.taskId === `week:${key}:doc:test`);
  assert.notEqual(finished?.done, true);
  assert.equal(finished?.completedAt, undefined);
});

test('дата из ответа остаётся точной и просроченной, даже если дело назначено на сегодня', () => {
  const today = '2026-12-14', program = data('russia-quota');
  const profile = { ...emptyProfile(), citizenship: 'TJ', schoolCountry: 'TJ', schoolYears: 11, graduationYear: 2027 };
  const state = saveDecision(setGoals(loadRouteState(), [program.id]), {
    goalId: program.id, kind: 'conditional', receivedOn: '2026-12-10', responseBy: '2026-12-18',
    funding: 'unknown', choice: 'undecided', note: 'Личная часть ответа',
    conditions: [{ id: 'private-cond-1', text: 'Личная формулировка условия', dueOn: '2026-12-13', done: false }],
  }, today);
  const route = buildCombinedRoute({ contexts: [{ program, conditions: program.textConditions }], profile, today, state });
  const initial = prepareCurrentWeek(state, route, null, today, { programs: [program], profile });
  const plan = initial.personalPlan;
  const [task, reply] = plan.week.tasks;
  const exact = 'Срок из ответа: 13 декабря 2026 · прошёл';
  assert.equal(task.dueOn, '2026-12-13');
  assert.equal(task.plannedBy, today);
  assert.equal(plan.goals[0].checkpoint.privateDue, true);
  assert.equal(checkpointDateText(plan.goals[0], { ...task, day: today }, today), exact);
  assert.equal(privateDueText(task.dueOn, today), exact);
  assert.equal(privateDueText(task.dueOn, today, true), 'Срок из ответа: 13 декабря 2026');
  assert.equal(privateDueText(reply.dueOn, today), 'Срок из ответа: 18 декабря 2026');
  assert.equal(privateDueText(null, today), null);
  assert.deepEqual(planCopyInput(plan).tasks, []);
  assert.equal(planCopyHints(plan, '{"hints":[{"task":"t1","variant":"brief"}]}').accepted, false);
  assert.doesNotMatch(JSON.stringify(plan), /Личная формулировка|Личная часть ответа/);
  const restored = importState(exportState(setTaskDay(initial.state, plan.week.key, task.taskId, today, today)));
  assert.equal(restored.applications.decisions[0].conditions[0].dueOn, '2026-12-13');
  const [event] = studyCalendarEvents(restored, today);
  assert.equal(event.date, today);
  assert.doesNotMatch(JSON.stringify(event), /Личная формулировка|Личная часть ответа|2026-12-13/);
});

test('частный срок имеет приоритет перед совпавшей датой подачи; обычные подписи не меняются', () => {
  const today = '2026-12-14';
  const goal = { deadline: { closes: today, confidence: 'confirmed' }, checkpoint: { date: today, estimated: false } };
  assert.equal(checkpointDateText(goal, null, today), 'Срок подачи: 14 декабря 2026');
  assert.equal(checkpointDateText({ ...goal, checkpoint: { ...goal.checkpoint, privateDue: true } }, null, today), 'Срок из ответа: 14 декабря 2026');
  const estimated = { ...goal, checkpoint: { date: today, estimated: true } };
  assert.equal(checkpointDateText(estimated, { day: today }, today), 'Выбранный день: 14 декабря 2026');
  assert.equal(checkpointDateText(estimated, null, today), 'Ориентир: 14 декабря 2026');
});
