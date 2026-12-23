// Страница страны и список стран. Всё на уже проверенных данных программ:
// сроки, покрытие, экзамены и годы школы. Визы, стоимости жизни и мест
// сдачи экзаменов в Таджикистане в данных пока нет
// (docs/archive/PLAN-DATA-AND-SITE-2026-11-26.md, 2.4–2.5), и страница так и пишет.
import { evaluate } from './verdict.js';
import { compareDeadlines, deadlineSchedule, deadlineState } from '../lib/deadline.js';
import { formatDue, dateTile, plural, timeLeft, joinAnd } from '../lib/format.js';
import { countryName } from '../lib/countries.js';
import { testName } from './wording.js';
import { groupRows, makeNode as el } from './render.js';

export const countryHref = (code) => `#country/${encodeURIComponent(code)}`;

export function countryList(programs) {
  const count = new Map();
  for (const program of programs) {
    if (program.hostCountry) count.set(program.hostCountry, (count.get(program.hostCountry) ?? 0) + 1);
  }
  return [...count].map(([code, total]) => ({ code, name: countryName(code), total }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'ru'));
}

// Обе шкалы TOEFL для сводки — один экзамен: человеку важно, какой сдавать.
const family = (test) => (test.startsWith('TOEFL') ? 'TOEFL' : testName(test));
const tests = (rule) => (Array.isArray(rule?.anyOf) ? rule.anyOf.map((option) => option?.test).filter((test) => typeof test === 'string') : []);

// Чистая функция: тесты читают её, а не DOM.
export function countryStats(programs, code, today) {
  const list = programs.filter((program) => program.hostCountry === code);
  const coverage = { tuition: 0, living: 0, travel: 0, unknown: 0 };
  const exams = new Map();
  const school = { free: 0, eleven: 0, twelve: 0, unclear: 0 };
  let ahead = 0;
  let nearest = null;
  let noLanguage = 0;
  for (const program of list) {
    const c = program.coverage ?? {};
    for (const key of ['tuition', 'living', 'travel']) if (c[key] === true) coverage[key] += 1;
    if ([c.tuition, c.living, c.travel].some((value) => value == null)) coverage.unknown += 1;
    const state = deadlineState(program.deadline, today);
    if (state !== 'closed' && state !== 'unknown') {
      ahead += 1;
      if (!nearest || compareDeadlines(program.deadline, nearest.deadline) < 0) nearest = program;
    }
    const language = program.eligibility?.language;
    const exam = program.eligibility?.exam;
    if (language?.noLimit) noLanguage += 1;
    // SAT «по желанию» или «вместо другого» условием не считаем.
    const named = [...tests(language), ...(exam?.optional || exam?.alternative ? [] : tests(exam))];
    for (const name of new Set(named.map(family))) exams.set(name, (exams.get(name) ?? 0) + 1);
    const years = program.eligibility?.schoolYears;
    if (years?.noLimit) school.free += 1;
    else if (Number.isInteger(years?.min)) school[years.min <= 11 ? 'eleven' : 'twelve'] += 1;
    else school.unclear += 1;
  }
  return {
    code, name: countryName(code), total: list.length, list, ahead, nearest, coverage, noLanguage, school,
    exams: [...exams].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
  };
}

const programs_ = (n) => plural(n, 'программа', 'программы', 'программ');
const inPrograms = (n) => plural(n, 'программе', 'программах', 'программах');

export function coverageText({ coverage: c, total }) {
  const base = `Учёба: ${c.tuition} из ${total}. Жильё: ${c.living}. Перелёт: ${c.travel}.`;
  return c.unknown ? `${base} В ${c.unknown} ${inPrograms(c.unknown)} покрытие указано не полностью.` : base;
}

export function examText({ exams, noLanguage }) {
  const named = exams.slice(0, 5).map(([name, count]) => `${name} (${count} ${programs_(count)})`);
  const head = named.length ? `Чаще всего в условиях: ${joinAnd(named)}.` : 'Ни одна программа не указала экзамен в условиях.';
  return noLanguage ? `${head} Сертификат по языку не нужен в ${noLanguage} ${inPrograms(noLanguage)}.` : head;
}

export function schoolText({ school }) {
  const parts = [
    [school.free, 'нет требований к числу лет в школе'],
    [school.eleven, 'хватит 11 лет'],
    [school.twelve, 'нужно 12 лет'],
    [school.unclear, 'условие не указано или зависит от решения вуза'],
  ].filter(([count]) => count).map(([count, text]) => `В ${count} ${inPrograms(count)} ${text}.`);
  return parts.join(' ');
}

// Без анкеты вердиктов нет, порядок — по сроку: сначала те, где срок впереди,
// потом без даты, в конце закрытые.
const RANK = { closed: 2, unknown: 1 };
export const byDate = (a, b) => (RANK[a.deadline] ?? 0) - (RANK[b.deadline] ?? 0)
  || compareDeadlines(a.program.deadline, b.program.deadline);

function programLine(row, today) {
  const { program } = row;
  const { day: closes, clock } = deadlineSchedule(program.deadline);
  const item = el('li');
  const line = el('a', 'agenda-item');
  line.href = `#program/${encodeURIComponent(program.id)}`;
  const tile = closes ? dateTile(closes) : { day: '—', month: '' };
  const date = el('span', 'agenda-date');
  date.setAttribute('aria-hidden', 'true');
  date.append(el('span', 'agenda-day', tile.day), el('span', 'agenda-month', tile.month));
  const meta = el('span', 'agenda-meta');
  const state = row.deadline;
  meta.append(el('span', 'agenda-when', state === 'unknown' ? 'дату не назвали' : state === 'closed' ? 'приём закрыт' : `до ${formatDue(closes, clock)}`));
  const left = state === 'closed' || state === 'unknown' ? null : timeLeft(today, closes);
  if (left) meta.append(el('span', 'agenda-left', left));
  line.append(date, el('span', 'agenda-name', program.name?.ru ?? program.id), meta);
  item.append(line);
  return item;
}

function heading(title, lead, back = ['← Программы', '#programs']) {
  const page = el('header', 'page-heading');
  const link = el('a', 'link-button', back[0]);
  link.href = back[1];
  page.append(link, el('h2', null, title));
  if (lead) page.append(el('p', null, lead));
  return page;
}

// Сколько программ группы видно сразу; остальные — по кнопке.
const VISIBLE = 12;

function programGroup(rows, today) {
  const list = el('ul', 'agenda-list');
  list.append(...rows.slice(0, VISIBLE).map((row) => programLine(row, today)));
  const rest = rows.slice(VISIBLE);
  if (!rest.length) return [list];
  const more = el('button', 'button button-quiet group-more', `Показать остальные ${rest.length}`);
  more.type = 'button';
  more.addEventListener('click', () => {
    const added = rest.map((row) => programLine(row, today));
    list.append(...added);
    more.remove();
    added[0].querySelector('a').focus();
  });
  return [list, more];
}

// props: { code, programs, profile, guest, today, loading }.
export function renderCountry(root, { code, programs, profile, guest, today, loading }) {
  root.textContent = '';
  const stats = countryStats(programs, code, today);
  if (!stats.total) {
    root.append(heading('Страны', loading ? 'Загружаю программы…' : 'В каталоге пока нет программ из этой страны.'));
    return;
  }
  root.append(heading(stats.name, `${stats.total} ${programs_(stats.total)}`, ['← Страны', '#countries']));
  const facts = el('dl', 'facts');
  const { day, clock } = deadlineSchedule(stats.nearest?.deadline);
  const nearest = stats.nearest
    ? `${formatDue(day, clock)} · ${stats.nearest.name?.ru ?? stats.nearest.id}`
    : 'В каталоге нет предстоящих сроков';
  for (const [name, value] of [['Срок ещё впереди', `у ${stats.ahead} из ${stats.total}`], ['Ближайший срок', nearest], ['Покрывают учёбу, жильё и перелёт', `${stats.list.filter((p) => p.coverage?.tuition && p.coverage?.living && p.coverage?.travel).length} из ${stats.total}`]]) {
    const cell = el('div');
    cell.append(el('dt', null, name), el('dd', null, value));
    facts.append(cell);
  }
  const about = el('details', 'fold');
  about.append(el('summary', null, 'Стипендии, экзамены и годы школы'));
  for (const [title, text] of [['Что покрывают стипендии', coverageText(stats)], ['Экзамены', examText(stats)], ['Годы школы', schoolText(stats)]]) {
    about.append(el('h3', 'card-section-title', title), el('p', null, text));
  }
  about.append(el('p', 'fineprint', 'Сверь условия и сроки с официальными страницами. Проверь визу и стоимость жизни на сайтах посольства и программы. Если подаёшь из Таджикистана, уточни там же, где сдавать экзамены. В Nerio этих данных пока нет.'));
  root.append(facts, about);

  const rows = stats.list.map((program) => ({
    program, verdict: evaluate(profile, program, today), deadline: deadlineState(program.deadline, today),
  }));
  const groups = guest ? [{ title: `Программы (${rows.length})`, rows: rows.sort(byDate) }]
    : groupRows(rows).map((group) => ({ title: `${group.title} (${group.rows.length})`, rows: group.rows }));
  for (const group of groups) {
    root.append(el('h3', 'program-section', group.title));
    root.append(...programGroup(group.rows, today));
  }
}

export function renderCountries(root, { programs, loading }) {
  root.textContent = '';
  const countries = countryList(programs);
  if (!countries.length) {
    root.append(heading('Страны', loading ? 'Загружаю программы…' : 'Программ пока нет.'));
    return;
  }
  root.append(heading('Страны', 'Число рядом со страной: сколько в ней программ.'));
  const nav = el('nav', 'link-grid country-links');
  nav.setAttribute('aria-label', 'Страны');
  for (const country of countries) {
    const link = el('a', null, `${country.name} · ${country.total}`);
    link.href = countryHref(country.code);
    nav.append(link);
  }
  root.append(nav);
}
