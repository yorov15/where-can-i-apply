// Данные и блоки Главной: одно дело сейчас, неделя, английский «сейчас → нужно»
// и ближайшие даты. Собирает их home-view.js. Ничего не считается заново: данные приходят из движка
// маршрута (route.js), недельного плана (weekly.js) и плана экзамена
// (exam-plan.js). Здесь только выбор того, что показать первым.
import { formatDate, formatDue, filingLabel, daysBetween, displayTitle, planStepTitle } from '../lib/format.js';
import { safeHttpUrl } from '../lib/url.js';
import { statusOf, isSent, isTask, needsTaskForGoal, goalProgress, progressLine, planTaskLabel } from '../lib/goal-status.js';
import { renderTaskOutcome } from '../portfolio/outcome-view.js';
import { applicationActions } from '../application/application-plan.js';
import { pendingPractice } from '../portfolio/portfolio-learning-state.js';
import { stepHelp } from '../route/step-help-view.js';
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
    const closes = !goal.prepOnly && goal.deadline?.closes && goal.deadline.state !== 'closed' ? goal.deadline.closes : null;
    return { id: goal.id, year: goal.prepOnly?.year ?? null, name: shortName(goal.name), country: goal.country ? countryName(goal.country) : null,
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

// Экран перерисовывается после каждого действия: что человек раскрыл,
// остаётся раскрытым.
const opened = new Set();
export function remember(node, key) {
  node.open = opened.has(key);
  const save = (open) => { if (open) opened.add(key); else opened.delete(key); };
  // Событие toggle приходит с задержкой: перерисовка может успеть раньше и закрыть блок.
  node.addEventListener('click', (event) => { if (event.target.closest?.('summary')?.parentElement === node) save(!node.open); });
  node.addEventListener('toggle', () => { if (node.isConnected) save(node.open); });
  return node;
}

function dayPicker(week, task, handlers) {
  const label = el('label', 'route-detail', 'День ');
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
  label.append(select);
  return label;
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

// Материал лежит на чужом сайте: кнопка называет, на каком.
export const materialLabel = url => `Открыть ${new URL(url).hostname.replace(/^www\./,'')}`;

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

export function appendWeekWhy(node, task, props, week, explanation, label = 'Почему', said = '') {
  const why = explanation ?? explainWeekTask(task, props, week);
  if (!why) return;
  // Требование программы уже названо строкой выше: второй раз не пишем.
  const repeated = said && said.includes(why.text.replace(/^В списке программы: |[.]$/gu, ''));
  const text = [repeated ? '' : `${label}: ${why.text}`, why.queueText].filter(Boolean).join(' ');
  const line = el('p', 'route-detail', text);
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

// Последнее дело, закрытое кнопкой «Готово»: карточка сразу меняется на
// следующее, и без этой строки кажется, что дело пропало.
let justDone = null;

function doneNote(week, handlers) {
  const task = justDone?.week === week?.key ? week?.tasks.find(item => item.taskId === justDone?.taskId && item.done) : null;
  if (!task) return [];
  const line = el('div', 'today-actions');
  const undo = el('button', 'link-button', 'Отменить');
  undo.type = 'button';
  undo.addEventListener('click', () => { justDone = null; handlers.onWeeklyToggle(week.key, task.taskId); });
  line.append(el('p', 'route-detail', `Отмечено: «${justDone.title}».`), undo);
  return [line];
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
      : week?.tasks.length ? 'Ты закончил дела этой недели.' : 'На эту неделю пока нет дел.'), ...doneNote(week, handlers));
    if (closed) card.append(el('p', null, 'В Nerio новых подтверждённых сроков для этих целей нет. Проверь следующий набор на сайтах программ.'));
    else if (!selected.length) card.append(el('p', null, 'Добавь программу в план, чтобы получить список дел.'));
    return card;
  }
  const label=taskLabel(next,routeState);
  const step=next.routeId?props.route?.steps.find(item=>item.id===next.routeId):null;
  const ids=next.programIds;
  const names=[...new Set(ids?.length?props.route?.goals.filter(goal=>ids.includes(goal.id)).map(goal=>shortName(goal.name)):(step?.members??[]).map(member=>shortName(member.name)))];
  card.dataset.weekNow=next.taskId;
  // Видно сразу: что сделать, сколько это займёт, для кого и две кнопки.
  // Почему, как и откуда — в «Подробнее».
  const title = el('h3', 'today-now-title', weekTaskTitle(next, props));
  title.tabIndex = -1; // сюда приходит фокус после «Готово»
  // Над новым делом, а не под ним: внизу на телефоне отмену не видно.
  card.append(el('p', 'today-tag', 'Следующее дело'), ...doneNote(week, handlers), title);
  const facts=[next.minutes>0?`${next.minutes} мин`:'',names.length>2?`для ${names.length} программ`:names.length?`для ${names.join(' и ')}`:'',label.context?`работа «${label.context}»`:''].filter(Boolean).join(' · ');
  if(facts)card.append(el('p','route-detail',facts));
  // Как сделать: первая строка инструкции видна сразу, остальное в «Подробнее».
  const how=step?stepHelp(step)[0]:null;
  const lead=how&&!how.querySelector('a')&&how.textContent.length<=180?how.textContent:'';
  if(lead)card.append(how);
  appendPrivateDue(card, next, props.today);
  if (next.checkpointKind === 'apply' && next.officialDue && next.actionDue) {
    const goal = model.goals.find(({ id }) => id === next.applicationGoalId);
    card.append(el('p', 'route-detail', `${filingLabel(next.applicationGoalId)}: ${formatDue(next.actionDue, goal?.closes === next.actionDue ? goal.clock : null)}`));
  }
  if (next.examBeforeApplyFor?.length && next.priorityDate && next.priorityKind !== 'application-target') {
    const note = next.priorityKind === 'booking' ? 'Дата экзамена, которую ты указал' : 'Примерная дата экзамена';
    card.append(el('p', 'route-detail', `${note}: ${formatDate(next.priorityDate)}`));
  }
  if(step?.kind==='apply'){
    // «Подать заявку» не должно читаться так, будто документы уже не нужны.
    const left=props.route.steps.filter(item=>!item.done&&item.phase==='docs'&&step.programIds?.some(id=>needsTaskForGoal(item,id))).length;
    if(left)card.append(el('p','route-detail',`Сначала собери документы: не отмечено ${left}. Они в «Плане».`));
  }
  const entry=routeState.portfolio?.experiences.find(item=>item.id===next.experienceId);
  const practice=Boolean(pendingPractice(entry?.workPlan));
  const needsResult=next.kind==='portfolio'&&!routeState.portfolio?.outcomes.some(item=>item.week===week.key&&item.taskId===next.taskId);
  const prerequisite=el('p','route-detail',practice?'Сначала закончи или отложи учебную пробу.': 'Сначала сохрани результат, затем заверши шаг.');
  prerequisite.hidden=!practice&&!needsResult;
  // Шаг работы закрывается одной кнопкой в форме результата, как в самой работе.
  const finish=next.kind==='portfolio'&&Boolean(next.workStepId&&next.experienceId);
  // Бумагу и рекомендацию делают не на сайте: там только правила.
  const paper = step?.kind === 'document' || ['recommendation', 'documents'].includes(next.checkpointKind ?? next.kind);
  const open = openLink(next.url, next.afterAction === 'visa' ? 'Официальный источник о визе' : paper ? 'Открыть официальную страницу' : safeHttpUrl(next.url) ? materialLabel(safeHttpUrl(next.url)) : '');
  // Одна главная кнопка: если есть материал, «Готово» становится тихой.
  if (open && paper) open.className = 'button button-quiet';
  const done = el('button', open && !paper ? 'button button-quiet' : 'button', 'Готово');
  done.disabled=practice||needsResult;
  const outcome=renderTaskOutcome(week.key,next,props,finish?()=>handlers.onRedraw?.():()=>{done.disabled=false;prerequisite.hidden=true;},finish);
  const row = el('div', 'today-actions');
  if (open && !paper) row.append(open);
  done.type = 'button';
  done.addEventListener('click', () => {
    justDone = { week: week.key, taskId: next.taskId, title: title.textContent };
    handlers.onWeeklyToggle(week.key, next.taskId);
  });
  if(!finish)row.append(done);
  if (open && paper) row.append(open);
  if(finish)prerequisite.hidden=!practice;
  // Без записи результата шаг работы не закрыть: форма остаётся на виду.
  const formFirst=practice||needsResult||finish;
  if(formFirst){if(!practice)outcome.open=true;card.append(outcome);}
  if(row.children.length)card.append(row);
  card.append(prerequisite);
  const more=remember(el('details','route-more'),`now:${next.taskId}`);
  more.append(el('summary',null,'Подробнее'));
  if (names.length>2) more.append(el('p','route-detail',`Для: ${names.join(', ')}`));
  if (next.examBeforeApplyFor?.length) more.append(el('p', 'route-detail', 'Сначала проверь, какое подтверждение примет вуз. Если оно уже есть, новый экзамен не нужен.'));
  taskDetails(more,next,step,props,week,lead);
  if(!formFirst)more.append(outcome);
  card.append(more);
  return card;
}

// Общие подробности дела: одинаковы в карточке и в строке списка.
function taskDetails(node,task,step,props,week,lead='') {
  const help=step?stepHelp(step):[];
  node.append(...help.filter(item=>item.textContent!==lead));
  // Подсказка недели часто повторяет текст шага: оставляем только новые фразы.
  const said=help.map(item=>item.textContent).join(' ');
  const asksTerm=said.includes('Срок изготовления: уточни');
  const hint=String(task.hint??'').split(/(?<=[.!?])\s+/u).filter(line=>line&&!said.includes(line.replace(/^Требование: /u,''))
    &&!(asksTerm&&/^(Срок выдачи не подтверждён|Уточни его до оплаты)/u.test(line))).join(' ');
  if(hint)node.append(el('p','route-detail',hint));
  const coaching=props.copyHints?.get(task.taskId);
  if(coaching&&coaching!==task.hint)node.append(el('p','route-detail',coaching));
  if(task.expected)node.append(el('p','route-detail',`Результат шага: ${task.expected}`));
  appendWeekWhy(node,task,props,week,undefined,undefined,said);
}

const LIST_SHOWN = 5;

function weekRow(task, model, props) {
  const { handlers } = props;
  const { week } = model;
  const row = el('li', task.done ? 'week-row is-done' : 'week-row');
  row.dataset.weekTask = task.taskId;
  const title = weekTaskTitle(task, props);
  const hit = el('label', 'week-check');
  const check = el('input', 'route-check');
  check.type = 'checkbox';
  check.checked = task.done;
  check.disabled = task.archived === true;
  check.id = `today-${task.taskId}`;
  check.setAttribute('aria-label', `Готово: ${title}`);
  check.addEventListener('change', () => handlers.onWeeklyToggle(week.key, task.taskId));
  hit.append(check);
  const body = remember(el('details'), `task:${task.taskId}`);
  const day = task.day ? `${DAYS[(new Date(`${task.day}T00:00:00Z`).getUTCDay() + 6) % 7]}, ${formatDate(task.day)}` : '';
  const due = privateDueText(task.dueOn, props.today, task.done, task.checkpointKind);
  const summary = el('summary', null, title);
  summary.append(el('small', null, [task.minutes > 0 ? `${task.minutes} мин` : 'время не указано', day, due].filter(Boolean).join(' · ')));
  body.append(summary);
  // Подробности строим при первом открытии: в неделе бывает сорок дел.
  const fill = () => {
    if (!body.open || body.children.length > 1) return;
    const step = !task.archived && task.routeId ? props.route?.steps.find(item => item.id === task.routeId) : null;
    if (task.archived) body.append(el('p', 'route-detail', 'Сделано для прежнего набора целей.'));
    const names = props.route?.goals.filter(goal => task.programIds?.includes(goal.id)).map(goal => shortName(goal.name));
    if (names?.length) body.append(el('p', 'route-detail', `Для: ${[...new Set(names)].join(', ')}`));
    const { context } = taskLabel(task, props.routeState);
    if (context) body.append(el('p', 'route-detail', `Работа: ${context}`));
    taskDetails(body, task, step, props, week);
    if (task.afterAction === 'visa') {
      const source = openLink(task.url, 'Официальный источник о визе');
      if (source) body.append(source);
    }
    if (!task.archived) body.append(dayPicker(week, task, handlers), renderTaskOutcome(week.key, task, props));
  };
  body.fill = fill;
  fill();
  body.addEventListener('toggle', fill);
  row.append(hit, body);
  return row;
}

// Остальные дела недели: строка — галочка, название и минуты. Первое дело
// уже стоит карточкой выше, сделанные убраны под раскрытие.
export function weekList(model, props) {
  const { week, tasks } = model;
  const box = el('section', 'home-block');
  box.dataset.currentWeek = week.key;
  const head = el('div', 'home-block-head');
  head.append(el('h3', null, 'Остальные дела недели'), el('span', 'route-detail', `всего за неделю: сделано ${model.doneCount} из ${tasks.length}`));
  box.append(head);
  const left = tasks.filter(task => !task.done && task.taskId !== model.next?.taskId);
  const list = el('ul', 'week-rows');
  const all = opened.has('week-all') || left.length <= LIST_SHOWN + 1;
  for (const task of all ? left : left.slice(0, LIST_SHOWN)) list.append(weekRow(task, model, props));
  if (left.length) box.append(list);
  if (!all) {
    const more = el('button', 'link-button', `Показать ещё ${left.length - LIST_SHOWN}`);
    more.type = 'button';
    more.dataset.weekMore = '';
    more.addEventListener('click', () => {
      opened.add('week-all');
      for (const task of left.slice(LIST_SHOWN)) list.append(weekRow(task, model, props));
      more.remove();
      list.children[LIST_SHOWN]?.querySelector('summary')?.focus({ preventScroll: true });
    });
    box.append(more);
  }
  const done = tasks.filter(task => task.done);
  if (done.length) {
    const archive = remember(el('details', 'route-more'), 'week-done');
    const rows = el('ul', 'week-rows');
    rows.append(...done.map(task => weekRow(task, model, props)));
    archive.append(el('summary', null, `Сделано: ${done.length}`), rows);
    box.append(archive);
  }
  return left.length || done.length ? box : null;
}
