// Главная: что показать человеку на пустом адресе. Ничего не считается заново:
// дни, дела и вердикты приходят из todayModel и evaluate. Здесь только выбор.
// DOM — в home-view.js.
import { statusOf, isSent } from '../lib/goal-status.js';
import { deadlineSchedule, deadlineState } from '../lib/deadline.js';
import { evaluate } from '../catalog/verdict.js';
import { bucketOf, reasonText } from '../catalog/wording.js';
import { missingFields } from '../profile/profile.js';

export const HOME_KEY = 'nerio-home';

import { shortName, weekHeading } from './week-heading.js';
export { daysText } from './week-heading.js';

// waiting — человек вошёл, а копия из аккаунта ещё не приехала.
export function homeStage({ waiting, loading, failed, hasAnswers, hasGoals, hasTasks }) {
  if (!hasGoals && !hasTasks && !hasAnswers) return waiting ? 'wait' : 'start';
  if (failed) return 'failed';
  if (loading) return 'loading';
  return hasGoals || hasTasks ? 'plan' : 'choose';
}

export const stepFor = (step) => {
  const names = [...new Set((step?.members ?? []).map((member) => shortName(member.name)))];
  return names.length ? `Для: ${names.join(', ')}` : '';
};

const REQUIRED = { citizenship: 'гражданство', schoolCountry: 'страна школы', schoolYears: 'число лет школы', graduationYear: 'год выпуска' };
export const missingPlanAnswers = profile => missingFields(profile).filter(field => Object.hasOwn(REQUIRED, field)).map(field => REQUIRED[field]);

// Не используем прогноз из даты прошлого года как срок нового набора.
export function closedPlanCycle(waiting, past, today) {
  if (!waiting.length || !waiting.every(goal => past.includes(goal) && goal.deadline.confidence === 'confirmed')) return null;
  return { year: Math.max(2028, Number(today.slice(0, 4)) + 1),
    goals: waiting.map(({ id, name }) => ({ id, name: shortName(name) })) };
}

// model — todayModel тех же данных.
export function homePlan(model, { route, routeState, today }) {
  const goals = route?.goals ?? [];
  const sent = new Set(goals.filter((goal) => isSent(statusOf(routeState, goal.id).status)).map((goal) => goal.id));
  const {title,line,date,nearest:near,past:pastGoals,waiting} = weekHeading(goals,routeState,today);
  const past = pastGoals.map(goal => ({ id: goal.id, name: shortName(goal.name), closes: goal.deadline.closes,
    ...(goal.deadline.clock ? { clock: goal.deadline.clock } : {}),
    ...(goal.deadline.confidence && goal.deadline.confidence !== 'confirmed' ? { expected: true } : {}),
  }));

  // Очередь — по сроку, без дел тех целей, куда уже подано.
  const open = model.steps.filter((step) => {
    const ids = step.taskProgramIds ?? step.programIds;
    return !ids?.length || ids.some((id) => !sent.has(id));
  });
  const now = model.next ? open.find((step) => step.id === model.next.routeId) ?? null : open[0] ?? null;
  const left = !model.next && !open.length && near;
  return {
    title, line, past, now, nextCycle: closedPlanCycle(waiting, pastGoals, today),
    closes: near?.deadline.closes ?? null,
    closeClock: near?.deadline.clock ?? null,
    next: open.filter((step) => step !== now).slice(0, 3),
    finish: left ? { id: near.id, name: shortName(near.name), text: `Все дела отмечены. Осталось подать заявку до ${date}.` } : null,
  };
}

// Действие предлагаем только когда все прочие поля уже проходят, и оно
// исправляет записанный в правилах пробел, а не меняет биографию ученика.
const CHANGES = {
  'language.below': 'Подготовься и пересдай один из экзаменов, которые принимает программа.',
  'language.no-certificate': 'Проверь, какой из перечисленных сертификатов можно получить.',
  'language.score-missing': 'Если результат уже есть, внеси фактический балл.',
  'language.other-test': 'Уточни на сайте вуза, примут ли твой сертификат, или выбери экзамен из списка программы.',
  'exam.below': 'Подготовься и пересдай один из экзаменов, которые принимает программа.',
  'exam.no-certificate': 'Посмотри, какой из названных вступительных экзаменов ты можешь сдать.',
  'exam.score-missing': 'Если результат уже есть, внеси фактический балл.',
  'gpa.no-value': 'Если средний балл уже известен, внеси его по своей шкале.',
};

// Анкета есть, целей нет: куда уже подходишь и какие сроки ближе всего.
export function homeChoose(profile, programs, today) {
  const count = { yes: 0, likely: 0, check: 0 };
  const rows = [];
  const changes = [];
  let checked = 0;
  for (const program of programs) {
    if (deadlineState(program.deadline, today) === 'closed') continue;
    checked += 1;
    const verdict = evaluate(profile, program, today);
    const bucket = bucketOf(verdict);
    const reason = verdict.reasons.length === 1 ? verdict.reasons[0] : null;
    if (!count.yes && changes.length < 3 && reason && !reason.params?.advisory && CHANGES[reason.code]) {
      changes.push({ id: program.id, name: program.name?.ru ?? program.id, reason: reasonText(reason).detail, action: CHANGES[reason.code] });
    }
    if (bucket in count) count[bucket] += 1;
    const { day, clock } = deadlineSchedule(program.deadline);
    if (bucket === 'yes' && day) rows.push({ id: program.id, name: program.name?.ru ?? program.id, closes: day, ...(clock ? { clock } : {}) });
  }
  return { ...count, checked, changes: count.yes ? [] : changes, rows: rows.sort((a, b) => a.closes.localeCompare(b.closes)).slice(0, 3) };
}
