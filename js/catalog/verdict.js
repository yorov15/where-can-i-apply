import {
  checkCitizenship,
  checkSchoolCountry,
  checkSchoolYears,
  checkGraduationYear,
  checkAge,
  checkGpa,
  checkLanguage,
  checkExam,
} from './rules.js';

// Порядок полей задаёт порядок причин в выдаче.
export const FIELDS = [
  ['citizenship', checkCitizenship],
  ['schoolCountry', checkSchoolCountry],
  ['schoolYears', checkSchoolYears],
  ['graduationYear', checkGraduationYear],
  ['age', checkAge],
  ['gpa', checkGpa],
  ['language', checkLanguage],
  ['exam', checkExam],
];

// Одно fail перевешивает всё. Процентов совпадения здесь нет намеренно:
// если недостающая часть — это гражданство, любые проценты равны нулю.
// textConditions в цвет не входят: они есть почти у каждой программы, и
// если каждое красит в жёлтый, светофор перестаёт различать.
// today нужен одному правилу — возрасту, и только когда программа не
// объявила дат приёма. Считать возраст не на чем, а «сегодня» ошибается
// не больше чем на год, что правило и учитывает.
//
// Относительная граница по году выпуска такой подмены не делает
// намеренно: год подачи может отличаться от текущего, и ошибка там
// отсеяла бы человека молча.
export function evaluate(profile, program, today = null, { includePassed = false } = {}) {
  const ctx = { deadline: program.deadline ?? null, today };
  const results = FIELDS.map(([field, fn]) => ({
    field,
    ...fn(profile, program.eligibility?.[field] ?? null, ctx),
  }));

  // Пол анкета не спрашивает, поэтому женский вуз не может дать «Подходишь»:
  // условие остаётся видимым, а проверяет его сам человек.
  if (program.womenOnly) {
    results.push({ field: 'gender', status: 'unknown', code: 'gender.women-only', params: {} });
  }

  const fails = results.filter((x) => x.status === 'fail');
  const unknowns = results.filter((x) => x.status === 'unknown');

  // Поля, про которые человек написал «требования нет», возвращаются
  // отдельно от причин. На цвет они не влияют, но и молчать о них нельзя:
  // «программа этого не требует» — полезный факт, и человек вправе знать,
  // что за ним стоит чужая подпись, а не цитата из источника.
  const attested = FIELDS.filter(
    ([field]) => program.eligibility?.[field]?.noLimit === true
  ).map(([field]) => field);

  const status = fails.length ? 'no' : unknowns.length ? 'check' : 'yes';
  const verdict = { status, reasons: [...fails, ...unknowns], attested };
  if (includePassed) verdict.passed = results.filter(result => result.status === 'pass').map(result => result.field);
  return verdict;
}
