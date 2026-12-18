import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { norm, matchesFilter, bucketCounts, acceptsDuolingo, byDeadline } from '../js/catalog/filter.js';
import { countryName, COUNTRY_RU } from '../js/lib/countries.js';
import { KINDS, KIND_LABEL, KIND_FILTER } from '../js/lib/kinds.js';

const harvard = { title: 'Гарвардский колледж — помощь по достатку семьи', orig: 'Harvard College — need-based financial aid', country: 'US', bucket: 'yes', kind: 'need-aid' };
const turkey = { title: 'Türkiye Bursları — государственная стипендия Турции', orig: 'Türkiye Scholarships', country: 'TR', bucket: 'check', kind: 'government' };
const none = { query: '', bucket: 'all', country: '', kind: '' };

test('no-fee filter excludes unknown and paid applications, including conditional aid waivers', () => {
  const free = { ...harvard, feeFree: true, duolingo: true, plan: true };
  const filter = { ...none, noFee: true, duolingo: true, country: 'US', kind: 'need-aid', bucket: 'plan' };
  assert.equal(matchesFilter(free, filter), true);
  for (const feeFree of [undefined, null, false, '1']) assert.equal(matchesFilter({ ...free, feeFree }, filter), false);
  assert.equal(matchesFilter({ ...free, duolingo: false }, filter), false);
  assert.equal(matchesFilter(free, { ...filter, country: 'KR' }), false);
  assert.equal(matchesFilter(free, { ...filter, query: 'turkey' }), false);
  assert.equal(matchesFilter(harvard, none), true);
  assert.deepEqual(bucketCounts([free, harvard, { ...turkey, feeFree: true }], { ...none, noFee: true, duolingo: true }),
    { all: 1, plan: 1, yes: 1, likely: 0, check: 0, no: 0 });
});

test('tuition and living assistance is marked separately from the fee', async () => {
  const { hasStudyLivingAid } = await import('../js/catalog/filter.js');
  for (const coverage of [null, {}, { tuition: true, living: false }, { tuition: true, living: null }, { tuition: 'yes', living: true }]) {
    assert.equal(hasStudyLivingAid({ coverage }), false);
  }
  assert.equal(hasStudyLivingAid({ coverage: { tuition: true, living: true, travel: null } }), true);
  const filter = { ...none, studyLivingAid: true, noFee: true, country: 'US' };
  const funded = { ...harvard, studyLivingAid: true, feeFree: true };
  assert.equal(matchesFilter(funded, filter), true);
  assert.equal(matchesFilter({ ...funded, feeFree: false }, filter), false);
  assert.equal(matchesFilter({ ...funded, studyLivingAid: false }, filter), false);
  assert.equal(matchesFilter({ ...funded, studyLivingAid: null }, filter), false);
  assert.equal(bucketCounts([funded, harvard], filter).all, 1);
});

test('Duolingo acceptance comes only from the named language alternatives', () => {
  assert.equal(acceptsDuolingo({ eligibility: { language: { anyOf: [{ test: 'DUOLINGO', min: 120 }] } } }), true);
  for (const program of [{}, { eligibility: { language: { notMeasured: true, evidence: 'Duolingo is not accepted' } } },
    { eligibility: { language: { noLimit: true }, exam: { anyOf: [{ test: 'DUOLINGO' }] } } },
    { eligibility: { language: { anyOf: [{ test: 'IELTS', min: 6.5 }] } }, name: { ru: 'Duolingo' } }]) {
    assert.equal(acceptsDuolingo(program), false);
  }
});

test('Duolingo filter excludes unknowns and combines with search, bucket, plan, country and kind', () => {
  const accepted = { ...harvard, duolingo: true, plan: true };
  const filter = { ...none, duolingo: true, query: 'harvard', country: 'US', kind: 'need-aid', bucket: 'plan' };
  assert.equal(matchesFilter(accepted, filter), true);
  for (const duolingo of [false, undefined, null]) assert.equal(matchesFilter({ ...accepted, duolingo }, filter), false);
  assert.equal(matchesFilter(accepted, { ...filter, country: 'KR' }), false);
  assert.equal(matchesFilter(accepted, { ...filter, kind: 'government' }), false);
  assert.equal(matchesFilter(accepted, { ...filter, bucket: 'no' }), false);
  assert.equal(matchesFilter(accepted, { ...filter, query: 'turkey' }), false);
  assert.equal(matchesFilter(accepted, { ...filter, bucket: 'yes' }), true);
  assert.equal(matchesFilter(harvard, none), true);
});

test('bucket counts apply Duolingo together with the other filters', () => {
  const items = [{ ...harvard, duolingo: true, plan: true }, harvard, { ...turkey, duolingo: true }];
  assert.deepEqual(bucketCounts(items, { ...none, duolingo: true }), { all: 2, plan: 1, yes: 1, likely: 0, check: 1, no: 0 });
  assert.deepEqual(bucketCounts(items, { ...none, duolingo: true, country: 'US' }), { all: 1, plan: 1, yes: 1, likely: 0, check: 0, no: 0 });
});

test('нормализация: регистр, ё, диакритика', () => {
  assert.equal(norm('  Türkiye '), 'turkiye');
  assert.equal(norm('Ёлка'), 'елка');
  assert.equal(norm('ГАРВАРД'), norm('гарвард'));
});

test('без фильтров подходит всё', () => {
  assert.equal(matchesFilter(harvard, none), true);
  assert.equal(matchesFilter(turkey, none), true);
});

test('поиск по русскому названию, по английскому и по стране', () => {
  assert.equal(matchesFilter(harvard, { ...none, query: 'гарвард' }), true);
  assert.equal(matchesFilter(harvard, { ...none, query: 'harvard' }), true);
  assert.equal(matchesFilter(harvard, { ...none, query: 'сша' }), true);
  assert.equal(matchesFilter(turkey, { ...none, query: 'turkiye' }), true);
  assert.equal(matchesFilter(turkey, { ...none, query: 'гарвард' }), false);
});

test('несколько слов — все должны найтись, порядок не важен', () => {
  assert.equal(matchesFilter(harvard, { ...none, query: 'сша гарвард' }), true);
  assert.equal(matchesFilter(harvard, { ...none, query: 'гарвард турция' }), false);
});

test('лишние пробелы и регистр запроса не мешают', () => {
  assert.equal(matchesFilter(harvard, { ...none, query: '  ГАРВАРД   ' }), true);
});

test('фильтр по вердикту и по стране', () => {
  assert.equal(matchesFilter(harvard, { ...none, bucket: 'yes' }), true);
  assert.equal(matchesFilter(harvard, { ...none, bucket: 'no' }), false);
  assert.equal(matchesFilter(harvard, { ...none, country: 'US' }), true);
  assert.equal(matchesFilter(harvard, { ...none, country: 'TR' }), false);
});

test('фильтры работают вместе', () => {
  const f = { query: 'harvard', bucket: 'yes', country: 'US' };
  assert.equal(matchesFilter(harvard, f), true);
  assert.equal(matchesFilter(harvard, { ...f, bucket: 'check' }), false);
});

test('фильтр по типу программы', () => {
  assert.equal(matchesFilter(harvard, { ...none, kind: 'need-aid' }), true);
  assert.equal(matchesFilter(harvard, { ...none, kind: 'government' }), false);
  assert.equal(matchesFilter(turkey, { ...none, kind: 'government' }), true);
});

test('тип работает вместе с остальными фильтрами', () => {
  const f = { query: '', bucket: 'check', country: 'TR', kind: 'government' };
  assert.equal(matchesFilter(turkey, f), true);
  assert.equal(matchesFilter(turkey, { ...f, kind: 'need-aid' }), false);
});

// Тип виден в карточке словами, значит человек может его и набрать.
test('поиск находит и по названию типа', () => {
  assert.equal(matchesFilter(harvard, { ...none, query: 'достатку' }), true);
  assert.equal(matchesFilter({ ...turkey, title: 'X', orig: 'X' }, { ...none, query: 'квота' }), true);
  assert.equal(matchesFilter({ ...harvard, title: 'X', orig: 'X' }, { ...none, query: 'квота' }), false);
});

test('у каждого типа есть подпись для карточки и для списка', () => {
  for (const kind of KINDS) {
    assert.ok(KIND_LABEL[kind], `подпись карточки: ${kind}`);
    assert.ok(KIND_FILTER[kind], `подпись фильтра: ${kind}`);
  }
  assert.deepEqual(Object.keys(KIND_LABEL).sort(), [...KINDS].sort());
  assert.deepEqual(Object.keys(KIND_FILTER).sort(), [...KINDS].sort());
});

// Список типов живёт в двух местах: tools/schema.py (его проверяет сборка)
// и js/lib/kinds.js (его показывает сайт). Разошлись бы — сборка
// пропустила бы тип, которого сайт не знает, и показал бы его сырым словом.
test('список типов в JS совпадает со списком в Python', () => {
  const py = readFileSync(new URL('../tools/schema.py', import.meta.url), 'utf8');
  const match = py.match(/^KINDS = \(([^)]*)\)/m);
  assert.ok(match, 'в tools/schema.py не найден KINDS');
  const fromPython = [...match[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(fromPython, [...KINDS]);
});

test('у каждой программы в индексе есть допустимый тип', () => {
  const { programs } = JSON.parse(readFileSync(new URL('../data/index.json', import.meta.url), 'utf8'));
  const bad = programs.filter((p) => !KINDS.includes(p.kind)).map((p) => `${p.id}: ${p.kind}`);
  assert.deepEqual(bad, []);
});

test('счётчики по вердиктам', () => {
  assert.deepEqual(bucketCounts([harvard, turkey, { ...harvard, bucket: 'yes' }]), { all: 3, plan: 0, yes: 2, likely: 0, check: 1, no: 0 });
});

test('«В плане» считает отмеченные программы поверх вердиктов и фильтрует по ним', () => {
  const items = [{ ...harvard, plan: true }, turkey];
  assert.equal(bucketCounts(items).plan, 1);
  assert.equal(matchesFilter(items[0], { query: '', bucket: 'plan', country: '', kind: '' }), true);
  assert.equal(matchesFilter(items[1], { query: '', bucket: 'plan', country: '', kind: '' }), false);
});

test('неизвестный код страны показывается как есть, а не пропадает', () => {
  assert.equal(countryName('ZZ'), 'ZZ');
  assert.equal(countryName('KR'), 'Южная Корея');
});

// Защита от тихой поломки: добавили программу из новой страны и забыли
// имя — в списке страна выглядела бы кодом «BR».
test('для каждой страны из данных есть русское название', () => {
  const { programs } = JSON.parse(readFileSync(new URL('../data/index.json', import.meta.url), 'utf8'));
  const missing = [...new Set(programs.map((p) => p.hostCountry))].filter((code) => code !== null && !COUNTRY_RU[code]);
  assert.deepEqual(missing, []);
});

test('выездная стипендия без заданной страны видна в каталоге, но не среди программ в Узбекистане', () => {
  const outbound = { title: 'Эл-юрт умиди', country: null, bucket: 'check', kind: 'government' };
  const search = { ...none, query: 'Эл-юрт умиди' };
  assert.equal(matchesFilter(outbound, search), true);
  assert.equal(matchesFilter(outbound, { ...search, country: 'UZ' }), false);
});

test('длинные группы режутся страницами, а поиск показывает всё найденное', async () => {
  const { PAGE, pageLimit } = await import('../js/catalog/filter.js');
  assert.equal(pageLimit(PAGE, false), PAGE);
  assert.equal(pageLimit(PAGE, true), Infinity);
});

test('гостевые карточки (корзина «all») не удваивают счётчик «Все»', () => {
  const guest = Array.from({ length: 5 }, () => ({ title: 'x', bucket: 'all', plan: false }));
  assert.deepEqual(bucketCounts(guest), { all: 5, plan: 0, yes: 0, likely: 0, check: 0, no: 0 });
});

test('render.js не трогает карточки каталога общим селектором [data-bucket]', () => {
  // У карточки тоже есть data-bucket; общий селектор раскрывал все 323 карточки гостя
  // сразу после того, как фильтр спрятал их за «Показать ещё».
  const source = readFileSync(new URL('../js/catalog/render.js', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /querySelectorAll\('\[data-bucket\]'\)/);
});

test('фильтр срока: «идёт сейчас» и «закрывается за 30 дней» по признакам карточки', () => {
  const open = { ...harvard, open: true, soon: false };
  const soon = { ...turkey, open: false, soon: true };
  const both = { ...harvard, open: true, soon: true };
  const plain = { ...turkey, open: false, soon: false };
  const pick = (deadline) => [open, soon, both, plain].filter((item) => matchesFilter(item, { ...none, deadline }));
  assert.deepEqual(pick('open'), [open, both]);
  assert.deepEqual(pick('soon'), [soon, both]);
  assert.deepEqual(pick(''), [open, soon, both, plain]);
  assert.deepEqual(pick(undefined), [open, soon, both, plain]);
  // Вместе с остальными фильтрами.
  assert.equal(matchesFilter(both, { ...none, deadline: 'soon', country: 'TR' }), false);
  assert.equal(matchesFilter(both, { ...none, deadline: 'soon', country: 'US' }), true);
});

test('порядок «сначала ближайший срок»: открытые по дате, затем закрытые, в конце без срока', () => {
  const items = [
    { id: 'none-1', closes: '', closed: false },
    { id: 'closed-late', closes: '2026-10-15', closed: true },
    { id: 'march', closes: '2027-03-01', closed: false },
    { id: 'closed-early', closes: '2026-02-06', closed: true },
    { id: 'none-2', closes: '', closed: false },
    { id: 'december', closes: '2026-12-01', closed: false },
  ];
  assert.deepEqual([...items].sort(byDeadline).map((item) => item.id),
    ['december', 'march', 'closed-early', 'closed-late', 'none-1', 'none-2']);
});

test('отложенные («Не моё») не входят в фильтр и счётчики каталога', () => {
  const source = readFileSync(new URL('../js/catalog/filter-view.js', import.meta.url), 'utf8');
  assert.match(source, /querySelectorAll\('\.group \.card'\)/);
  const render = readFileSync(new URL('../js/catalog/render.js', import.meta.url), 'utf8');
  assert.match(render, /setAsideBlock/);
  assert.doesNotMatch(render, /'group[^']*set-aside/);
});
