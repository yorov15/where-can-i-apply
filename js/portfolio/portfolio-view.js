import { EXPERIENCE_KINDS, EXPERIENCE_SKILLS, MAX_SKILLS, PROOF_KINDS, LEVELS, portfolioOf } from './portfolio.js';
import { LEVEL_LABELS } from './materials-plan.js';
import { safeHttpUrl } from '../lib/url.js';
import { formatDate } from '../lib/format.js';
import { renderWorkPicker, renderWorkPlan, clearWorkDrafts } from './portfolio-work-view.js';
import { pendingPractice } from './portfolio-learning.js';
import { recordStatus } from './portfolio-inventory.js';
import { renderActivityPath } from './activity-path-view.js';

import { drafts, openSections, el, button, status, rememberOpen, field, selectField, readFields, clearPortfolioForm } from './form-view.js';

let selectedExperience = null;
export function clearPortfolioDrafts() { clearPortfolioForm(); selectedExperience=null;clearWorkDrafts(); }
const nameOf = (programs,id) => {
  const name=programs.find(item=>item.id===id)?.name;
  return typeof name==='string'?name:name?.ru??id;
};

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
  // В резюме уходит короткое «Инициатива», а в выборе ищут волонтёрство.
  selectField(form,'Вид опыта','kind',EXPERIENCE_KINDS.map(([id,name])=>[id,id==='community'?'Волонтёрство или своя инициатива':name]),value.kind);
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

// «Открыть запись» с экрана «Чего не хватает» сразу раскрывает её форму.
export function openRecord(id) { selectedExperience=id;openSections.add(`entry:${id}`);openSections.add(`editor:${id}`); }

export function renderPortfolio(props,note='') {
  const box=el('section','journey-panel');box.dataset.portfolio='';let expanded=null;
  function draw(message='') {
    box.replaceChildren();
    const portfolio=portfolioOf(props.handlers.getRouteState());
    const back=button('← Все записи',()=>{selectedExperience=null;for(const card of box.querySelectorAll('[data-experience]')){openSections.delete(`entry:${card.dataset.experience}`);card.open=false;}box.classList.remove('portfolio-focused');box.querySelector('[data-experience] > summary')?.focus();});back.classList.add('portfolio-back');box.append(back);
    if(!portfolio.experiences.length)box.append(el('p','journey-empty','Проекты, кружки, олимпиады, помощь дома: из этих записей собирают анкету и эссе.'));
    const saved=(id,text)=>{expanded=id;selectedExperience=id;openSections.add(`entry:${id}`);openSections.delete('add');openSections.delete(`editor:${id}`);draw(text);box.querySelector(`[data-experience="${CSS.escape(id)}"] > summary`)?.focus();};
    const collection=el('div');box.append(collection);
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
      const {draft,proof}=recordStatus(entry);
      caption.append(el('small','journey-meta',[progress,entry.period,draft&&'черновик: допиши, что сделал и что вышло',!proof&&'без подтверждения'].filter(Boolean).join(' · ')));summary.append(caption);card.append(summary);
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
    if(portfolio.experiences.length&&props.routeState?.goals?.length){const pack=el('a','button','Собрать список для анкеты вуза');pack.href='#route/pack';box.append(pack);}
    const add=el('details','journey-edit');add.dataset.addExperience='';add.append(el('summary',portfolio.experiences.length?null:'button','Добавить запись'));
    rememberOpen(add,'add',drafts.has('experience:new'));
    add.append(experienceForm(null,props,saved));box.append(add);
    // Для тех, у кого опыта пока нет: свой проект, занятие на несколько месяцев или конкурс.
    const ideas=el('details','journey-edit');ideas.dataset.workIdeas='';ideas.append(el('summary',null,'Идеи, если опыта мало'));rememberOpen(ideas,'ideas');
    const picker=renderWorkPicker(props,saved);if(location.hash==='#route/new'){picker.open=true;ideas.open=true;}
    const contests=el('a','link-button','Найти конкурс');contests.href='opportunities.html';ideas.append(picker,renderActivityPath(props),contests);box.append(ideas);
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
    box.append(el('p','journey-meta','Файлы по ссылкам сохраняй отдельно: Nerio хранит только текст.'));
    const say=status();say.dataset.portfolioStatus='';say.textContent=message;box.append(say);
    box.classList.toggle('portfolio-focused',Boolean(collection.querySelector('[data-experience][open]')));
  }
  draw(note);return box;
}
