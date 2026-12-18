import { DIAGNOSTIC_TESTS, diagnosticLabel, diagnosticScore } from '../exams/exam-diagnostic.js';
import { SCORE_LIMITS } from '../lib/limits.js';
import { isSent, statusOf } from '../lib/goal-status.js';
import { deadlineState } from '../lib/deadline.js';
import { safeHttpUrl } from '../lib/url.js';
import { evaluate } from '../catalog/verdict.js';

const langCourse = test => !['SAT', 'TRYOS'].includes(test);
const retired = new Set(['TOEFL_IBT']);
const names = test => test === 'TRYOS' ? 'TR-YÖS' : SCORE_LIMITS[test]?.name ?? test;
const variant = (test, min, text) => ({ test, min, text });
const overrides = {
  itu: { verify: /TR-YÖS — не ниже 400 из 500\./u, url: 'https://www.sis.itu.edu.tr/EN/regulations/valid-exam-results.php',
    tests: [variant('TRYOS', 400, 'TR-YÖS от 400 из 500 — один из допущенных способов подачи.')] },
  'koc-university': { verify: /Есть и турецкий вступительный экзамен TR-YÖS:/u,
    url: 'https://international.ku.edu.tr/undergraduate-programs/how-to-apply/',
    tests: [variant('TRYOS', null, 'Правило зависит от факультета: условия для права, инженерии и гуманитарных различаются. Сверь выбранный факультет.')] },
  yeditepe: { verify: /TR-YÖS — государственный экзамен для иностранцев/u,
    url: 'https://yeditepe.edu.tr/sites/default/files/2024-08/international-student-admission-guidelines.pdf',
    tests: [variant('TRYOS', null, 'В таблице вуза отдельные пороги: 425 для медицины, стоматологии и фармации, 350 для других факультетов.')] },
  'metu-turkey': { verify: /первые 5% на TR-YÖS/u,
    url: 'https://iso.metu.edu.tr/en/application-requirements',
    tests: [variant('TRYOS', null, 'Требование о месте в рейтинге не равно одному порогу баллов. Сверь правила своего факультета.')] },
  lmu: { verify: /TestDaF с четвёркой во всех разделах/u,
    url: 'https://www.lmu.de/en/study/degree-students/prerequisites/german-proficiency/',
    tests: [variant('TESTDAF', 4, 'Для этого пути нужен TDN 4 по каждой части. Не используй среднее.'),
      variant('DSH', 2, 'Другой принимаемый университетом путь — DSH-2.'),
      variant('GOETHE', 6, 'Для регистрации в списке LMU указан Goethe C2 (GDS).')] },
  zurich: { verify: /TestDaF принимают при среднем результате TDN 4/u,
    url: 'https://www.uzh.ch/en/studies/application/languagerequirements.html',
    tests: [variant('TESTDAF', null, 'Вуз требует в среднем TDN 4 и не ниже TDN 3 в каждой части. Один общий ввод не проверит оба условия.'),
      variant('GOETHE', 5, 'В списке немецких сертификатов UZH есть Goethe C1 и C2.')] },
  'marburg-mittelhessen-path': { verify: /Goethe B2, telc Deutsch B2 или TestDaF 4 × TDN 3/u,
    url: 'https://www.uni-marburg.de/en/studienkolleg/spezialisation-modules/entrance-test-and-application/copy_of_german-language-qualification',
    tests: [variant('GOETHE', 4, 'Goethe B2 указан для поступления в Studienkolleg, не для прямого поступления.'),
      variant('TESTDAF', 3, 'Принимается TDN 3 по всем четырём частям для этого Studienkolleg.')] },
  'giessen-mittelhessen-path': { verify: /Goethe B2, telc Deutsch B2 или TestDaF 4 × TDN 3/u,
    url: 'https://www.uni-giessen.de/en/international-pages/study/language-proficiency/application?set_language=en',
    tests: [variant('GOETHE', 4, 'Goethe B2 указан для поступления в Studienkolleg, не для прямого поступления.'),
      variant('TESTDAF', 3, 'Принимается TDN 3 по всем четырём частям для этого Studienkolleg.')] },
};

function courseEvidence(program, details) {
  const page = details?.programs?.[program.id];
  const signed = Boolean(page?.source?.approvedBy && page.source.lastVerified && safeHttpUrl(page.source.url));
  if (!signed) return new Map();
  const current = new Map();
  for (const field of ['language', 'exam']) {
    const rule = program.eligibility?.[field];
    if (!rule?.anyOf?.length || rule.notMeasured || rule.definedBy) continue;
    for (const item of rule.anyOf) if (item.test && !retired.has(item.test)) {
      current.set(item.test, { ...item, field, url: page.source.url,
        recommended: rule.advisory === true || rule.optional === true });
    }
  }
  // Большинство этих вариантов проверяется в опубликованной карточке
  // как текст, а не как автоподстановка в анкету. Связь исчезнет, если
  // подтверждающий пункт убран или карточка ещё не загрузилась.
  const override = Object.hasOwn(overrides, program.id) ? overrides[program.id] : null;
  if (override && details?.conditions?.[program.id]?.some(({ ru }) => override.verify.test(ru))) {
    for (const row of override.tests) current.set(row.test, { ...row, url: override.url,
      field: langCourse(row.test) ? 'language' : 'exam', recommended: false });
  }
  return current;
}

export function examCourseTargets({ programs = [], details, routeState, today, study } = {}) {
  const saved = new Set(routeState?.goals ?? []);
  return programs.filter(p => saved.has(p.id) && !isSent(statusOf(routeState, p.id).status)
    && deadlineState(p.deadline, today) !== 'closed').map(program => {
    const evidence = courseEvidence(program, details);
    const exams = Object.fromEntries(DIAGNOSTIC_TESTS.flatMap(test => {
      const found = evidence.get(test);
      // План может содержать рекомендованный курс до загрузки правил.
      // До появления официальной карточки подстановка не разрешена.
      if (!found) return [];
      const context = study?.active?.find(({ step, plan }) => plan.test === test && step.programIds?.includes(program.id));
      const cutoff = program.deadline?.confidence === 'confirmed' ? program.deadline.closes : null;
      const examBound = context?.end && (context.plan.booked === context.end
        || (cutoff && !context.plan.expectedDeadline && !context.plan.tooLate)) ? context.end : null;
      const alternatives = [...evidence.values()].filter(item => item.test !== test && item.field === found.field
        && !found.recommended && !item.recommended)
        .map(row => ({ name: names(row.test), url: row.url, text: row.text ?? null }));
      const target = diagnosticScore(test, found.min) && !found.parts ? found.min : null;
      return [[test, { target, suggested: target != null ? diagnosticLabel(test, target) : null,
        text: found.text, advisory: found.recommended, official: found.url,
        date: examBound ?? cutoff ?? null, dateKind: examBound ? 'exam' : cutoff ? 'filing' : null,
        alternatives }]];
    }));
    return { id: program.id, label: program.name.ru.split(' — ')[0], exams };
  });
}

export function optionsWithoutExam(test, { programs = [], details, profile, today, routeState }, selectedId) {
  if (!profile?.citizenship) return [];
  const field = langCourse(test) ? 'language' : 'exam';
  const target = programs.find(p => p.id === selectedId);
  const excluded = new Set(routeState?.goals ?? []);
  return programs.flatMap(p => {
    if (excluded.has(p.id) || target && target.hostCountry !== p.hostCountry) return [];
    const rule = p.eligibility?.[field];
    const source = details?.programs?.[p.id]?.source;
    if (p.deadline?.confidence !== 'confirmed' || !['open', 'due', 'upcoming'].includes(deadlineState(p.deadline, today))
      || !source?.approvedBy || !safeHttpUrl(source.url)
      || !(rule?.noLimit || (rule?.optional === true && rule.anyOf?.some(item => item.test === test)))
      || evaluate(profile, p, today).status === 'no') return [];
    return [{ id: p.id, name: p.name.ru, official: source.url }];
  }).slice(0, 4);
}
