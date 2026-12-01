import { EXPERIENCE_KINDS, EXPERIENCE_SKILLS, MAX_SKILLS, PROOF_KINDS, LEVELS, portfolioOf } from './portfolio.js';
import { LEVEL_LABELS } from './materials-plan.js';
import { safeHttpUrl } from '../lib/url.js';
import { formatDate } from '../lib/format.js';
import { renderWorkPicker, renderWorkPlan, clearWorkDrafts } from './portfolio-work-view.js';
import { pendingPractice } from './portfolio-learning.js';
import { spotlightLinks } from './spotlight-view.js';

// Несохранённый ввод переживает служебную перерисовку, но не перезагрузку.
const drafts = new Map();
const openSections = new Set();
let selectedExperience = null;
export function clearPortfolioDrafts() { drafts.clear(); openSections.clear(); selectedExperience=null;clearWorkDrafts(); }
const el = (tag,cls,text) => { const node=document.createElement(tag); if(cls)node.className=cls; if(text!=null)node.textContent=text; return node; };
const button = (text,run) => { const node=el('button','button button-quiet',text); node.type='button'; node.addEventListener('click',run); return node; };
const status = () => { const node=el('p','route-status'); node.setAttribute('role','status'); return node; };
const nameOf = (programs,id) => {
  const name=programs.find(item=>item.id===id)?.name;
  return typeof name==='string'?name:name?.ru??id;
};

function rememberOpen(node,key,opened=false) {
  node.open=openSections.has(key)||opened;
  node.addEventListener('toggle',()=>{
    if(!node.isConnected)return;
    if(node.open)openSections.add(key);else openSections.delete(key);
  });
}

function field(form,title,name,value,{max=2000,rows=3,type='textarea',required=false}={}) {
  const label=el('label',null,title), input=el(type==='textarea'?'textarea':'input');
  input.name=name; input.value=value??''; input.maxLength=max; input.required=required;
  if(type==='textarea')input.rows=rows; else input.type=type;
  label.append(input); form.append(label); return input;
}

function selectField(form,title,name,options,value) {
  const label=el('label',null,title), select=el('select'); select.name=name;
  for(const [id,text] of options){const option=el('option',null,text);option.value=id;select.append(option);}
  select.value=value??''; label.append(select);form.append(label);return select;
}

function readFields(form) {
  const data=new FormData(form);
  return Object.fromEntries([...data].filter(([name])=>!name.startsWith('goal:')&&!name.startsWith('why:')&&name!=='skill'&&name!=='grade'));
}

const LANGUAGES=[['','Не указан'],['ru','русский'],['en','английский'],['tg','таджикский'],['uz','узбекский'],['kk','казахский'],['ky','киргизский'],
  ['tr','турецкий'],['ko','корейский'],['ja','японский'],['zh','китайский'],['de','немецкий'],['fr','французский']];
const number=value=>value===''||value==null?'':Number(value);

// Поля, которые спрашивают формы вузов: классы, часы, уровень награды.
// Свёрнуты: черновику они не нужны, а строка активности без них честно скажет, чего нет.
function formDetails(form,value,id) {
  const box=el('details','journey-edit');box.append(el('summary',null,'Для форм вузов · необязательно'));
  rememberOpen(box,`details:${id}`);
  box.append(el('p','route-detail','Common App и похожие формы спрашивают это отдельными полями. Заполни, когда дойдёшь до упаковки.'));
  const grades=el('fieldset','proof-pick');grades.append(el('legend',null,'В каких классах'));
  for(const grade of [8,9,10,11,12]){
    const label=el('label','chip'),check=el('input');check.type='checkbox';check.name='grade';check.value=String(grade);check.checked=Boolean(value.grades?.includes(grade));
    label.append(check,document.createTextNode(`${grade}`));grades.append(label);
  }
  box.append(grades);
  const hours=field(box,'Часов в неделю','hoursPerWeek',value.hoursPerWeek,{type:'number'});hours.min='0';hours.max='80';hours.step='0.5';hours.inputMode='decimal';
  const weeks=field(box,'Недель в году','weeksPerYear',value.weeksPerYear,{type:'number'});weeks.min='0';weeks.max='52';weeks.step='1';weeks.inputMode='numeric';
  const level=selectField(box,'Это награда? Уровень','level',[['','Не награда'],...LEVELS.map(code=>[code,LEVEL_LABELS.find(([id])=>id===code)[1]])],value.level);
  const place=field(box,'Место или итог','place',value.place,{type:'text',max:60});place.placeholder='Например: 2 место, финалист';
  const by=field(box,'Кто подтвердит','proofBy',value.proofBy,{type:'text',max:160});by.placeholder='Имя и роль: учитель информатики';
  selectField(box,'Язык подтверждения','proofLanguage',LANGUAGES,value.proofLanguage);
  const sync=()=>{place.parentElement.hidden=!level.value;by.parentElement.hidden=form.elements.proof?.value!=='person';};
  form.addEventListener('change',sync);queueMicrotask(sync);
  form.append(box);
}

function showLink(parent,value,label='Открыть работу') {
  const url=safeHttpUrl(value);if(!url)return;
  const link=el('a',null,label);link.href=url;link.target='_blank';link.rel='noopener noreferrer';parent.append(link);
}

function paragraph(parent,title,value) {
  if(!value)return;
  const text=el('p','route-goal-meta');text.append(el('strong',null,`${title}: `));
  value.split('\n').forEach((line,index)=>{if(index)text.append(el('br'));text.append(document.createTextNode(line));});parent.append(text);
}

export function experienceForm(entry,props,onSaved) {
  const id=entry?.id??'new', draftKey=`experience:${id}`;
  const value=drafts.get(draftKey)??entry??{kind:'project',goals:[]};
  const form=el('form','journey-form');form.dataset.experienceForm=id;
  field(form,'Как называется занятие или работа?','title',value.title,{type:'text',max:160,required:true});
  selectField(form,'Вид опыта','kind',EXPERIENCE_KINDS,value.kind);
  field(form,'Когда и как долго? · необязательно','period',value.period,{type:'text',max:120});
  const skillBox=el('fieldset');skillBox.dataset.skills='';skillBox.append(el('legend',null,`Какие навыки показывает опыт? · до ${MAX_SKILLS}, необязательно`));
  const skills=EXPERIENCE_SKILLS.map(([code,title])=>{
    const label=el('label','row'),check=el('input');check.type='checkbox';check.name='skill';check.value=code;check.checked=Boolean(value.skills?.includes(code));
    label.append(check,document.createTextNode(title));skillBox.append(label);return check;
  });
  const limitSkills=()=>{const full=skills.filter(item=>item.checked).length>=MAX_SKILLS;for(const item of skills)item.disabled=full&&!item.checked;};
  skillBox.addEventListener('change',limitSkills);limitSkills();form.append(skillBox);
  field(form,'Что делал лично ты?','role',value.role,{max:1000,rows:2});
  field(form,'Какие действия ты предпринял?','actions',value.actions);
  field(form,'Что получилось?','result',value.result);
  field(form,'Что понял и что изменил бы?','reflection',value.reflection);
  selectField(form,'Чем подтвердить? · необязательно','proof',[['','Не указано'],...PROOF_KINDS],value.proof);
  field(form,'Ссылка на работу · необязательно','url',value.url,{type:'url'});
  formDetails(form,value,id);
  const links=el('details','journey-edit');links.append(el('summary',null,'Связать с целями'));
  rememberOpen(links,`goals:${id}`);
  links.append(el('p','route-detail','Объясни своими словами, чем опыт полезен для цели. Это твоя заметка, а не оценка комиссии.'));
  const goalIds=[...new Set([...props.handlers.getRouteState().goals,...(value.goals??[]).map(item=>item.goalId)])];
  const controls=[];
  for(const goalId of goalIds){
    const old=value.goals?.find(item=>item.goalId===goalId),label=el('label','journey-check'),check=el('input','route-check');
    check.type='checkbox';check.name=`goal:${goalId}`;check.checked=Boolean(old);
    label.append(check,document.createTextNode(nameOf(props.programs,goalId)));links.append(label);
    const why=field(links,'Как этот опыт связан с целью?',`why:${goalId}`,old?.why,{max:1000,rows:2});
    const update=()=>{why.parentElement.hidden=!check.checked;why.disabled=!check.checked;};
    check.addEventListener('change',update);update();controls.push({goalId,check,why});
  }
  if(!goalIds.length)links.append(el('p','route-detail','Сначала сохрани опыт. Когда выберешь программу, сможешь связать его с целью.'));
  form.append(links);
  const say=status(),save=el('button','button','Сохранить опыт');save.type='submit';form.append(save,say);
  const read=()=>({...readFields(form),hoursPerWeek:number(form.elements.hoursPerWeek.value),weeksPerYear:number(form.elements.weeksPerYear.value),
    grades:[...form.querySelectorAll('input[name=grade]:checked')].map(item=>Number(item.value)),skills:skills.filter(item=>item.checked).map(item=>item.value),goals:controls.filter(item=>item.check.checked).map(item=>({goalId:item.goalId,why:item.why.value}))});
  const remember=()=>drafts.set(draftKey,read());form.addEventListener('input',remember);form.addEventListener('change',remember);
  form.addEventListener('submit',event=>{
    event.preventDefault();
    const input={...read(),id:entry?.id??crypto.randomUUID()};
    const response=props.handlers.onSaveExperience(input);say.textContent=response.message;
    if(response.ok){drafts.delete(draftKey);onSaved(input.id,response.message);}
  });
  return form;
}

export function renderPortfolio(props) {
  const box=el('section','journey-panel');box.dataset.portfolio='';let expanded=null;
  function draw(message='') {
    box.replaceChildren();
    const portfolio=portfolioOf(props.handlers.getRouteState());
    const header=el('header','journey-head');header.append(el('h3',null,'Мои работы'),el('p','journey-meta','Не нужно заполнять всё сразу. Начни с одной работы и развивай её шаг за шагом.'));box.append(header);
    const opportunities=el('a','link-button','Найти конкурс для своей работы');opportunities.href='opportunities.html';box.append(opportunities);
    const storyLine=el('p','journey-meta'),stories=el('a','link-button','Собрать истории для эссе');stories.href='#route/stories';storyLine.append(stories);box.append(storyLine);
    const back=button('← Все работы',()=>{selectedExperience=null;for(const card of box.querySelectorAll('[data-experience]')){openSections.delete(`entry:${card.dataset.experience}`);card.open=false;}box.classList.remove('portfolio-focused');box.querySelector('.journey-head h3')?.focus();});back.classList.add('portfolio-back');header.append(back);header.querySelector('h3').tabIndex=-1;
    if(!portfolio.experiences.length)box.append(el('p','journey-empty','Здесь будут твои проекты, исследования и другой опыт. Можно начать новую работу или добавить уже готовую.'));
    const saved=(id,text)=>{expanded=id;selectedExperience=id;openSections.add(`entry:${id}`);openSections.delete('add');openSections.delete(`editor:${id}`);draw(text);box.querySelector(`[data-experience="${CSS.escape(id)}"] > summary`)?.focus();};
    const picker=renderWorkPicker(props,saved);if(location.hash==='#route/new')picker.open=true;box.append(picker);
    const collection=el('div','work-collection');box.append(collection);
    const selected=expanded??props.focusExperience??selectedExperience??portfolio.experiences.find(entry=>openSections.has(`entry:${entry.id}`)||drafts.has(`experience:${entry.id}`))?.id;
    selectedExperience=portfolio.experiences.some(entry=>entry.id===selected)?selected:null;
    for(const entry of portfolio.experiences){
      const card=el('details','journey-card');card.dataset.experience=entry.id;
      rememberOpen(card,`entry:${entry.id}`,expanded===entry.id||drafts.has(`experience:${entry.id}`));
      card.open=entry.id===selectedExperience;
      card.addEventListener('toggle',()=>{
        if(!card.isConnected)return;
        if(card.open)for(const other of collection.querySelectorAll('[data-experience]'))if(other!==card)other.open=false;
        box.classList.toggle('portfolio-focused',Boolean(collection.querySelector('[data-experience][open]')));
      });
      const summary=el('summary'),caption=el('span');caption.append(el('span','journey-title',entry.title));
      summary.addEventListener('click',event=>{
        event.preventDefault();const open=!card.open;selectedExperience=open?entry.id:null;
        for(const other of collection.querySelectorAll('[data-experience]')){other.open=false;openSections.delete(`entry:${other.dataset.experience}`);}
        card.open=open;if(open)openSections.add(`entry:${entry.id}`);box.classList.toggle('portfolio-focused',open);
      });
      const progress=entry.workPlan?(entry.workPlan.paused?'На паузе':`${entry.workPlan.steps.filter(step=>step.done).length} из ${entry.workPlan.steps.length} шагов`):EXPERIENCE_KINDS.find(([id])=>id===entry.kind)?.[1];
      caption.append(el('small','journey-meta',[progress,entry.period].filter(Boolean).join(' · ')));summary.append(caption);card.append(summary);
      const work=renderWorkPlan(entry,props,saved);if(work)card.append(work);
      const facts=el('details','journey-edit');facts.open=!entry.workPlan;facts.append(el('summary',null,'Опыт и результаты'));
      for(const [name,title] of [['role','Личный вклад'],['actions','Действия'],['result','Результат'],['reflection','Вывод']])paragraph(facts,title,entry[name]);
      if(entry.skills)paragraph(facts,'Навыки',entry.skills.map(code=>EXPERIENCE_SKILLS.find(([id])=>id===code)?.[1]).join(', '));
      showLink(facts,entry.url);
      for(const goal of entry.goals)paragraph(facts,`Для ${nameOf(props.programs,goal.goalId)}`,goal.why||'Объяснение пока не добавлено');
      const linked=portfolio.outcomes.filter(item=>item.experienceId===entry.id);
      for(const item of linked)paragraph(facts,`Задание «${item.title}» · ${formatDate(item.updatedOn)}`,item.text);card.append(facts);
      const edit=el('details','journey-edit');rememberOpen(edit,`editor:${entry.id}`,drafts.has(`experience:${entry.id}`));
      edit.append(el('summary',null,'Изменить запись'),experienceForm(entry,props,saved));card.append(edit);
      const remove=el('details','journey-edit');remove.append(el('summary',null,'Удалить запись'));
      remove.append(el('p','route-detail','Запись опыта, её учебные пробы и отзывы будут удалены. Сохранённые результаты заданий останутся.'));
      remove.append(button('Удалить этот опыт',()=>{
        const response=props.handlers.onRemoveExperience(entry.id);
        if(response.ok){drafts.delete(`experience:${entry.id}`);draw(response.message);box.querySelector('[data-add-experience] > summary')?.focus();}
        else box.querySelector('[data-portfolio-status]').textContent=response.message;
      }));card.append(remove);collection.append(card);
    }
    const add=el('details','journey-edit');add.dataset.addExperience='';add.append(el('summary',null,'Добавить готовый опыт'));
    rememberOpen(add,'add',drafts.has('experience:new'));
    add.append(experienceForm(null,props,saved));box.append(add);
    if(portfolio.outcomes.length){
      const results=el('details','journey-edit');results.dataset.savedOutcomes='';results.append(el('summary',null,`Результаты заданий · ${portfolio.outcomes.length}`));
      for(const item of [...portfolio.outcomes].reverse()){
        const row=el('details','journey-edit');row.append(el('summary',null,`${item.title} · ${formatDate(item.updatedOn)}`));
        paragraph(row,'Результат',item.text);paragraph(row,'Вывод',item.reflection);showLink(row,item.url);
        if(item.experienceId)paragraph(row,'Связанный опыт',portfolio.experiences.find(entry=>entry.id===item.experienceId)?.title);
        const remove=el('details','journey-edit');remove.append(el('summary',null,'Удалить результат'));
        remove.append(el('p','route-detail','Текст, ссылка и вывод этого результата будут удалены. Опыт и галочка задания останутся.'));
        remove.append(button('Удалить этот результат',()=>{
          const response=props.handlers.onRemoveTaskOutcome(item.week,item.taskId);
          if(response.ok){drafts.delete(JSON.stringify(['outcome',item.week,item.taskId]));draw(response.message);box.querySelector('[data-saved-outcomes] > summary, [data-add-experience] > summary')?.focus();}
          else box.querySelector('[data-portfolio-status]').textContent=response.message;
        }));row.append(remove);
        results.append(row);
      }box.append(results);
    }
    const spotlight=spotlightLinks(props);if(spotlight&&portfolio.experiences.length)box.append(spotlight);
    box.append(el('p','journey-meta','Записи хранятся на устройстве и входят в файл маршрута. Внешние файлы по ссылкам сохраняй отдельно.'));
    const say=status();say.dataset.portfolioStatus='';say.textContent=message;box.append(say);
    box.classList.toggle('portfolio-focused',Boolean(collection.querySelector('[data-experience][open]')));
  }
  draw();return box;
}

// finish — текущий шаг работы: одна кнопка сохраняет результат и закрывает шаг,
// как в самой работе (onFinishPortfolioWorkStep пишет в ту же неделю и то же дело).
export function renderTaskOutcome(week,task,props,onSaved=null,finish=false) {
  const draftKey=JSON.stringify(['outcome',week,task.taskId]);
  const portfolio=portfolioOf(props.handlers.getRouteState());
  const practice=pendingPractice(portfolio.experiences.find(item=>item.id===task.experienceId)?.workPlan);
  if(practice){const box=el('section','journey-reference');box.dataset.learningTask=task.taskId;box.append(el('p','journey-meta',`Учебная проба: ${practice.lesson.title}`),el('p','route-detail','Открой пробу в своей работе. После неё вернись к результату текущего шага.'),button('Открыть учебную пробу',()=>props.handlers.onOpenPortfolio(task.experienceId)));return box;}
  const saved=portfolio.outcomes.find(item=>item.week===week&&item.taskId===task.taskId);
  const value=drafts.get(draftKey)??saved??{};
  const box=el('details','journey-edit');box.dataset.taskOutcome=task.taskId;
  rememberOpen(box,draftKey,drafts.has(draftKey));
  const summary=el('summary',null,saved?'Результат сохранён · изменить':'Записать результат');box.append(summary);
  box.append(el('p','route-detail',finish?'Запиши, что сделал и что понял. Нажми, когда сам считаешь шаг законченным.':'Запиши, что сделал и что понял. Галочка задания меняется отдельно.'));
  const form=el('form','journey-form');
  field(form,'Что получилось?','text',value.text,{required:true});
  const optional=el('details','journey-edit');optional.append(el('summary',null,'Ссылка и вывод · необязательно'));
  field(optional,'Ссылка на результат','url',value.url,{type:'url'});
  field(optional,'Что понял или доработаешь?','reflection',value.reflection,{rows:2});form.append(optional);
  if(task.kind==='portfolio'){
    form.append(el('p','route-detail',`Связанная работа: ${portfolio.experiences.find(item=>item.id===task.experienceId)?.title??'запись не найдена'}`));
    const binding=el('input');binding.type='hidden';binding.name='experienceId';binding.value=task.experienceId;form.append(binding);
  }else selectField(form,'Связать с моим опытом · необязательно','experienceId',[['','Без связи'],...portfolio.experiences.map(item=>[item.id,item.title])],value.experienceId);
  const say=status(),save=el('button',task.kind==='portfolio'?'button':'button button-quiet',finish?'Сохранить результат и закончить шаг':'Сохранить результат');save.type='submit';form.append(save,say);
  form.addEventListener('input',()=>drafts.set(draftKey,readFields(form)));
  form.addEventListener('change',()=>drafts.set(draftKey,readFields(form)));
  form.addEventListener('submit',event=>{
    event.preventDefault();const data=readFields(form);
    const response=finish?props.handlers.onFinishPortfolioWorkStep(task.experienceId,task.workStepId,data)
      :props.handlers.onSaveTaskOutcome({...data,experienceId:data.experienceId||null,week,taskId:task.taskId});
    say.textContent=response.message;
    if(response.ok){drafts.delete(draftKey);summary.textContent='Результат сохранён · изменить';onSaved?.();}
  });box.append(form);return box;
}
