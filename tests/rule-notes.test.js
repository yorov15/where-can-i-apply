// Заметки под «ограничения нет» едут не в индексе, а в файле условий карточки
// (data/conditions/<id>.json, ключ ruleNotes). Здесь — путь заметки до экрана и чата.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardModel, extraFor } from '../js/catalog/card-model.js';
import { loadConditions, loadRuleNotes, forgetConditions } from '../js/shell/data.js';
import { chat, chatInput, chatPrograms } from '../api/_chat-core.js';
import { createDeviceLimiter } from '../api/_mentor-core.js';

const program = { id: 'apu', name: { ru: 'APU' }, hostCountry: 'JP', deadline: null, coverage: {},
  eligibility: { age: { noLimit: true, checkedBy: 'assistant' } } };
const row = { program, verdict: { status: 'yes', reasons: [], attested: ['age'] }, deadline: 'unknown' };
const details = (over = {}) => ({ programs: { apu: { source: null } }, conditions: { apu: [] }, ...over });

test('карточка берёт заметку из файла условий', () => {
  const extra = extraFor(details({ ruleNotes: { apu: { age: 'возраст не называют' } } }), 'apu');
  assert.deepEqual(cardModel(row, extra, '2026-12-01').more.attested, ['Возраст: возраст не называют (проверил ассистент)']);
});

test('пока файл не приехал, строка есть, но без заметки', () => {
  const extra = extraFor(details({ conditions: {} }), 'apu');
  assert.deepEqual(cardModel(row, extra, '2026-12-01').more.attested, ['Возраст: не ограничено (проверил ассистент)']);
});

test('заметки приезжают тем же запросом, что и условия, и забываются вместе с ними', async () => {
  const real = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; return { ok: true, json: async () => ({ textConditions: [{ ru: 'условие' }], ruleNotes: { age: 'заметка' } }) }; };
  try {
    assert.deepEqual(await loadConditions('notes-demo'), [{ ru: 'условие' }]);
    assert.deepEqual(await loadRuleNotes('notes-demo'), { age: 'заметка' });
    assert.equal(calls, 1);
    forgetConditions('notes-demo');
    await loadRuleNotes('notes-demo');
    assert.equal(calls, 2);
  } finally { globalThis.fetch = real; }
});

const ids = ['aaa', 'bbb', 'ccc', 'ddd', 'eee'];
const data = { index: { programs: ids.map((id) => ({ ...program, id })) }, details: { programs: {} } };
const body = { mode: 'chat', deviceId: '00000000-0000-4000-8000-000000000001', question: 'Есть ли предел по возрасту?', screen: 'catalog', goalIds: ids };

test('чат получает заметки всех программ запроса, не только трёх подробных', () => {
  const extras = new Map(ids.map((id) => [id, { ruleNotes: { age: `заметка ${id}` } }]));
  const facts = chatPrograms(chatInput(body), data, extras, '2026-12-01');
  assert.deepEqual(facts.map((fact) => fact.requirements), ids.map((id) => [`возраст: не ограничено — заметка ${id}`]));
  assert.equal(facts[4].conditions, undefined);
});

test('chat() спрашивает файл условий для каждой программы запроса', async () => {
  const asked = [];
  let sent = null;
  await chat({ body, ip: 'a', now: new Date('2026-12-01T10:00:00Z') }, {
    loadData: async () => data, extraFor: async (id) => { asked.push(id); return { ruleNotes: { age: `заметка ${id}` } }; },
    limiter: { allow: () => null }, deviceLimiter: createDeviceLimiter({ perDay: 5 }),
    callModel: async (prompt) => { sent = prompt.user; throw new Error('дальше не нужно'); },
  });
  assert.deepEqual(asked, ids);
  assert.match(sent, /заметка eee/);
});
