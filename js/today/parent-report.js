import { deadlineSchedule } from '../lib/deadline.js';
import { isSent, needsTaskForGoal, statusOf } from '../lib/goal-status.js';
import { safeHttpUrl } from '../lib/url.js';
import { recommendationCourse } from '../application/recommenders-plan.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/u;
const MONTH = /^\d{4}-(?:0[1-9]|1[0-2])$/u;
const date = iso => iso.split('-').reverse().join('.');
const months = new Intl.DateTimeFormat('ru', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const prices = new Intl.NumberFormat('ru', { maximumFractionDigits: 2 });
const clip = (value, max) => {
  const text = Array.from(String(value ?? '').replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/gu, ' ').trim());
  return text.length > max ? `${text.slice(0, max - 1).join('')}…` : text.join('');
};
const price = ({ amount, currency }) => `${prices.format(amount)} ${currency}`;
const schoolDocs = new Set(['transcript', 'diploma']);
const familyDocs = new Set(['passport', 'financial-proof', 'income']);
const schoolForm = /школьн\p{L}*\s+отч[её]т|(?:справк\p{L}*|письм\p{L}*)\s+(?:из\s+школы|об\s+(?:ожидаем\p{L}*\s+выпуске|языке\s+обучения))/iu;
const familyProof = /(?:гражданств\p{L}*|паспорт\p{L}*|доход\p{L}*|подпис\p{L}*|согласи\p{L}*)[^.;]{0,45}(?:родител\p{L}*|опекун\p{L}*)|документ\p{L}*\s+о\s+родстве/iu;

function submission(goal, state, today) {
  const status = statusOf(state, goal.id).status;
  if (isSent(status)) return status === 'answered' ? 'ответ отмечен' : 'подача отмечена';
  const due = goal.deadline;
  if (!DAY.test(due?.closes ?? '')) return 'дата подачи не опубликована';
  const when = `${date(due.closes)}${due.clock ? ` в ${due.clock}` : ''}`;
  if (due.state === 'closed' || due.closes < today) return `прошлый срок: ${when}`;
  return `подать до ${when}${due.confidence === 'confirmed' ? '' : ' (ожидаемая дата)'}`;
}

function supportingDate(goal, programs, pages, today) {
  const window = programs[goal.id]?.deadline?.supporting;
  if (window?.confidence !== 'confirmed' || !safeHttpUrl(pages[goal.id]?.deadlineSources?.supporting?.url)) return '';
  const due = deadlineSchedule(window);
  if (!DAY.test(due.day ?? '')) return '';
  return `; материалы ${due.expired || due.day < today ? 'принимали до' : 'до'} ${date(due.day)}${due.clock ? ` в ${due.clock}` : ''}`;
}

function supportLists(goals, steps, state, conditions) {
  const jobs = { letter: [], referee: [], schoolRef: [], schoolDoc: [], familyDoc: [], signed: [], checkLetters: [] };
  for (const { goal, number } of goals) {
    if (isSent(statusOf(state, goal.id).status) || goal.deadline?.state === 'closed') continue;
    // Нужен только вид требования: имена, адреса и тексты ученика здесь не нужны.
    const recommendation = recommendationCourse(conditions[goal.id], {}, goal.id);
    if (recommendation?.mode === 'referee-contact') jobs.referee.push(number);
    else if (recommendation?.mode === 'school-reference') jobs.schoolRef.push(number);
    else if (recommendation) jobs.letter.push(number);
    else jobs.checkLetters.push(number);
    const documents = steps.filter(step => step.kind === 'document' && needsTaskForGoal(step, goal.id));
    const requirement = step => step.members?.find(member => member.programId === goal.id)?.requirement ?? step.conditionText ?? '';
    if (documents.some(step => schoolDocs.has(step.documentCode) || schoolForm.test(requirement(step)))) jobs.schoolDoc.push(number);
    if (documents.some(step => familyDocs.has(step.documentCode) || familyProof.test(requirement(step)))) jobs.familyDoc.push(number);
    if (documents.some(step => step.documentCode === 'consent')) jobs.signed.push(number);
  }
  const match = (label, ids) => ids.length ? `${label} (цели: ${ids.join(', ')}).` : null;
  return {
    teacher: [
      match('Сверьте число, формат и способ отправки рекомендательных писем', jobs.letter),
      match('Разрешите указать ваш рабочий email; загружать письмо при подаче не нужно', jobs.referee),
      match('Уточните, подаст ли школа рекомендацию в UCAS', jobs.schoolRef),
      match('Помогите получить нужные школьные справки, табели или аттестаты в требуемом формате', jobs.schoolDoc),
      jobs.schoolDoc.length || jobs.letter.length || jobs.referee.length || jobs.schoolRef.length
        ? match('Уточните отдельно, нужны ли рекомендательные письма', jobs.checkLetters) : null,
    ].filter(Boolean),
    parents: [
      match('Помогите собрать документы: проверьте паспорт, документы о семье и справки о доходах по своей цели', jobs.familyDoc),
      match('В формах согласия сверьте, кто должен подписать: ученик, родитель или опекун', jobs.signed),
      'Обсудите бюджет и сроки; ничего не оплачивайте, пока не ясны сумма и условия.',
    ].filter(Boolean),
  };
}

function budgetOf(course, goals, state, today) {
  const buckets = new Map((course?.months ?? []).map(bucket => [bucket.month, bucket]));
  for (const { goal } of goals) {
    const due = goal.deadline;
    if (isSent(statusOf(state, goal.id).status) || due?.state === 'closed'
      || due?.confidence !== 'confirmed' || !DAY.test(due.closes ?? '') || due.closes < today) continue;
    const month = due.closes.slice(0, 7);
    if (!buckets.has(month)) buckets.set(month, { month, rows: [], totals: [] });
  }
  return [...buckets.values()].sort((a, b) => (a.month ?? '9999').localeCompare(b.month ?? '9999')).map(({ month, rows, totals }) => {
    const period = MONTH.test(month ?? '') ? month : null;
    const sum = totals.map(price).join(' + ');
    const free = new Set(rows.filter(row => row.free).flatMap(row => row.goalIds)).size;
    const unknown = rows.filter(row => row.amount == null).length;
    const notPlanned = rows.filter(row => row.amount > 0 && (!period || row.bundleNote?.includes('не входит')));
    const quotes = [...new Set(notPlanned.map(price))];
    const notes = [
      sum ? `известные взносы: ${sum}` : null,
      free ? `${free} без взноса` : null,
      quotes.length ? `опубликованные ставки вне итога: ${quotes.slice(0, 3).join(' / ')}${quotes.length > 3 ? ' и др.' : ''}` : null,
      unknown ? `сумма или необходимость не ясны: ${unknown} поз.` : null,
      rows.some(row => ['automatic', 'request'].includes(row.waiver?.mode)) ? 'проверьте, можно ли снять взнос' : null,
    ].filter(Boolean);
    return { period, text: `${period ? months.format(new Date(`${period}-01T00:00:00Z`)) : 'Без месяца оплаты'}: ${notes.join('; ') || 'нет подтверждённых взносов, отнесённых к этому месяцу'}.` };
  });
}

// Только сведения из каталога и сводка подачи: не экспорт профиля.
export function parentReport({ route, plan, state, pages = {}, programs = {}, conditions = {}, today }) {
  const goals = route.goals.slice(0, 8).map((goal, index) => ({ goal, number: index + 1 }));
  return {
    title: 'Nerio · Лист для родителей и учителя',
    stamp: `На ${date(today)}. Время, если указано, местное.`,
    goals: goals.map(({ goal, number }) => ({ number, text: `${clip(goal.name, 88)}: ${submission(goal, state, today)}${supportingDate(goal, programs, pages, today)}.` })),
    budget: budgetOf(plan?.courses?.find(course => course.kind === 'application-money'), goals, state, today),
    ...supportLists(goals, route.steps, state, conditions),
  };
}

export const REPORT_LABELS = { goals: 'Цели и сроки', budget: 'Бюджет подачи по месяцам', teacher: 'Что попросить у учителя', parents: 'Чем могут помочь родители' };
export const BUDGET_NOTE = 'Месяц подачи не равен дате платежа. Суммы до льгот; валюты не складываем. Учёба, поездки, жильё и траты без суммы не входят.';
export const NO_BUDGET = 'Нет подтверждённых месячных взносов для текущих подач. Это не означает, что расходов нет.';
export const NO_TEACHER = 'Подтверждённые задачи учителя не найдены. Уточните у программы, нужны ли рекомендация и справки из школы.';
export const PARENT_DOCUMENTS = 'Уточните, какие документы и подписи нужны от родителей или опекуна.';
