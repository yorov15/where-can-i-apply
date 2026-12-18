import { SCORE_LIMITS, scoreProblem } from '../lib/limits.js';
import { examCourse } from './course-library.js';

export const DIAGNOSTIC_TESTS = ['IELTS', 'TOEFL_IBT_2026', 'DUOLINGO', 'SAT', 'TOPIK', 'HSK', 'JLPT', 'TESTDAF', 'GOETHE', 'TRYOS'];
export const READINESS = {
  new: 'Пока не пробовал или материал не открылся',
  hard: 'Почти всё было трудно',
  mixed: 'Часть заданий получилась',
  steady: 'Большинство заданий сделал сам',
};
export const DIAGNOSTIC_FORMATS = {
  TOPIK: { pbt: 'PBT (бумажный)', ibt: 'IBT (компьютерный)' },
  HSK: { '2.0': 'HSK 2.0', '3.0': 'HSK 3.0' },
  TESTDAF: { digital: 'Цифровой', paper: 'Бумажный' },
};

const sample = (title, url, note, state = 'sample') => ({ title, url, note, state });
const league = target => target >= 3 ? 'II' : 'I';

export function diagnosticSource(test, target, format) {
  switch (test) {
    case 'IELTS': return sample('IELTS: бесплатные задания Academic',
      'https://ielts.org/take-a-test/preparation-resources/sample-test-questions/academic-test',
      'Реши несколько заданий Reading или Listening и сверься с ключом. Это образцы, не полный тест.');
    case 'TOEFL_IBT_2026': return sample('ETS: бесплатный TOEFL iBT Practice Test 1 (PDF)',
      'https://www.ets.org/pdfs/toefl/toefl-ibt-full-length-practice-test-1.pdf',
      'Формат с 21 января 2026, адаптирован для бумаги. Возьми несколько заданий; не переводи число верных ответов в балл.');
    case 'DUOLINGO': return sample('Duolingo English Test: Free Practice Test', 'https://englishtest.duolingo.com/practice',
      'Может понадобиться бесплатный аккаунт. Начни знакомство; для диапазона закончи официальный пробник целиком.', 'practice');
    case 'SAT': return {
      ...sample('College Board: бесплатная проба SAT в Bluebook',
        'https://satsuite.collegeboard.org/practice/practice-tests/bluebook',
        'Для Test Preview и полного пробника нужны Bluebook и аккаунт College Board. Короткий Test Preview не даёт итоговый балл.', 'practice'),
      alternate: sample('College Board: бесплатные SAT в PDF', 'https://satsuite.collegeboard.org/practice/practice-tests/paper',
        'Если нет Bluebook, реши несколько задач из PDF. Бумажный вариант не адаптивный.'),
    };
    case 'TOPIK': {
      const level = league(target);
      const base = format === 'ibt'
        ? sample(`NIIED: демо TOPIK ${level} IBT`,
          `https://www.topik.go.kr/asset/vendor/tutorial/exam${level === 'I' ? 1 : 2}/read_exam.html`,
          'Демо рабочего экрана, не полный пробник IBT. Оно не определяет уровень.', 'preview')
        : sample(`NIIED: открытые задания TOPIK ${level} PBT`,
          `https://www.topik.go.kr/TWSTDY/TWSTDY0090.do?sGrade=${level === 'I' ? 1 : 2}&sNo=91&sType=h`,
          'Задания прошлой сессии, не шкала IBT.' + (target == null ? ' Начни с TOPIK I, пока не знаешь, какой уровень нужен.' : ''));
      return { ...base, alternate: sample('Study in Korea: официальные материалы TOPIK',
        'https://cdn.studyinkorea.go.kr/en/plan/examAndKoreanStudy.do',
        'Если основной сайт не загрузился, здесь перечислены материалы PBT, демо IBT и бесплатный TOPIK Basic. Basic проверяет основы, а не уровень TOPIK.') };
    }
    case 'HSK': return format !== '2.0' ? sample('Chinese Test Service: бесплатные Sample Questions HSK 3.0',
      'https://www.chinesetest.cn/HSK/3', 'В разделе HSK 3.0 открой Sample Questions или Try HSK 3.0 и выбери свой уровень. Не знаешь версию? Сверь её в своём экзаменационном центре.')
      : sample('Chinese Test Service: открытые задания HSK и ответы',
        'https://admin.chinesetest.cn/godownload.do',
        'Выбери уровень в разделе Sample Volume. Материалы здесь и HSK 3.0 не взаимозаменяемы; сверь версию со своим экзаменационным центром.');
    case 'JLPT': return {
      ...sample('Japan Foundation: сообщение о недоступности сайта JLPT',
        'https://www.jpf.go.jp/e/information/2026/notice_jlpt20261127.html',
        'Официальные бесплатные задания JLPT пока недоступны: сайт на обслуживании (проверено 19.12.2026). Не используй долю правильных ответов, чтобы выставить себе уровень N1–N5.', 'unavailable'),
      alternate: sample('Japan Foundation: открытые упражнения Irodori', 'https://www.irodori.jpf.go.jp/en/starter/pdf.html',
        'Учебник и аудио для тренировки навыка; это не пробник JLPT и не оценка уровня.', 'skills'),
    };
    case 'TESTDAF': return format === 'paper'
      ? sample('TestDaF-Institut: бумажные Modelltests', 'https://www.testdaf.de/de/teilnehmende/der-papierbasierte-testdaf/vorbereitung-auf-den-papierbasierten-testdaf/modelltests/',
        'Открытые варианты и аудио. Для сравнения указывай уровень в каждой части или минимум по всем частям, не средний балл.')
      : sample('TestDaF-Institut: задания цифрового TestDaF', 'https://www.testdaf.de/de/teilnehmende/der-digitale-testdaf/vorbereitung-auf-den-digitalen-testdaf/beispielaufgaben-zum-digitalen-testdaf/',
        'Официальные открытые задания. Не выдавай оценку за отдельное задание за итоговый TDN. Если сдаёшь на бумаге, выбери бумажные материалы.');
    case 'GOETHE': return sample('Goethe-Institut: бесплатные пробники A1–C2', 'https://www.goethe.de/en/spr/prf/ueb.html',
      'Выбери свой уровень и возрастной вариант, если есть несколько. Сверь четыре навыка. Пройденный пробник не выдаёт сертификат.', 'practice');
    case 'TRYOS': return sample('ÖSYM: задания и ключ TR-YÖS', 'https://www.osym.gov.tr/2026-tr-yos2-temel-soru-kitapcigi-ile-cevap-anahtari-yayimlandi',
      'Опубликовано 10% заданий на логику и математику. Это не полный пробник; из числа верных ответов нельзя получить конкурсный балл.');
    default: return null;
  }
}

const PARTS = { G: 'Грамматика', L: 'Аудирование', M: 'Математика', R: 'Чтение', RW: 'Чтение и письмо', Q: 'Логика',
  S: 'Устная речь', T: 'Перевод', V: 'Лексика и кандзи', W: 'Письмо' };
export const DIAGNOSTIC_LEVELS = ['TOPIK', 'HSK', 'JLPT', 'TESTDAF', 'GOETHE'];
export const courseScale = test => test === 'TRYOS' ? { name: 'TR-YÖS', min: 100, max: 500, step: 'any' } : SCORE_LIMITS[test];
const isLevel = test => DIAGNOSTIC_LEVELS.includes(test);
export const diagnosticScore = (test, value) => Number.isFinite(value) && (test === 'TRYOS'
  ? value >= 100 && value <= 500 : Object.hasOwn(SCORE_LIMITS, test) && !scoreProblem(test, value));
export function diagnosticLabel(test, value) {
  if (value == null) return '';
  if (test === 'JLPT') return `N${6 - value}`;
  if (test === 'GOETHE') return ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'][value - 1];
  if (test === 'TESTDAF') return `TDN ${value} в каждой части`;
  return String(value).replace('.', ',');
}

const tryosCourse = {
  modules: [
    { id: 'q', part: 'Q', title: 'Реши задания на логику TR-YÖS', minutes: 150 },
    { id: 'm', part: 'M', title: 'Разбери основные задачи по математике TR-YÖS', minutes: 180 },
  ],
  checkpoint: { title: 'Сверь ответы на выборку TR-YÖS', minutes: 30 },
};
export const diagnosticCourse = (test, target) => test === 'TRYOS' ? tryosCourse : examCourse({ target: { test, min: target } });

function courseModules(test, target) {
  return diagnosticCourse(test, target).modules
    .filter(({ only, part }) => only !== 'optional' || test === 'HSK' && part === 'W' && target >= 3);
}

export function diagnosticFocuses(test, target) {
  if (!DIAGNOSTIC_TESTS.includes(test)) return [];
  return courseModules(test, target).map(({ part }) => ({ part, label: PARTS[part] }));
}

// Сохранён полностью только явно заданный пользователем результат; короткая проба не измеряет балл.
export function normalizeDiagnostic(test, input = {}) {
  if (!DIAGNOSTIC_TESTS.includes(test) || !input || !Object.hasOwn(READINESS, input.confidence)
    || !Number.isFinite(input.hours) || input.hours < 0.5 || input.hours > 15 || !Number.isInteger(input.hours * 2)) return null;
  const target = input.target ?? null, current = input.current ?? null, upper = input.upper ?? null;
  if (target != null && !diagnosticScore(test, target) || current != null && !diagnosticScore(test, current)) return null;
  if (test === 'DUOLINGO' && ((current == null) !== (upper == null) || upper != null && (!diagnosticScore(test, upper) || upper < current))) return null;
  const format = Object.hasOwn(DIAGNOSTIC_FORMATS[test] ?? {}, input.format) ? input.format : '';
  const focus = diagnosticFocuses(test, target).some(({ part }) => part === input.focus) ? input.focus : '';
  return { target, current, upper: test === 'DUOLINGO' ? upper : null, confidence: input.confidence, hours: input.hours, focus, format };
}

const FACTORS = { new: 1, hard: 1.5, mixed: 1.15, steady: 0.8 };
const STARTS = {
  new: 'Начни со знакомства с форматом',
  hard: 'Начни с основ и повторов',
  mixed: 'Разбери навыки, где чаще ошибаешься',
  steady: 'Начни с тренировочной пробы',
};
const GAP = { IELTS: 0.5, TOEFL_IBT_2026: 0.5, DUOLINGO: 10, SAT: 100, TRYOS: 40 };
const round15 = minutes => Math.max(15, Math.round(minutes / 15) * 15);

export function planExamCourse({ test, daysAvailable = null, ...input }) {
  const saved = normalizeDiagnostic(test, input);
  if (!saved) return null;
  const { target, current, upper, confidence, hours, focus, format } = saved;
  const source = diagnosticSource(test, target, format);
  const modules = courseModules(test, target);
  const priority = modules.find(({ part }) => part === focus);
  const checkpoint = diagnosticCourse(test, target).checkpoint;
  const comparable = current != null && (!DIAGNOSTIC_FORMATS[test] || Boolean(format));
  const gap = comparable && target != null ? Math.max(0, target - current) : null;
  // Это объём упражнений из библиотеки Nerio, не скорость роста балла. При
  // неизвестном результате планируем первый цикл и повторную точку замера.
  const gapSize = gap / (GAP[test] ?? 1);
  const targetSize = comparable || target == null ? 1 : isLevel(test)
    ? (target >= (test === 'HSK' ? 6 : 4) ? 1.2 : 1)
    : target >= courseScale(test).min + (courseScale(test).max - courseScale(test).min) * 0.75 ? 1.2 : 1;
  const workload = FACTORS[confidence] * targetSize * (gap == null ? 1 : gap === 0 ? 0.65 : gapSize > 2 ? 1.65 : gapSize > 1 ? 1.3 : 1.05);
  const practiceMinutes = round15(modules.reduce((sum, module) => sum + module.minutes, 0) * workload);
  const verifyMinutes = round15(checkpoint.minutes);
  const weeklyMinutes = hours * 60;
  const recommendedWeeks = Math.ceil((practiceMinutes + verifyMinutes) / weeklyMinutes);
  const bounded = Number.isInteger(daysAvailable);
  const minutesAvailable = bounded ? Math.max(0, Math.floor(daysAvailable * weeklyMinutes / 7 / 15) * 15) : Infinity;
  const allocatedMinutes = Math.min(minutesAvailable, practiceMinutes + verifyMinutes);
  const trimmed = allocatedMinutes < practiceMinutes + verifyMinutes;
  const weeks = Math.ceil(allocatedMinutes / weeklyMinutes);
  const reassess = source.state === 'unavailable'
    ? 'Если официальные задания всё ещё недоступны, разберись со слабым навыком и сверь формат с организатором. Не выставляй себе уровень.'
    : source.state === 'preview'
      ? 'Повтори задания в формате IBT и проверь, есть ли у организатора более полный вариант. Демо не даёт уровня.'
      : 'Возьми новый вариант того же формата. Сверь с ключами или критериями; полный пробник и сертификат не одно и то же.';
  const aim = target == null ? 'Уточни целевой балл или уровень по требованиям программы.' : `Твоя цель: ${diagnosticLabel(test, target)}.`;
  const start = !comparable ? 'Стартовый балл не измерен; ответы меняют упражнения, а не шкалу экзамена.'
    : upper != null ? `Предыдущий диапазон: ${current}–${upper}. Ориентир темпа берём по нижней границе; это не официальный балл.`
      : `Указанный результат: ${diagnosticLabel(test, current)}. Короткая проба его не подтверждает.`;
  const reviewDue = Math.min(verifyMinutes, Math.max(0, Math.floor(allocatedMinutes / 3 / 15) * 15));
  const endMinutes = trimmed && allocatedMinutes >= 30 ? Math.max(15, reviewDue) : trimmed ? 0 : verifyMinutes;
  const exerciseMinutes = allocatedMinutes - endMinutes;
  const stages = [
    { id: 'practice', title: priority?.title ?? 'Разбери ошибки по разделам', minutes: exerciseMinutes, firstWeek: 1,
      lastWeek: Math.ceil(exerciseMinutes / weeklyMinutes), skills: modules.map(({ part, title }) => ({ part, title }))
        .sort((a, b) => Number(b.part === focus) - Number(a.part === focus)), detail: priority
        ? 'Начни с выбранной слабой части. Выпиши ошибки и повтори тот же навык с новым заданием.'
        : 'Найди трудную часть на пробных заданиях и ставь её первой.' },
    { id: 'check', title: trimmed ? 'Сверь готовность по доступным заданиям' : 'Повтори замер на другом варианте', minutes: endMinutes,
      firstWeek: 1 + Math.floor(exerciseMinutes / weeklyMinutes), lastWeek: weeks, detail: reassess },
  ].filter(({ minutes }) => minutes > 0);
  const accessNote = trimmed
    ? weeks ? 'Полный цикл до этой даты не помещается. Ниже только доступная часть; сверь срок, когда нужен результат, и допустимую замену до оплаты.'
      : 'Времени до экзамена по плану не осталось. Сверь фактическую дату, когда нужен результат, и разрешённую замену до оплаты.'
    : 'Выполни первый цикл, затем пересчитай план по новой пробе. Это оценка работы, не срок достижения балла и не обещание результата.';
  return { test, source, ...saved, aim, start: `${STARTS[confidence]}. ${start}`, accessNote, weeks, recommendedWeeks, weeklyMinutes, allocatedMinutes, trimmed, stages };
}
