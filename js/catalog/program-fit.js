// Представление уже посчитанных правил. Не меняем допуск и не заполняем
// неизвестные требования предположениями.
import { countryName } from '../lib/countries.js';
import { bucketOf, testName } from './wording.js';

function scoreMatch(rule, scores, label, withParts = false) {
  if (rule.advisory || rule.optional) return null;
  // Берём только вариант, который сравнивается в анкете: результат без
  // отдельных требований к частям. Ориентиры и отсутствие порога не числа.
  for (const { test, min, parts } of rule.anyOf ?? []) {
    const got = scores?.find((entry) => entry.test === test);
    if (Number.isFinite(got?.score) && (!withParts || !parts) && (min == null || got.score >= min)) {
      return min == null
        ? `${label}: в анкете есть принятый программой ${testName(test)}.`
        : `${label}: ${testName(test)} ${got.score}, программа требует от ${min}.`;
    }
  }
  return null;
}

export function matchedRules(program, profile, passed) {
  const result = [];
  for (const field of passed) {
    const rule = program.eligibility?.[field];
    if (!rule || rule.noLimit || rule.notMeasured || rule.definedBy) continue;
    const label = {
      citizenship: () => profile.citizenship ? `Гражданство: ${countryName(profile.citizenship)} подходит по этому условию.` : null,
      schoolCountry: () => profile.schoolCountry ? `Страна школы: ${countryName(profile.schoolCountry)} подходит по этому условию.` : null,
      schoolYears: () => Number.isFinite(rule.askBelow ?? rule.min)
        ? `Школа: у тебя ${profile.schoolYears} лет обучения, в условии программы от ${rule.askBelow ?? rule.min}.`
        : null,
      graduationYear: () => (Number.isInteger(rule.min) || Number.isInteger(rule.max)
        || (rule.maxRelative === 'applicationYear' && program.deadline?.confidence === 'confirmed'))
        && (rule.maxRelative !== 'applicationYear' || program.deadline?.confidence === 'confirmed')
        ? `Год выпуска ${profile.graduationYear} укладывается в условия программы.` : null,
      gpa: () => !rule.advisory && Number.isFinite(rule.min) && rule.scale === profile.gpa?.scale
        ? `Средний балл: у тебя ${profile.gpa.value}, программа требует от ${rule.min} по той же шкале.` : null,
      language: () => scoreMatch(rule, profile.languageTests, 'Язык', true),
      exam: () => scoreMatch(rule, profile.exams, 'Экзамен'),
    }[field]?.();
    if (label) result.push(label);
  }
  return result;
}

const stateOf = ({ code }) => code.split('.')[1];

export function programNext(model) {
  if (model.closed) {
    return { kind: 'source', title: 'Проверь, объявлен ли следующий набор',
      detail: 'Записанный срок уже прошёл. Подтверди на сайте, открыт ли приём сейчас.' };
  }
  const barriers = model.reasons.filter(reason => reason.status === 'fail');
  if (barriers.length) {
    if (barriers.some(reason => reason.workarounds.length)) {
      return { kind: 'reasons', title: 'Проверь описанный обходной путь',
        detail: 'Смотри, к какому условию он относится. Он не отменяет остальные требования.' };
    }
    if (barriers.every(reason => ['language.below', 'exam.below'].includes(reason.code))) {
      return { kind: 'source', title: 'Сверь срок подачи и даты экзамена',
        detail: 'Сейчас результат ниже порога. Не записывайся на пересдачу, пока не проверишь, когда нужен результат.' };
    }
    if (!model.hasDetails || model.conditionsPending || model.conditionsFailed) {
      return { kind: 'source', title: 'Сверь условие на сайте программы',
        detail: 'В анкете есть несовпадение, а подробности ещё не загрузились.' };
    }
    return { kind: 'catalog', title: 'Посмотри другие программы',
      detail: 'По сохранённой анкете не совпало хотя бы одно обязательное условие.' };
  }
  if (model.reasons.some(reason => ['no-value', 'score-missing'].includes(stateOf(reason)))) {
    return { kind: 'profile', title: 'Добавь недостающий ответ в анкету',
      detail: 'Смотри ниже, какого ответа не хватило для проверки.' };
  }
  if (model.bucket === 'yes') {
    return { kind: 'plan', title: 'Добавь программу в план',
      detail: 'Сверь остальные условия и срок на сайте программы. Добавление цели не отправляет заявку.' };
  }
  return { kind: 'source', title: 'Сверь условия, которые ещё не проверены',
    detail: 'Ниже видно, что нужно уточнить. Неизвестное требование не означает отказ.' };
}

export function catalogOverview(rows) {
  const matches = rows.filter(row => bucketOf(row.verdict) === 'yes');
  const dated = matches.filter(row => row.program.deadline?.confidence === 'confirmed');
  return {
    matches: matches.length,
    open: dated.filter(row => row.deadline === 'open').length,
    closed: dated.filter(row => row.deadline === 'closed').length,
    review: rows.filter(row => ['likely', 'check'].includes(bucketOf(row.verdict))).length,
  };
}
