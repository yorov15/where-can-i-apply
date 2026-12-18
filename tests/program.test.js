import { test } from 'node:test';
import assert from 'node:assert/strict';
import { programModel, programRow, stepTag } from '../js/catalog/program-view.js';
import { catalogOverview } from '../js/catalog/program-fit.js';
import { activeTab } from '../js/shell/tabbar.js';

const today = '2026-10-27';
const me = {
  citizenship: 'TJ', schoolCountry: 'TJ', schoolYears: 11, graduationYear: 2027,
  birthDate: '2009-03-01', gpa: { value: 4.8, scale: 'TJ_5' }, languageTests: [],
};
const ok = { allow: '*', deny: [], evidence: 'x' };
const free = { noLimit: true, evidence: null, checkedBy: 'assistant', checkedAt: '2026-10-01', note: 'нет' };
const program = {
  id: 'demo',
  name: { ru: 'Демо — бакалавриат' },
  hostCountry: 'KR',
  kind: 'university',
  deadline: { closes: '2027-01-15', confidence: 'confirmed' },
  coverage: { tuition: true, living: true, travel: false },
  eligibility: {
    citizenship: ok, schoolCountry: ok, schoolYears: free, graduationYear: free,
    age: free, gpa: free, language: free,
  },
};

test('подходящая программа: фраза про условия, три факта, шагов нет', () => {
  const view = programModel(programRow(program, me, today), { programs: {}, conditions: {} }, today);
  assert.equal(view.model.bucket, 'yes');
  assert.match(view.lead, /подходит под названные условия/);
  assert.deepEqual(view.facts.map(([name]) => name), ['Срок подачи', 'Что покрывает', 'Взнос за заявку']);
  assert.deepEqual(view.steps, []);
});

test('взнос показывается только после загрузки условий, без выдуманной суммы', () => {
  const row = programRow(program, me, today);
  const waiting = programModel(row, { programs: { demo: { applyUrl: 'https://example.org' } }, conditions: {} }, today);
  assert.equal(waiting.facts[2][1], 'Загружается…');

  const loaded = programModel(row, {
    programs: { demo: { applyUrl: 'https://example.org' } },
    conditions: { demo: [{ ru: 'Плата за заявку', kind: 'money', fee: { amount: 90, currency: 'USD' } }] },
  }, today);
  assert.match(loaded.facts[2][1], /^90\s+долл\. США$/u);

  const none = programModel(row, { programs: { demo: {} }, conditions: { demo: [] } }, today);
  assert.equal(none.facts[2][1], 'Не указан');
});

test('у взноса есть собственные источник и дата, без подмены даты остальных правил', () => {
  const source = { url: 'https://example.org/fees', lastVerified: '2026-10-28' };
  const view = programModel(programRow(program, me, today), {
    programs: { demo: { source: { url: 'https://example.org', lastVerified: '2026-09-01' } } },
    conditions: { demo: [{ ru: 'Плата', kind: 'money', fee: { amount: 0, currency: null, source } }] },
  }, today);
  assert.deepEqual(view.feeSource, source);
  const pending = programModel(programRow(program, me, today), { programs: {}, conditions: {} }, today);
  assert.equal(pending.feeSource, null);
});

test('канал приезжает в деталях до ленивых условий и сохраняет этапы и ограничения', () => {
  const routes = [
    { type: 'school', name: 'Школа', url: null, note: 'Сначала номинация.' },
    { type: 'university', name: 'Портал', url: 'https://example.org/apply', note: 'Затем заявка.' },
  ];
  const view = programModel(programRow(program, me, today), {
    programs: { demo: { applyChannel: { routes } } }, conditions: {},
  }, today);
  assert.deepEqual(view.applyRoutes, routes);
  assert.equal(view.facts[2][1], 'Загружается…');
});

test('неизвестный канал не создаёт строку, опасные ссылки не превращаются в способы подачи', () => {
  for (const applyChannel of [undefined, null, { routes: [] }, { routes: 'unknown' },
    { routes: [{ name: 'Опасный', url: 'javascript:alert(1)' }, { name: '', url: 'https://example.org' }] }]) {
    const view = programModel(programRow(program, me, today), {
      programs: { demo: { applyChannel, applyUrl: 'https://example.org/apply' } }, conditions: {},
    }, today);
    assert.deepEqual(view.applyRoutes, []);
  }
});

test('документы и подача идут в дела, остальное — в «Источники и точные требования»', () => {
  const view = programModel(programRow(program, me, today), {
    programs: { demo: {} },
    conditions: {
      demo: [
        { ru: 'Аттестат с переводом', kind: 'documents' },
        { ru: 'Подать через портал', kind: 'steps' },
        { ru: 'Нужен сертификат', kind: 'must' },
      ],
    },
  }, today);
  assert.deepEqual(view.todo.map((s) => s.key), ['documents', 'steps']);
  assert.deepEqual(view.exact.map((s) => s.key), ['must']);
});

test('метка шага: что закроет вуз, что человек', () => {
  assert.equal(stepTag({ code: 'language.not-measured', status: 'unknown' }), 'Уточнить у вуза');
  assert.equal(stepTag({ code: 'gpa.below-min', status: 'fail' }), 'Не хватает');
  assert.equal(stepTag({ code: 'language.score-missing', status: 'unknown' }), 'Проверить');
});

test('адрес программы подсвечивает вкладку «Программы»', () => {
  assert.equal(activeTab('#program/kaist'), 'programs');
  assert.equal(activeTab('#programs'), 'programs');
});

test('объяснение на карточке опирается на сверенные правила, не меняет вердикт', () => {
  const language = { anyOf: [{ test: 'IELTS', min: 6.5 }] };
  const record = { ...program, eligibility: { ...program.eligibility, schoolYears: { min: 11 }, language } };
  const take = (score) => programModel(programRow(record, { ...me, languageTests: [{ test: 'IELTS', score }] }, today),
    { programs: { demo: {} }, conditions: { demo: [] } }, today);
  const yes = take(7);
  assert.equal(yes.model.bucket, 'yes');
  assert.ok(yes.matches.includes('Язык: у тебя IELTS 7. Нужно от 6.5.'));
  assert.match(yes.matches.join(' '), /Школа: у тебя 11/);
  assert.ok(!yes.matches.some(text => /Возраст|Средний балл/.test(text)), 'нет ограничения — не измеренное совпадение');
  assert.equal(yes.next.kind, 'plan');
  const no = take(6);
  assert.equal(no.model.bucket, 'no');
  assert.ok(!no.matches.some(text => /IELTS/.test(text)));
  assert.equal(no.steps[0].reason.code, 'language.below');
  assert.match(no.next.title, /Сверь срок/);
});

test('баллы по частям, совет и необязательный экзамен не показываются как условия, которые выполнены', () => {
  const profile = { ...me, languageTests: [{ test: 'IELTS', score: 7 }], exams: [{ test: 'SAT', score: 1450 }] };
  for (const language of [{ anyOf: [{ test: 'IELTS', min: 6.5, parts: { reading: 6 } }] },
    { anyOf: [{ test: 'IELTS', min: 6.5 }], advisory: true }]) {
    const row = programRow({ ...program, eligibility: {
      ...program.eligibility, language, exam: { anyOf: [{ test: 'SAT', min: 1300 }], optional: true },
    } }, profile, today);
    assert.ok(!row.matches.some(text => /IELTS|SAT/.test(text)));
  }
});

test('закрытый приём не предлагает успеть на прежний срок, неизвестное условие не выдаётся за отказ', () => {
  const language = { anyOf: [{ test: 'IELTS', min: 6.5 }] };
  const eligibility = { ...program.eligibility, language };
  const closed = programModel(programRow({ ...program, eligibility, deadline: { closes: '2026-09-01' } }, me, today), {}, today);
  assert.match(closed.next.title, /следующий набор/);
  assert.doesNotMatch(closed.steps.map(({ reason }) => reason.detail).join(' '), /успеешь|сдать ещё можно/);
  const unclear = programModel(programRow({ ...program, eligibility: { ...eligibility, language: null } }, me, today), {}, today);
  assert.equal(unclear.model.bucket, 'likely');
  assert.match(unclear.next.detail, /вывод о допуске делать рано/);
});

test('обходной путь предлагается только если он записан, а незагруженный взнос остаётся неизвестным', () => {
  const record = { ...program, eligibility: { ...program.eligibility, schoolYears: { min: 12 } } };
  const row = programRow(record, me, today);
  const failed = programModel(row, { programs: { demo: {} }, conditions: { demo: null } }, today);
  assert.equal(failed.facts[2][1], 'Не загрузился');
  assert.equal(failed.steps[0].reason.noWorkaround, false);
  assert.equal(failed.next.kind, 'source');
  const present = programModel(row, { programs: { demo: {} }, conditions: { demo: [
    { kind: 'workaround', field: 'schoolYears', ru: 'Вуз проверяет другой аттестат отдельно.' },
  ] } }, today);
  assert.equal(present.next.kind, 'reasons');
  assert.deepEqual(present.steps[0].reason.workarounds, ['Вуз проверяет другой аттестат отдельно.']);
});

test('в каталоге совпадение с анкетой не превращает предполагаемые сроки в открытый приём', () => {
  const row = (deadline, confidence, status = 'yes') => ({
    deadline, program: { deadline: { confidence } }, verdict: { status, reasons: [] },
  });
  assert.deepEqual(catalogOverview([
    row('open', 'confirmed'), row('open', 'expected'), row('closed', 'confirmed'),
    row('due', 'confirmed'), row('upcoming', 'confirmed'), row('unknown', null), row('open', 'confirmed', 'check'),
  ]), { matches: 6, open: 1, closed: 1, review: 1 });
});
