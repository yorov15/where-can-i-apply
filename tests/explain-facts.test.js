import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cacheKey, explain, createCache, inventedNumber, validateRequest } from '../api/_explain-core.js';
import { evaluate } from '../js/catalog/verdict.js';
import { emptyProfile } from '../js/profile/profile.js';

const read = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url), 'utf8'));
const index = read('index');
const details = read('details');

test('каждую причину, которую выдаёт подбор, объяснялка принимает', () => {
  const base = { ...emptyProfile(), citizenship: 'TJ', schoolCountry: 'TJ', schoolYears: 11, gpa: { value: 4.2, scale: 'TJ_5' } };
  const people = [
    { ...base, graduationYear: 2027, birthDate: '2009-05-05' },
    { ...base, graduationYear: 2029, birthDate: '2011-05-05' },
    { ...base, citizenship: 'UZ', schoolCountry: 'UZ', graduationYear: 2019, birthDate: '2001-05-05', gpa: { value: 3, scale: 'TJ_5' } },
    emptyProfile(),
  ];
  const refused = new Set();
  const codes = new Set();
  for (const person of people) for (const program of index.programs) {
    const reasons = evaluate(person, program, '2026-12-23').reasons.filter((r) => ['fail', 'unknown'].includes(r.status))
      .map(({ field, status, code, params }) => ({ field, status, code, params }));
    reasons.forEach((r) => codes.add(r.code));
    if (reasons.length <= 8 && !validateRequest({ programId: program.id, reasons }, index, details).ok) reasons.forEach((r) => refused.add(r.code));
  }
  assert.ok(codes.has('graduationYear.before-finish') && codes.size > 8, [...codes].join());
  assert.deepEqual([...refused], []);
});

const SOURCE = 'Срок: до 5 января 2027. Нужен IELTS от 6,5. Стипендия 10 000 евро, 80%.';
test('число или дата, которых нет в данных, — выдумка', () => {
  for (const good of ['Подай до 5 января 2027.', 'IELTS 6.5 подойдёт.', 'Дают 10000 евро.', 'Собери 2 документа, 80% готово.']) {
    assert.equal(inventedNumber(good, SOURCE), false, good);
  }
  for (const bad of ['Подай до 15 января 2027.', 'Подай до 5 марта 2027.', 'Нужен IELTS 7.5.', 'Дают 12 000 евро.', 'Срок 5 мая.']) assert.equal(inventedNumber(bad, SOURCE), true, bad);
});

test('ответ модели с чужим сроком человек не видит: вместо него справка без ИИ', async () => {
  const program = index.programs.find((item) => item.deadline);
  const deps = { index, details, cache: createCache(), limiter: { allow: () => null }, callModel: async () => 'Почему так: успей до 31 февраля 2099.' };
  const { json } = await explain({ body: { programId: program.id, reasons: [] }, ip: '1', today: '2026-12-23' }, deps);
  assert.equal(json.fallback, true);
  assert.doesNotMatch(json.text, /2099/);
});

test('вчерашний ответ про срок сегодня из кэша не выдаётся', async () => {
  const program = index.programs.find((item) => item.deadline);
  const body = { programId: program.id, reasons: [] };
  let calls = 0;
  const deps = { index, details, cache: createCache(), limiter: { allow: () => null }, callModel: async () => { calls += 1; return 'Почему так: отказов нет.'; } };
  await explain({ body, ip: '1', today: '2026-12-23' }, deps);
  await explain({ body, ip: '1', today: '2026-12-23' }, deps);
  assert.equal(calls, 1);
  await explain({ body, ip: '1', today: '2026-12-24' }, deps);
  assert.equal(calls, 2);
  assert.notEqual(cacheKey({ program, reasons: [] }, '2026-12-23'), cacheKey({ program, reasons: [] }, '2026-12-24'));
});
