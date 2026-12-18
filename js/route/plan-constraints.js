import { money } from '../catalog/cost.js';
import { testName, joinOr } from '../catalog/wording.js';
import { examCourse } from '../exams/course-library.js';
import { safeHttpUrl } from '../lib/url.js';
import { shortGoal } from './week-task-copy.js';

export function examTimingRisk(step, exam, today) {
  if (exam?.certifiedTargetMet) return null;
  if (exam?.tooLate || exam?.lastDate && exam.lastDate < today || step.dueKind === 'exam-plan' && step.due < today) return 'late';
  if (exam?.pastBooking || exam?.booked && exam.booked < today || step.dueKind === 'booked' && step.due < today) return 'missed';
  return null;
}

export function examFallback({ step, goal, signal, page, other }) {
  const named = step.target?.test ? testName(step.target.test) : 'экзамен из условий программы';
  // Берём варианты именно из разметки этой программы, а не из общей
  // программы подготовки и не из списка экзаменов другого конкурса.
  const member = step.members?.find(({ programId }) => programId === goal.id);
  const rule = goal.program?.eligibility?.[(step.group ?? step.testGroup) === 'standard' ? 'exam' : 'language'];
  const allowed = member?.options?.length ? member.options : rule?.anyOf ?? [];
  const alternatives = [...new Set(allowed.filter(({ test }) => typeof test === 'string' && test !== step.target?.test)
    .map(({ test }) => testName(test)))].filter(test => test !== named);
  const next = other && shortGoal(other);
  const diagnostic = examCourse(step)?.checkpoint?.source;
  const free = diagnostic ? `Пока проверяешь, возьми бесплатное упражнение: ${diagnostic.title}.`
    : 'Пока проверяешь, собери уже имеющиеся документы об учёбе.';
  const why = signal === 'missed' ? 'Записанная дата уже прошла.' : 'По текущему расчёту результат может прийти после нужного срока.';
  const ask = signal === 'missed'
    ? 'Сначала проверь в кабинете, есть ли результат и примет ли его программа до срока.'
    : 'Сначала сверь дату готовности и отправки результата с официальным сроком.';
  const otherPath = next ? `Если не успеваешь, сначала проверь условия активного варианта «${next}».`
    : 'Если до срока результата не будет, сверь условия следующего набора: дату пока не обещаем.';
  const alternativeText = alternatives.length ? `В условиях указаны также ${joinOr(alternatives)}. Сверь нужный балл, формат, стоимость и дату результата до записи.` : '';
  return { code: 'exam-too-late', goalId: goal.id, text: `${named}: ${why} ${ask} ${alternativeText ? alternativeText + ' ' : ''}${otherPath} ${free}`,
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
