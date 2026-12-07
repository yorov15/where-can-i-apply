// Данные и блоки Главной: одно дело сейчас, неделя, английский «сейчас → нужно»
// и ближайшие даты. Собирает их home-view.js. Ничего не считается заново: данные приходят из движка
// маршрута (route.js), недельного плана (weekly.js) и плана экзамена
// (exam-plan.js). Здесь только выбор того, что показать первым.
import { formatDate, plural, daysBetween, displayTitle } from '../lib/format.js';
import { safeHttpUrl } from '../lib/url.js';
import { GOAL_STATUSES, statusOf, isSent, goalProgress, progressLine } from '../lib/goal-status.js';
import { renderTaskOutcome } from '../portfolio/portfolio-view.js';
import { applicationActions } from '../application/application.js';
import { pendingPractice } from '../portfolio/portfolio-learning.js';
import { howBlock } from '../route/route-view.js';
import { countryName } from '../lib/countries.js';
import { DAYS, weekDates } from '../nero/mentor-view.js';

const shift = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const shortName = (name) => String(name ?? '').split(' — ')[0];

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};

// Что показать на экране. Чистая функция: тесты читают её, а не DOM.
export function todayModel({ route, routeState, weekly, study, today, todayFocus }) {
  const open = (route?.goals ?? [])
    .filter(goal => !isSent(statusOf(routeState, goal.id).status))
    .filter(goal => goal.deadline?.closes && goal.deadline.state !== 'closed' && goal.deadline.closes >= today)
    .sort((a, b) => a.deadline.closes.localeCompare(b.deadline.closes));
  const nearest = open[0] ?? null;

  const week = weekly?.week ?? null;
  const tasks = week?.tasks ?? [];
  const next = todayFocus ? tasks.find(task=>!task.done&&task.experienceId===todayFocus)??null : tasks.find(task => !task.done) ?? null;
  const doneCount = tasks.filter(task => task.done).length;

  // Уровень — только там, где известны и текущий балл, и нужный: иначе
  // «5.0 → ?» выглядит как обещание, которого у нас нет.
  const levels = (study?.active ?? []).map(({ plan, track }) => ({
    code: plan.code,
    name: track.name,
    test: plan.test,
    current: plan.current,
    target: plan.target,
    recommended: plan.recommended,
    lastDate: plan.lastDate,
    daysLeft: plan.daysLeft,
    expectedDeadline: plan.expectedDeadline,
  }));

  const applications = (route?.goals ?? []).map(goal => {
    const entry = statusOf(routeState, goal.id);
    return { id: goal.id, name: shortName(goal.name), status: entry.status,
      line: progressLine(goalProgress(route, goal.id), entry) };
  });

  // Когда в плане недели пусто, «Сегодня» не должен говорить «дел нет»:
  // у цели есть дела со сроками (документы, деньги, вопросы вузу), просто
  // ни одно не попало в неделю. Показываем три ближайших по сроку.
  const byDue = (route?.steps ?? [])
    .filter(step => !step.done && step.kind !== 'apply')
    .map((step, order) => ({ step, order }))
    .sort((a, b) => (a.step.due ?? '9999').localeCompare(b.step.due ?? '9999') || a.order - b.order)
    .map(item => item.step);
  const upcoming = byDue.slice(0, 3);
  // Очередь — одна на все цели: дела по сроку, кроме того, что уже стоит «Сейчас».
  const queue = byDue.filter(step => step.id !== next?.routeId).slice(0, 4);

  // Цели — по строке: страна, срок подачи и сколько дел осталось. Подробности — в «Заявках».
  const goals = (route?.goals ?? []).map(goal => {
    const entry = statusOf(routeState, goal.id), progress = goalProgress(route, goal.id);
    const closes = goal.deadline?.closes && goal.deadline.state !== 'closed' ? goal.deadline.closes : null;
    return { id: goal.id, name: shortName(goal.name), country: goal.country ? countryName(goal.country) : null,
      closes, days: closes ? daysBetween(today, closes) : null, expected: goal.deadline?.confidence !== 'confirmed', left: progress.missing.length,
      sent: isSent(entry.status), status: entry.status, line: progressLine(progress, entry) };
  }).sort((a, b) => Number(a.sent) - Number(b.sent) || (a.closes ?? '9999').localeCompare(b.closes ?? '9999'));

  return {
    upcoming, queue, goals, steps: byDue,
    openSteps: (route?.steps ?? []).filter(step => !step.done && step.kind !== 'apply').length,
    offerActions:applicationActions(routeState,today),
    nearest,
    daysToNearest: nearest ? daysBetween(today, nearest.deadline.closes) : null,
    week, tasks, next, doneCount,
    doneMinutes: tasks.filter(task => task.done).reduce((sum, task) => sum + task.minutes, 0),
    levels,
    // Те же даты получает наставник на вкладке Nero (js/nero/mentor-view.js).
    dates: weekDates({ route, routeState, weekly, study, today }),
    applications: applications.some(goal => goal.status !== 'thinking') ? applications : [],
  };
}

function dayPicker(week, task, handlers) {
  const box = el('details', 'route-more');
  box.append(el('summary', null, task.day ? `${DAYS[(new Date(`${task.day}T00:00:00Z`).getUTCDay() + 6) % 7]} · ${formatDate(task.day)}` : 'Выбрать день'));
  const select = el('select');
  select.setAttribute('aria-label', `День: ${task.title}`);
  const none = el('option', null, 'Без дня');
  none.value = '';
  select.append(none);
  for (let i = 0; i < 7; i++) {
    const day = shift(week.start, i);
    const option = el('option', null, `${DAYS[i]} · ${formatDate(day)}`);
    option.value = day;
    select.append(option);
  }
  select.value = task.day ?? '';
  select.addEventListener('change', () => handlers.onTaskDay(week.key, task.taskId, select.value));
  box.append(select);
  return box;
}

function openLink(url, label) {
  const safe = safeHttpUrl(url);
  if (!safe) return null;
  const node = el('a', 'button', label);
  node.href = safe;
  node.target = '_blank';
  node.rel = 'noopener';
  return node;
}

function taskLabel(task,state) {
  const entry=state?.portfolio?.experiences.find(item=>item.id===task.experienceId);
  const step=entry?.workPlan?.steps.find(item=>item.id===task.workStepId);
  const practice=pendingPractice(entry?.workPlan);
  return {title:practice?`Учебная проба: ${practice.lesson.title}`:step?displayTitle(step):task.title,context:step?entry.title:null};
}

// Карточка следующего дела недели; home-view рисует её первой.
export function nowCard(model, props) {
  const {handlers,routeState}=props;
  const { next, week } = model;
  const card = el('section', 'today-now');
  if (!next) {
    if(props.todayFocus){
      card.append(el('p',null,'Для этой работы пока нет дел в плане недели. Результаты сохранены; открой работу, чтобы посмотреть её шаги.'));
      const open=el('button','button','Открыть мою работу');open.type='button';open.addEventListener('click',()=>handlers.onOpenPortfolio(props.todayFocus));card.append(open);return card;
    }
    card.append(el('p', 'route-detail', 'Дела на эту неделю закончились.'));
    card.append(el('p', null, week?.tasks.length ? 'Всё из плана недели сделано.' : 'Дел на эту неделю пока нет. Добавь программы в «Мой план».'));
    return card;
  }
  const label=taskLabel(next,routeState);
  const step=next.routeId?props.route?.steps.find(item=>item.id===next.routeId):null;
  card.append(el('p', 'today-tag', step?.kind === 'document' ? 'Следующее дело · документ' : 'Следующее дело'));
  card.append(el('h3', 'today-now-title', step?displayTitle(step):label.title));
  if(step?.members?.length)card.append(el('p','route-detail',`Для: ${[...new Set(step.members.map(member=>member.name.split(' — ')[0]))].join(', ')}`));
  if(step?.kind==='apply'){
    // «Подать заявку» не должно читаться так, будто документы уже не нужны.
    const left=props.route.steps.filter(item=>!item.done&&item.phase==='docs'&&item.programIds?.some(id=>step.programIds?.includes(id))).length;
    if(left)card.append(el('p','route-detail',`Сначала собери документы: не отмечено ${left}. Они в «Плане».`));
  }
  const how=step?howBlock(step):null;
  if(how)card.append(how);
  if(label.context)card.append(el('p','route-detail',`Работа: ${label.context}`));
  if(next.expected)card.append(el('p','route-detail',`Результат шага: ${next.expected}`));
  const entry=routeState.portfolio?.experiences.find(item=>item.id===next.experienceId);
  const practice=Boolean(pendingPractice(entry?.workPlan));
  const needsResult=next.kind==='portfolio'&&!routeState.portfolio?.outcomes.some(item=>item.week===week.key&&item.taskId===next.taskId);
  const prerequisite=el('p','route-detail',practice?'Сначала закончи или отложи учебную пробу.': 'Сначала сохрани результат, затем заверши шаг.');
  prerequisite.hidden=!practice&&!needsResult;
  // Шаг работы закрывается одной кнопкой в форме результата, как в самой работе.
  const finish=next.kind==='portfolio'&&Boolean(next.workStepId&&next.experienceId);
  const open = openLink(next.url, 'Открыть материал');
  // Одна главная кнопка: если есть материал, «Готово» становится тихой.
  const done = el('button', open ? 'button button-quiet' : 'button', 'Готово');
  done.disabled=practice||needsResult;
  const outcome=renderTaskOutcome(week.key,next,props,finish?()=>handlers.onRedraw?.():()=>{done.disabled=false;prerequisite.hidden=true;},finish);
  if(!practice&&(needsResult||finish))outcome.open=true;
  card.append(outcome);
  const row = el('div', 'today-actions');
  if (open) row.append(open);
  done.type = 'button';
  done.addEventListener('click', () => handlers.onWeeklyToggle(week.key, next.taskId));
  if(!finish)row.append(done);
  if(finish)prerequisite.hidden=!practice;
  card.append(row,prerequisite);
  return card;
}

export function weekList(model, props) {
  const { handlers } = props;
  const { week, tasks } = model;
  const box = el('section', 'route-week');
  box.dataset.currentWeek = week.key;
  // Счёт «N из M» уже в заголовке раскрывашки «Вся неделя».
  const list = el('ul', 'route-week-list');
  for (const task of tasks) {
    const row = el('li', 'route-week-item');
    row.dataset.weekTask = task.taskId;
    const layout = el('div', task.done ? 'route-step is-done' : 'route-step');
    const check = el('input', 'route-check');
    check.type = 'checkbox';
    check.checked = task.done;
    check.id = `today-${task.taskId}`;
    check.addEventListener('change', () => handlers.onWeeklyToggle(week.key, task.taskId));
    const body = el('div', 'route-step-body');
    const display=taskLabel(task,props.routeState);
    const step=task.routeId?props.route?.steps.find(item=>item.id===task.routeId):null;
    const label = el('label', 'route-step-title', `${step?displayTitle(step):display.title} · ${task.minutes>0?`${task.minutes} мин`:'время не указано'}`);
    label.htmlFor = check.id;
    body.append(label, dayPicker(week, task, handlers));
    const how=step?howBlock(step):null;
    if(how)body.append(how);
    if(display.context)body.append(el('p','route-detail',`Работа: ${display.context}`));
    if(task.expected)body.append(el('p','route-detail',`Результат шага: ${task.expected}`));
    if(task.taskId!==model.next?.taskId)body.append(renderTaskOutcome(week.key, task, props));
    layout.append(check, body);
    row.append(layout);
    list.append(row);
  }
  box.append(list, el('p', 'route-detail', 'Минуты — время, отведённое в твоём плане недели.'));
  if(week.minutes<week.budget)box.append(el('p','route-detail',`В плане ${week.minutes} из ${week.budget} доступных минут. Следующий шаг работы появится после завершения текущего, если останется время и место в плане.`));
  if(week.minutes>week.budget)box.append(el('p','route-detail',`У отмеченных дел запланировано ${week.minutes} минут — больше нынешнего бюджета ${week.budget} минут. Новые сессии пока не добавлены.`));
  return box;
}

export function levelBlock(model) {
  if (!model.levels.length) return null;
  const box = el('section', 'route-week');
  box.append(el('h3', 'route-phase-title', 'Твой уровень'));
  for (const level of model.levels) {
    const row = el('p', 'today-level');
    row.dataset.level = level.code;
    if (level.current != null && level.target != null) {
      row.append(el('strong', null, `${level.test}: ${level.current} → ${level.target}`));
    } else if (level.target != null) {
      row.append(el('strong', null, `${level.test}: ${level.recommended ? 'рекомендуют' : 'нужно'} ${level.target}`), ' · текущий балл не указан');
    } else {
      row.append(el('strong', null, `${level.test}`), ' · нужный балл программа не называет');
    }
    if (level.current != null && level.target != null && level.recommended) row.append(` · ${level.target} — рекомендация вуза`);
    if (level.daysLeft != null) row.append(` · на сдачу ${level.daysLeft} ${plural(level.daysLeft, 'день', 'дня', 'дней')}`);
    box.append(row);
  }
  return box;
}

export function datesBlock(model) {
  if (!model.dates.length) return null;
  const box = el('section', 'route-week');
  box.append(el('h3', 'route-phase-title', 'Ближайшие даты'));
  const list = el('ul', 'route-week-list');
  for (const item of model.dates) {
    const row = el('li', 'route-week-item');
    row.append(el('strong', null, formatDate(item.date)), el('span', 'route-detail', ` · ${item.title} · ${item.note}`));
    list.append(row);
  }
  box.append(list);
  return box;
}

export function applicationsBlock(model) {
  if (!model.applications.length) return null;
  const box = el('section', 'route-week');
  box.dataset.applications = '';
  box.append(el('h3', 'route-phase-title', 'Заявки'));
  const list = el('ul', 'route-week-list');
  for (const goal of model.applications) {
    const row = el('li', 'route-week-item');
    row.append(el('strong', null, goal.name),
      el('p', 'route-detail', GOAL_STATUSES.find(([code]) => code === goal.status)[1]),
      el('p', 'route-goal-meta', goal.line));
    list.append(row);
  }
  box.append(list);
  return box;
}
