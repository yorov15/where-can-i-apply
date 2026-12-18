import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PERSONAL_COPY_SYSTEM, planCopyInput, planCopyHints } from '../js/nero/personal-copy.js';

const fixture = JSON.parse(readFileSync(new URL('./fixtures/paired-learner-eval.json', import.meta.url), 'utf8'));
const shape = (profile) => ({ week: { budget: profile.hours * 60, tasks: [
  { taskId: 'private-id', courseId: 'course:1', minutes: 30, title: 'Не отправлять текст ученика', url: 'https://example.invalid', done: false },
  { taskId: 'private-score', kind: 'documents', minutes: 15, day: '2026-12-18', done: false },
  { taskId: 'private-done', kind: 'essay', minutes: 15, done: true },
  { taskId: 'private-offer', kind: 'followup', checkpointKind: 'offer', privateAction: true, title: 'Личный ответ', done: false },
] }, courses: [{ id: 'course:1', kind: 'exam' }], profile, facts: [{ value: 6.5, url: 'https://example.invalid' }] });

test('редакторский контракт проверен на 30 анкетах: только варианты, без новых чисел и ссылок', () => {
  const profiles = fixture.pairs.flatMap(({ base, change }) => [base, { ...base, ...change }]);
  assert.equal(profiles.length, 30);
  assert.match(PERSONAL_COPY_SYSTEM, /не возвращай фразы, факты, даты, ссылки/i);
  for (const [index, profile] of profiles.entries()) {
    const plan = shape(profile), options = { offline: index % 2 === 1 };
    const input = planCopyInput(plan, options);
    assert.deepEqual(Object.keys(input), ['connection', 'tasks']);
    assert.equal(input.tasks.length, 2);
    const text = JSON.stringify(input);
    assert.doesNotMatch(text, /private|url|2026|profile|6\.5|title|minutes|score/);
    const valid = { hints: input.tasks.map(({ task, variants }) => ({ task, variant: variants[0] })) };
    const accepted = planCopyHints(plan, JSON.stringify(valid), options);
    assert.equal(accepted.accepted, true);
    assert.deepEqual([...accepted.hints.keys()], ['private-id', 'private-score']);
    assert.doesNotMatch([...accepted.hints.values()].join(' '), /[0-9]|https?:|вуз гарантирует/i);
    const bad = [
      { ...valid, deadline: '2027-04-30' },
      { hints: [...valid.hints].reverse() },
      { hints: [valid.hints[0], valid.hints[0]] },
      { hints: [{ ...valid.hints[0], url: 'https://example.invalid' }, valid.hints[1]] },
      { hints: [{ task: 't3', variant: 'steps' }, valid.hints[1]] },
      { hints: [{ task: 't1', variant: 'Получи минимум IELTS 7' }, valid.hints[1]] },
      { hints: [{ task: 't1', variant: options.offline ? 'steps' : 'offline' }, valid.hints[1]] },
    ];
    for (const answer of bad) {
      const rejected = planCopyHints(plan, JSON.stringify(answer), options);
      assert.equal(rejected.accepted, false);
      assert.deepEqual(rejected.hints, planCopyHints(plan, null, options).hints);
    }
  }
});

test('разный лимит и отсутствие сети дают реальную разницу в подсказке, а не в расписании', () => {
  const tight = shape({ hours: 2 }), regular = shape({ hours: 6 });
  const snapshot = structuredClone(regular);
  assert.match(planCopyHints(tight, null).hints.get('private-id'), /одной ошибки/);
  assert.match(planCopyHints(regular, null).hints.get('private-id'), /тип задания/);
  assert.match(planCopyHints(regular, null, { offline: true }).hints.get('private-id'), /сохранённые задания/);
  assert.deepEqual(regular, snapshot);
});
