import { money, feeOf } from '../catalog/cost.js';
import { evaluate } from '../catalog/verdict.js';
import { orderReasons, reasonText, testName } from '../catalog/wording.js';
import { deadlineSchedule, deadlineState, compareDeadlines } from '../lib/deadline.js';
import { formatDue, joinAnd } from '../lib/format.js';
import { isSent, statusOf } from '../lib/goal-status.js';
import { coversAnyMajor, hasMajor, majorLabel } from '../lib/majors.js';
import { priorityRank } from '../lib/priority.js';
import { safeHttpUrl } from '../lib/url.js';
import { shortGoal } from './week-task-copy.js';

const advisoryGap = ({ code }) => code.endsWith('.below-advisory');
const formalFields = { citizenship: 'гражданство', schoolCountry: 'страна школы', schoolYears: 'срок школы',
  graduationYear: 'год выпуска', age: 'возраст', gpa: 'средний балл', language: 'результат по языку', exam: 'вступительный экзамен' };
const hasPositiveRule = (rule) => Boolean(rule && !rule.noLimit && !rule.optional && !rule.advisory
  && (typeof rule.min === 'number' || typeof rule.max === 'number' || Array.isArray(rule.anyOf) && rule.anyOf.length > 0));
const nonConclusive = {
  citizenship: 'Сверь, принимает ли программа граждан твоей страны.',
  schoolCountry: 'Сверь, принимают ли аттестат из страны твоей школы.',
  schoolYears: 'Сверь, засчитают ли твой школьный аттестат и число лет школы.',
  graduationYear: 'Сверь, допускают ли твой год выпуска в этот набор.',
  age: 'Сверь возрастное правило и на какую дату его считают.',
  gpa: 'Проверь, есть ли для твоего направления порог среднего балла.',
  language: 'Проверь, нужен ли языковой сертификат, какой формат подходит и есть ли освобождение.',
  exam: 'Проверь, нужен ли вступительный экзамен, какой результат принимают и к какому сроку.',
};
const noPromise = 'Это не обещание поступления или финансирования.';
const clearance = 'По анкете совпадают проверенные условия допуска';
const selectionNote = (entries) => (entries ?? []).some(({ kind, ru }) => ['must', 'note', 'money'].includes(kind)
  && typeof ru === 'string' && /(?:число мест ограничено|ограниченное число мест|отбор очень конкурсный|особенно высокий конкурс)/iu.test(ru));

function deadlineNote(deadline) {
  const { state, confidence, opens, closes, clock } = deadline;
  if (confidence !== 'confirmed' || !closes) return 'Проверь, объявлен ли срок этого набора.';
  if (state === 'upcoming' && opens) return `Подача с ${formatDue(opens)}. Сейчас можно готовить документы.`;
  return `Подтверждённый срок подачи: ${formatDue(closes, clock)}.`;
}

function formalNote(goal, profile) {
  const eligible = goal.program?.eligibility ?? {};
  const passed = goal.verdict?.passed ?? [];
  const fields = passed.filter(field => hasPositiveRule(eligible[field])).map(field => formalFields[field]).filter(Boolean);
  const parts = [fields.length ? `${clearance}: ${joinAnd(fields.slice(0, 3))}.` : `${clearance}.`];
  for (const field of ['language', 'exam']) {
    const rule = eligible[field];
    if (!passed.includes(field) || !rule?.anyOf?.length || rule.optional) continue;
    const marks = field === 'language' ? profile?.languageTests : profile?.exams;
    const mark = marks?.find(({ test, score }) => Number.isFinite(score)
      && rule.anyOf.some(option => option.test === test && !option.parts && (option.min == null || score >= option.min)));
    if (mark) parts.push(`В анкете есть принимаемый результат: ${testName(mark.test)} ${String(mark.score).replace('.', ',')}.`);
  }
  if (passed.includes('language') && eligible.language?.optional === true) parts.push('Языковой сертификат необязателен.');
  return parts.join(' ');
}

function reasonFor(r) {
  if (/\.(?:not-measured|missing-rule|by-institution)$/u.test(r.code)) return nonConclusive[r.field] ?? reasonText(r).detail;
  return reasonText(r).detail;
}

function sourceDomain(page) {
  const url = safeHttpUrl(page?.source?.url);
  if (!url) return null;
  const labels = new URL(url).hostname.replace(/^www\./u, '').split('.');
  const last = labels.at(-1), before = labels.at(-2);
  return labels.slice(last.length === 2 && ['ac','edu','gov','org','com','net','co'].includes(before) ? -3 : -2).join('.');
}

function identity(program) {
  return (program?.name?.orig ?? program?.name?.ru ?? '').split(/\s[—–]\s|:|\s\(/u)[0]
    .normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
}

function independent(candidate, other, pages) {
  if (!other || candidate.id === other.id) return false;
  const left = identity(candidate), right = identity(other);
  if (left && right && (left === right || left.startsWith(`${right} `) || right.startsWith(`${left} `))) return false;
  const host = sourceDomain(pages[candidate.id]);
  return !host || host !== sourceDomain(pages[other.id]);
}

function fitMajors(profile, goals) {
  if (profile?.priorityMajors?.length) return profile.priorityMajors;
  const majors = goals.map(goal => goal.program?.majors ?? []);
  if (majors.some(list => !list.length || coversAnyMajor(list))) return [];
  return [...new Set(majors.flat())];
}

const eligibleMajor = (p, majors) => !majors.length || coversAnyMajor(p.majors) || majors.some(m => hasMajor(p.majors, m));

function fundingNote(program, fee, waiver) {
  const assistance = program.kind === 'need-aid'
    ? 'Есть путь с финансовой помощью, которую вуз рассчитывает отдельно.'
    : 'В каталоге у конкурса подтверждено покрытие обучения и проживания для получателей.';
  const application = program.feeFree === true ? 'Взноса за подачу нет.'
    : waiver ? 'Взнос снимают автоматически, если в заявке попросить финансовую помощь.'
      : fee ? `Указанный взнос за подачу: ${money(fee.amount, fee.currency)}.` : 'Проверь размер взноса перед подачей.';
  return `${assistance} ${application} Отдельно проверь остальные расходы.`;
}

function certifiedCandidate({ program, selected, pages, conditions, profile, today, budgetUsd, majors }) {
  const page = pages[program.id], source = page?.source;
  if (program.level !== 'bachelor' || !eligibleMajor(program, majors) || !safeHttpUrl(source?.url)
      || !source?.approvedBy || !source.lastVerified || !safeHttpUrl(page.applyUrl ?? source.url)
      || program.coverage?.tuition !== true || program.coverage?.living !== true
      || selected.some(goal => !independent(program, goal.program, pages))) return null;
  const deadline = program.deadline;
  const state = deadlineState(deadline, today);
  if (deadline?.confidence !== 'confirmed' || !deadline.closes || state === 'closed') return null;
  const verdict = evaluate(profile, program, today, { includePassed: true });
  // На запас не отправляем за непроверенным сертификатом, допуском или
  // отсутствующим документом. Рекомендация выше твоего балла — не отказ.
  if (verdict.status !== 'yes' && (verdict.reasons.some(reason => !advisoryGap(reason)) || budgetUsd === 0)) return null;
  const fee = feeOf({ textConditions: conditions[program.id], feeWaiver: page.feeWaiver });
  const waiver = page.feeWaiver?.mode === 'automatic' && page.feeWaiver.scope === 'international'
    && profile.citizenship !== program.hostCountry && safeHttpUrl(page.feeWaiver.source?.url);
  if (budgetUsd === 0 && program.feeFree !== true) return null;
  if (budgetUsd > 0 && program.feeFree !== true && !waiver
      && (!fee || fee.currency !== 'USD' || fee.amount > budgetUsd)) return null;
  const date = deadlineSchedule(deadline);
  const target = { id: program.id, name: program.name?.ru ?? program.id, program, verdict,
    deadline: { ...deadline, closes:date.day, clock:date.clock, state } };
  const major = majors.find(m => hasMajor(program.majors, m) && majorLabel(m));
  const majorNote = major ? `Есть выбранное направление: ${majorLabel(major)}.` : '';
  const comparison = verdict.reasons.find(advisoryGap);
  return { program, target, reason: [formalNote(target, profile), deadlineNote(target.deadline), majorNote,
    comparison && reasonFor(comparison),
    fundingNote(program, fee, waiver), noPromise].filter(Boolean).join(' ') };
}

function optionalPlanIssue(goal, risks, notices) {
  const risk = risks.get(goal.id)?.[0];
  if (risk?.conditionalCertificate) return 'Сначала проверь освобождение от языкового сертификата. Если он нужен, сверь принимаемый формат и дату отправки.';
  if (risk) return 'Проверь принимаемый экзамен и успеет ли его результат к сроку подачи.';
  const language = notices.find(w => w.goalId === goal.id && w.checkBeforeFiling);
  if (language) return language.text;
  return null;
}

export function goalRoles({ goals, programs, profile, today, pages, conditions, budgetUsd, risks, notices, routeState }) {
  const ready = [];
  for (const goal of goals) {
    if (goal.sent) {
      goal.reason = goal.status === 'answered' ? 'Вуз уже ответил. Проверь сохранённое решение и следующие шаги.'
        : 'Заявка уже отправлена. Проверь ответ в кабинете, не готовь её повторно.';
      continue;
    }
    const reasons = orderReasons(goal.verdict?.reasons ?? []);
    if (goal.blocked) {
      const reason = reasons.find(r => r.status === 'fail');
      goal.reason = goal.deadline.state === 'closed' || goal.deadline.closes && goal.deadline.closes < today
        ? goal.deadline.confidence === 'confirmed' ? 'Приём на этот набор закрыт. Проверь, объявлен ли следующий.'
          : 'Ожидаемая дата прошла. Сверь официальный срок, не считай приём открытым.'
        : reason ? `${reasonFor(reason)} Пока это условие не выполнено, на этот набор не подавай.`
          : 'На этот цикл не планируем подачу. Сверь причину в карточке программы.';
      continue;
    }
    const failure = reasons.find(r => r.status === 'fail');
    const school = reasons.find(r => r.code === 'schoolYears.ask-school');
    const critical = school ?? reasons.find(r => !advisoryGap(r));
    const cost = goal.budget === 'over' && goal.fee ? `Взнос за подачу — ${money(goal.fee.amount, goal.fee.currency)}; он выше бюджета. Проверь право на освобождение.`
      : goal.budget === 'conditional' ? 'До оплаты проверь, действует ли для тебя освобождение от взноса.'
        : goal.budget === 'unknown' ? 'Взнос не подтверждён. Сверь его и не считай подачу бесплатной.'
          : budgetUsd === 0 && (goal.program?.coverage?.tuition !== true || goal.program?.coverage?.living !== true)
            ? 'Проверь, что стипендия покрывает обучение и проживание: полное покрытие в каталоге не подтверждено.' : '';
    const timing = deadlineNote(goal.deadline);
    const issue = optionalPlanIssue(goal, risks, notices);
    const notConfirmed = goal.deadline.confidence !== 'confirmed' || !goal.deadline.closes;
    const competitive = selectionNote(conditions[goal.id]);
    if (failure || critical || issue || notConfirmed || cost || competitive || reasons.length || goal.verdict?.status !== 'yes') {
      goal.role = 'dream';
      goal.reason = [failure ? `${reasonFor(failure)} Пока не отмечай заявку готовой.`
        : critical ? reasonFor(critical) : issue || (reasons[0] && reasonFor(reasons[0])),
        school && school === critical && issue ? issue : '', notConfirmed ? timing : '', cost,
        competitive ? 'По опубликованным условиям это конкурсный отбор с ограничением по местам или повышенной конкуренцией.' : '']
        .filter(Boolean).join(' ') || 'Сверь требования к аттестату и допуск в этом наборе.';
    } else {
      goal.role = 'realistic';
      goal.reason = `${formalNote(goal, profile)} ${timing} ${noPromise}`;
      ready.push(goal);
    }
  }

  // Выбранные предложения остаются ровно теми, что в сохранённом плане.
  // Поиск запаса не трогает goals, не создаёт дел, календаря или напоминаний.
  if (!profile || !goals.length) return null;
  const majors = fitMajors(profile, goals);
  const priorities = { countries: profile.priorityCountries ?? [], majors };
  const compare = (a, b) => {
    const left = priorityRank(a, priorities), right = priorityRank(b, priorities);
    return (left.country - right.country || left.major - right.major)
      || Number(b.feeFree === true) - Number(a.feeFree === true)
      || compareDeadlines(a.deadline, b.deadline) || a.id.localeCompare(b.id);
  };
  const selectedReady = ready.filter(goal => goal.program).sort((a,b) => compare(a.program,b.program));
  const primary = selectedReady[0] ?? goals.find(goal => !goal.blocked && !goal.sent && goal.program);
  const alreadyChosen = selectedReady.find(goal => goal !== primary && independent(goal.program, primary?.program, pages)
    && goal.program?.coverage?.tuition === true && goal.program?.coverage?.living === true
    && eligibleMajor(goal.program, majors));
  if (alreadyChosen) {
    alreadyChosen.role = 'backup';
    alreadyChosen.reason += ' Это отдельная программа, а не второй путь в ту же заявку.';
    return null;
  }

  const selected = new Set([...goals.map(goal => goal.id), ...(routeState?.goals ?? [])]);
  const candidate = programs.filter(program => !selected.has(program.id) && !isSent(statusOf(routeState,program.id).status))
    .map(program => certifiedCandidate({ program, selected:goals, pages, conditions, profile, today, budgetUsd, majors }))
    .filter(Boolean).sort((a,b) => compare(a.program,b.program))[0];
  if (!candidate) return { status:'unavailable',
    reason: `Сейчас подходящий независимый запас не найден. Сверь условия и даты или пересмотри страны и направления.${budgetUsd === 0 ? ' При бюджете 0 не считай неподтверждённую плату нулевой.' : ''}` };
  return { status:'suggested', id:candidate.target.id, name:shortGoal(candidate.target), role:'backup', reason:candidate.reason };
}
