import { money } from '../catalog/cost.js';
import { testName, joinOr } from '../catalog/wording.js';
import { examCourse } from '../exams/course-library.js';
import { safeHttpUrl } from '../lib/url.js';
import { daysBetween, formatDue } from '../lib/format.js';
import { deadlineSchedule } from '../lib/deadline.js';
import { statusOf } from '../lib/goal-status.js';
import { taskHash } from '../lib/task-key.js';
import { SCORE_LIMITS, scoreProblem } from '../lib/limits.js';
import { shortGoal } from './week-task-copy.js';

// У отдельного гранта обычная заявка не подтверждает сдачу его комплекта.
const SEPARATE_GRANT_BUNDLE = /applications for the [^.]+ grant are completed separately from regular admissions and require supplemental application materials including an essay, letter of recommendation, and a css \(college scholarship service\) profile\./iu;
export function grantSupplementCheck(conditions, page) {
  const source = page?.source;
  const url = source?.approvedBy && source.lastVerified ? safeHttpUrl(source.url) : null;
  if (!url || !(conditions ?? []).some(row => row.kind === 'documents' && typeof row.recommendationEvidence === 'string'
    && SEPARATE_GRANT_BUNDLE.test(row.recommendationEvidence))) return null;
  return {
    title: 'Сверь обязательный комплект гранта',
    text: 'Грант оформляется отдельно от обычной заявки: подготовь эссе, рекомендацию и CSS Profile. Сверь комплект и порядок отправки у вуза. Отметка этого дела не означает, что материалы отправлены.',
    url,
  };
}

export const urgentExamRisk = ({ signal }) => signal === 'missed' || signal === 'late';

function acceptedOptions(step, goal) {
  const member = step.members?.find(({ programId }) => programId === goal.id);
  const rule = goal.program?.eligibility?.[(step.group ?? step.testGroup) === 'standard' ? 'exam' : 'language'];
  return { member, options: member?.options?.length ? member.options : rule?.anyOf ?? [] };
}

export function goalExamRisk(step, exam, goal, profile, today, conditionalCertificate = false) {
  const { member, options } = acceptedOptions(step, goal);
  const results = [...(profile?.languageTests ?? []), ...(profile?.exams ?? [])];
  // Общая цель курса может быть выше порога этой программы. Сверяем
  // сертификаты и части по правилам каждой заявки, а пробник не считаем сдачей.
  if (options.some(option => results.some(({ test, score, parts }) => {
    if (test !== option.test || !Number.isFinite(score) || !Object.hasOwn(SCORE_LIMITS, test) || scoreProblem(test, score)
        || !conditionalCertificate && Number.isFinite(option.min) && score < option.min) return false;
    const minimums = Object.entries(member ? member.perPart?.[test]?.minimums ?? {} : step.target?.perPart ?? {});
    return (!option.parts || minimums.length > 0)
      && minimums.every(([part, minimum]) => Number.isFinite(parts?.[part]) && parts[part] >= minimum);
  })) || !options.length && exam?.certifiedTargetMet) return null;
  const signal = intakeExamRisk(goal, today, exam, step);
  // Без ответов об освобождении не полагаем, что покупка или пересдача нужны.
  return conditionalCertificate && urgentExamRisk({ signal }) ? 'check' : signal;
}

export function intakeExamRisk(goal, today, exam, step) {
  const { closes, confidence, state } = goal.deadline;
  const ended = state === 'closed' || closes && closes < today;
  if (ended) return confidence === 'confirmed' ? 'closed' : 'estimated';
  if (exam?.pastBooking || exam?.booked && exam.booked < today || step?.dueKind === 'booked' && step.due && step.due < today) return 'missed';
  if (closes && confidence === 'confirmed') {
    if (exam?.resultDate && exam.resultDate > closes) return 'late';
    if (!exam?.booked && Number.isFinite(exam?.waitDays) && daysBetween(today, closes) < exam.waitDays) return 'late';
  }
  // Не переносим общий lastDate/tooLate на другую программу. Без скорой
  // даты результата тоже нужен условный запасной путь, а не вывод об отказе.
  return 'check';
}

export const examRiskName = (step) => step.target?.test ? testName(step.target.test) : 'официальный результат экзамена';

export function examFallback({ step, goal, signal, page, other, exam, scopedNote, conditionalCertificate }) {
  const named = examRiskName(step);
  const label = named[0].toUpperCase() + named.slice(1);
  const { options } = acceptedOptions(step, goal);
  const alternatives = [...new Set(options.filter(({ test }) => typeof test === 'string' && test !== step.target?.test)
    .map(({ test }) => test === 'TOEFL_IBT' ? `${testName(test)} (если результат уже есть)` : testName(test)))];
  const next = other && shortGoal(other);
  const diagnostic = examCourse(step)?.checkpoint?.source;
  const free = diagnostic ? `Пока проверяешь, возьми бесплатное упражнение: ${diagnostic.title}.`
    : 'Пока проверяешь, собери уже имеющиеся документы об учёбе.';
  const timing = {
    missed: 'Записанная дата уже прошла. Сначала проверь в кабинете, есть ли результат и примет ли его программа до срока.',
    late: 'По текущему расчёту результат может прийти после нужного срока. Сначала сверь дату готовности и отправки с официальным сроком.',
    closed: 'Приём на этот набор закрыт. Не отправляй заявку в закрытый набор.',
    estimated: 'По ожидаемой дате этот набор мог закончиться: сначала проверь, открыт ли приём и когда нужен результат.',
    check: step.target?.test === 'TOEFL_IBT'
      ? 'Сверь, примет ли вуз твой результат по старой шкале и какой действующий формат подойдёт до срока.'
      : exam?.booked ? 'Дата экзамена записана. Проверь, когда выдадут результат и примет ли его программа до срока.'
      : 'Подтверждённой записи нет. Сначала проверь ближайшую дату экзамена, срок выдачи результата и к какому дню его должен получить вуз.',
  }[signal];
  const otherPath = next ? `проверь условия активного варианта «${next}»` : 'проверь условия следующего набора; точную дату сверь, когда её объявят';
  const alternativeText = scopedNote ? `${scopedNote} Сверь специальность и условия для этой замены.`
    : alternatives.length ? `В условиях указаны также ${joinOr(alternatives)}. Сверь нужный результат, формат, стоимость и дату его отправки до записи.` : '';
  const closedPath = signal === 'closed' ? `Теперь ${otherPath}.` :
    `Если до срока результата не будет, ${alternativeText ? `проверь принимаемую замену. ${alternativeText} Если она не подходит, ` : ''}${otherPath}.`;
  const why = conditionalCertificate ? (signal === 'closed' ? timing :
    'Сначала проверь условия освобождения от сертификата. Указанные баллы — ориентиры, не обязательный минимум. Если сертификат нужен, сверь принимаемый формат, срок результата и его отправки.') : timing;
  const code = signal === 'closed' ? 'exam-closed' : ['missed','late'].includes(signal) ? 'exam-too-late' : 'exam-result-check';
  return { code, goalId: goal.id, text: `${label}: ${why} ${closedPath} ${free}`,
    url: safeHttpUrl(page?.source?.url ?? page?.applyUrl ?? step.links?.[0]?.url),
    ...(diagnostic?.url ? { freeUrl: safeHttpUrl(diagnostic.url), freeLabel: 'Открыть бесплатное упражнение' } : {}) };
}

export function noCostAction(steps) {
  const resource = steps.map(step => examCourse(step)?.checkpoint?.source).find(source => source?.url);
  return resource ? { text: `Пока не платишь, начни с бесплатного материала: ${resource.title}.`,
    freeUrl: safeHttpUrl(resource.url), freeLabel: 'Открыть бесплатное упражнение' }
    : { text: 'Пока не платишь, найди в условиях список документов и собери копии уже имеющихся школьных документов. Перевод и заверение не заказывай до проверки.' };
}

export function zeroBudgetNotice(goal, page, steps) {
  const action = noCostAction(steps);
  const amount = Number.isFinite(goal.fee?.amount) && typeof goal.fee.currency === 'string' && goal.fee.amount > 0
    ? money(goal.fee.amount, goal.fee.currency) : null;
  const base = amount ? `Указанный взнос за подачу: ${amount}. При бюджете 0 не оплачивай его.`
    : goal.budget === 'free' ? 'Подача без взноса. Это не означает бесплатные экзамены, переводы или дорогу.'
    : 'Цена подачи не подтверждена. Не считай её нулевой и пока не оплачивай.';
  const confirmedWaiver = page?.feeWaiver && goal.fee?.amount > 0;
  const check = confirmedWaiver || goal.budget === 'conditional'
    ? 'Проверь условия освобождения от взноса; не подавай на платном пути без подтверждения.'
    : goal.budget !== 'free' ? 'Сверь официальный раздел оплаты или выбери другой конкурс, где взноса нет.' : '';
  return { ...action, code: `budget-${goal.budget}`, goalId: goal.id, text: [base, check, action.text].filter(Boolean).join(' '),
    url: safeHttpUrl(goal.fee?.source?.url ?? page?.source?.url ?? page?.applyUrl) };
}

// Поданная анкета и допматериалы — разные действия. Эти строки берём из
// карточки, а не из личного ответа о приёме и не из календаря другой цели.

const MONTHS = ['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
const DATE = new RegExp(`(?<!\\d)(\\d{1,2})\\s+(${MONTHS.join('|')})\\s+(20\\d{2})(?!\\d)`, 'giu');
const form = /CSS Profile|International Student Financial Aid Application|\bISAFA\b|\bISFAA\b|\bBISFAA\b|анкета\s+финансовой помощи|форм[ауые]\s+(?:на|для)\s+(?:финансовой )?помощи/iu;
const aidDates = /^(?:Финпомощь(?: для иностранцев)?|Сроки (?:подачи документов )?(?:на|для) (?:финансовой )?помощи|Сроки помощи|CSS Profile(?:\s+для)?):/iu;
const finance = /Certification of Finances|\bCOF\b/iu;
const letters = /(?:^|\s)(?:нужн[аоы]|требу[ею]тся|попроси|дошли|пришли|досыла[ею]т)[^.;!?]{0,56}рекомендац|^(?:рекомендаци[ия]|(?:две|два|три|одна)\s+(?:учительски[ех] )?рекомендац)/iu;
const grades = /(?:оценки|табел[ья]|транскрипт)[^.;!?]{0,100}(?:за (?:полугодие|середину года)|промежуточн|когда появятся)|(?:промежуточн[а-яё]+ оценки|(?:оценки|табел[ья]|транскрипт) за (?:полугодие|середину года))/iu;
const portal = /(?:кабинет(?:е|а)? поступающего|кабинет (?:NYU|абитуриента)|проверь(?: свой| личный)? кабинет|портал поступающего)/iu;
const nonFiling = /после (?:зачисления|предложения|подтверждения зачисления)|только для зачисленных/iu;
const scoped = /(?<![\p{L}\p{N}])(?:ED\s*(?:II|I|2|1)?|RD|Regular Decision|Early Decision|обычн[а-яё]+ тур|ранн[а-яё]+ тур)(?![\p{L}\p{N}])/iu;
const expiredText = /при[её]м закрыт|прошл[а-яё]+ цикл|предыдущ[а-яё]+ набор/iu;
const remaining = new RegExp(String.raw`(?:остальные (?:обязательные )?документы|дополнительные обязательные документы)\s+до\s+(\d{1,2})\s+(${MONTHS.join('|')})(?:\s+(20\d{2}))?`, 'giu');
const dayOf = (year, month, day) => {
  const value = `${year}-${String(MONTHS.indexOf(month.toLowerCase()) + 1).padStart(2,'0')}-${day.padStart(2,'0')}`;
  const instant = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(instant) && new Date(instant).toISOString().slice(0,10) === value ? value : null;
};

function dateRows(text) {
  return [...text.matchAll(DATE)].flatMap(match => {
    const day = dayOf(match[3], match[2], match[1]);
    return day ? [{ day, text: match[0] }] : [];
  });
}

// Дедлайн заявки и день получения оставшихся документов могут лежать в
// одной фразе. Если второй год опущен, берём его только из явно датированной
// подачи в том же предложении и месяце; иначе не выводим срок по догадке.
function supportingWindows(lines) {
  const calendar = lines.find(line => [...line.matchAll(remaining)].length && scoped.test(line));
  if (!calendar) return null;
  const clauses = calendar.split(/(?<=[.!?;])\s+(?=[А-ЯЁA-Z])/u);
  const dates = clauses.flatMap(clause => [...clause.matchAll(remaining)].map(match => {
    const earlier = [...clause.slice(0, match.index).matchAll(DATE)].at(-1);
    const year = match[3] ?? (earlier?.[2]?.toLowerCase() === match[2].toLowerCase()
      && Number(earlier[1]) <= Number(match[1]) ? earlier[3] : null);
    return year ? dayOf(year, match[2], match[1]) : null;
  }));
  const allRounds = clauses.every(clause => !scoped.test(clause) || [...clause.matchAll(remaining)].length > 0);
  return { line:calendar, dates, complete:allRounds && dates.length > 0 && dates.every(Boolean) };
}

function aidWindow(lines, today, deadline) {
  const calendar = lines.find(line => aidDates.test(line) && dateRows(line).length && !expiredText.test(line));
  if (!calendar) return { line: lines.find(line => form.test(line)) };
  const dates = dateRows(calendar);
  // У этих сроков время известно лишь при явной общей отметке. «ET» без
  // конкретного смещения, «по Нью-Йорку» и голое время здесь не додумываем.
  const match = calendar.match(/в каждом случае срок ([01]\d|2[0-3]):([0-5]\d) EST(?=[.!?;\s]|$)/iu);
  const schedules = dates.map(({ day }) => {
    if (!match) return { day, expired: day < today };
    // Копируем переданный единый контекст часов вместе с symbol-полем.
    // utc-05:00 следует из прямо названного EST, а не из адреса кампуса.
    const local = deadlineSchedule({ ...deadline, closes:day, confidence:'confirmed',
      closesAt:`${day}T${match[1]}:${match[2]}:00-05:00` });
    const nextDay = new Date(Date.parse(`${day}T00:00:00Z`) + 86400000).toISOString().slice(0,10);
    return { ...local, expired:local.expired || (local.clock ? local.day < today : nextDay < today) };
  });
  // В заявке хранится статус, но не тур. Даже одна будущая дата после
  // двух прошедших не означает, что ученик подал в обычном туре.
  const roundUnknown = dates.length !== 1 || scoped.test(calendar);
  const active = schedules.filter(item => !item.expired);
  if (!active.length) return null;
  const local = active.filter(item => item.clock).sort((a,b) => a.day.localeCompare(b.day) || a.clock.localeCompare(b.clock))[0];
  return { line:calendar, ...(roundUnknown || match && !local ? {} : { due:active[0].day }),
    ...(local && { localLine:`Ближайший из оставшихся опубликованных сроков: ${formatDue(local.day, local.clock)}. Сверь свой тур.` }) };
}

const taskKey = (task) => /^plan:\d{4}-W\d{2}:submitted:(.+)$/u.exec(task.taskId ?? '')?.[1];
const signed = page => Boolean(page?.source?.approvedBy && page.source.lastVerified && safeHttpUrl(page.source.url));

export function submittedMaterialChecks({ goals, state, profile, today, conditions = {}, pages = {} }) {
  const previouslyDone = new Set(Object.values(state?.weekPlan ?? {}).flat()
    .filter(task => task.done && !task.archived).map(taskKey).filter(Boolean));
  const out = [];
  for (const goal of goals) {
    const { id, program } = goal;
    const status = statusOf(state, id);
    const page = pages[id];
    if (status.status !== 'submitted' || !signed(page)) continue;
    const url = safeHttpUrl(page.source.url);
    const lines = [...new Set((conditions[id] ?? []).filter(({ kind, ru }) =>
      ['documents','must','steps','note'].includes(kind) && typeof ru === 'string'
      && !nonFiling.test(ru) && !expiredText.test(ru)).map(({ ru }) => ru.trim()))];
    const add = (kind, title, hint, { due, source = url } = {}) => {
      if (due && due < today) return;
      const key = `${id}:${kind}:${taskHash(JSON.stringify([status.since, hint, due]))}`;
      if (!previouslyDone.has(key)) out.push({ key, goalId:id, kind, title, hint, due, url:source });
    };

    if (lines.some(line => form.test(line))) {
      const aid = aidWindow(lines, today, program?.deadline);
      if (aid) add('aid', 'Сверь отправку анкеты финансовой помощи',
        [...new Set([aid.line, aid.localLine, lines.find(line => /International Student Financial Aid Application|\bISAFA\b|\bISFAA\b|\bBISFAA\b/iu.test(line)),
          'Если просил помощь при поступлении, проверь в кабинете получение формы и срок своего тура. Не отправляй вторую анкету без указания вуза.'].filter(Boolean))].join(' '),
        { due: aid.due });
    }
    if (profile?.citizenship && (program?.hostCountry ?? goal.country) && profile.citizenship !== (program?.hostCountry ?? goal.country)
        && lines.some(line => finance.test(line))) add('finance-confirmation', 'Проверь форму Certification of Finances',
      'В карточке названа отдельная форма подтверждения средств. Проверь, получил ли её вуз и нужно ли что-то дослать. Не путай с анкетой помощи.');
    const supporting = program?.deadline?.supporting;
    const supportingUrl = safeHttpUrl(page.deadlineSources?.supporting?.url);
    const recommendation = deadlineSchedule(supporting);
    if (supporting?.confidence === 'confirmed' && supportingUrl && recommendation.day) {
      if (!recommendation.expired && recommendation.day >= today)
        add('recommendations', 'Проверь получение рекомендаций',
          `У писем отдельный срок: ${formatDue(recommendation.day, recommendation.clock)}. Сверь статус получения в кабинете.`,
          { due:recommendation.day, source:supportingUrl });
    } else {
      const rule = lines.find(line => letters.test(line) && !/(?:необязательн|по желанию|не нужн|не требу)/iu.test(line));
      const timed = lines.find(line => /рекомендац/iu.test(line) && /(?:отдельн[а-яё]+ срок|рекомендаци[ию] нужно отправить отдельно)/iu.test(line) && dateRows(line).length === 1);
      const due = timed && !scoped.test(timed) ? dateRows(timed)[0].day : undefined;
      const windows = !timed && rule ? supportingWindows(lines) : null;
      const ended = windows?.complete && windows.dates.every(day => day < today);
      if (!ended && (rule || timed)) add('recommendations', 'Проверь получение рекомендаций',
        [timed ?? windows?.line, 'В списке вуза есть рекомендации. Сверь срок своего тура и проверь, получил ли вуз письма. Полученные письма не проси повторно.'].filter(Boolean).join(' '), { due });
    }
    const gradeRule = lines.find(line => grades.test(line) && /(?:досла|досыл|переда|середину года|промежуточн)/iu.test(line));
    const gradeDates = gradeRule ? dateRows(gradeRule) : [];
    if (gradeRule) add('grades', 'Проверь передачу промежуточных оценок',
      `${gradeRule} Если готовых оценок ещё нет, проверь, когда школа сможет их передать.`,
      { due: gradeDates.length === 1 && !scoped.test(gradeRule) ? gradeDates[0].day : undefined });
    const portalRule = lines.find(line => portal.test(line));
    if (portalRule) add('portal', 'Проверь запросы в кабинете поступающего',
      `${portalRule} Отправляй только то, что запросил вуз. Если запроса нет, сохрани отметку для себя.`);
  }
  return out;
}
