import { buildPersonalPlan } from '../route/personal-plan.js';
import { prepareCurrentWeek as scheduleWeek } from './weekly-core.js';
export { pendingReview, reviewWeeks, setTaskDay, studyCalendarEvents } from './weekly-core.js';

export function prepareCurrentWeek(state,route,study,today,options=null) {
  return scheduleWeek(state,route,study,today,options,buildPersonalPlan);
}
