// Репетиция собеседования: вопросы, таймер и хранение ответов. Чистые
// функции — экран лежит в interview-view.js, тесты читают этот файл.
//
// Что у программы есть собеседование, решает сборка (tools/interview.py):
// она кладёт в data/interview.json дословные цитаты-основания. Здесь их
// только проверяют и показывают; собственных фактов о программах тут нет.

export const THINK_CHOICES = [15, 30, 60, 90];
export const ANSWER_CHOICES = [60, 120, 180, 300];
export const DEFAULT_SETTINGS = Object.freeze({ thinkSec: 30, answerSec: 120 });
export const MAX_ANSWERS = 60;
export const MAX_CUSTOM = 30;
export const MAX_ANSWER_TEXT = 3000;
export const MAX_QUESTION_TEXT = 300;

export const CHECKS = [
  ['answered', 'Ответил именно на вопрос'],
  ['example', 'Привёл один конкретный пример'],
  ['lesson', 'Сказал, что из этого вынес'],
  ['time', 'Уложился во время'],
  ['natural', 'Говорил своими словами, без заученных фраз'],
];
const CHECK_KEYS = new Set(CHECKS.map(([key]) => key));

export const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export const safeId = value => typeof value === 'string' && /^[a-z0-9:._-]{1,200}$/i.test(value)
  && !['__proto__', 'constructor', 'prototype'].includes(value);
export const isDay = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};
export const text = (value, max) => typeof value === 'string' ? value.slice(0, max) : '';
export const seconds = (value, max) => Number.isInteger(value) && value >= 0 && value <= max ? value : null;

// ——— цитата-основание ———

// Запись программы из data/interview.json или null. Запись без цитаты,
// с пустой цитатой или с чужой ссылкой не годится: кнопка «Потренировать
// собеседование» без основания была бы фактом из ниоткуда.
export function interviewFor(data, id) {
  const entry = object(data?.programs) && Object.hasOwn(data.programs, id) ? data.programs[id] : null;
  if (!object(entry) || !Array.isArray(entry.quotes)) return null;
  const pick = item => object(item) && typeof item.evidence === 'string' && item.evidence.trim()
    ? { evidence: item.evidence.trim(), ru: typeof item.ru === 'string' ? item.ru : '' } : null;
  const quotes = entry.quotes.map(pick).filter(Boolean);
  if (!quotes.length) return null;
  const url = typeof entry.url === 'string' && /^https?:\/\//.test(entry.url) ? entry.url : null;
  return {
    quotes,
    topics: (Array.isArray(entry.topics) ? entry.topics : []).map(pick).filter(Boolean),
    url,
    ...(id === 'icu-japan' && entry.requiredTrack === 'B' ? { requiredTrack: 'B' } : {}),
    lastVerified: isDay(entry.lastVerified) ? entry.lastVerified : null,
  };
}

// Упражнения — совет, не требования и не вопросы приёмной комиссии.
export function interviewCourse(conditions, choice, programId) {
  const proof = (conditions ?? []).filter(condition => typeof condition.interviewEvidence === 'string'
    && condition.interviewEvidence.trim());
  if (!proof.length) return null;
  const scoped = programId === 'icu-japan' ? proof.find(condition => condition.interviewTrack === 'B') : null;
  if (scoped && choice === 'A') return null;
  if (scoped && choice !== 'B') return {
    checkTrack: true,
    note: 'В обычном отборе ICU собеседование только для Type B. Сначала сверь школьную квалификацию. Если к тебе относится Type B, укажи его, чтобы добавить тренировку в план. До этого упражнения ниже добровольные: они не занимают часы недели, не означают приглашение и не нужны для подачи.',
    modules: [{ id: 'track', title: 'Сверь, подаёшься ли в ICU по Type A или Type B', minutes: 10,
      hint: 'Тип определяется школьной программой и квалификацией. Не ориентируйся только на гражданство.' },
    { id: 'practice-preview', title: 'По желанию: на одной неделе потренируй два ответа вслух', minutes: 20,
      hint: 'Возьми свои примеры, а не заученные ответы. Это не вопросы от ICU.', skip: true },
    { id: 'rehearse-preview', title: 'По желанию: на другой неделе проведи короткую репетицию', minutes: 25,
      hint: 'Попроси близкого послушать и проверь время. Это не назначенная встреча.', skip: true }],
  };
  const scope = scoped?.ru ?? proof.map(({ ru }) => ru).find(ru => /приглас|посольств|по желанию/u.test(ru)) ?? proof[0].ru;
  const schedule = (scoped ? conditions : proof).find(({ ru }) => ru !== scope && /в графике/iu.test(ru))?.ru;
  return {
    note: `${[scope, schedule].filter(Boolean).join(' ')} Дату, язык и формат сверь по своему отбору или приглашению. Тренировка не означает, что тебя пригласили.`.trim(),
    modules: [
      { id: 'check', title: 'Сверь условия собеседования', minutes: 10,
        hint: 'Проверь, кого зовут, как сообщают дату и какой формат для твоего отбора. Если приглашения нет, не считай собеседование назначенным.' },
      { id: 'practice', title: 'Потренируй два ответа вслух', minutes: 20,
        hint: 'Возьми свои примеры: почему выбрал программу и что сделал сам. Общие вопросы не выданы за вопросы программы.' },
      { id: 'rehearse', title: 'Проведи пробное собеседование', minutes: 25,
        hint: 'В репетиции ответь без заученного текста, проверь примеры и время. Если встреча онлайн, заранее проверь звук и связь.' },
    ],
  };
}

// ——— хранение ———
// Ответы и свои вопросы лежат в состоянии маршрута под ключом interview.
// Версия схемы та же: старый файл без ключа читается как раньше, а пустую
// запись не храним, чтобы экспорт без репетиций остался прежним.

export function cleanSettings(value) {
  return {
    thinkSec: THINK_CHOICES.includes(value?.thinkSec) ? value.thinkSec : DEFAULT_SETTINGS.thinkSec,
    answerSec: ANSWER_CHOICES.includes(value?.answerSec) ? value.answerSec : DEFAULT_SETTINGS.answerSec,
  };
}

export function cleanAnswer(value) {
  if (!object(value) || !safeId(value.id) || !safeId(value.questionId) || !isDay(value.date)) return null;
  const answerSec = ANSWER_CHOICES.includes(value.answerSec) ? value.answerSec : null;
  const usedSec = seconds(value.usedSec, 3600);
  return {
    id: value.id,
    questionId: value.questionId,
    question: text(value.question, MAX_QUESTION_TEXT),
    ...(safeId(value.programId) ? { programId: value.programId } : {}),
    date: value.date,
    text: text(value.text, MAX_ANSWER_TEXT),
    ...(usedSec === null ? {} : { usedSec }),
    ...(answerSec === null ? {} : { answerSec }),
    checks: [...new Set(Array.isArray(value.checks) ? value.checks.filter(key => CHECK_KEYS.has(key)) : [])],
  };
}

// Битая запись не должна ронять весь маршрут: плохие ответы отбрасываются
// по одному, остальное сохраняется. null — хранить нечего.
export function normalizeInterview(value) {
  if (!object(value)) return null;
  const settings = cleanSettings(value.settings);
  const seen = new Set();
  const unique = item => item && !seen.has(item.id) && seen.add(item.id);
  const answers = (Array.isArray(value.answers) ? value.answers : []).map(cleanAnswer).filter(unique).slice(-MAX_ANSWERS);
  const custom = (Array.isArray(value.custom) ? value.custom : [])
    .map(item => object(item) && safeId(item.id) && item.id.startsWith('c:') && typeof item.text === 'string' && item.text.trim()
      ? { id: item.id, text: item.text.trim().slice(0, MAX_QUESTION_TEXT) } : null)
    .filter(unique).slice(0, MAX_CUSTOM);
  const customSettings = settings.thinkSec !== DEFAULT_SETTINGS.thinkSec || settings.answerSec !== DEFAULT_SETTINGS.answerSec;
  const icuTrack = ['A', 'B'].includes(value.icuTrack) ? value.icuTrack : null;
  if (!answers.length && !custom.length && !customSettings && !icuTrack) return null;
  return { ...(customSettings ? { settings } : {}), ...(icuTrack ? { icuTrack } : {}), answers, custom };
}

export function interviewOf(state) {
  return normalizeInterview(state?.interview) ?? { answers: [], custom: [] };
}

export function getInterviewTrack(state, programId) {
  return programId === 'icu-japan' ? interviewOf(state).icuTrack ?? null : null;
}
