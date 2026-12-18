// Вопросы для репетиции, таймер и редактирование не нужны расчёту Недели.
import { THINK_CHOICES, ANSWER_CHOICES, DEFAULT_SETTINGS,CHECKS,MAX_ANSWERS,MAX_CUSTOM,MAX_ANSWER_TEXT,MAX_QUESTION_TEXT,
  object,safeId,isDay,text,seconds,cleanAnswer,cleanSettings,normalizeInterview,interviewOf } from './interview-plan.js';
export { THINK_CHOICES,ANSWER_CHOICES,DEFAULT_SETTINGS,MAX_ANSWERS,MAX_CUSTOM,MAX_ANSWER_TEXT,MAX_QUESTION_TEXT,CHECKS,
  interviewFor,interviewCourse,cleanSettings,normalizeInterview,interviewOf,getInterviewTrack } from './interview-plan.js';

// Общие вопросы для тренировки. Это не факты о программах, поэтому без
// цитат; экран подписывает их как «не от программы».
export const GENERAL_QUESTIONS = [
  ['about', 'Расскажи о себе.', 'Tell me about yourself.'],
  ['why-program', 'Почему ты выбрал эту программу?', 'Why did you choose this program?'],
  ['why-subject', 'Почему ты хочешь изучать эту специальность?', 'Why do you want to study this subject?'],
  ['why-country', 'Почему ты хочешь учиться именно в этой стране?', 'Why do you want to study in this country?'],
  ['challenge', 'Расскажи о трудности, которую ты преодолел.', 'Tell me about a challenge you have overcome.'],
  ['proud', 'Каким своим делом ты гордишься больше всего?', 'What achievement are you most proud of?'],
  ['reading', 'Какая книга, статья или видео недавно тебя зацепили? Чем?', 'What book, article or video has interested you recently, and why?'],
  ['team', 'Расскажи о работе в команде. Что сделал именно ты?', 'Tell me about a time you worked in a team. What was your part?'],
  ['mistake', 'Расскажи об ошибке и о том, что ты из неё вынес.', 'Tell me about a mistake you made and what you learned from it.'],
  ['strengths', 'Какая у тебя сильная сторона и какая слабая?', 'What are your strengths and weaknesses?'],
  ['outside', 'Чем ты занимаешься вне уроков?', 'What do you do outside of class?'],
  ['future', 'Кем ты видишь себя через пять лет после учёбы?', 'Where do you see yourself five years after graduating?'],
  ['home', 'Как ты используешь то, чему научишься, у себя дома?', 'How will you use what you learn in your home country?'],
  ['community', 'Что ты принесёшь в жизнь университета?', 'What will you bring to our university community?'],
  ['questions', 'Какие у тебя есть вопросы к нам?', 'Do you have any questions for us?'],
].map(([id, ru, en]) => ({ id: `g:${id}`, ru, en, from: 'general' }));

// Язык цитаты — для атрибута lang: экранный диктор прочтёт её правильно.
export function quoteLang(value) {
  if (/[가-힣]/.test(value)) return 'ko';
  if (/[぀-ヿ]/.test(value)) return 'ja';
  if (/[一-鿿]/.test(value)) return 'zh';
  if (/[а-яё]/i.test(value)) return 'ru';
  return 'en';
}

// ——— вопросы ———

// Сначала то, что сказала программа (с цитатой), потом общие, потом свои.
export function questionsFor(programId, entry, state) {
  const program = (entry?.topics ?? []).map((topic, index) => ({
    id: `p:${programId}:${index}`, ru: topic.ru || topic.evidence, evidence: topic.evidence, from: 'program',
  }));
  const custom = (interviewOf(state).custom ?? []).map(item => ({ id: item.id, ru: item.text, from: 'custom' }));
  return { program, general: GENERAL_QUESTIONS, custom };
}

// ——— таймер ———
// Сессия — обычный объект с отметками времени, а не тикающий счётчик:
// если вкладку усыпили или экран перерисовали, остаток считается заново
// от часов, и таймер не «отстаёт».

export function startSession(settings, now) {
  const { thinkSec, answerSec } = cleanSettings(settings);
  return { phase: 'think', since: now, thinkSec, answerSec, usedSec: null };
}

export function advance(session, now) {
  let next = session;
  if (next.phase === 'think' && now - next.since >= next.thinkSec * 1000) {
    next = { ...next, phase: 'answer', since: next.since + next.thinkSec * 1000 };
  }
  if (next.phase === 'answer' && now - next.since >= next.answerSec * 1000) {
    next = { ...next, phase: 'review', since: next.since + next.answerSec * 1000, usedSec: next.answerSec };
  }
  return next;
}

// «Начать отвечать» и «Закончить ответ»: пропустить остаток фазы.
export function skip(session, now) {
  const current = advance(session, now);
  if (current.phase === 'think') return { ...current, phase: 'answer', since: now };
  if (current.phase === 'answer') {
    const used = Math.max(0, Math.round((now - current.since) / 1000));
    return { ...current, phase: 'review', since: now, usedSec: Math.min(used, current.answerSec) };
  }
  return current;
}

export function remaining(session, now) {
  const total = session.phase === 'think' ? session.thinkSec : session.phase === 'answer' ? session.answerSec : 0;
  return Math.max(0, Math.ceil(total - (now - session.since) / 1000));
}

// Что сказать экранному диктору. Не каждую секунду, а только на рубежах:
// начало фазы, «осталась минута», «осталось 10 секунд», конец. Экран
// объявляет, только когда ключ сменился.
export function milestone(session, now) {
  const left = remaining(session, now);
  if (session.phase === 'review') return { key: 'review', text: 'Ответ закончен. Отметь самопроверку.' };
  if (session.phase === 'think') {
    if (left <= 10 && session.thinkSec > 20) return { key: 'think:10', text: 'Осталось 10 секунд на обдумывание.' };
    return { key: 'think', text: `Обдумай ответ: ${spoken(session.thinkSec)}.` };
  }
  if (left <= 10 && session.answerSec > 20) return { key: 'answer:10', text: 'Осталось 10 секунд.' };
  if (left <= 60 && session.answerSec > 90) return { key: 'answer:60', text: 'Осталась минута.' };
  return { key: 'answer', text: `Отвечай: ${spoken(session.answerSec)}.` };
}

export function formatClock(total) {
  const value = Math.max(0, Math.round(total));
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
}

export function spoken(total) {
  if (total < 60) return `${total} ${plural(total, 'секунда', 'секунды', 'секунд')}`;
  const minutes = Math.floor(total / 60), rest = total % 60;
  return `${minutes} ${plural(minutes, 'минута', 'минуты', 'минут')}${rest ? ` ${rest} ${plural(rest, 'секунда', 'секунды', 'секунд')}` : ''}`;
}

function plural(n, one, few, many) {
  const tail = n % 100;
  if (tail >= 11 && tail <= 14) return many;
  if (n % 10 === 1) return one;
  return [2, 3, 4].includes(n % 10) ? few : many;
}

function withInterview(state, interview) {
  const next = { ...state };
  const clean = normalizeInterview(interview);
  if (clean) next.interview = clean;
  else delete next.interview;
  return next;
}

export function setInterviewTrack(state, programId, track) {
  if (programId !== 'icu-japan' || !['A', 'B'].includes(track)) return null;
  return withInterview(state, { ...interviewOf(state), icuTrack: track });
}

export function settingsOf(state) {
  return cleanSettings(interviewOf(state).settings);
}

export function setSettings(state, settings) {
  return withInterview(state, { ...interviewOf(state), settings: cleanSettings({ ...settingsOf(state), ...settings }) });
}

// Ответ сохраняется сразу после конца фазы ответа: если человек закроет
// вкладку на самопроверке, текст не пропадёт.
export function saveAnswer(state, answer) {
  const clean = cleanAnswer(answer);
  if (!clean) return null;
  const current = interviewOf(state);
  const answers = current.answers.some(item => item.id === clean.id)
    ? current.answers.map(item => item.id === clean.id ? clean : item)
    : [...current.answers, clean];
  return withInterview(state, { ...current, answers: answers.slice(-MAX_ANSWERS) });
}

export function setChecks(state, answerId, checks) {
  const current = interviewOf(state);
  const old = current.answers.find(item => item.id === answerId);
  return old ? saveAnswer(state, { ...old, checks }) : state;
}

export function removeAnswer(state, answerId) {
  const current = interviewOf(state);
  return withInterview(state, { ...current, answers: current.answers.filter(item => item.id !== answerId) });
}

export function addQuestion(state, id, value) {
  const current = interviewOf(state);
  const clean = typeof value === 'string' ? value.trim().slice(0, MAX_QUESTION_TEXT) : '';
  if (!clean || !safeId(id) || !id.startsWith('c:') || current.custom.length >= MAX_CUSTOM) return null;
  if (current.custom.some(item => item.text === clean)) return state;
  return withInterview(state, { ...current, custom: [...current.custom, { id, text: clean }] });
}

export function removeQuestion(state, id) {
  const current = interviewOf(state);
  return withInterview(state, { ...current, custom: current.custom.filter(item => item.id !== id) });
}

export function answersFor(state, questionId) {
  return interviewOf(state).answers.filter(item => item.questionId === questionId);
}
