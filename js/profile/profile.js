// Профиль живёт в браузере пользователя. На сервер он уходит, только если
// человек сам вошёл через Google (js/account/account.js): часть пользователей
// несовершеннолетние, поэтому без входа данные не собираются.
//
// storage передаётся аргументом, а не берётся из глобального localStorage:
// так файл проверяется тестом без браузера.

import { SCALES } from '../lib/scales.js';
import { birthDateProblem, graduationYearProblem } from '../lib/limits.js';

export const STORAGE_KEY = 'eligibility-profile';

export function emptyProfile() {
  return {
    citizenship: null,
    schoolCountry: null,
    schoolYears: null,
    graduationYear: null,
    birthDate: null,
    gpa: { value: null, scale: 'TJ_5' },
    languageTests: [],
    exams: [],
    // Приоритеты — необязательная часть анкеты: на ответ «пустят ли» они не
    // влияют, только на порядок карточек. Поэтому profileReady их не ждёт.
    priorityCountries: [],
    priorityMajors: [],
  };
}

export function saveProfile(profile, storage) {
  try { storage.setItem(STORAGE_KEY, JSON.stringify(profile)); return true; } catch { return false; }
}

// Берём только известные поля с подходящим типом: старая или чужая запись не
// должна ронять подбор.
export function cleanProfile(saved) {
  const next = emptyProfile();
  if (saved === null || typeof saved !== 'object' || Array.isArray(saved)) return next;
  for (const key of ['citizenship', 'schoolCountry', 'birthDate']) if (typeof saved[key] === 'string') next[key] = saved[key];
  for (const key of ['schoolYears', 'graduationYear']) if (Number.isFinite(saved[key])) next[key] = saved[key];
  if (Number.isFinite(saved.gpa?.value) && Object.hasOwn(SCALES, saved.gpa.scale)) next.gpa = { value: saved.gpa.value, scale: saved.gpa.scale };
  else if (Object.hasOwn(SCALES, saved.gpa?.scale ?? '')) next.gpa.scale = saved.gpa.scale;
  for (const key of ['languageTests', 'exams']) {
    if (Array.isArray(saved[key])) next[key] = saved[key].filter(item => typeof item?.test === 'string' && (item.score == null || Number.isFinite(item.score)));
  }
  for (const key of ['priorityCountries', 'priorityMajors']) {
    if (Array.isArray(saved[key])) next[key] = saved[key].filter(item => typeof item === 'string' && item);
  }
  return next;
}

export function loadProfile(storage) {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return emptyProfile();
    return cleanProfile(JSON.parse(raw));
  } catch {
    return emptyProfile();
  }
}

// Пустой список сертификатов — осмысленный ответ «у меня их нет»,
// поэтому в пропуски не попадает.
export function missingFields(profile) {
  const out = [];
  for (const key of ['citizenship', 'schoolCountry', 'schoolYears', 'graduationYear', 'birthDate']) {
    if (profile[key] == null || profile[key] === '') out.push(key);
  }
  if (!profile.gpa || profile.gpa.value == null) out.push('gpa');
  if (!Array.isArray(profile.languageTests)) out.push('languageTests');
  return out;
}

export const COUNTRY = {
  TJ: 'Таджикистан', UZ: 'Узбекистан', KG: 'Кыргызстан', KZ: 'Казахстан', TM: 'Туркменистан',
  RU: 'Россия', BY: 'Беларусь', UA: 'Украина', AZ: 'Азербайджан', AM: 'Армения', GE: 'Грузия', MD: 'Молдова', US: 'США',
};
export const COUNTRY_IN = {
  TJ: 'Таджикистане', UZ: 'Узбекистане', KG: 'Кыргызстане', KZ: 'Казахстане', TM: 'Туркменистане',
  RU: 'России', BY: 'Беларуси', UA: 'Украине', AZ: 'Азербайджане', AM: 'Армении', GE: 'Грузии', MD: 'Молдове', US: 'США',
};
const TEST_SHORT = {
  IELTS: 'IELTS', TOEFL_IBT: 'TOEFL', TOEFL_IBT_2026: 'TOEFL', DUOLINGO: 'Duolingo',
  PTE: 'PTE', HSK: 'HSK', JLPT: 'JLPT', TOPIK: 'TOPIK', TESTDAF: 'TestDaF', DSH: 'DSH',
  GOETHE: 'Goethe', SAT: 'SAT', ACT: 'ACT',
};

// Порядок экзаменов в сводке — тот же, что в анкете: сначала английские,
// потом SAT с ACT, потом сертификаты по языкам стран. Хранятся они в двух
// разных списках (языковые и поступленческие), поэтому порядок приходится
// задавать отдельно — иначе сводка читалась бы вразнобой с формой.
const TEST_ORDER = [
  'IELTS', 'TOEFL_IBT', 'TOEFL_IBT_2026', 'DUOLINGO', 'PTE',
  'SAT', 'ACT',
  'HSK', 'JLPT', 'TOPIK', 'TESTDAF', 'DSH', 'GOETHE',
];
const rank = (name) => {
  const i = TEST_ORDER.indexOf(name);
  return i === -1 ? TEST_ORDER.length : i;
};

// Одна строка вместо свёрнутой анкеты: человек видит, по какому профилю
// посчитан ответ, и не листает форму ради этого.
export function profileSummary(profile) {
  const parts = [];
  if (profile.citizenship) parts.push(COUNTRY[profile.citizenship] ?? profile.citizenship);
  if (profile.schoolCountry && profile.schoolCountry !== profile.citizenship) {
    parts.push(`школа в ${COUNTRY_IN[profile.schoolCountry] ?? profile.schoolCountry}`);
  }
  if (profile.schoolYears != null) parts.push(`${profile.schoolYears} лет школы`);
  if (profile.graduationYear != null) parts.push(`выпуск ${profile.graduationYear}`);
  if (profile.gpa?.value != null) parts.push(`балл ${profile.gpa.value}`);
  const tests = [...(profile.languageTests ?? []), ...(profile.exams ?? [])]
    .slice()
    .sort((a, b) => rank(a.test) - rank(b.test));
  for (const t of tests) {
    const name = TEST_SHORT[t.test] ?? t.test;
    parts.push(t.score == null ? `${name} не сдан` : `${name} ${t.score}`);
  }
  return parts.length ? parts.join(' · ') : 'Заполни анкету';
}

// Сверяем только явное противоречие. Гражданство и страна школы могут
// различаться; уже прошедший год выпуска сам по себе не ошибка.
const profileProblems = new WeakMap();

export function rememberProfileProblem(profile, message) {
  if (message) profileProblems.set(profile, message);
}

export function profileConflict(profile, today) {
  const remembered = profileProblems.get(profile);
  if (remembered) return remembered;
  const { birthDate, graduationYear, schoolYears } = profile;
  const invalid = graduationYearProblem(graduationYear)
    ?? (today && typeof birthDate === 'string' ? birthDateProblem(birthDate, today) : null);
  if (invalid) return invalid;
  const birthYear = /^\d{4}-\d{2}-\d{2}$/.test(birthDate) ? Number(birthDate.slice(0, 4)) : null;
  if (!birthYear || !Number.isInteger(graduationYear) || !Number.isInteger(schoolYears) || schoolYears <= 0) return null;
  return graduationYear - birthYear < schoolYears
    ? 'Проверь дату рождения, год выпуска и число лет школы: к указанному году выпуска лет от рождения меньше, чем лет школы.'
    : null;
}

export function profileReady(profile) {
  return Boolean(
    profile.citizenship && profile.schoolCountry && profile.schoolYears != null && profile.graduationYear != null,
  );
}
