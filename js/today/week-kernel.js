// Один расчёт для отдельного входа на Неделю и полного приложения.
import { scheduleRoute } from '../catalog/agenda-schedule.js';
import { examPlan } from '../exams/exam-plan.js';
import { buildStudyPlan } from '../exams/study-plan.js';
import { hasPreparationGoals, isStepDoneForGoal } from '../lib/goal-status.js';
import { buildCombinedRoute } from '../route/route-combined.js';
import { prepareCurrentWeek } from './weekly-core.js';

export function examForRouteStep(step, route, tracks, state, profile, today) {
  const related = route.goals.filter(goal => step.programIds.includes(goal.id) && goal.deadline.closes);
  const pending = related.filter(goal => !isStepDoneForGoal(step, goal.id));
  const goals = pending.length ? pending : related;
  const open = goals.filter(goal => goal.deadline.state !== 'closed');
  const deadline = (open.length ? open : goals).sort((a,b) => a.deadline.closes.localeCompare(b.deadline.closes))[0]?.deadline;
  return examPlan({ step, track: tracks[step.track], state, profile, today, deadline });
}

export function buildWeek({contexts,profile,today,tracks,documents,state,programs,pages,conditions,essaySpecs,planner,cataloguePending=false}) {
  let route = buildCombinedRoute({contexts,profile,today,tracks,documents,state});
  const plans = Object.fromEntries(route.steps.filter(step=>tracks[step.track])
    .map(step=>[step.id,examForRouteStep(step,route,tracks,state,profile,today)]));
  route = scheduleRoute(route,plans,documents,today);
  route.tracksLoaded = contexts.every(context => (context.prepared?.tests??[]).every(code=>Boolean(tracks[code])));
  const routine = hasPreparationGoals(route,state) ? route : {...route,steps:[],week:[]};
  const currentStudy = buildStudyPlan({steps:routine.steps,tracks,plans,state,today});
  const weeklySnapshot = prepareCurrentWeek(state,routine,currentStudy,today,
    {profile,programs,documents,pages,conditions,examPlans:plans,examTracks:tracks,essaySpecs,cataloguePending},planner);
  return {route,currentStudy,weeklySnapshot};
}
