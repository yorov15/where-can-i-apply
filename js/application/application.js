// Запись материалов и действий. Чтение и проверка используются в быстром входе Недели.
import { isSent, statusOf } from '../lib/goal-status.js';
import { portfolioOf } from '../portfolio/portfolio-state.js';
import { object, day, key, unique, version, decision, normalizeApplications, applicationsOf,
  date, followup, AFTER_TASKS, scopeOf, positiveOffer } from './application-plan.js';
export { MATERIAL_KINDS, DECISION_KINDS, FUNDING_STATES, OFFER_CHOICES,
  normalizeApplications, applicationsOf, applicationActions } from './application-plan.js';

const commit=(state,applications)=>{const checked=normalizeApplications(applications);return checked?{...state,applications:checked}:null;};

export function saveMaterialVersion(state,input,today){
  if(!object(input)||!day(today)||!key(input.id)||!key(input.goalId)||!key(input.versionId))return null;
  const applications=applicationsOf(state),old=applications.materials.find(item=>item.id===input.id);
  if(old&&(old.goalId!==input.goalId||old.versions.some(item=>item.id===input.versionId)))return null;
  const ids=input.experienceIds??old?.versions.at(-1).references.map(item=>item.experienceId)??[];
  if(!Array.isArray(ids)||ids.length>3||!unique(ids)||ids.some(id=>!key(id)))return null;
  const portfolio=portfolioOf(state),references=ids.map(id=>{
    const entry=portfolio.experiences.find(item=>item.id===id);
    if(!entry)return old?.versions.at(-1).references.find(item=>item.experienceId===id)??null;
    return {experienceId:id,title:entry.title,role:entry.role,result:entry.result,url:entry.url,
      outcomes:portfolio.outcomes.filter(item=>item.experienceId===id).slice(-4).map(({title,text,url,updatedOn})=>({title,text,url,updatedOn}))};
  });
  if(references.includes(null))return null;
  const saved=version({...input,id:input.versionId,number:old?.nextVersionNumber??1,references,savedOn:today});if(!saved)return null;
  const next=old?{...old,versions:[...old.versions,saved],nextVersionNumber:saved.number+1}:{id:input.id,goalId:input.goalId,createdOn:today,versions:[saved],nextVersionNumber:2,submittedVersionId:null,submittedOn:null,
    ...(input.sourceKey!=null?{sourceKey:input.sourceKey}:{})};
  applications.materials=old?applications.materials.map(item=>item.id===old.id?next:item):[...applications.materials,next];
  return commit(state,applications);
}

export function markMaterialSubmitted(state,id,versionId,today){
  if(!day(today))return null;
  const applications=applicationsOf(state),entry=applications.materials.find(item=>item.id===id);
  if(!entry||versionId!==null&&!entry.versions.some(item=>item.id===versionId))return null;
  entry.submittedVersionId=versionId;entry.submittedOn=versionId?today:null;return commit(state,applications);
}
export function removeMaterialVersion(state,id,versionId){
  const applications=applicationsOf(state),entry=applications.materials.find(item=>item.id===id);
  if(!entry||entry.versions.length<=1||entry.submittedVersionId===versionId||!entry.versions.some(item=>item.id===versionId))return null;
  entry.versions=entry.versions.filter(item=>item.id!==versionId);return commit(state,applications);
}
export function removeMaterial(state,id){
  const applications=applicationsOf(state);applications.materials=applications.materials.filter(item=>item.id!==id);return commit(state,applications);
}
export function saveDecision(state,input,today){
  if(!object(input)||!day(today)||!day(input.receivedOn)||input.receivedOn>today)return null;
  const saved=decision({...input,updatedOn:today});if(!saved)return null;
  const applications=applicationsOf(state);applications.decisions=[...applications.decisions.filter(item=>item.goalId!==saved.goalId),saved];
  const next=commit(state,applications);
  return next?{...next,statuses:{...state.statuses,[saved.goalId]:{status:'answered',since:saved.receivedOn}}}:null;
}
export function toggleOfferCondition(state,goalId,id,today){
  if(!day(today))return null;
  const applications=applicationsOf(state),entry=applications.decisions.find(item=>item.goalId===goalId),condition=entry?.conditions.find(item=>item.id===id);
  if(!condition)return null;
  condition.done=!condition.done;if(condition.done)condition.doneOn=today;else delete condition.doneOn;
  return commit(state,applications);
}
export function removeDecision(state,goalId){
  const applications=applicationsOf(state);applications.decisions=applications.decisions.filter(item=>item.goalId!==goalId);return commit(state,applications);
}
const emptyFollowup=goalId=>({goalId,interviewInvited:false,interviewOn:null,completed:{}});
function withFollowup(state,goalId,update){
  if(!key(goalId)||!state.goals?.includes(goalId)||!isSent(statusOf(state,goalId).status))return null;
  const app=applicationsOf(state),rows=app.followups??[];
  const entry=rows.find(row=>row.goalId===goalId)??emptyFollowup(goalId);
  const next=followup(update(entry,app));
  if(!next)return null;
  app.followups=rows.filter(row=>row.goalId!==goalId);
  if(next.interviewInvited||Object.keys(next.completed).length)app.followups.push(next);
  return commit(state,app);
}

export function saveAfterSubmission(state,input,today){
  if(!object(input)||!day(today))return null;
  return withFollowup(state,input.goalId,old=>{
    const interviewInvited=input.interviewInvited===true,interviewOn=interviewInvited?date(input.interviewOn):null;
    if(interviewOn===undefined)return null;
    const completed={...old.completed};
    const interviewFor=interviewInvited?statusOf(state,input.goalId).since:null;
    if(interviewInvited!==old.interviewInvited||interviewOn!==old.interviewOn||interviewFor!==old.interviewFor)delete completed.interview;
    return {...old,interviewInvited,interviewOn,interviewFor,completed};
  });
}

export function setAfterSubmissionDone(state,goalId,action,scope,done){
  if(!AFTER_TASKS.has(action)||!scopeOf(scope)||typeof done!=='boolean')return null;
  return withFollowup(state,goalId,(old,app)=>{
    const status=statusOf(state,goalId);
    const decision=app.decisions.find(item=>item.goalId===goalId
      &&(status.status!=='submitted'||!status.since||status.since<=item.receivedOn));
    if(action==='interview'&&(!old.interviewInvited||decision||status.status!=='submitted'||old.interviewFor&&old.interviewFor!==status.since)||action!=='interview'
      &&(!positiveOffer(decision?.kind)||decision.choice==='declined'||action==='deposit'&&!decision.depositRequired))return null;
    const completed={...old.completed};
    if(done)completed[action]=scope;
    else if(completed[action]===scope)delete completed[action];
    return {...old,completed};
  });
}
