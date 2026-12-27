// Поиск и фильтры каталога. 56 карточек одним списком — стена: человек
// ищет «Гарвард» или «что-нибудь в Корее», а не листает всё подряд.
//
// Логика (норма, совпадение, счётчики) — в filter.js, она покрыта тестами.
// Здесь привязка к DOM: она только прячет и показывает уже нарисованные
// карточки и, как вся работа с DOM в проекте, тестами не покрыта.

import { KINDS, KIND_FILTER } from '../lib/kinds.js';
import { CHOSEN_MAJORS, majorLabel } from '../lib/majors.js';
import { countryName } from '../lib/countries.js';
import { plural } from '../lib/format.js';
import { matchesFilter, byDeadline, PAGE, pageLimit, bucketCounts, DEADLINE_FILTER } from './filter.js';

const state = { query: '', bucket: 'all', country: '', major: '', kind: '', duolingo: false, noFee: false, studyLivingAid: false, deadline: '', sort: '' };
let ui = null;
// Сколько карточек открыто в каждой группе (по классу группы). Хранится вне
// перерисовки: renderResults пересобирает список на каждое нажатие в анкете.
const shownIn = new Map();
// Первая группа — то, за чем пришли; у остальных сразу видно только начало.
const FIRST = 8;
const OTHER = 3;

const itemOf = (card) => ({
  title: card.dataset.title ?? '',
  orig: card.dataset.orig ?? '',
  country: card.dataset.country ?? '',
  majors: card.dataset.majors ?? '',
  bucket: card.dataset.bucket ?? '',
  kind: card.dataset.kind ?? '',
  plan: card.dataset.plan === '1',
  duolingo: card.dataset.duolingo === '1',
  feeFree: card.dataset.feeFree === '1',
  studyLivingAid: card.dataset.studyLivingAid === '1',
  tuitionFree: card.dataset.tuitionFree === '1',
  langNoLimit: card.dataset.langNoLimit === '1',
  open: card.dataset.open === '1',
  soon: card.dataset.soon === '1',
  closes: card.dataset.closes ?? '',
  closed: card.dataset.closed === '1',
});

// Перекладывает карточки группы в нужном порядке. Кнопка «Показать ещё»
// остаётся последней. Исходный порядок хранится в data-order.
function reorder(group) {
  const cards = [...group.querySelectorAll('.card')];
  const sorted = state.sort === 'deadline'
    ? [...cards].sort((a, b) => byDeadline(itemOf(a), itemOf(b)) || a.dataset.order - b.dataset.order)
    : [...cards].sort((a, b) => a.dataset.order - b.dataset.order);
  if (sorted.every((card, i) => card === cards[i])) return;
  const more = group.querySelector('.group-more');
  for (const card of sorted) group.insertBefore(card, more);
}

// При порядке по сроку перед первой видимой программой без срока стоит
// строка-пометка: дальше даты нет, торопить нечем.
function markUndated(group) {
  group.querySelector('[data-role="undated"]')?.remove();
  if (state.sort !== 'deadline') return;
  const first = [...group.querySelectorAll('.card')].find((card) => !card.hidden && !card.dataset.closes);
  if (!first) return;
  const note = document.createElement('p');
  note.className = 'fineprint';
  note.dataset.role = 'undated';
  note.textContent = 'Дальше — программы без срока: дату они не назвали.';
  group.insertBefore(note, first);
}

function apply() {
  if (!ui) return;
  for (const group of ui.resultsNode.querySelectorAll('.group')) reorder(group);
  // Отложенные («Не моё») живут в своём списке внизу и в фильтре не участвуют.
  const cards = [...ui.resultsNode.querySelectorAll('.group .card')];
  const items = cards.map(itemOf);

  // Счётчик у каждой кнопки — сколько станет, если её нажать: с учётом
  // поиска и страны, но без выбранного вердикта.
  const counts = bucketCounts(items, state);
  for (const chip of ui.chips) {
    chip.setAttribute('aria-pressed', String(chip.dataset.bucket === state.bucket));
    const count = counts[chip.dataset.bucket] ?? 0;
    chip.querySelector('.chip-count').textContent = String(count);
    // Пустой фильтр только сбивает: «Похоже, можно · 0» ничего не открывает.
    // Выбранный остаётся, чтобы его можно было снять.
    chip.hidden = count === 0 && chip.dataset.bucket !== 'all' && chip.dataset.bucket !== state.bucket;
  }

  // Так же и у типов: сколько программ станет, если выбрать этот тип, при
  // прочих выбранных условиях.
  const byKind = items.filter((item) => matchesFilter(item, { ...state, kind: '' }));
  for (const option of ui.kind.options) {
    if (option.value) option.textContent = `${KIND_FILTER[option.value]} (${byKind.filter((item) => item.kind === option.value).length})`;
  }
  if (ui.major) {
    const byMajor = items.filter((item) => matchesFilter(item, { ...state, major: '' }));
    for (const option of ui.major.options) {
      if (option.value) option.textContent = `${majorLabel(option.value)} (${byMajor.filter((item) => item.majors.split(/\s+/).includes(option.value)).length})`;
    }
  }
  const byWindow = items.filter((item) => matchesFilter(item, { ...state, deadline: '' }));
  for (const option of ui.deadline.options) {
    if (option.value) option.textContent = `${DEADLINE_FILTER[option.value]} (${byWindow.filter((item) => item[option.value]).length})`;
  }

  ui.chipsBox.hidden = ui.chips.filter((chip) => !chip.hidden).length < 2;

  const searching = state.query.trim() !== '' || state.country !== '' || state.major !== '' || state.kind !== '' || state.duolingo || state.noFee || state.studyLivingAid || state.deadline !== '';
  const active = searching || state.bucket !== 'all';

  let shown = 0;
  cards.forEach((card, i) => {
    const match = matchesFilter(items[i], state);
    card.dataset.match = match ? '1' : '0';
    card.hidden = !match;
    if (match) shown += 1;
  });

  let start = FIRST;
  for (const group of ui.resultsNode.querySelectorAll('.group')) {
    const matched = [...group.querySelectorAll('.card')].filter((card) => card.dataset.match === '1');
    group.hidden = matched.length === 0;
    const title = group.querySelector('.group-title');
    if (title?.dataset.base) title.textContent = `${title.dataset.base} (${matched.length})`;

    const key = group.className;
    const opened = shownIn.get(key) ?? start;
    if (matched.length) start = OTHER;
    const limit = pageLimit(opened, searching);
    matched.forEach((card, i) => { card.hidden = i >= limit; });
    const rest = Math.max(matched.length - limit, 0);
    let more = group.querySelector('.group-more');
    if (rest > 0) {
      if (!more) {
        more = document.createElement('button');
        more.type = 'button';
        more.className = 'button button-quiet group-more';
        more.addEventListener('click', () => {
          shownIn.set(key, opened + PAGE * 2);
          apply();
        });
        group.append(more);
      }
      more.textContent = rest <= PAGE * 2 ? `Показать остальные ${rest}` : `Показать ещё ${PAGE * 2} из ${rest}`;
    } else if (more) {
      more.remove();
    }
    markUndated(group);
  }

  ui.reset.hidden = !active && state.sort === '';
  // Сколько условий выбрано под «Фильтрами»: поиск и страна видны и так, их не считаем.
  const chosen = [state.bucket !== 'all', state.major, state.kind, state.deadline, state.sort,
    state.duolingo, state.noFee, state.studyLivingAid].filter(Boolean).length;
  ui.summary.textContent = chosen ? `Фильтры · ${chosen}` : 'Фильтры';
  ui.status.textContent = !active ? '' : shown === 0 ? 'Ничего не нашлось. Попробуй убрать фильтр.' : `Показано ${shown} из ${cards.length}`;
  ui.status.dataset.empty = String(active && shown === 0);
}

export function resetFilter() {
  state.query = '';
  state.bucket = 'all';
  state.country = '';
  state.major = '';
  state.kind = '';
  state.duolingo = false;
  state.noFee = false;
  state.studyLivingAid = false;
  state.deadline = '';
  state.sort = '';
  if (ui) {
    ui.deadline.value = '';
    ui.sort.value = '';
    ui.search.value = '';
    ui.country.value = '';
    if (ui.major) ui.major.value = '';
    ui.kind.value = '';
    ui.duolingo.checked = false;
    ui.noFee.checked = false;
    ui.studyLivingAid.checked = false;
  }
  apply();
}

// Сколько в каждой стране программ и сколько из них про конкретный вуз.
// «Вузом» считается запись типа «университет» или «помощь по достатку»;
// страновые программы и госстипендии — нет, иначе Германия сводилась бы к
// одной записи. Две цифры взяты решением Мурода 29.09.2026: одна цифра
// программ читалась как число вузов и вводила в заблуждение.
function countByCountry(programs) {
  const counts = new Map();
  for (const program of programs) {
    if (!program.hostCountry) continue;
    const current = counts.get(program.hostCountry) ?? { programs: 0, universities: 0 };
    current.programs += 1;
    if (program.kind === 'university' || program.kind === 'need-aid') current.universities += 1;
    counts.set(program.hostCountry, current);
  }
  return counts;
}

// Страны берутся из самих программ и сортируются по русскому названию:
// список не надо вести руками, и лишних стран в нём не бывает. Подписи
// пересобираются при каждой перерисовке: данные могли приехать позже, а
// счётчики должны совпадать с тем, что реально в списке.
function fillCountries(programs) {
  const counts = countByCountry(programs);
  const codes = [...counts.keys()].sort((a, b) => countryName(a).localeCompare(countryName(b), 'ru'));
  ui.country.textContent = '';
  ui.country.append(new Option('Все страны', ''));
  for (const code of codes) {
    const count = counts.get(code);
    ui.country.append(
      new Option(`${countryName(code)} · ${count.programs} ${plural(count.programs, 'программа', 'программы', 'программ')} / ${count.universities} ${plural(count.universities, 'вуз', 'вуза', 'вузов')}`, code),
    );
  }
}

// Типы берутся в порядке из kinds.js, и только те, что есть в данных: пустой
// пункт «Университеты (0)» сбивал бы с толку. В подписи — число программ.
function fillKinds(programs) {
  const counts = new Map();
  for (const program of programs) counts.set(program.kind, (counts.get(program.kind) ?? 0) + 1);
  ui.kind.textContent = '';
  ui.kind.append(new Option('Все типы', ''));
  for (const kind of KINDS) {
    if (!counts.has(kind)) continue;
    ui.kind.append(new Option(`${KIND_FILTER[kind]} (${counts.get(kind)})`, kind));
  }
}

// Вызывается после каждой перерисовки карточек: пересчёт идёт на каждое
// нажатие в анкете, и без этого фильтр слетал бы вместе с карточками.
function fillMajors(programs) {
  if (!ui.major) return;
  const counts = new Map();
  for (const program of programs) {
    for (const key of program.majors ?? []) {
      if (key !== 'any') counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  ui.major.textContent = '';
  ui.major.append(new Option('Все направления', ''));
  for (const key of CHOSEN_MAJORS) {
    if (!counts.has(key)) continue;
    ui.major.append(new Option(`${majorLabel(key)} (${counts.get(key)})`, key));
  }
}

export function refreshFilter(programs) {
  if (!ui) return;
  fillCountries(programs);
  fillMajors(programs);
  fillKinds(programs);
  // Выбранное могло пропасть из данных (программу сняли). Оставить фильтр
  // по несуществующему значению нельзя: список стал бы пустым, а в списке
  // стояло бы «Все страны» — это выглядело как поломка фильтра.
  const has = (select, value) => [...select.options].some((option) => option.value === value);
  if (state.country && !has(ui.country, state.country)) state.country = '';
  if (state.major && ui.major && !has(ui.major, state.major)) state.major = '';
  if (state.kind && !has(ui.kind, state.kind)) state.kind = '';
  ui.country.value = state.country;
  if (ui.major) ui.major.value = state.major;
  ui.kind.value = state.kind;
  apply();
}

export function setupCatalogFilter({ root, resultsNode }) {
  ui = {
    resultsNode,
    search: root.querySelector('#catalog-search'),
    chips: [...root.querySelectorAll('.chip')],
    chipsBox: root.querySelector('.chips'),
    summary: root.querySelector('.catalog-more > summary'),
    country: root.querySelector('#catalog-country'),
    major: root.querySelector('#catalog-major'),
    kind: root.querySelector('#catalog-kind'),
    duolingo: root.querySelector('#catalog-duolingo'),
    noFee: root.querySelector('#catalog-no-fee'),
    studyLivingAid: root.querySelector('#catalog-study-living-aid'),
    deadline: root.querySelector('#catalog-deadline'),
    sort: root.querySelector('#catalog-sort'),
    status: root.querySelector('#catalog-status'),
    reset: root.querySelector('#catalog-reset'),
  };
  // Поля видны раньше, чем догружается этот файл, а Firefox после обновления
  // возвращает в них прошлые значения. Берём то, что в полях уже стоит.
  state.query = ui.search.value;
  state.major = ui.major?.value ?? '';
  state.duolingo = ui.duolingo.checked;
  state.noFee = ui.noFee.checked;
  state.studyLivingAid = ui.studyLivingAid.checked;
  state.deadline = ui.deadline.value;
  state.sort = ui.sort.value;
  ui.search.addEventListener('input', () => { state.query = ui.search.value; apply(); });
  ui.country.addEventListener('change', () => { state.country = ui.country.value; apply(); });
  ui.major?.addEventListener('change', () => { state.major = ui.major.value; apply(); });
  ui.kind.addEventListener('change', () => { state.kind = ui.kind.value; apply(); });
  ui.duolingo.addEventListener('change', () => { state.duolingo = ui.duolingo.checked; apply(); });
  ui.noFee.addEventListener('change', () => { state.noFee = ui.noFee.checked; apply(); });
  ui.studyLivingAid.addEventListener('change', () => { state.studyLivingAid = ui.studyLivingAid.checked; apply(); });
  ui.deadline.addEventListener('change', () => { state.deadline = ui.deadline.value; apply(); });
  ui.sort.addEventListener('change', () => { state.sort = ui.sort.value; apply(); });
  for (const chip of ui.chips) chip.addEventListener('click', () => { state.bucket = chip.dataset.bucket; apply(); });
  ui.reset.addEventListener('click', resetFilter);
  return {
    reset: resetFilter,
    showBucket(bucket) { state.bucket = bucket; apply(); },
  };
}
