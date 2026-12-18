// Редактирование рекомендателей, письма и памятки загружаются с полным приложением.
import { formatDate, daysBetween } from '../lib/format.js';
import { statusOf, isSent } from '../lib/goal-status.js';
import { askByDate,day,isStatus,object,safeKey,person,normalizeSheet,normalizeRecommenders,recommendersOf,leadWeeksOf,
  shortName,MAX_LEAD_WEEKS,MAX_RECOMMENDERS,REMIND_DAYS } from './recommenders-plan.js';
export { RECOMMENDER_STATUSES,DEFAULT_LEAD_WEEKS,MAX_LEAD_WEEKS,MAX_RECOMMENDERS,REMIND_DAYS,shortName,countInQuote,
  isLetterCondition,detectRecommendations,recommendationCourse,countLine,needLine,SHEET_MAX,SHEET_FIELDS,sheetLength,
  normalizeSheet,sheetFilled,normalizeRecommenders,recommendersOf,leadWeeksOf,askByDate } from './recommenders-plan.js';

// input — ответы формы целиком; пустые поля стирают прежние ответы.
export function setRecommenderSheet(state, id, input) {
  const section = recommendersOf(state);
  const entry = section.people.find(item => item.id === id);
  if (!entry || !object(input)) return null;
  const next = { ...entry };
  const sheet = normalizeSheet(input);
  if (sheet) next.sheet = sheet; else delete next.sheet;
  return withSection(state, { ...section, people: section.people.map(item => item.id === id ? next : item) });
}

function withSection(state, section) {
  const next = { ...state };
  const clean = normalizeRecommenders(section);
  if (clean) next.recommenders = clean; else delete next.recommenders;
  return next;
}

// Новый или изменённый рекомендатель: { id, name, role, goalIds }. У целей,
// которые уже были, статус сохраняется; новые — «ещё не попросил».
// null — если ввод не годится.
export function saveRecommender(state, input) {
  const section = recommendersOf(state);
  const old = section.people.find(item => item.id === input?.id);
  const goalIds = Array.isArray(input?.goalIds) ? input.goalIds : [];
  const entry = person({ ...old, id: input?.id, name: input?.name, role: input?.role,
    goals: goalIds.map(goalId => old?.goals.find(item => item.goalId === goalId) ?? { goalId, status: 'planned' }) });
  if (!entry) return null;
  if (!old && section.people.length >= MAX_RECOMMENDERS) return null;
  const people = old ? section.people.map(item => item.id === entry.id ? entry : item) : [...section.people, entry];
  return withSection(state, { ...section, people });
}

export function removeRecommender(state, id) {
  const section = recommendersOf(state);
  return withSection(state, { ...section, people: section.people.filter(item => item.id !== id) });
}

// Статус по одной цели. «Попросил» и дальше без даты просьбы — ставим сегодня.
export function setRecommenderStatus(state, id, goalId, status, today) {
  const section = recommendersOf(state);
  if (!isStatus(status) || !day(today)) return null;
  const entry = section.people.find(item => item.id === id);
  if (!entry || !entry.goals.some(goal => goal.goalId === goalId)) return null;
  const goals = entry.goals.map(goal => goal.goalId === goalId ? { ...goal, status } : goal);
  const askedOn = entry.askedOn ?? (status === 'planned' ? null : today);
  return withSection(state, { ...section, people: section.people.map(item => item.id === id ? { ...entry, goals, askedOn } : item) });
}

// «Попросил» сразу по всем целям, где ещё не просил (кнопка на Главной).
export function markAsked(state, id, today) {
  const section = recommendersOf(state);
  const entry = section.people.find(item => item.id === id);
  if (!entry || !day(today)) return null;
  const goals = entry.goals.map(goal => goal.status === 'planned' ? { ...goal, status: 'asked' } : goal);
  return withSection(state, { ...section, people: section.people.map(item => item.id === id ? { ...entry, goals, askedOn: entry.askedOn ?? today } : item) });
}

export function setAskedOn(state, id, date) {
  const section = recommendersOf(state);
  if (date !== '' && !day(date)) return null;
  const entry = section.people.find(item => item.id === id);
  if (!entry) return null;
  return withSection(state, { ...section, people: section.people.map(item => item.id === id ? { ...entry, askedOn: date || null } : item) });
}

export function setLeadWeeks(state, weeks) {
  if (!Number.isInteger(weeks) || weeks < 1 || weeks > MAX_LEAD_WEEKS) return null;
  const section = recommendersOf(state);
  return withSection(state, { ...section, leadWeeks: weeks });
}

const openGoal = (goal, state, today) => goal?.deadline?.closes && goal.deadline.state !== 'closed'
  && goal.deadline.closes >= today && !isSent(statusOf(state, goal.id).status);

// Дела для Главной: одно на человека, которого ещё не попросил, если до
// нашей даты «попроси до» неделя или меньше (или она уже прошла).
export function recommenderActions(state, goals, today) {
  if (!day(today)) return [];
  const weeks = leadWeeksOf(state);
  const byId = new Map((goals ?? []).map(goal => [goal.id, goal]));
  return recommendersOf(state).people.flatMap(entry => {
    const pending = entry.goals.filter(item => item.status === 'planned').map(item => byId.get(item.goalId))
      .filter(goal => openGoal(goal, state, today));
    if (!pending.length) return [];
    const askBy = pending.map(goal => askByDate(goal.deadline.closes, weeks)).sort()[0];
    if (daysBetween(today, askBy) > REMIND_DAYS) return [];
    const deadline = pending.map(goal => goal.deadline.closes).sort()[0];
    return [{ id: entry.id, name: entry.name, goalIds: pending.map(goal => goal.id),
      goalNames: pending.map(goal => shortName(goal.name)), askBy, deadline, overdue: askBy < today }];
  }).sort((a, b) => a.askBy.localeCompare(b.askBy));
}

// ——— тексты ———

const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const formatDateEn = iso => { const [y, m, d] = iso.split('-').map(Number); return `${MONTHS_EN[m - 1]} ${d}, ${y}`; };
const CHANNEL_TEXT = {
  commonapp: ['через Common App', 'through the Common App'],
  ucas: ['через UCAS', 'through UCAS'],
  mail: ['почтой', 'by post'],
  sealed: ['в запечатанном конверте с подписью', 'in a sealed envelope signed by you'],
  portal: ['через онлайн-систему программы', "through the program's online system"],
};
export function channelText(channels, lang = 'ru') {
  const index = lang === 'en' ? 1 : 0;
  const parts = (channels ?? []).filter(code => CHANNEL_TEXT[code]).map(code => CHANNEL_TEXT[code][index]);
  return parts.length ? parts.join(', ') : null;
}

// entries: [{ nameRu, nameEn, closes, channels }] — программы, для которых
// просишь письмо. Подпись оставлена пустой: имени ученика мы не храним.
export function requestText({ teacher, entries, lang = 'ru' }) {
  const list = (entries ?? []).filter(item => item && (item.nameRu || item.nameEn));
  if (lang === 'en') {
    const name = item => item.nameEn || item.nameRu;
    const when = item => item.closes ? `deadline ${formatDateEn(item.closes)}` : 'deadline not announced yet';
    const how = item => channelText(item.channels, 'en') ? `send ${channelText(item.channels, 'en')}` : 'I will confirm how to send it';
    const body = list.length === 1
      ? [`I am applying to ${name(list[0])} (${when(list[0])}). The program asks for a recommendation letter. Would you be willing to write one for me?`,
        `How to send it: ${channelText(list[0].channels, 'en') ?? 'I will confirm and let you know.'}`]
      : ['I am applying to these programs, and they ask for a recommendation letter:',
        list.map(item => `- ${name(item)}: ${when(item)}; ${how(item)}`).join('\n'),
        'Would you be willing to write one for me?'];
    return [`Dear ${teacher || '[name]'},`, ...body,
      'I will send you a short note on what I have done and where I am applying.',
      'Thank you,\n[your name, grade]'].join('\n\n');
  }
  const name = item => item.nameRu || item.nameEn;
  const when = item => item.closes ? `срок подачи ${formatDate(item.closes)}` : 'срок подачи ещё не объявлен';
  const how = item => channelText(item.channels, 'ru') ? `отправлять ${channelText(item.channels, 'ru')}` : 'куда отправлять — уточню и пришлю';
  const body = list.length === 1
    ? [`Я подаю документы в ${name(list[0])}, ${when(list[0])}. Программа просит рекомендательное письмо. Сможете написать его для меня?`,
      `Куда отправлять: ${channelText(list[0].channels, 'ru') ?? 'уточню и пришлю.'}`]
    : ['Я подаю документы в несколько программ, и они просят рекомендательное письмо:',
      list.map(item => `— ${name(item)}: ${when(item)}; ${how(item)}`).join('\n'),
      'Сможете написать его для меня?'];
  return [`Здравствуйте, ${teacher || '[имя]'}!`, ...body,
    'Пришлю короткую памятку: мои работы и программы, куда я подаюсь.',
    'Спасибо!\n[имя и фамилия, класс]'].join('\n\n');
}

// Памятка для учителя. «Мои работы» — только названия записей из
// портфолио ученика; нет записей — раздела нет.
export function teacherMemo({ entries, experiences }) {
  const lines = ['Памятка для рекомендации', '', 'Куда подаюсь:'];
  for (const item of entries ?? []) {
    const how = channelText(item.channels, 'ru');
    lines.push(`— ${item.nameRu || item.nameEn}: ${item.closes ? `до ${formatDate(item.closes)}` : 'срок ещё не объявлен'}${how ? `, отправлять ${how}` : ''}`);
  }
  const done = (experiences ?? []).filter(entry => entry?.title);
  if (done.length) {
    lines.push('', 'Мои работы:');
    for (const entry of done.slice(0, 15)) lines.push(`— ${entry.title}${entry.period ? ` (${entry.period})` : ''}`);
  }
  lines.push('', 'Если нужно что-то ещё — спросите, пришлю.');
  return lines.join('\n');
}
