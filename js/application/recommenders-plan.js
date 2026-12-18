// Рекомендательные письма: где программа их просит, кого ты просишь и когда.
// Чистые функции без DOM. Экран — recommenders-view.js.
//
// Детектор читает пункты условий с kind «documents» — тот же список, из
// которого собирается раздел документов. Признак письма берём из русского
// текста пункта (его писали мы, по цитате), а цитату показываем дословно.
// Число писем — только если оно стоит в самой цитате.

export const RECOMMENDER_STATUSES = [
  ['planned', 'Просьба ещё не отправлена'],
  ['asked', 'Просьба отправлена'],
  ['agreed', 'Согласие получено'],
  ['sent', 'Письмо отправлено'],
];
export const DEFAULT_LEAD_WEEKS = 6;
export const MAX_LEAD_WEEKS = 20;
export const MAX_RECOMMENDERS = 12;
export const REMIND_DAYS = 7;
const MAX_GOALS = 8;

export const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export const safeKey = key => typeof key === 'string' && key.length > 0 && key.length <= 200
  && !['__proto__', 'constructor', 'prototype'].includes(key);
export const day = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(`${value}T00:00:00Z`))
  && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const line = (value, max) => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
export const isStatus = code => RECOMMENDER_STATUSES.some(([id]) => id === code);
const shift = (iso, days) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
export const shortName = name => String(name ?? '').split(' — ')[0].trim();

// ——— детектор ———

// Слово о письме. «Рекомендаци» ловит и «рекомендация», и «рекомендации».
const LETTER = /рекомендательн|рекомендаци|референс/i;
// Не письмо о тебе: «по рекомендации вуза/посольства», «настоятельная
// рекомендация» сдать экзамен, «оценивают наравне с … рекомендациями».
const NOT_LETTER = [/саморекомендац\S*/gi, /по\s+рекомендации\s+\S+/gi, /настоятельн\S*\s+рекомендаци\S*/gi, /наравне\s+с[^.;]*/gi];
const NOT_REQUIRED = /не\s+требуются|не\s+используются|не\s+рассматриваются|просят\s+не\s+присылать/i;
// «Вторую можно добавить по желанию» — первое письмо всё равно нужно.
const EXTRA_OPTIONAL = /(?:вторую|третью|ещё\s+одну)[^.;]{0,40}(?:по\s+желанию|можно)/i;
const CONDITIONAL = /только\s+(?:при|для|если)|для\s+стипендии|если\s+потребуется|может\s+(?:её\s+|ее\s+)?(?:потребовать|запросить)|некоторые\s+направления|для\s+отдельных\s+программ|для\s+school\s+of|для\s+пути\s+без|отдельным\s+абитуриентам/i;
const OPTIONAL = /по\s+желанию|необязательн|не\s+обязательн|на\s+выбор|если\s+есть|при\s+наличии|если\s+применимо|добровольно|может\s+дополнительно|можно\s+добавить|дополнительн\S*\s+рекомендаци|прочие\s+документы/i;
const QUOTE_MENTIONS = /recommend|referee|reference|teacher\s+evaluation|推荐|推薦|추천서|рекомендательн/i;

const NUMBERS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5 };
const NOUN = String.raw`(?:letters?\s+of\s+(?:recommendation|reference)|(?:recommendation|reference)\s+letters?|teacher\s+evaluations?|recommendations?|references?|referees?|recommenders?)\b`;
const WORD = String.raw`(?:a|an|one|two|three|four|five)`;
// «two recommendation letters», «one counselor recommendation», «up to two …».
const BEFORE = new RegExp(String.raw`\b(at\s+least\s+|up\s+to\s+)?(${WORD})\s+((?:[\w()/-]+\s+){0,3}?)${NOUN}`, 'gi');
// «Teacher recommendations: Two are required», «… Please request at least two.»
const AFTER = new RegExp(String.raw`${NOUN}[^.]{0,40}?\b(at\s+least\s+|up\s+to\s+)?(one|two|three|four|five)(?=\s+(?:are|is)\b|\s*\.|\s*$)`, 'gi');
const PAREN = new RegExp(String.raw`${NOUN}\s*\((\d)\)`, 'gi');
const CHINESE = /推荐信\s*(\d|一|二|两)\s*份/;

const modifier = text => /least/i.test(text ?? '') ? 'atLeast' : /up/i.test(text ?? '') ? 'upTo' : 'exact';

// Число писем из одной цитаты. Цифры без скобок не берём: в списках
// документов это номер пункта («12 Letter of Recommendation»).
export function countInQuote(quote) {
  const text = String(quote ?? '');
  const chinese = text.match(CHINESE);
  if (chinese) return { n: { 一: 1, 二: 2, 两: 2 }[chinese[1]] ?? Number(chinese[1]), mod: 'exact' };
  const totals = [], parts = [];
  for (const match of text.matchAll(PAREN)) totals.push({ n: Number(match[1]), mod: 'exact' });
  for (const match of text.matchAll(AFTER)) totals.push({ n: NUMBERS[match[2].toLowerCase()], mod: modifier(match[1]) });
  for (const match of text.matchAll(BEFORE)) {
    const item = { n: NUMBERS[match[2].toLowerCase()], mod: modifier(match[1]) };
    // Без уточнения («two recommendation letters») — это итог; с уточнением
    // («one counselor recommendation and two teacher …») — части итога.
    const qualified = Boolean(match[3].trim());
    // «an essay or recommendation letters» — не число писем.
    if (qualified && /^an?$/i.test(match[2])) continue;
    (qualified ? parts : totals).push(item);
  }
  const n0 = totals.filter(item => item.n > 0 && item.n <= 5);
  if (n0.length) return n0.reduce((best, item) => item.n > best.n ? item : best);
  const p0 = parts.filter(item => item.n > 0 && item.n <= 5);
  if (!p0.length) return null;
  return { n: p0.reduce((sum, item) => sum + item.n, 0), mod: p0.some(item => item.mod === 'upTo') ? 'upTo' : p0.some(item => item.mod === 'atLeast') ? 'atLeast' : 'exact' };
}

function needOf(text) {
  if (NOT_REQUIRED.test(text)) return 'notRequired';
  if (OPTIONAL.test(text) && !EXTRA_OPTIONAL.test(text)) return 'optional';
  if (CONDITIONAL.test(text)) return 'conditional';
  return 'required';
}

// Куда отправлять письмо — только если это сказано в тексте пункта.
const CHANNELS = [
  ['commonapp', /common\s*app/i],
  ['ucas', /ucas/i],
  ['mail', /почтой/i],
  ['sealed', /запечатан/i],
  ['portal', /онлайн|через\s+(?:онлайн-)?систем|по\s+ссылке|через\s+портал|(?<!не\s)загружа/i],
];

export function isLetterCondition(condition, kinds = ['documents']) {
  if (!kinds.includes(condition?.kind) || typeof condition.ru !== 'string') return false;
  const text = NOT_LETTER.reduce((rest, pattern) => rest.replace(pattern, ' '), condition.ru);
  return LETTER.test(text);
}

// Запасной путь: письмо названо только в общем пункте «нужно» или «шаги».
// Берём его, лишь когда о письме говорит и сама цитата.
const fallback = condition => isLetterCondition(condition, ['must', 'steps']) && QUOTE_MENTIONS.test(condition.evidence ?? '');

// Что программа говорит о рекомендательных письмах, или null, если ничего.
// need: required → conditional → optional → notRequired (по самому строгому пункту).
export function detectRecommendations(program) {
  const conditions = program?.textConditions ?? [];
  let picked = conditions.filter(condition => isLetterCondition(condition));
  if (!picked.length) picked = conditions.filter(fallback);
  const items = picked.map(condition => {
    const count = countInQuote(condition.evidence);
    return { ru: condition.ru, evidence: typeof condition.evidence === 'string' ? condition.evidence : '',
      need: needOf(condition.ru), count, quoteMentions: QUOTE_MENTIONS.test(condition.evidence ?? '') };
  });
  if (!items.length) return null;
  const order = ['required', 'conditional', 'optional', 'notRequired'];
  const need = order.find(code => items.some(item => item.need === code));
  // Общее число — только когда каждый обязательный пункт назвал своё число.
  // Иначе «2» из одного пункта выглядело бы итогом, а консультант из другого
  // пункта потерялся бы.
  const main = items.filter(item => item.need === need);
  const count = main.every(item => item.count) && need !== 'notRequired'
    ? main.length === 1 ? main[0].count : { n: main.reduce((sum, item) => sum + item.count.n, 0), mod: main.some(item => item.count.mod !== 'exact') ? 'atLeast' : 'exact' }
    : null;
  const text = items.filter(item => item.need !== 'notRequired').map(item => item.ru).join(' ');
  let channels = CHANNELS.filter(([, pattern]) => pattern.test(text)).map(([code]) => code);
  // Common App и UCAS — сами онлайн-системы; третий способ к ним не добавляем.
  if (channels.includes('commonapp') || channels.includes('ucas')) channels = channels.filter(code => code !== 'portal');
  return { need, count, items, channels };
}

// Для блокировки подачи мало того, что вуз где-то перечислил письма:
// конкретная цитата должна привязать их к отправке заявки.
const WITH_FILING = /\b(?:before\s+(?:(?:the\s+applicant|you)\s+)?(?:submitting|submit)\s+(?:(?:the|your|an)\s+)?application|(?:as\s+part\s+of|along\s+with|with)\s+(?:the|your)\s+(?:completed\s+)?application|cannot\s+submit[^.;]{0,65}\buntil)\b/iu;
const SEPARATE = /\b(?:after\s+submi\w*|on\s+request|if\s+requested|optional|not\s+required|may\s+(?:include|submit|attach|send))\b/iu;

// Для недельного курса одного пересказа мало: берём только цитаты,
// пропущенные сборкой из утверждённых условий самой программы.
const REFEREE_EMAIL_ONLY = /\bonly required to provide their referee's email address in the online application form\.[^.!?]*\bno need to upload or submit the recommendation letter\b/iu;
const SCHOOL_UCAS_REFERENCE = /link your application to your school\/college so that they can provide support, including adding your reference/iu;

export function recommendationCourse(conditions, state, goalId) {
  const proof = (conditions ?? []).map(condition => condition.recommendationEvidence ?? '');
  if (proof.some(evidence => REFEREE_EMAIL_ONLY.test(evidence))) return {
    need: 'required', beforeFiling: true, mode: 'referee-contact', label: 'Контакт рекомендателя',
    timing: 'В заявке нужен email рекомендателя. Самостоятельно загружать или отправлять письмо на этапе подачи не нужно.',
    modules: [
      { id: 'ask', title: 'Согласуй email рекомендателя', minutes: 10,
        hint: 'Попроси разрешение указать рабочий адрес, объясни, для какой стипендии подаёшься. Не заказывай письмо для загрузки.' },
      { id: 'status', title: 'Сверь email рекомендателя в заявке', minutes: 10,
        hint: 'Перенеси согласованный адрес в форму и проверь написание. Передай памятку только по запросу: название стипендии, ссылка из официального письма и два примера работы, которую учитель видел. Если организатор укажет срок ответа, вместе с памяткой передай этот срок рекомендателю. Без письма отдельный срок ответа не подтверждён. Сам письмо не загружай.' },
    ],
  };
  if (proof.some(evidence => SCHOOL_UCAS_REFERENCE.test(evidence))) return {
    need: 'conditional', beforeFiling: false, mode: 'school-reference', label: 'Рекомендация через школу в UCAS',
    timing: 'Если школа сопровождает заявку, она добавит рекомендацию. При самостоятельной подаче проверь порядок у UCAS; отдельный срок рекомендации не назван.',
    modules: [{ id: 'ask', title: 'Уточни у школы, как добавить рекомендацию в UCAS', minutes: 15,
      hint: 'Если школа сопровождает заявку, попроси код школы (buzzword), передай учителю выбранные курсы, свой срок и два примера учебной работы (например, исследование и его итог). Попроси подтвердить, что школа добавила рекомендацию. Если подаёшься сам, отдельно сверь у UCAS, как назначить рекомендателя и проверить получение.' }],
  };
  const found = detectRecommendations({ textConditions: (conditions ?? [])
    .filter(({ recommendationEvidence }) => typeof recommendationEvidence === 'string' && QUOTE_MENTIONS.test(recommendationEvidence))
    .map(condition => ({ ...condition, evidence: condition.recommendationEvidence })) });
  if (!found || found.need === 'notRequired') return null;
  const people = recommendersOf(state).people.flatMap(person => person.goals.filter(goal => goal.goalId === goalId));
  const anyAsked = people.some(({ status }) => status !== 'planned');
  const enough = found.count && found.count.mod !== 'upTo'
    && people.filter(({ status }) => status === 'sent').length >= found.count.n;
  const requirement = found.items.find(({ need }) => need === found.need)?.ru;
  const needsTeacher = found.items.some(({ need, ru, evidence }) => need === 'required'
    && /учител[ьяеяию]|школьн\p{L}* консультант/iu.test(ru)
    && /\bteacher|school counsel/iu.test(evidence));
  const teacherOnly = needsTeacher && !/консультант|работодател|директор|организац|и\/или|либо/iu.test(requirement ?? '')
    && !/\bor\b/iu.test(found.items.find(({ ru }) => ru === requirement)?.evidence ?? '');
  const choose = found.need === 'required' ? teacherOnly ? 'Попроси учителя написать рекомендацию' : 'Попроси письмо заранее'
    : found.need === 'optional' ? 'Реши, хочешь ли добавить письмо' : 'Проверь, нужно ли тебе письмо';
  const modules = [
    { id: 'ask', title: choose, minutes: 15, skip: anyAsked || enough,
      hint: `${requirement} На сайте программы проверь, кто должен написать письмо. Если можно выбрать, попроси человека, который видел твою работу.` },
    { id: 'brief', title: teacherOnly ? 'Передай учителю памятку' : 'Передай автору письма памятку', minutes: 20, skip: enough,
      hint: 'Передай ссылку на программу, срок, способ отправки и два примера твоей работы. Не пиши письмо от имени другого человека.' },
    { id: 'status', title: 'Проверь, дошла ли рекомендация', minutes: 10, skip: enough,
      hint: 'Если ты просил письмо, проверь кабинет или спроси автора. Если ответа нет, напомни один раз и проверь, можно ли обратиться к другому человеку.' },
  ];
  const timing = (conditions ?? []).find(({ kind, ru, recommendationEvidence }) => kind === 'steps'
    && typeof ru === 'string' && /срок[^.]*рекомендац/iu.test(ru) && recommendationEvidence)?.ru;
  const beforeFiling = found.need === 'required' && found.items.some(({ need, evidence }) =>
    need === 'required' && WITH_FILING.test(evidence) && !SEPARATE.test(evidence));
  return { need: found.need, beforeFiling, modules, timing, chosen: people.length > 0 };
}

export function countLine(count) {
  if (!count) return null;
  if (count.mod === 'upTo') return `до ${count.n} ${count.n === 1 ? 'письма' : 'писем'}`;
  const word = count.n === 1 ? 'письмо' : count.n < 5 ? 'письма' : 'писем';
  return `${count.mod === 'atLeast' ? 'минимум ' : ''}${count.n} ${word}`;
}

export function needLine(found) {
  if (!found) return 'В условиях рекомендаций не нашли. Сверь на сайте программы.';
  const count = countLine(found.count);
  if (found.need === 'notRequired') return 'Программа пишет, что рекомендации не нужны.';
  if (found.need === 'optional') return count ? `По желанию: ${count}.` : 'По желанию.';
  if (found.need === 'conditional') return count ? `Только в отдельных случаях: ${count}. Смотри условие ниже.` : 'Только в отдельных случаях. Смотри условие ниже.';
  return count ? `Нужно ${count}.` : 'Нужны. Сколько — смотри условие ниже: в цитате числа нет.';
}

// ——— хранение ———

export function person(value) {
  if (!object(value) || !safeKey(value.id)) return null;
  const name = line(value.name, 120);
  if (!name) return null;
  const seen = new Set();
  const goals = (Array.isArray(value.goals) ? value.goals : []).filter(item => object(item) && safeKey(item.goalId)
    && !seen.has(item.goalId) && seen.add(item.goalId)).slice(0, MAX_GOALS)
    .map(item => ({ goalId: item.goalId, status: isStatus(item.status) ? item.status : 'planned' }));
  const entry = { id: value.id, name, role: line(value.role, 120), askedOn: day(value.askedOn) ? value.askedOn : null, goals };
  const sheet = normalizeSheet(value.sheet);
  if (sheet) entry.sheet = sheet;
  return entry;
}

// ——— шпаргалка для учителя ———
// Ответы ученика, общие для человека (не для программы). Каждое поле
// необязательное; пустые не храним, совсем пустую шпаргалку — тоже.
export const SHEET_MAX = 300;
export const SHEET_FIELDS = ['study', 'quality1', 'quality2', 'quality3', 'proud', 'more'];
export const sheetLength = value => Array.from(String(value ?? '')).length;

// Переносы строк оставляем (их ставит человек), лишние пробелы и пустые
// строки убираем. Слишком длинное обрезаем по знакам, а не выбрасываем.
function sheetText(value) {
  if (typeof value !== 'string') return '';
  const text = value.replace(/\r\n?/g, '\n').split('\n').map(part => part.replace(/[ \t\f\v\u00a0]+/g, ' ').trim())
    .filter(Boolean).join('\n');
  return Array.from(text).slice(0, SHEET_MAX).join('').trim();
}

export function normalizeSheet(value) {
  if (!object(value)) return null;
  const sheet = {};
  for (const field of SHEET_FIELDS) { const text = sheetText(value[field]); if (text) sheet[field] = text; }
  return Object.keys(sheet).length ? sheet : null;
}
export const sheetFilled = sheet => Boolean(normalizeSheet(sheet));

// Раздел мягкий: испорченную запись отбрасываем, а не весь маршрут — иначе
// одна строка в файле стёрла бы цели и работы при загрузке.
export function normalizeRecommenders(value) {
  if (!object(value)) return null;
  const ids = new Set();
  const people = (Array.isArray(value.people) ? value.people : []).map(person)
    .filter(item => item && !ids.has(item.id) && ids.add(item.id)).slice(0, MAX_RECOMMENDERS);
  const section = { people };
  if (Number.isInteger(value.leadWeeks) && value.leadWeeks >= 1 && value.leadWeeks <= MAX_LEAD_WEEKS && value.leadWeeks !== DEFAULT_LEAD_WEEKS) section.leadWeeks = value.leadWeeks;
  return people.length || section.leadWeeks ? section : null;
}

export function recommendersOf(state) {
  return normalizeRecommenders(state?.recommenders) ?? { people: [] };
}
export const leadWeeksOf = state => recommendersOf(state).leadWeeks ?? DEFAULT_LEAD_WEEKS;

// ——— сроки ———

// Наш совет: попросить за N недель до срока подачи. Не требование программы.
export function askByDate(closes, weeks = DEFAULT_LEAD_WEEKS) {
  return day(closes) && Number.isInteger(weeks) ? shift(closes, -7 * weeks) : null;
}
