// Данные и блоки Главной: одно дело сейчас, неделя, английский «сейчас → нужно»
// и ближайшие даты. Собирает их home-view.js. Ничего не считается заново: данные приходят из движка
// маршрута (route.js), недельного плана (weekly.js) и плана экзамена
// (exam-plan.js). Здесь только выбор того, что показать первым.
import { formatDate, formatDue, filingLabel, plural, daysBetween, displayTitle, planStepTitle } from '../lib/format.js';
import { safeHttpUrl } from '../lib/url.js';
import { GOAL_STATUSES, statusOf, isSent, isTask, needsTaskForGoal, goalProgress, progressLine, planTaskLabel } from '../lib/goal-status.js';
import { renderTaskOutcome } from '../portfolio/outcome-view.js';
import { applicationActions } from '../application/application-plan.js';
import { pendingPractice } from '../portfolio/portfolio-learning-state.js';
import { howBlock } from '../route/step-help-view.js';
import { countryName } from '../lib/countries.js';
import { DAYS, weekDates } from '../nero/week-view.js';
import { scopedHskProgress } from '../route/language-readiness.js';
import { explainWeekTask } from './week-why.js';
import { examTargetSource } from '../route/week-priority.js';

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
  const levels = (study?.active ?? []).map(({ plan, track, step }) => ({
    code: plan.code,
    name: track.name,
    test: plan.test,
    current: plan.current,
    target: plan.target,
    recommended: plan.recommended,
    targetSource: examTargetSource(step,plan),
    lastDate: plan.lastDate,
    daysLeft: plan.daysLeft,
    expectedDeadline: plan.expectedDeadline,
    scoped: scopedHskProgress(weekly?.personalPlan?.warnings ?? [], step?.programIds, plan.test, plan.current),
  }));

  const applications = (route?.goals ?? []).map(goal => {
    const entry = statusOf(routeState, goal.id);
    return { id: goal.id, name: shortName(goal.name), status: entry.status,
      line: progressLine(goalProgress(route, goal.id), entry) };
  });

  // Когда в плане недели пусто, «Сегодня» не должен говорить «дел нет»:
  // у цели есть дела со сроками (документы, деньги, вопросы вузу), просто
  // ни одно не попало в неделю. Показываем три ближайших по сроку.
  const openGoals = (route?.goals ?? []).filter(({ id, deadline }) => deadline?.state !== 'closed' && !isSent(statusOf(routeState, id).status));
  const byDue = (route?.steps ?? [])
    .filter(step => !step.done && step.kind !== 'apply' && isTask(step)
      && (!step.programIds || openGoals.some(({ id }) => needsTaskForGoal(step, id))))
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
      closes, clock: goal.deadline?.clock, days: closes ? daysBetween(today, closes) : null, expected: goal.deadline?.confidence !== 'confirmed', left: progress.missing.length,
      sent: isSent(entry.status), status: entry.status, line: progressLine(progress, entry) };
  }).sort((a, b) => Number(a.sent) - Number(b.sent) || (a.closes ?? '9999').localeCompare(b.closes ?? '9999'));

  return {
    upcoming, queue, goals, steps: byDue,
    openSteps: byDue.length,
    offerActions:applicationActions(routeState,today),
    nearest,
    daysToNearest: nearest ? daysBetween(today, nearest.deadline.closes) : null,
    week, tasks, next, doneCount,
    doneMinutes: tasks.filter(task => task.done).reduce((sum, task) => sum + task.minutes, 0),
    levels,
    // Наставник получит только сроки каталога и расчёт последнего дня экзамена.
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
    if (task.plannedBy && day > task.plannedBy) break;
    if (week.availableFrom && day < week.availableFrom) continue;
    if (week.schoolWeek && !week.availableDays?.includes(day)) continue;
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

export function weekTaskTitle(task, props) {
  if (task.archived) return task.title;
  const step = task.routeId ? props.route?.steps.find((item) => item.id === task.routeId) : null;
  // Этап курса не заменяет общее требование; проверка подачи не означает отправку.
  if (task.checkpointKind) return planStepTitle({ kind: task.checkpointKind === 'exam' ? 'test' : null, title: task.title });
  if (!step) return taskLabel(task, props.routeState).title;
  return planTaskLabel(step);
}

export function privateDueText(dueOn, today, done = false, kind) {
  if (!dueOn) return null;
  const interview = kind === 'after-interview';
  return `${interview ? 'Дата из приглашения' : 'Срок из ответа'}: ${formatDate(dueOn)}${!done && dueOn < today ? interview ? ' · прошла' : ' · прошёл' : ''}`;
}

export function checkpointDateText(goal, task, today) {
  const point = goal.checkpoint;
  if (!point?.date) return null;
  if (point.privateDue) return privateDueText(point.date, today, task?.done, point.kind);
  const official = !point.estimated && goal.deadline?.confidence === 'confirmed' && point.date === goal.deadline?.closes;
  const label = official ? filingLabel(goal.id) : task?.day === point.date ? 'Выбранный день' : 'Ориентир';
  return `${label}: ${formatDue(point.date, official ? goal.deadline.clock : null)}`;
}

export function appendWeekWhy(node, task, props, week, explanation, label = 'Почему') {
  const why = explanation ?? explainWeekTask(task, props, week);
  if (!why) return;
  const line = el('p', 'route-detail', `${label}: ${why.text}${why.queueText ? ` ${why.queueText}` : ''}`);
  line.dataset.weekWhy = why.code;
  line.dataset.queueRule = why.rule;
  for (const basis of [why.source, why.ruleLink]) {
    if (!basis) continue;
    const source = el('a', null, basis.label);
    source.href = basis.href;
    if (basis.applicationId && props.handlers?.onOpenApplication) source.addEventListener('click', event => {
      event.preventDefault(); props.handlers.onOpenApplication(basis.applicationId);
    });
    line.append(' ', source);
  }
  node.append(line);
}

function appendPrivateDue(node, task, today) {
  const text = privateDueText(task.dueOn, today, task.done, task.checkpointKind);
  if (text) node.append(el('p', !task.done && task.dueOn < today ? 'route-warn' : 'route-detail', text));
}

// Карточка следующего дела недели; home-view рисует её первой.
export function nowCard(model, props) {
  const {handlers,routeState}=props;
  const { next, week } = model;
  const card = el('section', 'today-now');
  if (!next) {
    if (week?.schoolWeek) {
      card.append(el('p', 'route-detail', 'На неделе школьных экзаменов нет новых дел.'),
        el('p', null, 'Если срок подачи близко, проверь условия в карточке программы. Измени время и занятые дни ниже, если нужно.'));
      return card;
    }
    if(props.todayFocus){
      card.append(el('p',null,'Для этой работы пока нет дел в плане недели. Результаты сохранены; открой работу, чтобы посмотреть её шаги.'));
      const open=el('button','button','Открыть мою работу');open.type='button';open.addEventListener('click',()=>handlers.onOpenPortfolio(props.todayFocus));card.append(open);return card;
    }
    const selected = props.route?.goals ?? [];
    const pending = selected.filter(({ id }) => !isSent(statusOf(routeState, id).status));
    const closed = pending.length && pending.every(({ deadline }) => deadline?.confidence === 'confirmed'
      && (deadline.state === 'closed' || Boolean(deadline.closes && deadline.closes < props.today)));
    card.append(el('p', 'route-detail', closed ? 'Приём на выбранные наборы закрыт.'
      : week?.tasks.length ? 'Ты закончил дела этой недели.' : 'На эту неделю пока нет дел.'));
    if (closed) card.append(el('p', null, 'В Nerio новых подтверждённых сроков для этих целей нет. Проверь следующий набор на сайтах программ.'));
    else if (!selected.length) card.append(el('p', null, 'Добавь программу в «Мой план», чтобы получить список дел.'));
    return card;
  }
  const label=taskLabel(next,routeState);
  const step=next.routeId?props.route?.steps.find(item=>item.id===next.routeId):null;
  card.append(el('p', 'today-tag', step?.kind === 'document' ? 'Следующее дело · документ' : 'Следующее дело'));
  card.append(el('h3', 'today-now-title', weekTaskTitle(next, props)));
  appendWeekWhy(card, next, props, week);
  if (next.minutes > 0) card.append(el('p', 'route-detail', `${next.minutes} мин из плана недели`));
  appendPrivateDue(card, next, props.today);
  if (next.checkpointKind === 'apply' && next.officialDue && next.actionDue) {
    const goal = model.goals.find(({ id }) => id === next.applicationGoalId);
    card.append(el('p', 'route-detail', `${filingLabel(next.applicationGoalId)}: ${formatDue(next.actionDue, goal?.closes === next.actionDue ? goal.clock : null)}`));
  }
  if (next.examBeforeApplyFor?.length) {
    card.append(el('p', 'route-detail', 'Сначала проверь, какое подтверждение примет вуз. Если оно уже есть, новый экзамен не нужен.'));
    if (next.priorityDate && next.priorityKind !== 'application-target') {
      const note = next.priorityKind === 'booking' ? 'Дата экзамена, которую ты указал' : 'Примерная дата экзамена';
      card.append(el('p', 'route-detail', `${note}: ${formatDate(next.priorityDate)}`));
    }
  }
  const ids=next.programIds;
  const names=ids?.length?props.route?.goals.filter(goal=>ids.includes(goal.id)).map(goal=>shortName(goal.name)):(step?.members??[]).map(member=>shortName(member.name));
  if(names?.length)card.append(el('p','route-detail',`Для: ${[...new Set(names)].join(', ')}`));
  if(step?.kind==='apply'){
    // «Подать заявку» не должно читаться так, будто документы уже не нужны.
    const left=props.route.steps.filter(item=>!item.done&&item.phase==='docs'&&step.programIds?.some(id=>needsTaskForGoal(item,id))).length;
    if(left)card.append(el('p','route-detail',`Сначала собери документы: не отмечено ${left}. Они в «Плане».`));
  }
  const how=step?howBlock(step):null;
  if(how)card.append(how);
  if(next.hint)card.append(el('p','route-detail',next.hint));
  const coaching = props.copyHints?.get(next.taskId);
  if(coaching && coaching!==next.hint)card.append(el('p','route-detail',coaching));
  if(label.context)card.append(el('p','route-detail',`Работа: ${label.context}`));
  if(next.expected)card.append(el('p','route-detail',`Результат шага: ${next.expected}`));
  const entry=routeState.portfolio?.experiences.find(item=>item.id===next.experienceId);
  const practice=Boolean(pendingPractice(entry?.workPlan));
  const needsResult=next.kind==='portfolio'&&!routeState.portfolio?.outcomes.some(item=>item.week===week.key&&item.taskId===next.taskId);
  const prerequisite=el('p','route-detail',practice?'Сначала закончи или отложи учебную пробу.': 'Сначала сохрани результат, затем заверши шаг.');
  prerequisite.hidden=!practice&&!needsResult;
  // Шаг работы закрывается одной кнопкой в форме результата, как в самой работе.
  const finish=next.kind==='portfolio'&&Boolean(next.workStepId&&next.experienceId);
  const open = openLink(next.url, next.afterAction === 'visa' ? 'Официальный источник о визе' : 'Открыть материал');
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
    check.disabled = task.archived === true;
    check.id = `today-${task.taskId}`;
    check.addEventListener('change', () => handlers.onWeeklyToggle(week.key, task.taskId));
    const body = el('div', 'route-step-body');
    const display=taskLabel(task,props.routeState);
    const step=!task.archived&&task.routeId?props.route?.steps.find(item=>item.id===task.routeId):null;
    const label = el('label', 'route-step-title', `${weekTaskTitle(task,props)} · ${task.minutes>0?`${task.minutes} мин`:'время не указано'}`);
    label.htmlFor = check.id;
    body.append(label, task.archived ? el('p', 'route-detail', 'Сделано для прежнего набора целей.') : dayPicker(week, task, handlers));
    appendWeekWhy(body, task, props, week);
    if (task.programIds?.length > 1) {
      const names = props.route?.goals.filter(goal => task.programIds.includes(goal.id)).map(goal => shortName(goal.name));
      if (names?.length > 1) body.append(el('p', 'route-detail', `Для: ${[...new Set(names)].join(', ')}`));
    }
    appendPrivateDue(body, task, props.today);
    const how=step?howBlock(step):null;
    if(how)body.append(how);
    if(task.hint)body.append(el('p','route-detail',task.hint));
    if (task.afterAction === 'visa') {
      const source = openLink(task.url, 'Официальный источник о визе');
      if (source) body.append(source);
    }
    if(display.context)body.append(el('p','route-detail',`Работа: ${display.context}`));
    if(task.expected)body.append(el('p','route-detail',`Результат шага: ${task.expected}`));
    if(!task.archived&&task.taskId!==model.next?.taskId)body.append(renderTaskOutcome(week.key, task, props));
    layout.append(check, body);
    row.append(layout);
    list.append(row);
  }
  box.append(list, el('p', 'route-detail', 'Минуты — время, отведённое в твоём плане недели.'));
  if(week.minutes<week.budget)box.append(el('p','route-detail',`На дела по плану: ${week.minutes} из ${week.budget} минут.`));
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
    if (level.scoped) {
      row.append(el('strong', null, level.scoped));
    } else if (level.current != null && level.target != null) {
      row.append(el('strong', null, `${level.test}: ${level.current} → ${level.target}`));
    } else if (level.target != null) {
      row.append(el('strong', null, `${level.test}: ${level.recommended ? 'рекомендуют' : 'нужно'} ${level.target}`), ' · текущий балл не указан');
    } else {
      row.append(el('strong', null, `${level.test}`), ' · нужный балл программа не называет');
    }
    if (level.targetSource && !level.scoped) row.append(` · ${level.recommended ? 'совет' : 'условие'}: ${level.targetSource}`);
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
