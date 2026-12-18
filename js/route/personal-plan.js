// Финансы и разбор пропущенного нужны экрану после расчёта, а не первому делу.
import { afterSubmissionActions } from '../application/after-submission.js';
import { visaGuide } from '../application/visa-guides.js';
import { applicationMoneyCourse } from '../application/application-money.js';
import { buildPersonalPlan as schedulePersonalPlan } from './personal-plan-core.js';
import { recoverPlan } from './plan-recovery.js';

export function buildPersonalPlan(options) {
  return completePersonalPlan(schedulePersonalPlan({ ...options, afterSubmission:args => afterSubmissionActions({ ...args, visaGuide }) }));
}

export function completePersonalPlan(plan) {
  return { ...plan, ...plan.completePlan({ money:applicationMoneyCourse,recovery:recoverPlan }) };
}
