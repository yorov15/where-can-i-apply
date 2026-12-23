import { localDay } from '../lib/dates.js';
import { withDeadlineTiming } from '../lib/deadline.js';
import { formatDate, planStepTitle } from '../lib/format.js';
import { safeHttpUrl } from '../lib/url.js';
import { isSent, planTaskLabel, statusOf } from '../lib/goal-status.js';
import { loadProfile, profileReady, profileConflict } from '../profile/profile.js';
import { exportState, loadRouteState, reconcileProgress } from '../route/route-state-core.js';
import { buildWeek } from './week-kernel.js';
import { weekHeading } from './week-heading.js';
import { explainWeekTask } from './week-why.js';

export function firstWeek(packets, ids, now = Date.now(), warmZone) {
  const profile = loadProfile(localStorage);
  const today = localDay(now);
  if (!profileReady(profile) || profileConflict(profile, today)) return null;
  const saved = loadRouteState(localStorage);
  if (saved.goals.join(',') !== ids.join(',') || saved.migrationNotice
    || saved.goals.some(id => isSent(statusOf(saved,id).status))) return null;
  const timeZone = warmZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const programs = withDeadlineTiming(packets.programs,{now,timeZone});
  const prepared = new Map(packets.route.prepared.map(entry=>[entry.id,entry]));
  const contexts = programs.map(program=>({program,prepared:prepared.get(program.id)??null,
    page:packets.details[program.id],conditions:packets.conditions[program.id]}));
  const state = saved.studyStarted ? saved : {...saved,studyStarted:today};
  const result = buildWeek({contexts,profile,today,programs,state,pages:packets.details,
    conditions:packets.conditions,tracks:packets.tracks,documents:packets.documents,essaySpecs:packets.essays,cataloguePending:true});
  // Старые отметки нормализует полный загрузчик. Не показываем до этого
  // дело, которое уже выполнено, даже если пакет содержит подходящую цель.
  if (Object.keys(state.done).length && exportState(reconcileProgress(state,result.route.steps)) !== exportState(state)) return null;
  const task = result.weeklySnapshot.week.tasks.find(item=>!item.done);
  // У работы, оффера и приватных задач свои обязательные формы и подписи.
  // Не заменяем их упрощённой версией.
  if (!task || task.experienceId || task.dueOn || task.privateAction || task.checkpointKind === 'apply' || task.kind === 'application') return null;
  return { ...result, task, today, timeZone, now, profile, programs, contexts, packets };
}

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
};
export function paintFirstWeek({route,weeklySnapshot:weekly,currentStudy:study,task,today,profile,packets}) {
  const step = route.steps.find(item=>item.id === task.routeId);
  const title = task.checkpointKind
    ? planStepTitle({kind:task.checkpointKind === 'exam' ? 'test' : null,title:task.title})
    : step ? planTaskLabel(step) : task.title;
  const head = el('header','home-head');
  const heading=weekHeading(route.goals,weekly.state,today);
  head.append(el('h2',null,heading.title));
  if (heading.line) head.append(el('p',null,heading.line));
  const cols = el('div','home-cols');
  const main = el('div','home-main');
  const card = el('section','today-now');
  card.dataset.weekFirstPaint = '';
  card.append(el('p','today-tag',step?.kind === 'document' ? 'Следующее дело · документ' : 'Следующее дело'));
  card.append(el('h3','today-now-title',title));
  const reason = explainWeekTask(task, { route, routeState: weekly.state, study, today, profile, pages: packets?.details }, weekly.week);
  if (reason) {
    const why = el('p', 'route-detail', `Почему: ${reason.text}${reason.queueText ? ` ${reason.queueText}` : ''}`);
    why.dataset.weekWhy = reason.code;
    why.dataset.queueRule = reason.rule;
    for (const basis of [reason.source, reason.ruleLink]) {
      if (!basis) continue;
      const source = el('a', null, basis.label);
      source.href = basis.href;
      why.append(' ', source);
    }
    card.append(why);
  }
  if(task.minutes>0) card.append(el('p','route-detail',`${task.minutes} мин из плана недели`));
  if(task.examBeforeApplyFor?.length) {
    card.append(el('p','route-detail','Сначала проверь, какое подтверждение примет вуз. Если оно уже есть, новый экзамен не нужен.'));
    if(task.priorityDate && task.priorityKind!=='application-target'){
      const note=task.priorityKind==='booking'?'Дата экзамена, которую ты указал':'Примерная дата экзамена';
      card.append(el('p','route-detail',`${note}: ${formatDate(task.priorityDate)}`));
    }
  }
  const names=task.programIds?.length
    ? route.goals.filter(goal=>task.programIds.includes(goal.id)).map(goal=>goal.name)
    : (step?.members??[]).map(member=>member.name);
  if(names.length) card.append(el('p','route-detail',`Для: ${[...new Set(names.map(name=>String(name).split(' — ')[0]))].join(', ')}`));
  if(task.hint) card.append(el('p','route-detail',task.hint));
  if(task.expected) card.append(el('p','route-detail',`Результат шага: ${task.expected}`));
  const actions = el('div','today-actions');
  const material = safeHttpUrl(task.url);
  const link = el('a',material ? 'button' : 'button button-quiet',material ? `Открыть ${new URL(material).hostname.replace(/^www\./,'')}` : 'Открыть подготовку');
  link.href = material ?? '#route/preparation';
  if (material) { link.target = '_blank'; link.rel = 'noopener'; }
  actions.append(link);
  card.append(actions);
  main.append(card);
  cols.append(main,el('div','home-side'));
  const body = document.getElementById('today-body');
  body.dataset.stage = 'plan';
  globalThis.__nerioWeekPreview?.hydrate(head,card);
  body.replaceChildren(head,cols);
  document.documentElement.removeAttribute('data-week-preview-layout');
  document.documentElement.removeAttribute('data-home');
  document.getElementById('landing').hidden = true;
  document.getElementById('today').hidden = false;
  document.getElementById('main').inert = false;
  document.getElementById('app-boot').hidden = true;
  const tabbar=document.getElementById('tabbar');
  tabbar.hidden = false;
  tabbar.querySelector('[data-tab="home"]').setAttribute('aria-current','page');
  document.body.dataset.screen = 'today';
  performance.mark('nerio-week-first-task');
}
