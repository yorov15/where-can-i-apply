import { el, button, rememberOpen, selectField, status } from './form-view.js';
import {
  ACTIVITY_DESTINATIONS, ACTIVITY_TRACKS, ACTIVITY_WEEKS, ACTIVITY_MINUTES, ACTIVITY_SOURCES,
  activityConfigKey, activityDestination, readActivityPath, writeActivityPath, planActivity, competitionNotes,
} from './activity-path.js';
import { formatDue, plural } from '../lib/format.js';
import { localStorage } from '../lib/storage.js';

function sourceLink(id) {
  const source=ACTIVITY_SOURCES[id];
  const link=el('a',null,source.label);
  link.href=source.url; link.target='_blank'; link.rel='noopener noreferrer';
  return link;
}

export function renderActivityPath(props) {
  const box=el('details','journey-edit');
  box.dataset.activityCourse='';
  box.append(el('summary',null,'Занятия для поступления в США и Корею · 3–6 месяцев'));
  rememberOpen(box,'activity-path');
  box.append(el('p','route-detail','Выбери одно посильное занятие, а не список достижений. Этот курс необязателен и ничего не добавляет в заявку за тебя.'));
  const route=props.handlers.getRouteState(), selected=new Set(route.goals);
  const goals=props.programs.filter(program=>selected.has(program.id));
  const {profile,today}=props;
  const stored=readActivityPath(localStorage);
  let active=stored;
  const initial=active?.config ?? {destination:activityDestination(goals,profile),track:'project',weeks:12,minutes:30,access:'alone'};
  const form=el('form','journey-form');
  const destination=selectField(form,'Для каких целей?','destination',ACTIVITY_DESTINATIONS,initial.destination);
  const track=selectField(form,'Какое занятие хочешь развить?','track',ACTIVITY_TRACKS,initial.track);
  const weeks=selectField(form,'На какой срок?','weeks',ACTIVITY_WEEKS,initial.weeks);
  const minutes=selectField(form,'Сколько времени выделишь в неделю?','minutes',ACTIVITY_MINUTES,initial.minutes);
  const access=selectField(form,'Где сможешь работать?','access',[['alone','Сам, дома или без доступа к школе'],['school','В школе, если разрешат']],initial.access);
  const submit=el('button','button','Составить план занятий'); submit.type='submit'; form.append(submit);
  const note=status(), result=el('div');
  box.append(form,note,result);

  function draw(cfg) {
    const plan=planActivity(cfg,{today,goals,hoursPerWeek:route.hoursPerWeek,budgetUsd:route.planBudgetUsd,routeState:route,currentWeek:props.weekly?.week});
    if(!plan)return;
    result.replaceChildren();
    result.dataset.activityPlan='';
    result.append(el('h4',null,`Твой план на ${plan.config.weeks} ${plural(plan.config.weeks,'неделю','недели','недель')}`),
      el('p','route-detail',`Оценка нагрузки: до ${plan.available} мин в неделю. Это часть твоих часов, не дополнение к ним. Оставь место для сроков и экзаменов.`),
      el('p','route-detail',plan.budget),el('p','route-detail',plan.small));
    if(plan.reduced) result.append(el('p','route-detail','Сократи работу до одного примера: все выбранные часы не помещаются в текущий лимит.'));
    if(plan.weekSpare!==null&&plan.weekSpare<plan.available) {
      const week=el('p','route-detail',plan.weekSpare===0?'На этой неделе все часы уже заняты. Начни позже, не вытесняя дела по заявке.':`На этой неделе свободно ${plan.weekSpare} мин. Не добавляй лишних часов.`);
      const link=el('a',null,' Открыть «Неделю»');link.href='#week';week.append(link);result.append(week);
    }
    if(plan.next) {
      const warning=el('p','route-detail',plan.next.text);
      if(plan.next.goal&&plan.next.day){const link=el('a',null,` Срок подачи: ${formatDue(plan.next.day,plan.next.clock)}`);link.href=`#program/${encodeURIComponent(plan.next.goal)}`;warning.append(link);}
      result.append(warning);
    }
    const matching=activityConfigKey(active?.config)===activityConfigKey(cfg);
    const list=el('ol');
    for(const step of plan.schedule){
      const row=el('li');
      const label=el('label','journey-check'), mark=el('input','route-check');mark.type='checkbox';mark.disabled=!matching;
      mark.checked=matching&&active.done.includes(step.id);mark.dataset.activityMark=step.id;
      label.append(mark,document.createTextNode(`Недели ${step.from}–${step.to}. ${step.title}`));
      row.append(label,el('p','route-detail',step.text));list.append(row);
      mark.addEventListener('change',()=>{
        const done=new Set(active.done);
        if(mark.checked)done.add(step.id);else done.delete(step.id);
        if(writeActivityPath(localStorage,cfg,[...done])){active={config:cfg,done:[...done]};note.textContent='Отметка сохранена на этом устройстве.';}
        else { mark.checked=!mark.checked; note.textContent='Не удалось сохранить отметку на устройстве.'; }
      });
    }
    result.append(list);
    if(!matching)result.append(button(active?'Заменить план и сбросить его отметки':'Сохранить план на этом устройстве',()=>{
      if(!writeActivityPath(localStorage,cfg,[])){note.textContent='Браузер не сохранил план на устройстве.';return;}
      active={config:cfg,done:[]};draw(cfg);note.textContent='План сохранён на этом устройстве.';
      result.querySelector('[data-activity-mark]')?.focus();
    }));
    result.append(el('p','route-detail','Отмечай только сделанное. Когда будет настоящий результат, добавь его в «Готовый опыт» ниже. Черновики и отметки курса не входят в заявку.'));
    for(const id of plan.focus){
      const source=el('p','route-detail',ACTIVITY_SOURCES[id].text+' ');source.append(sourceLink(id));result.append(source);
    }
  }

  form.addEventListener('change',()=>{delete result.dataset.activityPlan;result.replaceChildren();note.textContent='Параметры изменились. Составь план заново; сохранённый остаётся прежним.';});
  form.addEventListener('submit',event=>{
    event.preventDefault();
    draw({destination:destination.value,track:track.value,weeks:Number(weeks.value),minutes:Number(minutes.value),access:access.value});
    note.textContent='План составлен. Сохрани его, если хочешь отмечать этапы.';
  });
  if(active)draw(active.config);

  const contests=el('details','journey-edit');
  contests.append(el('summary',null,'Официальные конкурсы · необязательно'));
  const notes=competitionNotes({profile,today});
  for(const info of notes){
    contests.append(el('h4',null,info.title),el('p','route-detail',info.timing),el('p','route-detail',info.eligibility),el('p','route-detail',info.note));
    const links=el('ul');
    for(const id of info.sources){const item=el('li');item.append(sourceLink(id));links.append(item);}
    contests.append(links);
  }
  box.append(contests);
  return box;
}
