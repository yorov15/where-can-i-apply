// Календарь сроков для экрана ответа.
//
// Инструмент не знает, куда человека возьмут: в данных есть страна,
// деньги, сроки и условия допуска — и ничего про конкурс. Поэтому
// наверх идёт не «лучшее», а ближайшее по времени: даты взяты с сайтов
// программ и подтверждены цитатой, в отличие от любой оценки шансов.
//
// Горизонт считается от сегодня, а не по календарным месяцам: «до конца
// месяца» 30 сентября значит один день, а 1 сентября — тридцать.
import { daysBetween } from '../lib/format.js';
import { compareDeadlines, deadlineDay } from '../lib/deadline.js';
import { bucketOf } from './wording.js';
import { isStepDoneForGoal } from '../lib/goal-status.js';

import { validScheduleDay } from './agenda-schedule.js';
export { scheduleRoute } from './agenda-schedule.js';

const HORIZONS = [
  { key: 'soon', title: 'Закрывается в ближайший месяц', within: 30 },
  { key: 'quarter', title: 'Следующие три месяца', within: 90 },
  { key: 'later', title: 'Позже', within: Infinity },
];

const UNKNOWN = { key: 'unknown', title: 'Срок пока не объявлен' };

export function horizonOf(program, today) {
  const closes = deadlineDay(program.deadline);
  if (!closes) return UNKNOWN.key;
  const days = daysBetween(today, closes);
  if (days < 0) return UNKNOWN.key;
  return HORIZONS.find((h) => days <= h.within).key;
}

export function agenda(rows, today) {
  const open = rows.filter((row) => row.deadline !== 'closed' && bucketOf(row.verdict) === 'yes');

  return [...HORIZONS, UNKNOWN]
    .map(({ key, title }) => ({
      key,
      title,
      rows: open
        .filter((row) => horizonOf(row.program, today) === key)
        .sort((a, b) => compareDeadlines(a.program.deadline, b.program.deadline)),
    }))
    .filter((group) => group.rows.length);
}

export function routeCalendarEvents(route, plans, tracks, urls, today) {
  const result=[];
  for (const step of route.steps.filter(step=>!step.done)) {
    const open=step.members.filter(member=>!isStepDoneForGoal(step,member.programId));
    const names=open.map(member=>member.name).join('; ');
    const note=step.dueKind==='application'?'Срок подачи программы.'
      :step.dueKind==='booked'?'Дата экзамена, которую ты указал.'
        :step.dueKind==='exam-plan'?'Расчётная дата сдачи. Учитывает опубликованное время результата и выбранный запас; места и доставку баллов проверь отдельно.'
          :'Твоя цель подготовки по ближайшему сроку подачи. Отдельный срок документа или платежа не подтверждён; уточни его у вуза.';
    const url=step.kind==='test'?tracks[step.track]?.register:(step.docSourceIsExample?null:step.docSource?.url)??urls[open[0]?.programId ?? step.programIds[0]];
    if(validScheduleDay(step.due)&&step.due>=today) result.push({id:`route-${step.id}`,date:step.due, ...(step.dueKind === 'application' && step.dueAt ? { dateTime: step.dueAt } : {}),
      title:`${step.dueKind==='planning'?'План: ':step.dueKind==='exam-plan'?'Ориентир: ':''}${step.title}`,
      description:[note,step.dueExpected?'Срок подачи ожидаемый — сверь на сайте.':'',`Цели: ${names}`,step.detail].filter(Boolean).join('\n'),url});
    if(validScheduleDay(step.startBy)&&step.startBy>=today) result.push({id:`route-start-${step.id}`,date:step.startBy,title:`План: начать — ${step.title}`,description:'Дата рассчитана по оценке времени изготовления. Уточни реальное ожидание у того, кто выдаёт документ.',url});
    const plan=plans[step.id];
    if(step.kind==='test'&&plan?.booked&&validScheduleDay(plan.lastDate)&&plan.lastDate>=today&&plan.lastDate!==step.due) result.push({id:`route-bound-${step.id}`,date:plan.lastDate,title:`Ориентир для сдачи: ${tracks[step.track]?.name??step.title}`,description:'Расчёт по сроку подачи, времени результата и выбранному запасу. Не гарантия мест, получения или доставки баллов.',url});
  }
  return result;
}
