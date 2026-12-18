// Главная: что показать человеку на пустом адресе. Ничего не считается заново:
// дни, дела и вердикты приходят из todayModel и evaluate. Здесь только выбор.
// DOM — в home-view.js.
import { statusOf, isSent } from '../lib/goal-status.js';
import { deadlineSchedule, deadlineState } from '../lib/deadline.js';
import { evaluate } from '../catalog/verdict.js';
import { bucketOf } from '../catalog/wording.js';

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

// model — todayModel тех же данных.
export function homePlan(model, { route, routeState, today }) {
  const goals = route?.goals ?? [];
  const sent = new Set(goals.filter((goal) => isSent(statusOf(routeState, goal.id).status)).map((goal) => goal.id));
  const {title,line,date,nearest:near,past:pastGoals} = weekHeading(goals,routeState,today);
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
    title, line, past, now,
    closes: near?.deadline.closes ?? null,
    closeClock: near?.deadline.clock ?? null,
    next: open.filter((step) => step !== now).slice(0, 3),
    finish: left ? { id: near.id, name: shortName(near.name), text: `Все дела отмечены. Осталось подать заявку до ${date}.` } : null,
  };
}

// Анкета есть, целей нет: куда уже подходишь и какие сроки ближе всего.
export function homeChoose(profile, programs, today) {
  const count = { yes: 0, likely: 0, check: 0 };
  const rows = [];
  for (const program of programs) {
    if (deadlineState(program.deadline, today) === 'closed') continue;
    const bucket = bucketOf(evaluate(profile, program, today));
    if (bucket in count) count[bucket] += 1;
    const { day, clock } = deadlineSchedule(program.deadline);
    if (bucket === 'yes' && day) rows.push({ id: program.id, name: program.name?.ru ?? program.id, closes: day, ...(clock ? { clock } : {}) });
  }
  return { ...count, rows: rows.sort((a, b) => a.closes.localeCompare(b.closes)).slice(0, 3) };
}
