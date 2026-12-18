import { safeHttpUrl } from '../lib/url.js';
export const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
export const key=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(v);
export const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(`${v}T00:00:00Z`))&&new Date(`${v}T00:00:00Z`).toISOString().slice(0,10)===v;
export const text=(v,max,required=false)=>typeof v==='string'&&v.length<=max&&(!required||v.trim())?v.trim():null;
export const blank=()=>({version:1,practices:[],activePracticeId:null,feedback:[]});
const unique=items=>new Set(items).size===items.length;
function lesson(value){
  if(!object(value)||!key(value.id)||value.version!==1||!Array.isArray(value.criteria)||!value.criteria.length||value.criteria.length>4)return null;
  const fields=Object.fromEntries(Object.entries({title:160,skill:500,task:1500,example:2500,transfer:1500}).map(([name,max])=>[name,text(value[name],max,true)]));
  const criteria=value.criteria.map(item=>text(item,250,true));
  return Object.values(fields).includes(null)||criteria.includes(null)?null:{id:value.id,version:1,...fields,criteria};
}
export function evidence(value){
  if(!object(value)||!day(value.recordedOn))return null;
  const title=text(value.title,200,true),body=text(value.text,2000,true),raw=text(value.url??'',2000),url=raw? safeHttpUrl(raw):raw;
  if(!title||!body||url===null)return null;
  if(url){const parsed=new URL(url);if(parsed.username||parsed.password)return null;}
  return {title,text:body,url,recordedOn:value.recordedOn};
}
function answer(value){if(!object(value)||!day(value.savedOn))return null;const body=text(value.text,2000,true);return body?{text:body,savedOn:value.savedOn}:null;}
function practice(value){
  if(!object(value)||!key(value.id)||!day(value.startedOn))return null;
  const content=lesson(value.lesson);if(!content)return null;
  const next={id:value.id,lesson:content,startedOn:value.startedOn};
  if(Object.hasOwn(value,'attempt')){next.attempt=answer(value.attempt);if(!next.attempt||next.attempt.savedOn<next.startedOn)return null;}
  if(Object.hasOwn(value,'exampleOpenedOn')){if(!next.attempt||!day(value.exampleOpenedOn)||value.exampleOpenedOn<next.attempt.savedOn)return null;next.exampleOpenedOn=value.exampleOpenedOn;}
  if(Object.hasOwn(value,'transfer')){
    const body=answer(value.transfer),reason=text(value.transfer?.reason,1000,true);
    if(!body||!reason||!next.exampleOpenedOn||body.savedOn<next.exampleOpenedOn)return null;next.transfer={...body,reason};
  }
  return next;
}
function feedback(value){
  if(!object(value)||!key(value.id)||!day(value.savedOn)||!['reader','subject'].includes(value.kind))return null;
  const source=evidence(value.source),fields=Object.fromEntries(Object.entries({request:1000,observation:2000,nextAction:1000,reviewer:120}).map(([name,max])=>[name,text(value[name]??'',max,name!=='reviewer')]));
  if(!source||source.recordedOn>value.savedOn||Object.values(fields).includes(null))return null;
  const next={id:value.id,kind:value.kind,source,...fields,savedOn:value.savedOn};
  if(Object.hasOwn(value,'resolution')){
    const resolution=value.resolution,body=text(resolution?.explanation,2000,true),result=evidence(resolution?.result);
    if(!object(resolution)||!['revised','kept'].includes(resolution.kind)||!body||!result||!day(resolution.savedOn)||resolution.savedOn<value.savedOn||result.recordedOn>resolution.savedOn)return null;
    if(resolution.kind==='revised'&&result.text===source.text&&result.url===source.url)return null;
    if(resolution.kind==='kept'&&JSON.stringify(result)!==JSON.stringify(source))return null;
    next.resolution={kind:resolution.kind,explanation:body,result,savedOn:resolution.savedOn};
  }
  return next;
}
export function normalizeLearning(value){
  if(!object(value)||value.version!==1||!Array.isArray(value.practices)||value.practices.length>3||!Array.isArray(value.feedback)||value.feedback.length>4)return null;
  const practices=value.practices.map(practice),reviews=value.feedback.map(feedback),activePracticeId=value.activePracticeId??null;
  if(practices.includes(null)||reviews.includes(null)||!unique(practices.map(item=>item.id))||!unique(reviews.map(item=>item.id))||activePracticeId!==null&&!practices.some(item=>item.id===activePracticeId))return null;
  const next={version:1,practices,activePracticeId,feedback:reviews};
  return new TextEncoder().encode(JSON.stringify(next)).length<=100000?next:null;
}
export const learningOf=plan=>normalizeLearning(plan?.learning)??blank();
export const activePractice=plan=>{const data=learningOf(plan);return data.practices.find(item=>item.id===data.activePracticeId)??null;};
export const pendingPractice=plan=>{const item=activePractice(plan);return item&&!item.transfer?item:null;};
