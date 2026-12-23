import test from 'node:test';
import assert from 'node:assert/strict';
import { documentTitle } from '../js/route/week-task-copy.js';
import { buildPersonalPlan } from '../js/route/personal-plan.js';
import { loadRouteState } from '../js/route/route-state.js';

const doc = (id, programId, title, conditionText) => ({ id, programIds: [programId], title, conditionText, kind: 'document', phase: 'docs' });
const today = '2027-01-04';
const goal = (id, closes, clock) => ({ id, name: id, deadline: { closes, clock, state: 'open', confidence: 'confirmed' } });

test('разные письма Cornell названы по роли, проверка письма не повторяет запрос', () => {
  const counselor = doc('counselor', 'cornell', 'Нужна рекомендация консультанта', 'Нужна рекомендация консультанта: письмо от школьного или приёмного консультанта, директора или завуча.');
  const teachers = doc('teachers', 'cornell', 'Нужны две рекомендации учителей', 'Нужны две рекомендации учителей об успехах и вкладе в классе.');
  assert.match(documentTitle(counselor, 'recommendation', 'start'), /^Попроси письмо.*консультант/);
  assert.match(documentTitle(counselor, 'recommendation', 'check'), /^Проверь, дошло.*письмо.*консультант/);
  assert.match(documentTitle(teachers, 'recommendation', 'start'), /^Попроси письма у двух учителей/);
});

test('для двух поручителей UBC одно дело с согласием и контактами, без запроса писем', () => {
  const program = goal('ubc', '2027-02-18');
  const step = doc('ubc-referees', 'ubc', 'Две рекомендации', 'Две рекомендации: нужно указать двух поручителей, которые хорошо тебя знают и могут подтвердить твои ответы.');
  const plan = buildPersonalPlan({ today, routeState: loadRouteState(), route: { goals: [program], steps: [step] } });
  const contacts = plan.weeks.flatMap(week => week.tasks).filter(task => task.checkpointKind === 'recommendation');
  assert.equal(contacts.length, 1);
  assert.match(contacts[0].title, /Согласуй два контакта/);
  assert.match(contacts[0].hint, /разрешени.*из школы/);
  assert.doesNotMatch(contacts[0].title, /письм/);
});

test('перегрузка: одно предупреждение на цель, названы первое дело и фактический срок', () => {
  const ids = ['a', 'b'];
  const route = { goals: ids.map(id => goal(id, '2027-01-05', '08:00')),
    steps: ids.flatMap(id => ['паспорт', 'аттестат', 'школьная справка'].map((name, i) => doc(id + i, id, name, name))) };
  const plan = buildPersonalPlan({ today, routeState: { ...loadRouteState(), hoursPerWeek: 20/60 }, route });
  const warnings = plan.warnings.filter(({ code }) => code === 'preparation-capacity');
  assert.deepEqual(warnings.map(({ goalId }) => goalId), ids);
  assert.ok(warnings.every(({ text }) => /паспорт.*5 января 2027 в 08:00/u.test(text)));
});
