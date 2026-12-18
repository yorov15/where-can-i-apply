// Личный опыт и результаты заданий — часть локального маршрута.
// Версия раздела независима от старой версии маршрута. Неизвестную версию
// при импорте отклоняем целиком: молча терять личные работы нельзя.
import { safeHttpUrl } from '../lib/url.js';
import { normalizeWorkPlan, workTaskId } from './portfolio-work-state.js';
import { pendingPractice } from './portfolio-learning-state.js';

export const EXPERIENCE_KINDS = [['project','Проект'],['study','Учёба'],['work','Работа'],['family','Помощь семье'],['creative','Творчество'],['community','Инициатива'],['sport','Спорт'],['other','Другое']];
// Навыки — короткий закрытый список, чтобы примеры для эссе группировались одинаково.
export const EXPERIENCE_SKILLS = [['independence','Самостоятельность'],['leadership','Лидерство'],['teamwork','Работа в команде'],
  ['research','Исследование'],['creativity','Творчество'],['helping','Помощь людям'],['tech','Техника']];
export const MAX_SKILLS = 3;
// Чем ученик может подтвердить запись. «Пока ничего» — честный ответ, а не пробел.
export const PROOF_KINDS = [['certificate','Грамота или сертификат'],['link','Ссылка или файл'],['person','Человек, который подтвердит'],['none','Пока ничего']];
// Ответы опроса «Что у меня уже есть»: «да» уже стало записью, «нет» убирает вопрос.
export const SURVEY_ANSWERS = ['yes','no'];
// Поля для форм активностей и наград (docs/A2-CONTRACT.md, §2). Все необязательные;
// уровень делает запись наградой.
export const LEVELS = ['school','district','national','international'];
const MAX_ORDER_GOALS = 20;
export const MAX_SURVEY = 30;
export const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export const key = value => typeof value === 'string' && value.length > 0 && value.length <= 200
  && !['__proto__','constructor','prototype'].includes(value);
export const day = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0,10) === value;
export const text = (value, max) => value == null ? '' : typeof value === 'string' && value.length <= max ? value.trim() : null;
export const url = value => {
  const source = text(value, 2000);
  if (source === '' || source === null) return source;
  const safe = safeHttpUrl(source);
  if (!safe) return null;
  const parsed = new URL(safe);
  return parsed.username || parsed.password ? null : safe;
};
const blank = () => ({version:1,experiences:[],outcomes:[]});
const unique = values => new Set(values).size === values.length;

export function experience(value) {
  if (!object(value) || !key(value.id) || !EXPERIENCE_KINDS.some(([code]) => code === value.kind)
    || !day(value.createdOn) || !day(value.updatedOn)) return null;
  const fields = Object.fromEntries(Object.entries({title:160,period:120,role:1000,actions:2000,result:2000,reflection:2000})
    .map(([name,max]) => [name,text(value[name],max)]));
  const link = url(value.url);
  if (!fields.title || Object.values(fields).includes(null) || link === null || !Array.isArray(value.goals) || value.goals.length > 8) return null;
  const goals = value.goals.map(item => {
    if (!object(item) || !key(item.goalId)) return null;
    const why = text(item.why,1000);
    return why === null ? null : {goalId:item.goalId,why};
  });
  if (goals.includes(null) || !unique(goals.map(item => item.goalId))) return null;
  const entry={id:value.id,kind:value.kind,...fields,url:link,goals,createdOn:value.createdOn,updatedOn:value.updatedOn};
  if(Object.hasOwn(value,'skills')&&value.skills!=null){
    const skills=value.skills;
    if(!Array.isArray(skills)||skills.length>MAX_SKILLS||!unique(skills)||skills.some(code=>!EXPERIENCE_SKILLS.some(([id])=>id===code)))return null;
    if(skills.length)entry.skills=[...skills];
  }
  if(value.proof!=null&&value.proof!==''){if(!PROOF_KINDS.some(([code])=>code===value.proof))return null;entry.proof=value.proof;}
  if(!details(value,entry))return null;
  if(Object.hasOwn(value,'workPlan')){entry.workPlan=normalizeWorkPlan(value.workPlan);if(!entry.workPlan)return null;}
  return entry;
}

const given = value => value != null && value !== '';
// Пустое значение — поля нет. Неверное — запись не проходит, как и прочие поля.
export function details(value, entry) {
  if(given(value.grades)){
    const grades=value.grades;
    if(!Array.isArray(grades)||grades.length>4||!unique(grades)||grades.some(grade=>!Number.isInteger(grade)||grade<1||grade>12))return false;
    if(grades.length)entry.grades=[...grades].sort((a,b)=>a-b);
  }
  if(given(value.hoursPerWeek)){
    const hours=value.hoursPerWeek;
    if(typeof hours!=='number'||!Number.isInteger(hours*2)||hours<0||hours>80)return false;
    entry.hoursPerWeek=hours;
  }
  if(given(value.weeksPerYear)){
    const weeks=value.weeksPerYear;
    if(!Number.isInteger(weeks)||weeks<0||weeks>52)return false;
    entry.weeksPerYear=weeks;
  }
  if(given(value.level)){if(!LEVELS.includes(value.level))return false;entry.level=value.level;}
  for(const [name,max] of [['place',60],['proofBy',160]]){
    const field=text(value[name],max);
    if(field===null)return false;
    if(field)entry[name]=field;
  }
  if(given(value.proofLanguage)){
    if(typeof value.proofLanguage!=='string'||!/^[a-z]{2,3}$/.test(value.proofLanguage))return false;
    entry.proofLanguage=value.proofLanguage;
  }
  return true;
}

// Порядок записей под цель для шага 4б. Удалённые записи из него выпадают молча:
// иначе удаление записи ломало бы всё портфолио.
export function order(value, experiences) {
  if(!object(value))return null;
  const entries=Object.entries(value);
  if(entries.length>MAX_ORDER_GOALS)return null;
  const ids=new Set(experiences.map(item=>item.id)),next={};
  for(const [goalId,list] of entries){
    if(!key(goalId)||!Array.isArray(list)||list.length>40||list.some(id=>!key(id))||!unique(list))return null;
    const kept=list.filter(id=>ids.has(id));
    if(kept.length)next[goalId]=kept;
  }
  return next;
}

export function outcome(value) {
  if (!object(value) || typeof value.week !== 'string' || !/^\d{4}-W\d{2}$/.test(value.week) || !key(value.taskId) || !day(value.updatedOn)) return null;
  const title = text(value.title,200), result = text(value.text,2000), reflection = text(value.reflection,2000), link = url(value.url);
  if (!title || !result || reflection === null || link === null || value.experienceId != null && !key(value.experienceId)) return null;
  if(value.workStepId!=null&&!key(value.workStepId))return null;
  return {week:value.week,taskId:value.taskId,title,text:result,url:link,reflection,experienceId:value.experienceId ?? null,updatedOn:value.updatedOn,
    ...(value.workStepId!=null?{workStepId:value.workStepId}:{})};
}

export function normalizePortfolio(value) {
  if (!object(value) || value.version !== 1 || !Array.isArray(value.experiences) || !Array.isArray(value.outcomes)
    || value.experiences.length > 40 || value.outcomes.length > 100) return null;
  const experiences = value.experiences.map(experience), outcomes = value.outcomes.map(outcome);
  if (experiences.includes(null) || outcomes.includes(null) || !unique(experiences.map(item => item.id))
    || !unique(outcomes.map(item => JSON.stringify([item.week,item.taskId])))) return null;
  if (outcomes.some(item => item.experienceId && !experiences.some(entry => entry.id === item.experienceId))) return null;
  if(!unique(experiences.filter(entry=>entry.workPlan).map(entry=>entry.workPlan.id)))return null;
  const next = {version:1,experiences,outcomes};
  if (value.survey != null) {
    const answers = object(value.survey) ? Object.entries(value.survey) : null;
    if (!answers || answers.length > MAX_SURVEY || answers.some(([id,answer]) => !key(id) || !SURVEY_ANSWERS.includes(answer))) return null;
    if (answers.length) next.survey = Object.fromEntries(answers);
  }
  if (value.order != null) {
    const sorted = order(value.order, experiences);
    if (!sorted) return null;
    if (Object.keys(sorted).length) next.order = sorted;
  }
  return new TextEncoder().encode(JSON.stringify(next)).length <= 300_000 ? next : null;
}

export function portfolioOf(state) { return normalizePortfolio(state?.portfolio) ?? blank(); }

export function nextPortfolioTasks(state) {
  return portfolioOf(state).experiences.flatMap(entry=>{
    const plan=entry.workPlan,step=plan?.steps.find(item=>!item.done);
    const practice=pendingPractice(plan);
    return !step||plan.paused?[]:[{taskId:workTaskId(plan,step),title:`${practice?'Учебная проба: '+practice.lesson.title:step.title} · ${entry.title}`.slice(0,200),kind:'portfolio',
      experienceId:entry.id,workStepId:step.id,expected:practice?'Своя попытка, разбор примера и новая задача с объяснением.':step.expected,minutes:plan.sessionMinutes,workMinutes:plan.sessionMinutes}];
  });
}
