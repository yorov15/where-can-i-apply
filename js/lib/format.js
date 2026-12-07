// Даты и числа так, как их говорит человек. Даты приходят строками
// YYYY-MM-DD и так и считаются: Date в браузере тянет часовой пояс.
import { deadlineState, nextIntake } from './deadline.js';

const MONTHS = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
];

const MONTHS_NOMINATIVE = [
  'январь', 'февраль', 'март', 'апрель', 'май', 'июнь',
  'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь',
];

export const formatMonth = ({ year, month }) => `${MONTHS_NOMINATIVE[month - 1]} ${year}`;

export function formatDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

// Плитка даты для календаря сроков: число и месяц тремя буквами.
export function dateTile(iso) {
  const [, m, d] = iso.split('-').map(Number);
  return { day: String(d), month: MONTHS[m - 1].slice(0, 3) };
}

export function plural(n, one, few, many) {
  const tens = Math.abs(n) % 100;
  const ones = tens % 10;
  if (tens > 10 && tens < 20) return many;
  if (ones === 1) return one;
  if (ones >= 2 && ones <= 4) return few;
  return many;
}

export function daysBetween(from, to) {
  const [y1, m1, d1] = from.split('-').map(Number);
  const [y2, m2, d2] = to.split('-').map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

export function timeLeft(today, date) {
  const days = daysBetween(today, date);
  if (days < 0) return null;
  if (days === 0) return 'сегодня последний день';
  if (days < 14) {
    return `${plural(days, 'остался', 'осталось', 'осталось')} ${days} ${plural(days, 'день', 'дня', 'дней')}`;
  }
  if (days <= 60) {
    const weeks = Math.floor(days / 7);
    return `осталось ${weeks} ${plural(weeks, 'неделя', 'недели', 'недель')}`;
  }
  const months = Math.floor(days / 30);
  if (days - months * 30 >= 15) return `осталось ${months},5 месяца`;
  return `осталось ${months} ${plural(months, 'месяц', 'месяца', 'месяцев')}`;
}

export function joinAnd(words) {
  if (words.length <= 1) return words.join('');
  return `${words.slice(0, -1).join(', ')} и ${words.at(-1)}`;
}

// Одна формулировка оценки на все экраны: знак ≈ и «по прошлому году»
// обязательны — это догадка интерфейса, а не дата из источника.
export function nextIntakeLine(deadline, today) {
  const next = nextIntake(deadline, today);
  return next ? `Следующий набор ≈ ${formatMonth(next)} — по прошлому году, сверь на сайте программы` : null;
}

export function deadlineLine(deadline, today) {
  const state = deadlineState(deadline, today);
  if (state === 'unknown') return 'Сроки программа не объявила';
  if (state === 'closed') {
    // Старая дата сама по себе ничего не говорит: человеку нужен следующий
    // набор. Он известен только оценкой, и строка так и говорит.
    const next = nextIntakeLine(deadline, today);
    return next ? `Приём закрыт. ${next}` : `Приём закрыт ${formatDate(deadline.closes)}`;
  }
  const tail = deadline.confidence !== 'confirmed' ? ' (ожидаемая дата)' : '';
  if (state === 'upcoming') {
    return `Приём с ${formatDate(deadline.opens)}, до ${formatDate(deadline.closes)}${tail}`;
  }
  return `Подать до ${formatDate(deadline.closes)} · ${timeLeft(today, deadline.closes)}${tail}`;
}

const PARTS = [['tuition', 'учёбу'], ['living', 'жильё'], ['travel', 'перелёт']];

export function coverageLine(coverage) {
  const c = coverage ?? {};
  const covered = PARTS.filter(([key]) => c[key] === true).map(([, word]) => word);
  const own = PARTS.filter(([key]) => c[key] === false).map(([, word]) => word);
  if (!covered.length && !own.length) return 'Что покрывает — в подробностях';
  const ownText = own.length ? `${joinAnd(own)} — за свой счёт` : '';
  if (!covered.length) return ownText.charAt(0).toUpperCase() + ownText.slice(1);
  return `Покрывает ${joinAnd(covered)}${ownText ? `; ${ownText}` : ''}`;
}

// Заголовки условий бывают абзацем: в шаге показываем первую фразу, полный
// текст — под раскрытием. Ничего не выкидываем: текст условия остаётся.
const SHORT_TITLE = 110;

export function splitTitle(title) {
  const text = String(title ?? '').trim();
  // Название дела — не предложение: точка в конце не нужна.
  const tidy = (value) => value.replace(/(?<![.…])\.$/, '');
  if (text.length <= SHORT_TITLE) return { short: tidy(text), rest: '' };
  const cut = text.slice(0, SHORT_TITLE);
  const stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('; '), cut.lastIndexOf(', '));
  const at = stop > 40 ? stop + 1 : cut.lastIndexOf(' ');
  const short = text.slice(0, at > 0 ? at : SHORT_TITLE).trim();
  return { short: short.endsWith('.') || short.endsWith('…') ? tidy(short) : `${short}…`, rest: text };
}

// Название на экране. step.title трогать нельзя: из него складываются номера
// шагов, и сохранённые галочки потерялись бы. Но «…» посреди фразы не даёт
// понять, что делать, поэтому показываем первое предложение целиком, а слишком
// длинное режем по запятой или тире — не внутри скобок и кавычек.
const SHOW_MAX = 150;
const NO_COMMA_MAX = 200;
export function displayTitle(step) {
  const title = String(step?.title ?? '');
  if (!title.endsWith('…') || !step.sourceTitle) return title;
  const text = String(step.sourceTitle).trim().replace(/^(?:Но|Или|Зато|Однако)\s+(.)/, (_, first) => first.toUpperCase());
  let depth = 0;
  let end = text.length;
  let clause = 0;
  let word = 0;
  for (let at = 0; at < text.length; at += 1) {
    const ch = text[at];
    if (ch === '(' || ch === '«') depth += 1;
    else if (ch === ')' || ch === '»') depth -= 1;
    else if (ch === ' ' && !depth) {
      if (/[.!?;]/.test(text[at - 1]) && /^[«"(]?[А-ЯЁA-Z]/.test(text.slice(at + 1))) { end = at; break; }
      if (at < SHOW_MAX) {
        word = at;
        if (at > 40 && (/[,;:]/.test(text[at - 1]) || text[at + 1] === '—')) clause = at;
      }
    }
  }
  const first = text.slice(0, end).replace(/[.;]$/, '');
  if (first.length <= SHOW_MAX || (!clause && first.length <= NO_COMMA_MAX)) return first;
  return `${first.slice(0, clause || word || SHOW_MAX).replace(/[,;:—\s]+$/, '')}…`;
}
