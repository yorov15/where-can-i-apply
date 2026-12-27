// Даты и числа так, как их говорит человек. Даты приходят строками
// YYYY-MM-DD и так и считаются: Date в браузере тянет часовой пояс.
import { deadlineSchedule, deadlineState, nextIntake } from './deadline.js';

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

export function formatDue(day, clock) {
  return `${formatDate(day)}${clock ? ` в ${clock} по твоему времени` : ''}`;
}

export function deadlineLine(deadline, today) {
  const state = deadlineState(deadline, today);
  if (state === 'unknown') return 'Сроки программа не объявила';
  const { day, clock } = deadlineSchedule(deadline);
  const due = formatDue(day, clock);
  if (state === 'closed') {
    // Старая дата сама по себе ничего не говорит: человеку нужен следующий
    // набор. Он известен только оценкой, и строка так и говорит.
    const next = nextIntakeLine(deadline, today);
    return next && !clock ? `Приём закрыт. ${next}` : `Приём закрыт ${due}${next ? `. ${next}` : ''}`;
  }
  const tail = deadline.confidence !== 'confirmed' ? ' (ожидаемая дата)' : '';
  if (state === 'upcoming') {
    return `Приём с ${formatDate(deadline.opens)}, до ${due}${tail}`;
  }
  return `Подать до ${due} · ${timeLeft(today, day)}${tail}`;
}

const PARTS = [['tuition', 'учёбу'], ['living', 'жильё'], ['travel', 'перелёт']];

export function coverageLine(coverage, name = '') {
  const c = coverage ?? {};
  const covered = PARTS.filter(([key]) => c[key] === true).map(([, word]) => word);
  const own = PARTS.filter(([key]) => c[key] === false).map(([, word]) => word);
  if (!covered.length && !own.length) return 'Что покрывает — в подробностях';
  const ownText = own.length ? `${joinAnd(own)} — за свой счёт` : '';
  // Помощь есть, но её размер не обещан: «за свой счёт» спорило бы с названием.
  if (!covered.length && /стипенди|помощ/iu.test(name)) return 'Полного покрытия не обещают, размер помощи — в подробностях';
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

// Только показ. Исходные строки используются для id и подробностей.
const TASK_HINTS = [
  [/^Загружают в PDF или JPG \(до 1,5 МБ на файл\)(?:[.:]|$)/u, 'Проверь формат и размер файлов'],
  [/^Запросить школьный табель с печатью или подписью\.?$/u, 'Попроси в школе табель с печатью или подписью'],
  [/^Запросить список документов на странице приёма\.?$/u, 'Открой страницу приёма и выпиши нужные документы'],
  [/^Диплом или временная справка о выпуске и транскрипт\.?$/u, 'Подготовь документ об окончании школы и выписку оценок'],
  [/^Подготовить диплом и транскрипт\.?$/u, 'Подготовь диплом и выписку оценок'],
  [/^Заявка через Common Application(?:\s*:\s*включает блоки вопросов, список занятий, личное эссе и вопросы Гарвардского колледжа \(пять коротких ответов до 150 слов\))?\.?$/u, 'Открой форму заявки в Common App'],
  [/^(?:Результаты SAT или ACT|Результаты SAT\/ACT)\.?$/u, 'Проверь, нужен ли SAT или ACT'],
  [/^Нужны полные транскрипты .*обо всей средней и послешкольной учёбе/u, 'Собери выписки за всю среднюю и послешкольную учёбу'],
  [/^Форму самооценки оценок .*заполняют в личном кабинете, если её запросят/u, 'Внеси оценки в личном кабинете, если вуз запросит форму'],
  [/^Подтверждение владения английским языком: результат одного из принятых тестов или основание для освобождения/u, 'Подготовь результат принятого теста или основание для освобождения'],
  [/^Заявка через Common Application, Coalition Application на SCOIR или QuestBridge Application \(одну на выбор\)/u, 'Выбери одну из трёх систем подачи'],
  [/^Рекомендации от двух учителей и школьного консультанта\.?$/u, 'Попроси рекомендации у двух учителей и школьного консультанта'],
  [/^Анкета CSS Profile для заявки на помощь\.?$/u, 'Заполни CSS Profile, если подаёшь на финансовую помощь'],
  [/^Личное эссе по темам \(prompts\) Common Application\.?$/u, 'Напиши личное эссе по темам Common Application'],
  [/^School Report \(включая письмо школьного консультанта\) и школьный транскрипт\.?$/u, 'Попроси школьный отчёт (School Report) с письмом консультанта. Выписку оценок запроси отдельно.'],
  [/^Краткое резюме \(CV\): личные данные, образование, опыт работы, языки, дополнительные навыки/u, 'Укажи в резюме образование, опыт, языки и навыки'],
  [/^Копия онлайн-заявки: форму печатают из системы онлайн-подачи и прикладывают к заявке/u, 'Распечатай заявку из системы подачи и приложи копию'],
];

const ACTION_VERBS = {
  Уточнить: 'Уточни', Запросить: 'Запроси', Подготовить: 'Подготовь', Заказать: 'Закажи', Получить: 'Получи',
  Попросить: 'Попроси', Заполнить: 'Заполни', Загрузить: 'Загрузи', Приложить: 'Приложи', Оплатить: 'Оплати',
  Проверить: 'Проверь', Связаться: 'Свяжись', Отправить: 'Отправь', Перевести: 'Переведи', Собрать: 'Собери',
  Зарегистрироваться: 'Зарегистрируйся', Написать: 'Напиши', Подписать: 'Подпиши', Описать: 'Опиши',
  Скачать: 'Скачай', Выбрать: 'Выбери', Решить: 'Реши', Сдать: 'Сдай', Подать: 'Подай', Сверить: 'Сверь',
};

export function planStepTitle(step) {
  const shown = displayTitle(step);
  if (step?.kind === 'document') {
    const source = step.conditionText ?? step.sourceTitle ?? shown;
    const hint = TASK_HINTS.find(([pattern]) => pattern.test(source));
    if (hint) return hint[1];
  }
  const first = shown.match(/^[А-ЯЁ][а-яё]+(?=[ ,:]|$)/u)?.[0];
  if (first && Object.hasOwn(ACTION_VERBS, first)) {
    const rest = shown.slice(first.length);
    const isExamName = /^\s+(?:IELTS|TOEFL|SAT|ACT|Duolingo|PTE|HSK|JLPT|TOPIK|TestDaF|DSH|Goethe|DELF|DALF|CSCA|NUET|EJU|GRE|GMAT|[A-Z]{2,})(?=[\s,:—(]|$)/u.test(rest);
    const verb = step.kind === 'test' && first === 'Подготовить' && isExamName ? 'Подготовься к' : ACTION_VERBS[first];
    return verb + rest;
  }
  if (step?.kind === 'document' && shown && !/^(?:Открой|Проверь|Подготовь|Сверь|Возьми|Подай|Напиши|Запроси|Заполни|Загрузи|Приложи|Попроси)\s/u.test(shown)) {
    return splitTitle(`Проверь: ${shown}`).short;
  }
  return shown;
}

// Этот срок относится к дополнительным материалам гранта, не ко всей подаче Hult.
export const filingLabel = id => id === 'hult-boston-scholar-grant' ? 'Срок материалов на грант' : 'Срок подачи';
