import { money } from '../catalog/cost.js';
import { testName, joinOr } from '../catalog/wording.js';
import { examCourse } from '../exams/course-library.js';
import { safeHttpUrl } from '../lib/url.js';
import { daysBetween } from '../lib/format.js';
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
