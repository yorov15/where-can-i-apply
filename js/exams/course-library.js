import { SCORE_LIMITS } from '../lib/limits.js';

// Это упражнения и оценки Nerio на один проход, не требования вуза,
// не стоимость перевода и не прогноз экзаменационного результата.
const material = (title, url, access = 'Открытый материал') => ({ title, url, access });
const ielts = material('IELTS: задания Academic', 'https://ielts.org/take-a-test/preparation-resources/sample-test-questions/academic-test');
const toefl = material('ETS: Practice Test 1, актуальный формат', 'https://www.ets.org/pdfs/toefl/toefl-ibt-full-length-practice-test-1.pdf', 'Открытый PDF; формат адаптирован для бумаги');
const det = material('Duolingo: как подготовиться к DET', 'https://blog.englishtest.duolingo.com/duolingo-english-test-readiness/');
const detMock = material('Duolingo: Free Practice Test', 'https://englishtest.duolingo.com/practice', 'Бесплатная проба; для начала может понадобиться бесплатный аккаунт');
const sat = material('College Board: Student Question Bank', 'https://satsuite.collegeboard.org/practice/student-question-bank', 'Бесплатные задания; для банка нужен аккаунт College Board');
const satMock = material('College Board: пробники SAT в Bluebook', 'https://satsuite.collegeboard.org/practice/practice-tests/bluebook', 'Бесплатно; нужны приложение Bluebook и аккаунт College Board');
const satKhan = material('College Board: бесплатный курс SAT от Khan Academy', 'https://satsuite.collegeboard.org/practice/khan-academy', 'Бесплатные занятия; для отслеживания прогресса может понадобиться аккаунт');
const satPaper = material('College Board: задания SAT в PDF', 'https://satsuite.collegeboard.org/practice/practice-tests/paper', 'Открытые PDF; не воспроизводят адаптивный формат');
const act = material('ACT: бесплатные примеры по разделам', 'https://www.act.org/content/act/en/products-and-services/the-act/test-preparation/free-act-test-prep/act-online-test-sample-questions.html', 'Выбирай на странице бесплатные задания, не платную подготовку');
const actMock = material('ACT: Free Practice Tests', 'https://www.act.org/content/act/en/products-and-services/the-act/test-preparation/free-act-test-prep.html', 'На странице есть открытые PDF; платные предложения не нужны');
const topikTutorial = (level, part, label) => material(
  `NIIED: демо TOPIK ${level === 1 ? 'I' : 'II'} IBT, ${label}`,
  `https://www.topik.go.kr/asset/vendor/tutorial/exam${level}/${part}_exam.html`,
  'Учебный экран, не полный экзамен. Может не открываться из твоей сети.');
const topikReading = (level) => topikTutorial(level, 'read', 'чтение');
const topikListening = (level) => topikTutorial(level, 'listen', 'аудирование');
const topikWrite = material('NIIED: как проверяют письменные ответы TOPIK II', 'https://exam.topik.go.kr/nasdata/webnas/raonkeditordata/uploadId/2024/02/20240227_175504804_07236.pdf');
const sejong = material('King Sejong Institute: учебник и аудио', 'https://nuri.iksi.or.kr/front/cms/contents/layout2/learningcyber/detail.do?csCmsMastrSeq=15388&language=en&menuSn=647', 'Упражнения навыка для начинающих, не формат и не балл TOPIK');
const irodori = material('Japan Foundation: Irodori Starter', 'https://www.irodori.jpf.go.jp/en/starter/pdf.html', 'Открытые PDF и аудио для основ языка, не вариант и не уровень JLPT');
const jlpt = material('Bunpro: тренировочные варианты JLPT', 'https://bunpro.jp/jlpt_practice_tests', 'Бесплатные пробники; неофициальные, можно начать без аккаунта');
const hsk = material('Chinese Test Service: образцы HSK по уровням', 'https://www.chinesetest.cn/hsk?lang=en');
const goetheB2 = material('Goethe-Institut: пример B2 для подростков', 'https://www.goethe.de/pro/relaunch/prf/materialien/B2/b2_modellsatz_jugendliche.pdf', 'Открытый PDF; подходит, только если нужен именно этот уровень и вариант');
const goethe = material('Goethe-Institut: образцы по уровням A1–C2', 'https://www.goethe.de/en/spr/prf/ueb.html', 'Бесплатные PDF и материалы для тренировки');
const dafDigital = material('TestDaF: задания цифрового формата', 'https://www.testdaf.de/de/teilnehmende/der-digitale-testdaf/vorbereitung-auf-den-digitalen-testdaf/beispielaufgaben-zum-digitalen-testdaf/');
const dafPaper = material('TestDaF: варианты бумажного формата', 'https://www.testdaf.de/de/teilnehmende/der-papierbasierte-testdaf/vorbereitung-auf-den-papierbasierten-testdaf/modelltests/');
const essay = material('Common App: как начать эссе', 'https://www.commonapp.org/static/ff69a4ea4ce044fe419826e26803aa65/Resource_FY_Essays_ENG_2025.06.25_0.pdf', 'Открытые советы; вопрос и объём бери у своей программы');
const documents = material('uni-assist: пример требований к документам и переводам', 'https://www.uni-assist.de/en/how-to-apply/plan-your-application/educational-certificates-translations/', 'Открытый пример для подачи через uni-assist, не общее правило');
const recommend = material('Common App: как приглашают рекомендателей', 'https://www.commonapp.org/apply/first-year-students/', 'Открытая инструкция для Common App; у вуза может быть свой порядок');

const moduleOf = ([id, part, title, minutes, source, only]) =>
  ({ id, part, title, minutes, source, ...(only ? { only } : {}) });
const exam = (name, modules, [title, minutes, source, check, retry], note, alternate = null) =>
  ({ id: name, name, kind: 'exam', modules: modules.map(moduleOf), checkpoint: { title, minutes, source, check, retry },
    ...(note ? { note } : {}), ...(alternate ? { alternate } : {}) });
const writingCheck = 'Сверь ответ с разбором организатора. Балл за письмо или речь не угадывай.';
const nextVersion = 'Разбери один повторяющийся промах и возьми новое задание того же формата.';
const exams = {
  IELTS: exam('IELTS Academic', [
    ['l', 'L', 'Разбери ошибки в аудировании IELTS', 120, ielts],
    ['r', 'R', 'Найди доказательства в тексте IELTS', 120, ielts],
    ['w', 'W', 'Напиши ответ и сверь его с образцом IELTS', 150, ielts],
    ['s', 'S', 'Запиши устный ответ на вопрос IELTS', 120, ielts],
  ], ['Сделай пробу IELTS Academic', 150, ielts,
    'Реши задания четырёх навыков. Сверь чтение и аудирование с ключами; письмо и речь проверь по критериям.',
    'Если не хватает по одной части, разбери один вид ошибок именно в ней. Затем возьми другие задания и повтори замер.']),
  TOEFL_IBT_2026: exam('TOEFL iBT', [
    ['r', 'R', 'Разбери ошибки в чтении TOEFL', 120, toefl],
    ['l', 'L', 'Потренируй заметки при аудировании TOEFL', 120, toefl],
    ['w', 'W', 'Напиши ответ по заданию TOEFL', 120, toefl],
    ['s', 'S', 'Запиши устный ответ на задание TOEFL', 120, toefl],
  ], ['Сделай пробу TOEFL iBT', 120, toefl,
    'Возьми разделы из PDF ETS. Сверь варианты с ключами и устные/письменные ответы с инструкцией. Не выводи балл шкалы из числа верных ответов.',
    'Выбери навык с наибольшим числом ошибок и повтори упражнение с другим текстом или аудио.']),
  DUOLINGO: exam('Duolingo English Test', [
    ['r', 'R', 'Потренируй чтение коротких текстов DET', 90, det],
    ['w', 'W', 'Напиши короткий ответ для DET', 90, det],
    ['l', 'L', 'Разбери, что пропустил на слух в DET', 90, det],
    ['s', 'S', 'Потренируй ответ вслух для DET', 90, det],
  ], ['Пройди бесплатный пробник DET', 45, detMock,
    'Запиши диапазон пробника. Не превращай его в одну точную оценку или сертификат.',
    'Если нижняя граница ниже цели, отдельно потренируй слабый навык и повтори бесплатную пробу.']),
  SAT: exam('SAT', [
    ['rw', 'RW', 'Разбери задания SAT по чтению и письму', 150, sat],
    ['m', 'M', 'Разбери ошибки в математике SAT', 150, satKhan],
  ], ['Пройди пробный SAT', 150, satMock,
    'После полной цифровой пробы посмотри результат и разбор по двум разделам.',
    'Выбери тип заданий, где больше всего ошибок, и повтори его в банке задач.'], null, satPaper),
  ACT: exam('ACT', [
    ['e', 'E', 'Исправь ошибки в английском разделе ACT', 120, act],
    ['m', 'M', 'Реши задачи ACT и выпиши пропущенные шаги', 150, act],
    ['r', 'R', 'Ответь на вопросы ACT с опорой на текст', 120, act],
    ['sc', 'SC', 'Разбери графики и таблицы Science, если сдаёшь этот раздел ACT', 90, act, 'optional'],
    ['w', 'W', 'Напиши и сверь ответ Writing, если сдаёшь этот раздел ACT', 90, act, 'optional'],
  ], ['Пройди бесплатный пробный ACT', 150, actMock,
    'Возьми бесплатный полный вариант подходящего формата. Science и Writing тренируй отдельно, если они нужны для твоей цели.',
    'Найди слабую часть по ключам пробника и повтори один тип заданий. Не сравнивай результат разных форматов как один и тот же тест.']),
  TOPIK: exam('TOPIK', [
    ['l', 'L', 'Разбери задания TOPIK на слух', 120, topikListening(1)],
    ['r', 'R', 'Найди опорные фразы в текстах TOPIK', 120, topikReading(1)],
    ['w', 'W', 'Напиши ответ для TOPIK II и сверь критерии', 150, topikWrite, 'ii'],
  ], ['Проверь себя на заданиях TOPIK', 45, topikReading(1),
    'Открой демо чтения и аудирования, для TOPIK II проверь письмо отдельно. Это мини-проба типов заданий, не полный вариант и не оценка уровня.',
    'Повтори слабую часть. Если демо недоступно, возьми упражнение навыка из открытого учебника; в уровень TOPIK его не переводят.'], null, sejong),
  JLPT: exam('JLPT', [
    ['v', 'V', 'Разбери лексику и кандзи своего уровня JLPT', 120, jlpt],
    ['g', 'G', 'Подставь грамматику в контекст заданий JLPT', 120, jlpt],
    ['r', 'R', 'Найди опорные места в текстах JLPT', 120, jlpt],
    ['l', 'L', 'Разбери пропущенные детали на слух в JLPT', 120, jlpt],
  ], ['Сделай учебную пробу JLPT', 150, jlpt,
    'Выбери свой уровень, реши разделы и выпиши ошибки. Не переводи долю верных ответов в официальный балл или уровень.',
    'Повтори раздел, где чаще ошибался. Если задания почти не получаются, возьми пробу предыдущего уровня и потом вернись к целевому.'], null, irodori),
  HSK: exam('HSK', [
    ['l', 'L', 'Разбери ошибки аудирования HSK', 120, hsk],
    ['r', 'R', 'Найди знакомые слова и связи в тексте HSK', 120, hsk],
    ['w', 'W', 'Сверь письменное задание HSK своего уровня', 120, hsk, 'optional'],
    ['s', 'S', 'Запиши устный ответ, если он есть в твоём формате HSK', 90, hsk, 'optional'],
    ['t', 'T', 'Проверь точность перевода, если он есть в твоём формате HSK', 120, hsk, 'optional'],
  ], ['Сделай пробу HSK своего уровня', 120, hsk,
    'В разделе Sample Questions выбери тот же уровень и версию, что у твоего экзамена. Проверяй письменную и устную части, только если они есть в твоём формате.',
    'Отметь слабый тип заданий и повтори его в том же формате. Не сравнивай баллы разных версий напрямую.']),
  GOETHE: exam('Goethe-Zertifikat', [
    ['r', 'R', 'Найди опорные фразы в задании Goethe', 120, goethe],
    ['l', 'L', 'Разбери детали, пропущенные в аудио Goethe', 120, goethe],
    ['w', 'W', 'Напиши ответ и проверь все пункты Goethe', 120, goethe],
    ['s', 'S', 'Запиши устный ответ для Goethe', 120, goethe],
  ], ['Сделай пробу Goethe своего уровня', 150, goethe,
    'Выбери подходящие уровень и возрастной вариант, если они разделены. Сверь ответы с ключами и критериями.',
    'Повтори слабый модуль отдельно и вернись к новому пробному заданию того же уровня.'], null, goetheB2),
  TESTDAF: exam('TestDaF', [
    ['r', 'R', 'Разбери связи и выводы в текстах TestDaF', 120, dafDigital],
    ['l', 'L', 'Потренируй заметки по аудио TestDaF', 120, dafDigital],
    ['w', 'W', 'Напиши ответ с опорой на материал TestDaF', 150, dafDigital],
    ['s', 'S', 'Запиши устный ответ для TestDaF', 120, dafDigital],
  ], ['Сделай диагностические задания TestDaF', 120, dafDigital,
    'Выбери цифровые задания или бумажный Modelltest: не смешивай результаты. ' + writingCheck,
    'Разбери тип ошибок в слабой части. Повтори её в том же формате; не выводи TDN из короткой пробы.'], null, dafPaper),
};

const skillCourse = (id, name, source, modules, [title, minutes, check, retry]) =>
  ({ id, name, kind: id, modules: modules.map(([moduleId, label, time]) => moduleOf([moduleId, null, label, time, source])),
    checkpoint: { title, minutes, source, check, retry } });
const applicationCourses = {
  essay: skillCourse('essay', 'Эссе', essay, [
    ['choose', 'Выбери историю для эссе', 30],
    ['draft', 'Набросай текст по вопросу программы', 90],
    ['revise', 'Сверь каждую часть эссе с вопросом', 45],
  ], ['Проверь черновик эссе', 35,
    'Прочитай текст вслух. В нём есть ответ на настоящий вопрос, один конкретный пример и твой вывод?',
    'Если ответ размытый, перепиши один абзац с конкретной деталью. Снова сверь вопрос и объём.']),
  documents: skillCourse('documents', 'Документы и переводы', documents, [
    ['format', 'Сверь формат и нужен ли перевод', 30],
    ['request', 'Запроси документ', 30],
    ['check', 'Проверь комплект и все страницы', 30],
  ], ['Проверь готовый документ', 25,
    'Сверь написание имени, все страницы, читаемость и требование программы к переводу и заверению.',
    'Исправь конкретное расхождение у школы или переводчика. Оцени срок и цену отдельно; не отмечай готовность до повторной проверки.']),
  recommendation: skillCourse('recommendation', 'Рекомендации', recommend, [
    ['choose', 'Выбери автора рекомендации', 30],
    ['examples', 'Подготовь примеры для рекомендации', 45],
    ['send', 'Сверь, как автор отправит письмо', 30],
  ], ['Проверь статус рекомендации', 20,
    'Убедись, что автор согласен, получил верный способ отправки и знает срок. Если письмо уже отправлено, проверь статус в кабинете.',
    'Если нет ответа, напомни один раз и проверь запасного автора. Не пиши письмо от имени рекомендателя.']),
};

const testByTrack = Object.fromEntries(Object.keys(exams).map((id) => [id.toLowerCase(), id]));
testByTrack.toefl = 'TOEFL_IBT_2026';

export function examCourse(step) {
  const code = step.target?.test ?? testByTrack[step.track];
  if (!Object.hasOwn(exams, code)) return null;
  const course = { ...exams[code], scoreRange: SCORE_LIMITS[code] };
  const level = step.target?.min ?? step.target?.recommendedMin;
  if (code === 'TOPIK') {
    const advanced = level != null && level >= 3;
    const examLevel = advanced ? 2 : 1;
    const sources = { L: topikListening(examLevel), R: topikReading(examLevel), W: topikWrite };
    return { ...course, modules: course.modules.filter(({ only }) => !only || advanced)
      .map((item) => ({ ...item, source: sources[item.part] })),
      checkpoint: { ...course.checkpoint, source: sources.R },
      ...(level == null ? { note: 'Пока неизвестно, нужен TOPIK I или II. В плане вводные задания TOPIK I; проверь уровень по условиям программы.' } : {}) };
  }
  return course;
}

export function applicationCourse(kind) {
  return Object.hasOwn(applicationCourses, kind) ? applicationCourses[kind] : null;
}

const onCourseScale = (course, score) => Number.isFinite(score) && course.scoreRange
  && score >= course.scoreRange.min && score <= course.scoreRange.max
  && Math.abs(Math.round((score - course.scoreRange.min) / course.scoreRange.step)
    - (score - course.scoreRange.min) / course.scoreRange.step) < 1e-8;
const scoreLabel = (test, value) => {
  if (test === 'JLPT') return `N${6 - value}`;
  if (test === 'GOETHE') return ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'][value - 1];
  if (test === 'TESTDAF') return `TDN ${value}`;
  return String(value).replace('.', ',');
};

export function learningContext(course, { test, current, target, recommended, recent } = {}) {
  if (!course || !test || !onCourseScale(course, target)) return '';
  const aim = scoreLabel(test, target);
  const weak = Object.entries(recent?.parts ?? {}).filter(([, score]) => Number.isFinite(score)).sort((a,b) => a[1] - b[1])[0]?.[0];
  const focus = weak && course.modules.find(({ part }) => weak === part)?.title;
  const source = recommended ? 'ориентир программы' : 'порог программы';
  if (onCourseScale(course, current)) return `${course.name}: ${recent ? 'пробник' : 'указанный балл'} ${scoreLabel(test, current)} → ${source} ${aim}.${focus ? ` Сначала: ${focus[0].toLowerCase() + focus.slice(1)}.` : ''}`;
  return `${course.name}: ${source} ${aim}. Сначала определи стартовый результат по пробным заданиям.`;
}

export function mockAdvice(course, { target, current, parts, recent, tooLate, knownCertificate = false } = {}) {
  if (tooLate) return 'Не спеши оплачивать экзамен: проверь, успеет ли результат, доступна ли разрешённая программой замена или следующий набор.';
  const least = recent?.parts && Object.entries(recent.parts).filter(([, score]) => Number.isFinite(score)).sort((a, b) => a[1] - b[1])[0]?.[0];
  const focus = least && course.modules.find(({ part }) => part === least);
  // Например, 180 баллов HSK нельзя сравнивать с отметкой уровня 5.
  if (!onCourseScale(course, target) || !onCourseScale(course, current)) return `${course.checkpoint.check} Если не получилось: ${course.checkpoint.retry}`;
  if (current < target) return [
    knownCertificate ? 'Текущий сертификат ниже цели.' : 'Результат пробы ниже цели.',
    focus ? `${focus.title}.` : null, course.checkpoint.retry,
    'Если времени на подтверждённый результат не осталось, сверь разрешённую замену или другой набор.',
  ].filter(Boolean).join(' ');
  return parts ? `Общий результат достиг цели. Сверь минимумы по частям. ${nextVersion}`
    : `Общий результат достиг цели. Для подачи всё равно проверь результат, который принимает программа. ${nextVersion}`;
}
