import test from 'node:test';
import assert from 'node:assert/strict';
import { WEEK_EXPLANATION_ON, WEEK_EXPLANATION_PROVIDER } from '../js/lib/config.js';
import { WEEK_EXPLANATION_SYSTEM, askWeekExplanation, readWeekExplanation, weekExplanationInput } from '../js/nero/week-explanation.js';

const first = { taskId: 'plan:2027-W17:choice:test:sat', title: 'Выбери вступительный экзамен AUCA, SAT или ACT',
  checkpointKind: 'exam-choice', examBeforeApplyFor: ['auca'], minutes: 15, priorityDate: '2027-05-01', priorityKind: 'exam-estimate' };
const secret = { taskId: 'plan:2027-W17:offer:auca:private-condition-01', title: 'Не отправлять ответ вуза', dueOn: '2027-04-30', minutes: 15 };
const app = { taskId: 'week:2027-W17:apply:auca', title: 'Проверь заявку', minutes: 20, checkpointKind: 'apply', dependsOn: [first.taskId] };
const plan = { week: { start: '2027-04-26', end: '2027-05-02', budget: 120, tasks: [first, secret, app] },
  profile: { name: 'Личное имя' }, goals: [{ hint: 'Секретное примечание' }] };
const choice = '{ "reason":"exam-before-application", "detail":"exam-estimate" }';

test('поля до модели не содержат заголовков, ID, личных дедлайнов и минут оффера', () => {
  const data = weekExplanationInput(plan);
  assert.deepEqual(data, { action: 'exam-choice', reasons: ['exam-before-application', 'opens-next', 'early-bound', 'first-step'],
    details: { 'exam-estimate': '2027-05-01', 'session-time': 15, 'week-time': 35 } });
  assert.doesNotMatch(JSON.stringify(data), /auca|private|2027-04-30|Личное|Секретное/);
  assert.deepEqual(weekExplanationInput({ week: { tasks: [{ ...secret, dueOn: null }, first] } }),
    { action: null, reasons: ['none'], details: {} });
});

test('выбор модели рендерит только проверенные атомы; выдуманная дата или оговорка не проходят', () => {
  const answer = readWeekExplanation(plan, choice);
  assert.deepEqual(answer, { accepted: true,
    text: 'Сначала выбери экзамен: принимаемый результат входит в комплект заявки. Ориентир для сдачи экзамена: 1 мая 2027.' });
  const rejected = [
    '{"reason":"exam-before-application","detail":"2028-04-30"}',
    '{"reason":"за это дают стипендию","detail":null}',
    '{"reason":"exam-before-application","detail":"confirmed-deadline"}',
    '{"detail":"booking","reason":"exam-before-application"}',
    '{"reason":"new invented reason","reason":"exam-before-application","detail":"exam-estimate"}',
    '{"reason":"first-step","detail":null,"text":"Сдай IELTS ещё раз"}',
    '`' + choice + '`',
  ];
  for (const attempt of rejected) assert.deepEqual(readWeekExplanation(plan, attempt), { ...answer, accepted: false });
  assert.doesNotMatch(answer.text, /подтверждено|дедлайн подачи|IELTS|2028|Личное/iu);
});

test('по умолчанию выключено, при включении адаптер получает только промпт и белый список; при отказе локальный текст', async () => {
  assert.equal(WEEK_EXPLANATION_ON, false);
  assert.equal(WEEK_EXPLANATION_PROVIDER, null);
  const before = structuredClone(plan);
  let requests = 0;
  const generate = async ({ system, input, signal }) => {
    requests++;
    assert.equal(system, WEEK_EXPLANATION_SYSTEM);
    assert.deepEqual(input, weekExplanationInput(plan));
    assert.equal(signal.aborted, false);
    return choice;
  };
  const fallback = await askWeekExplanation(plan, { generate });
  assert.equal(fallback.accepted, false);
  assert.equal(requests, 0);
  const resolved = await askWeekExplanation(plan, { enabled: true, generate });
  assert.equal(resolved.accepted, true);
  assert.equal(requests, 1);
  const blocked = await askWeekExplanation({ week: { tasks: [secret, first] } }, { enabled: true, generate });
  assert.deepEqual(blocked, { accepted: false, text: '' });
  assert.equal(requests, 1);
  assert.deepEqual(await askWeekExplanation(plan, { enabled: true, generate: () => { throw Error('network'); } }), fallback);
  assert.deepEqual(plan, before);
});
