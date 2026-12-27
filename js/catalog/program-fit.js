// Представление уже посчитанных правил. Не меняем допуск и не заполняем
// неизвестные требования предположениями.
import { countryName } from '../lib/countries.js';
import { SCALES, toPercent } from '../lib/scales.js';
import { bucketOf, testName } from './wording.js';

function scoreMatch(rule, scores, label, withParts = false) {
  if (rule.advisory || rule.optional) return null;
  // Берём только вариант, который сравнивается в анкете: результат без
  // отдельных требований к частям. Ориентиры и отсутствие порога не числа.
  for (const { test, min, parts } of rule.anyOf ?? []) {
    const got = scores?.find((entry) => entry.test === test);
    if (Number.isFinite(got?.score) && (!withParts || !parts) && (min == null || got.score >= min)) {
      return min == null
        ? `${label}: вуз принимает ${testName(test)}. Результат есть в твоей анкете.`
        : `${label}: у тебя ${testName(test)} ${got.score}. Нужно от ${min}.`;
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
      citizenship: () => profile.citizenship ? `Гражданство: ${countryName(profile.citizenship)} подходит.` : null,
      schoolCountry: () => profile.schoolCountry ? `Страна школы: ${countryName(profile.schoolCountry)} подходит.` : null,
      schoolYears: () => Number.isFinite(rule.askBelow ?? rule.min)
        ? `Школа: у тебя ${profile.schoolYears} лет обучения. В условии указано от ${rule.askBelow ?? rule.min}.`
        : null,
      graduationYear: () => (Number.isInteger(rule.min) || Number.isInteger(rule.max)
        || (rule.maxRelative === 'applicationYear' && program.deadline?.confidence === 'confirmed'))
        && (rule.maxRelative !== 'applicationYear' || program.deadline?.confidence === 'confirmed')
        ? `Год выпуска ${profile.graduationYear} подходит по условиям программы.` : null,
      age: () => profile.birthDate && (Number.isFinite(rule.min) || Number.isFinite(rule.max) || Number.isFinite(rule.maxExclusive))
        ? 'Возраст: подходит по условиям программы.' : null,
      gpa: () => {
        if (rule.advisory || !Number.isFinite(rule.min) || !Number.isFinite(profile.gpa?.value)) return null;
        if (rule.scale === profile.gpa.scale) return `Средний балл: у тебя ${profile.gpa.value}. Нужно от ${rule.min} по той же шкале.`;
        if (!Object.hasOwn(SCALES, profile.gpa.scale) || !Object.hasOwn(SCALES, rule.scale)) return null;
        const mine = toPercent(profile.gpa.value, profile.gpa.scale);
        const need = toPercent(rule.min, rule.scale);
        return `Средний балл: у тебя ${profile.gpa.value} (≈${Math.round(mine)}%). Нужно от ${rule.min}${rule.scale === 'PERCENT' ? '%' : ` (≈${Math.round(need)}%)`}.`;
      },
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
      detail: 'Срок прошёл. Проверь на сайте программы, открыли ли новый приём.' };
  }
  const barriers = model.reasons.filter(reason => reason.status === 'fail');
  if (barriers.length) {
    if (barriers.some(reason => reason.workarounds.length)) {
      return { kind: 'reasons', title: 'Проверь другой способ выполнить условие',
        detail: 'Ниже указано, для какого условия подходит этот способ. Остальные требования действуют.' };
    }
    if (barriers.every(reason => ['language.below', 'exam.below'].includes(reason.code))) {
      return { kind: 'source', title: 'Сверь срок подачи и даты экзамена',
        detail: 'Твой результат ниже порога. Перед пересдачей проверь, к какому дню вуз ждёт результат.' };
    }
    if (!model.hasDetails || model.conditionsPending || model.conditionsFailed) {
      return { kind: 'source', title: 'Сверь условие на сайте программы',
        detail: 'Как минимум одно условие не совпало с твоей анкетой. Подробности ещё не загрузились.' };
    }
    return { kind: 'catalog', title: 'Посмотри другие программы',
      detail: 'По твоей анкете хотя бы одно обязательное условие не выполнено.' };
  }
  if (model.reasons.some(reason => ['no-value', 'score-missing'].includes(stateOf(reason)))) {
    return { kind: 'profile', title: 'Дополни анкету',
      detail: 'Ниже указано, какого ответа не хватает.' };
  }
  if (model.bucket === 'yes') {
    return { kind: 'plan', title: 'Добавь программу в план',
      detail: 'Сверь остальные условия и срок на сайте программы. Заявку подашь отдельно.' };
  }
  return { kind: 'source', title: 'Уточни условия на сайте программы',
    detail: 'Ниже указано, что проверить. Пока условия неясны, вывод о допуске делать рано.' };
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
