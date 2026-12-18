import { isStepDoneForGoal } from '../lib/goal-status.js';

export const validScheduleDay = value => typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0,10)===value;
const shift = (day,days) => new Date(Date.parse(`${day}T00:00:00Z`)+days*86400000).toISOString().slice(0,10);

// Dates inferred from the application window are planning targets. They must
// never be presented as separately announced document or payment deadlines.
export function scheduleRoute(route, plans, documents, today) {
  const steps=route.steps.map(step => {
    const goals=route.goals.filter(goal=>(step.taskProgramIds??step.programIds).includes(goal.id) && (step.done || !isStepDoneForGoal(step, goal.id)) && goal.deadline.state !== 'closed' && validScheduleDay(goal.deadline.closes) && goal.deadline.closes>=today)
      .sort((a,b)=>a.deadline.closes.localeCompare(b.deadline.closes));
    const goal=goals[0], closes=goal?.deadline.closes;
    const expected=goal?.deadline.confidence!=='confirmed';
    if (step.kind==='test') {
      const plan=plans[step.id];
      const due=plan?.booked && !plan.pastBooking ? plan.booked : plan?.lastDate;
      return {...step,due:due??null,dueKind:plan?.booked&&!plan.pastBooking?'booked':'exam-plan',dueExpected:plan?.expectedDeadline??true};
    }
    if (step.kind==='apply') return {...step,dueKind:'application',dueExpected:expected};
    if (!closes || step.phase==='after') return {...step,due:null};
    const wait=step.documentCode ? documents[step.documentCode]?.waitDays : null;
    return {...step,due:closes,dueKind:'planning',dueExpected:expected,
      startBy:Number.isInteger(wait)&&wait>=0?shift(closes,-wait):null,
      scheduleGoal:goal.name};
  });
  return {...route,steps,week:route.week.map(step=>steps.find(item=>item.id===step.id)??step)};
}
