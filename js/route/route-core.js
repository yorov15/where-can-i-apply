// Маршрут до оффера: что человеку осталось сделать, чтобы подать документы.
//
// Движок чистый: ни DOM, ни сети, ни localStorage — хранилище приходит
// аргументом, данные уже проверены и лежат в индексе программ, условиях и
// треках подготовки. Тексты и даты не сочиняются: срок берётся из данных
// программы, документы и деньги — из её условий, экзамен — из правил.
// Если данных нет, шаг не появляется, а не заполняется догадкой.
import { evaluate } from '../catalog/verdict.js';
import { testName } from '../catalog/wording.js';
import { formatDate, formatDue, daysBetween, nextIntakeLine, displayTitle } from '../lib/format.js';
import { deadlineSchedule, deadlineState, programDeadlineInstant } from '../lib/deadline.js';
import { money } from '../catalog/cost.js';
import { documentCourseStep, serviceTiming } from '../application/document-course.js';
import { isSent, statusOf, hasActionTitle, isTask, needsTaskForGoal } from '../lib/goal-status.js';
import { preparationCycle } from './week-priority.js';

export { isTask } from '../lib/goal-status.js';
import { isDone } from './route-state-core.js';
import { taskHash as hash } from '../lib/task-key.js';
const WEEK_MAX = 5;
const SOON_DAYS = 30;
const TEXT_MAX = 1200;
const PHASES = ['tests', 'inquiry', 'docs', 'money', 'apply', 'after'];
// ——— шаги ———

// Короткий заголовок из самого условия: первая часть до знака препинания,
// а если её нет — начало до границы слова с «…». Раньше длинное условие
// получало общий заголовок по виду, и у 273 программ в плане стояло
// несколько одинаковых «Проверить расходы…». Полный текст остаётся в detail.
const TITLE_MAX = 80;
export function clipTitle(text) {
  // Условия на карточке идут подряд, поэтому текст бывает начат с «Но» или
  // «Или»; отдельным делом такое начало читается как обрывок.
  const value = String(text ?? '').trim().replace(/^(?:Но|Или|Зато|Однако)\s+(.)/, (_, first) => first.toUpperCase());
  if (value.length <= TITLE_MAX) return value;
  const stops = ['. ', '; ', ' — ', ': ', ', '].map(mark => value.indexOf(mark)).filter(at => at >= 15 && at <= 72);
  if (stops.length) return value.slice(0, Math.min(...stops));
  const cut = value.lastIndexOf(' ', 60);
  return `${value.slice(0, cut > 20 ? cut : 60).replace(/[,;:—\s]+$/, '')}…`;
}

function makeStep(program, { phase, kind, title, detail = '', due = null, track = null }) {
  const action = clipTitle(title);
  return {
    id: `${program.id}:${kind}:${hash(title)}`,
    phase,
    kind,
    title: action,
    sourceTitle: title,
    detail: action === title ? detail : [title, detail].filter(Boolean).join('\n'),
    due,
    track,
  };
}

// «или» — та же связка, что в текстах причин; здесь своя, чтобы не тащить
// из wording.js больше одного имени.
function joinOr(items) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} или ${items.at(-1)}`;
}

const optionText = (option) => (option.min == null
  ? testName(option.test)
  : `${testName(option.test)} от ${option.min}`);

// Код трека не совпадает с кодом экзамена из правил: IELTS → ielts, а две
// шкалы TOEFL ведут в один трек toefl. Коды вроде mext/eju в правилах не
// встречаются — они приходят только из prepared.tests и в этой карте не
// нужны.
const TRACK_OF = {
  IELTS: 'ielts',
  TOEFL_IBT: 'toefl',
  TOEFL_IBT_2026: 'toefl',
  DUOLINGO: 'duolingo',
  SAT: 'sat',
  ACT: 'act',
  TOPIK: 'topik',
  HSK: 'hsk',
};

// Вид экзамена: альтернативы одного вида — один шаг с «или», как anyOf в
// правилах. Иначе IELTS, TOEFL и Duolingo выглядели бы тремя отдельными
// делами, хотя человеку нужен один сертификат.
const TRACK_GROUP = {
  ielts: 'english',
  toefl: 'english',
  duolingo: 'english',
  pte: 'english',
  sat: 'standard',
  act: 'standard',
  eju: 'standard',
  // NUET и тест UCA — не отдельные обязанности, а замена SAT/ACT: вуз
  // принимает один из них на выбор, и человеку нужен один шаг.
  nuet: 'standard',
  'uca-test': 'standard',
  topik: 'korean',
  hsk: 'chinese',
  jlpt: 'japanese',
  testdaf: 'german',
  dsh: 'german',
  goethe: 'german',
};

const groupOf = (code) => TRACK_GROUP[code] ?? code;
const languageGroup = (group) => ['english', 'korean', 'chinese', 'japanese', 'german', 'language'].includes(group);

const trackOf = (test) => TRACK_OF[test] ?? null;

const optionsOf = (rule) => (Array.isArray(rule?.anyOf) ? rule.anyOf : []);

// Первый вариант, для которого трек уже загружен. Если ни одного трека нет
// (UI ещё не догрузил), track остаётся null — выдумывать код нельзя.
function firstTrack(options, tracks) {
  for (const option of options) {
    const code = trackOf(option.test);
    if (code && tracks?.[code]) return code;
  }
  return null;
}

// Коды треков, которые уже названы правилами программы: их не надо
// добавлять из prepared.tests второй раз.
function ruleTrackCodes(eligibility) {
  const codes = new Set();
  for (const field of ['language', 'exam']) {
    for (const option of optionsOf(eligibility?.[field])) {
      const code = trackOf(option.test);
      if (code) codes.add(code);
    }
  }
  return codes;
}

// Условия нужного вида в порядке файла и без повторов текста: одно дело не
// должно требовать двух галочек и получать два одинаковых id.
function conditionsOf(conditions, kind) {
  const out = [];
  const seen = new Set();
  for (const condition of conditions ?? []) {
    if (condition?.kind !== kind) continue;
    if (typeof condition.ru !== 'string' || !condition.ru.trim()) continue;
    if (seen.has(condition.ru)) continue;
    seen.add(condition.ru);
    out.push(condition);
  }
  return out;
}

// Экзамены: по шагу на поле language/exam, но только если evaluate по нему
// не pass. Pass означает, что сертификат уже подходит: ни причины, ни шага.
// У любого правила-экзамена альтернативы лежат в anyOf, поэтому один шаг
// закрывает всё поле сразу, а варианты перечисляются в detail.
function testSteps({ program, gaps, prepared, tracks, conditions }) {
  const steps = [];
  for (const field of ['language', 'exam']) {
    const rule = program.eligibility?.[field] ?? null;
    const options = optionsOf(rule);
    const gap = gaps.find((reason) => reason.field === field);
    if (!gap || !options.length) continue;
    const variants = options.map(optionText);
    steps.push({ ...makeStep(program, {
      phase: 'tests',
      kind: 'test',
      title: `Сдать ${optionText(options[0])}`,
      detail: `${rule.advisory === true ? 'Программа советует' : 'Подойдёт'} ${joinOr(variants)}.`,
      track: firstTrack(options, tracks),
    }), testGroup: groupOf(trackOf(options[0].test)) ?? field, options });
  }

  // Проверенная разметка документов: сертификат может требоваться даже
  // при рекомендованном пороге. Сохраняем условные пути и альтернативы
  // дословно; названия экзаменов из свободного текста не угадываем.
  const taggedGroups = new Set();
  for (const condition of conditionsOf(conditions, 'documents')) {
    const requirement = condition.test;
    if (!requirement?.group || !requirement.title) continue;
    const field = requirement.group === 'standard' ? 'exam' : 'language';
    const rule = program.eligibility?.[field];
    // Явно названный выбор одного результата в комплекте. Название трека,
    // рекомендация, документы по запросу и экзамен после заявки не подходят.
    const documentedChoice = /^Выбрать\s/u.test(requirement.title)
      && /^(?:Официальный результат вступительного экзамена \(один из\):|Официальный сертификат по английскому языку \(один из\):|Официальный результат как минимум одного стандартизированного теста(?=[\s.,:;]|$)|Нужен минимум один официальный результат стандартизированного теста(?=[\s.,:;]|$))/u.test(condition.ru)
      && !/(?:необязательн|при наличии|по желанию|после (?:подачи|оплаты|зачисления)|только для|если )/iu.test(condition.ru);
    const alreadyMet = optionsOf(rule).length > 0 && rule?.advisory !== true && !gaps.some((item) => item.field === field);
    const examChoice = documentedChoice && rule?.optional !== true && !alreadyMet ? requirement.title.replace(/^Выбрать/u, 'Выбери') : null;
    taggedGroups.add(requirement.group);
    const same = steps.find((step) => step.testGroup === requirement.group
      || (requirement.group === 'language' && languageGroup(step.testGroup)));
    if (same) {
      // Идентичность уже существующего шага остаётся привязана к правилу,
      // даже если уточняем его заголовок из проверенных условий.
      same.title = requirement.title;
      same.detail = [same.detail, condition.ru].filter(Boolean).join(' ');
      if (examChoice) same.examChoice = examChoice;
      continue;
    }
    const code = (prepared?.tests ?? []).find((code) => groupOf(code) === requirement.group && tracks?.[code]);
    steps.push({ ...makeStep(program, {
      phase: 'tests', kind: 'test', title: requirement.title,
      detail: condition.ru, track: code ?? null,
    }), testGroup: requirement.group, ...(examChoice ? { examChoice } : {}) });
  }

  // Трек, которого в правилах нет: программе он нужен (файл подготовки
  // сверен руками), а правило об этом молчит. Название берём из трека, не
  // из головы; пока трек не загружен, шага нет — его добавит перезагрузка.
  // Один вид экзамена — один шаг: IELTS и TOEFL в нём альтернативы, а не
  // два разных дела.
  const inRules = ruleTrackCodes(program.eligibility);
  const ruledGroups = new Set([...inRules].map(groupOf));
  const extras = (prepared?.tests ?? [])
    .filter((code) => !inRules.has(code) && !taggedGroups.has(groupOf(code))
      && !ruledGroups.has(groupOf(code))
      && !(taggedGroups.has('language') && languageGroup(groupOf(code))) && tracks?.[code]?.name);
  const groups = new Map();
  for (const code of extras) {
    const key = groupOf(code);
    groups.set(key, [...(groups.get(key) ?? []), code]);
  }
  for (const codes of groups.values()) {
    const names = codes.map((code) => tracks[code].name);
    const join = joinOr(names);
    steps.push({ ...makeStep(program, {
      phase: 'tests',
      kind: 'test',
      title: `Проверить, нужен ли ${names[0]}`,
      detail: `Есть трек подготовки: ${join}. Обязательность и принимаемый формат сверь в условиях программы.`,
      track: codes[0],
    }), referenceOnly: true, testGroup: groupOf(codes[0]) });
  }
  return steps;
}

// Одиннадцатилетняя школа: правила говорят про число лет школы только
// через отказ или «не измерено», и решает это приёмная комиссия. Обходные
// пути — текстовые условия kind='workaround': заголовок — сам текст
// условия, ни одного нового слова.
function inquirySteps({ program, gaps, profile, conditions, page }) {
  const steps = [];
  const schoolYears = gaps.find((reason) => reason.field === 'schoolYears');
  const askable = schoolYears
    && (schoolYears.status === 'fail' || schoolYears.status === 'unknown');
  if (askable && profile?.schoolYears === 11) {
    steps.push({ ...makeStep(program, {
      phase: 'inquiry',
      kind: 'inquiry',
      title: 'Уточнить у приёмной комиссии, принимают ли 11-летнюю школу',
      detail: 'Найди на странице приёма адрес приёмной комиссии (Contact, Admissions office). Напиши коротко: страна, сколько лет школы, год выпуска, и спроси, засчитают ли такой аттестат или нужен подготовительный год. Ответ сохрани.',
    }), links: pageLinks(page) });
  }
  for (const condition of conditionsOf(conditions, 'workaround')) {
    steps.push({ ...makeStep(program, {
      phase: 'inquiry',
      kind: 'inquiry',
      title: condition.ru,
    }), links: pageLinks(page) });
  }
  return steps;
}

const DOCS_FALLBACK = 'Запросить список документов на странице приёма';
const MONEY_FALLBACK = 'Уточнить плату за подачу на странице приёма';

// Что присылают уже зачисленные: в декабре это не дело и срок подачи к нему
// не относится, поэтому такие бумаги уходят в «После подачи».
export const AFTER_ADMISSION = /только для зачисленн|всем зачисленным|^после зачисления|после зачисления досыла|после выпуска нужно дослать|поступающий обязан прислать до конца|итоговый (?:табель|транскрипт)[^.]{0,40}(?:после (?:окончания|зачисления)|в июне|как только)/iu;
const docPhase = (condition) => (AFTER_ADMISSION.test(condition.ru)
  || /^После предварительного решения POSTECH:/u.test(condition.ru) ? 'after' : 'docs');

// Документы: по шагу на условие, один и тот же текст — одна галочка.
// null — условия ещё не приехали. Врать «документов нет» нельзя, а
// перезапросить их может только UI: ждём его и шагов не строим.
function documentSteps({ program, conditions, documents: library, page, profile, today }) {
  if (conditions === null) return [];
  const documents = conditionsOf(conditions, 'documents');
  if (documents.length) {
    return documents.filter((condition) => !condition.test).flatMap((condition) => {
      if (!condition.doc) return [{ ...makeStep(program, {
        phase: docPhase(condition),
        kind: 'document',
        title: condition.ru,
        detail: 'Это пункт из списка документов программы. Выясни, кто готовит бумагу (ты, школа или учитель), и попроси заранее.',
      }), links: pageLinks(page) }];
      const primary = { code: condition.doc, title: condition.docTitle, variant: condition.docVariant };
      const phase = docPhase(condition);
      return [primary, ...(condition.docExtras ?? [])]
        .map(reference => {
          const instruction = library?.[reference.code];
          const title = reference.title ?? instruction?.title ?? 'Проверить требования к документу';
          const wait = instruction?.waitDays;
          const guidance = instruction ? [instruction.where, `Кто готовит: ${instruction.who}.`,
            wait == null ? 'Срок изготовления: уточни у того, кто выдаёт документ.'
              : `Срок изготовления: около ${wait} дней (оценка).`] : ['Инструкция не загрузилась. Требования программы приведены ниже; попробуй загрузить маршрут ещё раз.'];
          const guide = documentCourseStep({ reference, primary, condition: condition.ru, instruction, profile, today });
          if (guide?.issuer) guidance.push(guide.issuer);
          if (guide?.local) guidance.push(guide.local.note, serviceTiming(guide.local.wait));
          return { ...makeStep(program, { phase, kind: 'document', title,
            detail: [...guidance, `Требование программы: ${condition.ru}`].join('\n') }),
            ...(phase === 'docs' && guide ? { documentCourse: guide } : {}),
            documentCode: reference.code, documentVariant: reference.variant ?? '', conditionText: condition.ru,
            documentGuidance: guidance.join('\n'),
            docSource: guide?.local?.source ?? instruction?.source ?? null,
            ...(guide?.local ? { docServiceSource: true } : {}),
            docSourceIsExample: Boolean(!guide?.local && instruction?.source?.program && instruction.source.program !== program.id),
            links: pageLinks(page) };
        });
    });
  }
  return [{ ...makeStep(program, { phase: 'docs', kind: 'document', title: DOCS_FALLBACK,
    detail: 'Открой страницу приёма и найди раздел про документы (Required documents, Application documents, How to apply). Выпиши список и отметь, что у тебя уже есть.' }),
  links: pageLinks(page) }];
}

// Деньги. Дело — только взнос за подачу с названной суммой. Остальные
// денежные условия (плата за учёбу, стипендии, условия скидок) — сведения,
// а не дела: их собираем в один шаг со списком. Старые отметки по каждому
// такому условию переносятся через legacyIds.
const MONEY_INFO_TITLE = 'Разобраться с деньгами: плата за учёбу, стипендия, условия';
function moneySteps({ program, conditions, page }) {
  const all = conditionsOf(conditions, 'money');
  if (!all.length) {
    return [{ ...makeStep(program, { phase: 'money', kind: 'fee', title: MONEY_FALLBACK,
      detail: 'Открой страницу приёма и найди раздел про оплату (Application fee, Tuition, Scholarships). Запиши сумму взноса и срок оплаты.' }),
    links: pageLinks(page) }];
  }
  const paid = all.filter((condition) => Number(condition.fee?.amount) > 0);
  const steps = paid.map((condition) => ({ ...makeStep(program, { phase: 'money', kind: 'fee', title: condition.ru }),
    title: `Оплатить взнос за подачу: ${money(condition.fee.amount, condition.fee.currency)}`,
    detail: condition.ru,
    links: [...sourceLink('Где вуз пишет о взносе', condition.fee.source), ...pageLinks(page)] }));
  const info = all.filter((condition) => !paid.includes(condition));
  if (info.length === 1) steps.push({ ...makeStep(program, { phase: 'money', kind: 'fee', title: info[0].ru }),
    title: MONEY_INFO_TITLE, detail: info[0].ru, referenceOnly: true, links: pageLinks(page) });
  if (info.length > 1) {
    const legacyIds = info.map((condition) => makeStep(program, { phase: 'money', kind: 'fee', title: condition.ru }).id);
    steps.push({ id: `${program.id}:fee:${hash('money-info')}`, phase: 'money', kind: 'fee',
      title: MONEY_INFO_TITLE, sourceTitle: MONEY_INFO_TITLE,
      detail: info.map((condition) => `• ${condition.ru}`).join('\n'),
      due: null, track: null, referenceOnly: true, legacyIds, mergedTexts: info.map((condition) => condition.ru), links: pageLinks(page) });
  }
  return steps;
}

// Ссылки шага: откуда условие и где действовать. Только адреса из данных
// программы, ничего не подставляем.
function sourceLink(label, source) {
  return source?.url ? [{ label, url: source.url, lastVerified: source.lastVerified ?? null }] : [];
}
function pageLinks(page) {
  return sourceLink('Страница приёма вуза', page?.applyUrl ? { url: page.applyUrl, lastVerified: page.source?.lastVerified } : null);
}
function applyLinks(page) {
  const routes = (page?.applyChannel?.routes ?? []).filter((route) => route?.url && route?.name);
  const channel = routes.map((route) => ({ label: `Где подать: ${route.name}`, url: route.url, lastVerified: route.source?.lastVerified ?? null }));
  return [...channel, ...pageLinks(page).filter((link) => !channel.some((item) => item.url === link.url))];
}

// Срок подачи — единственный шаг с датой. Ожидаемая дата помечается:
// на неё нельзя опираться как на объявленную. Без «сегодня» закрытость
// срока не утверждаем: в guard-вызовах today нет, а соврать про закрытый
// приём дороже, чем попросить сверить дату.
function applyStep(context) {
  return { ...applyStepBase(context), links: applyLinks(context.page) };
}

function applyStepBase({ program, today, timing }) {
  const deadline = program.deadline ?? null;
  const { day, clock } = deadlineSchedule(deadline, timing);
  const displayed = day ? formatDue(day, clock) : '';
  const state = today ? deadlineState(deadline, today, timing) : null;
  if (day && state !== 'closed') {
    const expected = deadline.confidence !== 'confirmed';
    return makeStep(program, {
      phase: 'apply',
      kind: 'apply',
      title: `Подать заявку до ${displayed}`,
      detail: today == null
        ? 'дату сверь на сайте программы'
        : expected
          ? 'дата ожидаемая: вуз ещё не объявил её на этот цикл'
          : 'дата подтверждена',
      due: day,
      ...(programDeadlineInstant(deadline) !== null ? { dueAt: deadline.closesAt } : {}),
    });
  }
  if (day) {
    return makeStep(program, {
      phase: 'apply',
      kind: 'apply',
      title: `Приём закрыт ${displayed}`,
      detail: nextIntakeLine(deadline, today) ?? '',
    });
  }
  return makeStep(program, {
    phase: 'apply',
    kind: 'apply',
    title: 'Срок подачи не объявлен — следи за страницей приёма',
  });
}

function buildSteps(context) {
  const steps = [
    ...testSteps(context),
    ...inquirySteps(context),
    ...documentSteps(context),
    ...moneySteps(context),
    applyStep(context),
  ];
  return steps.map((step) => ({ ...step,
    done: isDone(context.state, step.id) || (step.legacyIds ?? []).some((id) => isDone(context.state, id)) }));
}

// ——— маршрут ———

function deadlineOf(program, today, timing) {
  const deadline = program.deadline ?? null;
  const { day: closes, clock } = deadlineSchedule(deadline, timing);
  const state = deadlineState(deadline, today, timing);
  // Просроченный срок — не «минус семь дней»: дней до него больше нет.
  const daysLeft = closes && today && state !== 'closed'
    ? daysBetween(today, closes)
    : null;
  // Оценка следующего набора — готовой строкой, чтобы «Мой путь» и текст
  // для родителя говорили её теми же словами, что и каталог.
  const next = state === 'closed' && today ? nextIntakeLine(deadline, today) : null;
  return { closes, confidence: deadline?.confidence ?? null, state, daysLeft, next, ...(clock ? { clock, sourceDay: deadline.closes } : {}) };
}

// Неделя — не второй маршрут, а его первые пять дел: сначала дела программы с
// ближайшим сроком. Подача встаёт в конец списка, когда до неё меньше месяца,
// и на место дел программы, когда больше в ней делать нечего.
// Берём явные действия. Описательные условия остаются в полном маршруте,
// экзамен на месяцы нельзя выдавать за дело на ближайшую неделю.
// Вузы часто называют документ без глагола («Личное эссе», «Две рекомендации»).
// Если действий с документами у программы нет, берём такие: иначе программа с
// ближайшим сроком молчала бы, а «Сейчас» показывало дело далёкой.
// Кроме того, что делать рано, необязательно или не бумага.
const NOT_NOW = /необязательн|нельзя|только для зачисленных|по запросу|только если|^Если\s|^Результат|^Сертификат/iu;

const isAction = (step) => hasActionTitle(step.title)
  && (!step.sourceTitle || step.sourceTitle === step.title || hasActionTitle(step.sourceTitle));
const isNamedDocument = (step) => step.kind === 'document' && !NOT_NOW.test(step.title) && !NOT_NOW.test(step.sourceTitle ?? '');

// goals — только те, куда заявка ещё не подана.
export function weekOf(steps, goals, today = null) {
  const closesOf = ({ deadline }) => (deadline?.closes && deadline.state !== 'closed' ? deadline.closes : '9999');
  const ordered = [...goals].sort((a, b) => closesOf(a).localeCompare(closesOf(b)));
  const byPhase = (a, b) => PHASES.indexOf(a.phase) - PHASES.indexOf(b.phase);
  const soon = (step) => step.due && today && daysBetween(today, step.due) >= 0 && daysBetween(today, step.due) <= SOON_DAYS;
  const open = steps.filter((step) => !step.done && isTask(step));
  const week = new Set();
  ordered.forEach((goal, order) => {
    // У маршрута одной программы programIds нет: все шаги её.
    const own = open.filter((step) => !step.programIds || needsTaskForGoal(step, goal.id));
    const paper = own.filter((step) => step.kind !== 'apply' && step.kind !== 'test' && step.phase !== 'after');
    const actions = paper.filter(isAction);
    const named = actions.some((step) => step.kind === 'document') ? [] : paper.filter(isNamedDocument);
    const tasks = [...actions, ...named].sort(byPhase);
    const apply = own.find((step) => step.kind === 'apply' && step.due);
    const last = apply && !tasks.length && (soon(apply) || (order === 0 && own.every((step) => step === apply)));
    for (const step of last ? [apply] : tasks) week.add(step);
  });
  const applications = open.filter((step) => step.kind === 'apply' && !week.has(step) && soon(step)
    && (!step.programIds || goals.some((goal) => step.programIds.includes(goal.id))))
    .sort((a, b) => a.due.localeCompare(b.due)).slice(0, WEEK_MAX);
  return [...[...week].slice(0, WEEK_MAX - applications.length), ...applications];
}

function statsOf(steps) {
  const total = steps.length;
  const done = steps.filter((step) => step.done).length;
  const percent = total ? Math.round((done / total) * 100) : 0;
  return { total, done, percent: Math.min(100, Math.max(0, percent)) };
}

export function buildRoute({
  program,
  conditions = null,
  profile = null,
  today = null,
  timing,
  prepared = null,
  tracks = null,
  documents: documentLibrary = null,
  state = null,
  page = null,
} = {}) {
  const verdict = evaluate(profile, program, today);
  const goal = {
    name: program.name?.ru ?? program.id,
    country: program.hostCountry ?? null,
    kind: program.kind ?? null,
    deadline: deadlineOf(program, today, timing),
    coverage: program.coverage ?? null,
  };
  const context = {
    program,
    conditions,
    profile,
    today,
    timing,
    prepared,
    tracks,
    documents: documentLibrary,
    state,
    page,
    gaps: verdict.reasons,
    gapNotes: conditionsOf(conditions, 'documents')
      .filter((condition) => condition.test?.group === 'english'
        && verdict.reasons.some((reason) => reason.field === 'language'))
      .map((condition) => condition.ru),
  };
  const graduationBlocked = verdict.reasons.some(reason => reason.field === 'graduationYear'
    && reason.status === 'fail' && reason.code === 'graduationYear.after-cycle');
  const prepOnly = !isSent(statusOf(state, program.id).status)
    && preparationCycle({ profile, program, deadline:goal.deadline, today, conditions, graduationBlocked });
  const steps = buildSteps(context).map(step => prepOnly ? { ...step, referenceOnly:true } : step);
  return {
    id: program.id,
    prepared: Boolean(prepared),
    // false значит: условия ещё не приехали, и UI должен их перезапросить.
    conditionsLoaded: conditions !== null,
    // Выпуск позже этого набора: экраны не выдают его срок за срок ученика.
    goal: prepOnly ? { ...goal, prepOnly } : goal,
    // Причины — ровно то, что сказал evaluate: своих формулировок о том,
    // чего не хватает, маршрут не придумывает.
    gaps: verdict.reasons,
    gapNotes: context.gapNotes,
    steps,
    week: weekOf(steps, [goal], today),
    applyNotes: conditionsOf(conditions, 'steps').map((condition) => condition.ru),
    notes: prepared?.note ? [prepared.note] : [],
    stats: statsOf(steps),
  };
}

// ——— текст для родителя ———

const clip = (text, max) => {
  const value = String(text ?? '');
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
};

function deadlineText(deadline) {
  if (!deadline?.closes) return 'не объявлен';
  if (deadline.state === 'closed') {
    const closed = `приём закрыт ${formatDue(deadline.closes, deadline.clock)}`;
    return deadline.next ? `${closed}. ${deadline.next}` : closed;
  }
  const tail = deadline.confidence === 'confirmed' ? '' : ' (ожидаемая дата)';
  return `до ${formatDue(deadline.closes, deadline.clock)}${tail}`;
}

// Текст для мессенджера: цель, срок, чего не хватает, первые дела недели и
// счёт. Адреса сайта здесь нет — в индексе его тоже нет, а придумывать
// ссылку нельзя. Длинные заголовки условий подрезаются: родитель читает
// абзац, а не файл условий.
export function routeText(route) {
  const goal = route?.goal ?? {};
  const steps = route?.steps ?? [];
  const week = route?.week ?? [];
  const stats = route?.stats ?? { done: 0, total: 0 };
  const lines = [
    route?.goals?.length > 1
      ? `Цели: ${clip(route.goals.map(goal => goal.name.split(' — ')[0]).join('; '), 360)}`
      : `Цель: ${clip(goal.name ?? '—', 240)}`,
    `Срок: ${deadlineText(goal.deadline)}`,
  ];
  const missing = steps
    .filter((step) => !step.done && (step.phase === 'tests' || step.phase === 'inquiry'))
    .slice(0, 3);
  if (missing.length) {
    lines.push(`Чего не хватает: ${missing.map((step) => clip(step.title, 100)).join('; ')}.`);
  }
  const now = week.slice(0, 3);
  if (now.length) {
    lines.push(`Сейчас: ${now.map((step, i) => `${i + 1}. ${clip(step.title, 90)}`).join('; ')}.`);
  }
  lines.push(`Сделано ${stats.done} из ${stats.total}.`);
  const text = lines.join('\n');
  return text.length <= TEXT_MAX ? text : `${text.slice(0, TEXT_MAX - 1)}…`;
}
