import { normalizeLearning } from './portfolio-learning-state.js';
// Формат итога выбирает сам ученик. В старых записях его нет — тогда строка не показывается.
export const WORK_FORMATS = [['text','Текст'],['code','Приложение или код'],['table','Расчёт или таблица'],['talk','Выступление или видео'],['other','Другое']];
export const workFormatLabel = plan => WORK_FORMATS.find(([id])=>id===plan?.format)?.[1] ?? null;

export const WORK_REVIEW_FIELDS = [['ownership','Что сделал лично ты?'],['method','Почему выбрал такой способ?'],
  ['evidence','Чем подтверждён результат?'],['changes','Что изменил после проверки?'],
  ['limits','Чего результат не показывает?'],['relevance','Как работа связана с твоим интересом или целью?']];
// Экран спрашивает три вопроса из шести (решение Мурода 26.11.2026, раздел 10 сценария).
// Остальные три ответа старых записей не теряются: их хранит и переносит файл маршрута.
export const WORK_REVIEW_ASKED = [['ownership','Что сделал именно ты?'],['evidence','Чем это подтверждается?'],['changes','Что изменил после отзыва или проверки?']];

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const identifier = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value);
const text = (value,max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const day = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0,10) === value;

export function normalizeWorkPlan(value) {
  if(!object(value)||value.version!==1||!identifier(value.id)||!identifier(value.templateId)
    ||!text(value.aim,1000)||!text(value.expectedResult,1000)||!Array.isArray(value.steps)||!value.steps.length||value.steps.length>8)return null;
  const steps=[];
  for(const item of value.steps){
    if(!object(item)||typeof item.id!=='string'||!/^[a-z0-9-]{1,40}$/.test(item.id)||!text(item.title,160)||!text(item.expected,1000)
      ||typeof item.done!=='boolean'||item.done&&(!day(item.completedOn)||steps.some(step=>!step.done)))return null;
    steps.push({id:item.id,title:item.title.trim(),expected:item.expected.trim(),done:item.done,...(item.done?{completedOn:item.completedOn}:{})});
  }
  if(new Set(steps.map(step=>step.id)).size!==steps.length)return null;
  const sessionMinutes=value.sessionMinutes??60;
  if(![15,30,45,60,90,120].includes(sessionMinutes))return null;
  const next={version:1,id:value.id,templateId:value.templateId,aim:value.aim.trim(),expectedResult:value.expectedResult.trim(),sessionMinutes,paused:value.paused===true,steps};
  if(Object.hasOwn(value,'format')){if(!workFormatLabel(value))return null;next.format=value.format;}
  if(Object.hasOwn(value,'ideaId')){if(!identifier(value.ideaId))return null;next.ideaId=value.ideaId;}
  if(Object.hasOwn(value,'review')){
    if(!object(value.review)||!day(value.review.checkedOn))return null;
    const fields=Object.fromEntries(WORK_REVIEW_FIELDS.map(([name])=>[name,value.review[name]??'']));
    if(Object.values(fields).some(value=>typeof value!=='string'||value.length>1000))return null;
    next.review={...fields,checkedOn:value.review.checkedOn};
  }
  if(Object.hasOwn(value,'learning')){next.learning=normalizeLearning(value.learning);if(!next.learning)return null;}
  return next;
}

export const workTaskId = (plan,step) => `work:${plan.id}:${step.id}`;
