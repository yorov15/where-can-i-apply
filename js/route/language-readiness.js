import { joinOr, testName } from '../catalog/wording.js';
import { safeHttpUrl } from '../lib/url.js';

const linesOf = (conditions) => (conditions ?? []).filter(({ kind, field, ru, test }) => typeof ru === 'string'
  && (field === 'language' || kind === 'documents' && ['language', 'english', 'chinese', 'japanese', 'korean', 'german'].includes(test?.group)
    || field == null && kind === 'note' && /(?:язык|англоязычн|двуязычн|на (?:китайском|английском|японском|корейском|немецком))/iu.test(ru)));
const teaching = /(?:язык(?:а|у)? обучени|на (?:английском|китайском|корейском|японском|немецком)|англоязычн|двуязычн)/iu;
const stage = /(?:для выпуска|к выпуску|на диплом|после (?:подачи|оплаты заявки|зачисления)|до подачи не требуется|знать заранее не нужно|первые полгода)/iu;
const branches = /(?:зависит от языка|язык зависит от программы|для программ не на английском|для (?:остальных|других) специальностей|требовани[ея] (?:выбранного вуза|кафедры))/iu;
const alternative = /(?:вместо (?:балла|сертификата)|(?:можно не сдавать|освобождают)[, —:]+(?:если|при|тех)|принимают (?:также|и другой)|подходят и английский|языков(?:ого|ый) курс при вузе)/iu;
const admission = /(?:минимал[а-яё]* балл[а-яё]*|минимума нет|нужен (?:один сертификат|английский|балл английского)|сертификат по английскому обязателен)/iu;
const variations = /(?:формат|шкал[аеуы]|верси[июя]|порог.{0,25}факультет|факультет.{0,25}требу)/iu;
const score = (value) => typeof value === 'number' && Number.isFinite(value);
const num = (value) => String(value).replace('.', ',');
const levels = (text) => [...new Set([...text.matchAll(/(?:HSK\s*([1-6])(?=\D|$)|([1-6])(?:-?(?:й|го))?\s*уров[а-яё]+)/giu)]
  .map((match) => Number(match[1] ?? match[2])))].sort();

function mentionedScores(profile, options) {
  const labels = (tests) => tests.map(({ test, score: value }) => `${testName(test)} ${num(value)}`);
  const recorded = (profile?.languageTests ?? []).filter(({ score: value }) => score(value));
  const matched = recorded.filter(({ test }) => options.some((option) => option.test === test));
  return { matched, listed: joinOr(labels(matched.length ? matched : recorded)), unrelated: recorded.length > 0 && !matched.length };
}

export function languageNotice({ goalId, rule, verdict, profile, conditions, page }) {
  const lines = linesOf(conditions);
  const context = lines.find(({ ru }) => stage.test(ru) && (teaching.test(ru) || /язы|HSK|TOEFL/iu.test(ru)));
  const scope = lines.find(({ ru }) => branches.test(ru));
  const instruction = lines.find(({ ru }) => /^(?:Учат на|Обучают на|Язык обучени|Уч[её]ба на|Обучение проходит на|Бакалавриат целиком на|(?:Лекции|Занятия|Курсы) (?:проходят|ведутся) на)/iu.test(ru));
  const choice = lines.find(({ ru }) => alternative.test(ru) || variations.test(ru) && /(?:факультет|версию TOEFL не уточняет)/iu.test(ru));
  const gate = lines.find(({ ru }) => admission.test(ru));
  const exam = Array.isArray(rule?.anyOf) ? rule.anyOf : [];
  const missing = verdict?.reasons.find(({ field }) => field === 'language')?.code;
  const { listed, unrelated } = mentionedScores(profile, exam);
  if (!exam.length && !scope && !context && !choice && !gate && !instruction && rule?.noLimit) return null;

  let summary, scopedHsk;
  if (scope) {
    const hsk = (profile?.languageTests ?? []).find((item) => item.test === 'HSK' && score(item.score));
    const required = /HSK/u.test(scope.ru) ? levels(scope.ru) : [];
    if (required.length > 1) scopedHsk = required;
    if (hsk && scopedHsk) {
      summary = hsk.score < required[0]
        ? `У тебя HSK ${num(hsk.score)}: это ниже обоих указанных уровней. Сверь специальность, возможную замену сертификата и срок подачи.`
        : `У тебя HSK ${num(hsk.score)}. Сверь, какой уровень, балл по тесту и срок действия сертификата требуют для твоей специальности.`;
    } else summary = 'Сначала выбери направление и язык обучения. Сверь, какой сертификат нужен именно на этой ветке.';
  } else if (exam.length) {
    const requirement = joinOr(exam.map(({ test, min }) => `${testName(test)}${score(min) ? ` от ${num(min)}` : ''}`));
    const basis = rule.advisory
      ? `Ориентиры программы: ${requirement}. Это не порог отказа.`
      : `В каталоге для допуска указан ${requirement}.`;
    const compare = ({
      'language.below': 'Указанный результат ниже соответствующего порога. Сверь принимаемую альтернативу или пересдачу до срока.',
      'language.below-advisory': 'Указанный результат ниже ориентира, но это не отказ. Сверь, какой сертификат принимают.',
      'language.parts-unknown': 'Сверь минимумы по отдельным частям: общего балла недостаточно для проверки.',
      'language.score-missing': 'Укажи свой результат, чтобы сравнить его на той же шкале.',
      'language.other-test': 'Этого теста нет среди перечисленных здесь. Уточни, примут ли его вместо указанного.',
      'language.no-certificate': 'Результат не указан. Проверь формат и возможное освобождение до записи на тест.',
    })[missing] ?? (listed && !unrelated ? 'Сверь формат, давность результата и условия выбранного направления.' : 'Сверь требования и язык обучения для своего направления.');
    summary = [listed ? `В анкете: ${listed}.` : '', basis, compare].filter(Boolean).join(' ');
    if (context && /после (?:подачи|оплаты заявки)/iu.test(context.ru)) {
      summary = [listed ? `В анкете: ${listed}.` : '', 'Следуй сроку загрузки, который вуз указывает для результата.', compare].filter(Boolean).join(' ');
    }
  } else {
    summary = instruction || context || gate ? 'Раздели язык обучения и то, что нужно приложить при подаче. Сверь формат подтверждения для своего направления.'
      : 'Язык обучения или порог по выбранному направлению здесь не подтверждён. Сверь их на странице программы до записи на экзамен.';
  }

  // Публикуем имеющиеся фразы целиком, чтобы «при подаче» и «к выпуску»
  // не теряли оговорок, а вывеска HSK 4 не превращалась в порог для всех.
  const notes = [...new Set([scope, context, instruction, gate, choice].filter(Boolean)
    .map(({ ru }) => ru.replace(/\s+Сертификат не старше \d{1,2} [а-яё]+ 20\d{2}\.?$/iu, '')))].slice(0, 3);
  const exemption = scope && lines.find(({ ru }) => /CSCA/u.test(ru)
    && /(?:освобожд|можно не пода|не требуют (?:HSK|сертификат)|(?:отч[её]т|сертификат) HSK не нужен)/iu.test(ru));
  if (exemption && !notes.includes(exemption.ru)) notes.push(exemption.ru);
  const postFiling = context && /после (?:подачи|оплаты заявки)/iu.test(context.ru);
  const checkBeforeFiling = !postFiling && !rule?.optional && !rule?.advisory && Boolean(scope || exam.length && missing);
  return { code: 'language-readiness', goalId, text: summary, notes, checkBeforeFiling, ...(scopedHsk ? { scopedHsk } : {}),
    url: safeHttpUrl(page?.source?.url ?? page?.applyUrl) };
}

export function scopedHskProgress(warnings, goalIds, test, current) {
  if (test !== 'HSK' || !Array.isArray(goalIds)) return null;
  const levels = warnings.find((notice) => notice.scopedHsk && goalIds.includes(notice.goalId))?.scopedHsk;
  if (!levels) return null;
  return `HSK: ${score(current) ? `указан уровень ${num(current)}. ` : ''}Для этой цели нужен уровень ${joinOr(levels.map(String))}, в зависимости от специальности. Сверь ветку и балл сертификата.`;
}
