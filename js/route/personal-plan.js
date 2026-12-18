// Финансы и разбор пропущенного нужны экрану после расчёта, а не первому делу.
import { applicationMoneyCourse } from '../application/application-money.js';
import { buildPersonalPlan as schedulePersonalPlan } from './personal-plan-core.js';
import { recoverPlan } from './plan-recovery.js';

export function buildPersonalPlan(options) {
  return schedulePersonalPlan({...options,summaries:{money:applicationMoneyCourse,recovery:recoverPlan}});
}
