// Экран «Главная»: пустой адрес, #today и логотип. Отвечает на два вопроса:
// где я и что дальше. Что показать, решает home.js; здесь только разметка.
import { countryName } from '../lib/countries.js';
import { formatDate, formatDue, dateTile, daysBetween, plural } from '../lib/format.js';
import { shiftSchoolDay } from '../route/school-week.js';
import { WEEK_HOURS } from '../route/route-state-core.js';
import { isSent, statusOf, planTaskLabel } from '../lib/goal-status.js';
import { safeHttpUrl } from '../lib/url.js';
import { renderOfferActions } from '../application/offer-actions-view.js';
import { neroLink } from '../nero/week-view.js';
import { planCopyHints } from '../nero/personal-copy.js';
import { howBlock } from '../route/step-help-view.js';
import { NOTE_IN, NOTE_OUT, loginLine, savedWhen } from '../account/login-entry.js';
import { todayModel, nowCard, weekList, levelBlock, datesBlock, applicationsBlock, weekTaskTitle, checkpointDateText, privateDueText, appendWeekWhy } from './today-view.js';
import { renderWeekRecovery, renderWeekReview, renderGoalChange } from './weekly-view.js';
import { renderApplicationMoney } from './application-money-view.js';
import { renderReadiness, renderFutureReadiness } from './filing-readiness-view.js';
import { profileConflict } from '../profile/profile.js';
import { homeStage, homePlan, homeChoose, missingPlanAnswers, stepFor, daysText } from './home.js';
import { decisionSource, explainCheckpointTask } from './week-why.js';

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};
const link = (text, href, className = 'link-button') => {
  const node = el('a', className, text);
  node.href = href;
  return node;
};
const button = (text, run, className = 'button') => {
  const node = el('button', className, text);
  node.type = 'button';
  node.addEventListener('click', run);
  return node;
};

function head(title, ...lines) {
  const box = el('header', 'home-head');
  box.append(el('h2', null, title));
  for (const line of lines) if (line) box.append(el('p', null, line));
  return box;
}

// Где лежат ответы и план. «Войти» — только гостю и только если вход включён.
function savedLine(account, { choosing = false } = {}) {
  const inside = loginLine(account) === NOTE_IN;
  const when = inside && !choosing ? savedWhen(account) : null;
  const box = el('p', 'home-saved', when ? `Сохранено в аккаунте: ${when}. ` : choosing || inside ? `${inside ? NOTE_IN : NOTE_OUT} ` : 'Только на этом устройстве. ');
  if (account?.enabled && !account.user) {
    const login = link('Войти', '#login', 'home-login');
    login.dataset.loginOpen = '';
    box.append(login);
  }
  return box;
}

// Строка с плиткой даты — как в списках стран и сроков.
function dateRow({ date, title, note, href, run }) {
  const item = el('li');
  const row = run ? button('', run, 'agenda-item') : link('', href, 'agenda-item');
  const tile = date ? dateTile(date) : { day: '—', month: '' };
  const mark = el('span', 'agenda-date');
  mark.setAttribute('aria-hidden', 'true');
  mark.append(el('span', 'agenda-day', tile.day), el('span', 'agenda-month', tile.month));
  const meta = el('span', 'agenda-meta');
  meta.append(el('span', 'agenda-when', note));
  row.append(mark, el('span', 'agenda-name', title), meta);
  item.append(row);
  return item;
}

function rows(title, items, all = null) {
  const box = el('section', 'home-block');
  const line = el('div', 'home-block-head');
  line.append(el('h3', null, title));
  if (all) line.append(all);
  const list = el('ul', 'agenda-list');
  list.append(...items);
  box.append(line, list);
  return box;
}

let recommendationView;
let recommendationRequest;
function recommendationPart(props) {
  // У большинства ещё нет сохранённых рекомендателей. Формы, тексты
  // писем и памятки не нужны, чтобы открыть список дел.
  if (!props.routeState.recommenders?.people?.length) return null;
  if (recommendationView) return recommendationView.renderRecommenderToday(props);
  recommendationRequest ??= import('../application/recommenders-view.js').then(module => {
    recommendationView = module;
    if (!document.getElementById('today').hidden) (props.handlers.onBackgroundRedraw ?? props.handlers.onRedraw)?.();
  }, () => { recommendationRequest = null; });
  return null;
}

function skeleton() {
  const box = el('div', 'skeleton-lines');
  box.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 3; i += 1) box.append(el('span', 'skeleton'));
  return box;
}

function renderWait(root, title, text) {
  // Вид, нарисованный home-early.js, уже на экране: не подменяем его заготовкой.
  if (root.querySelector('[data-home-early]')) return;
  const box = head(title, '');
  const status = el('p', 'sr-only', text);
  status.setAttribute('role', 'status');
  box.append(status);
  root.replaceChildren(box, skeleton());
}

function renderStart(root, props) {
  const box = el('section', 'home-start');
  box.dataset.planEdge = 'empty';
  const missing = props.profile ? missingPlanAnswers(props.profile) : [];
  box.append(el('p', null, missing.length
    ? `Для подбора заполни: ${missing.join(', ')}. Пока можно открыть общий каталог.`
    : 'Начни с гражданства, страны школы и числа лет обучения. По ответам подберём программы для проверки.'),
    button('Заполни короткую анкету', props.handlers.onStartProfile),
    el('p', 'home-note', '5 шагов, 2–3 минуты. Баллов не знаешь — пропусти.'),
    link('Сначала посмотреть программы', '#programs'));
  root.replaceChildren(head('С чего начать'), box, savedLine(props.account, { choosing: true }));
}

function renderProfileHold(root, props, conflict) {
  globalThis.__nerioWeekPreview?.clear();
  const box = el('section', 'home-start');
  box.dataset.planEdge = conflict ? 'conflict' : 'empty';
  box.append(el('p', null, conflict ?? `Для плана заполни: ${missingPlanAnswers(props.profile).join(', ')}. Баллы можно добавить позже.`));
  if (props.hasGoals) box.append(el('p', 'home-note', 'Выбранные программы и отметки сохранены.'));
  box.append(link('Открыть анкету', '#profile', 'button'), link('Посмотреть программы', '#programs'));
  if (props.hasGoals) box.append(link('Ранее отправленные заявки', '#route/applications'));
  root.replaceChildren(head(conflict ? 'Ответы в анкете противоречат друг другу' : 'Для плана не хватает ответов'), box, savedLine(props.account));
}

function noFitHelp(view) {
  const box = el('section', 'home-block');
  box.dataset.planEdge = 'no-fit';
  box.append(el('h3', null, 'Что изменить, чтобы появились варианты'));
  if (view.changes.length) {
    const list = el('ul', 'route-gaps');
    for (const change of view.changes) {
      const row = el('li');
      row.append(link(change.name, `#program/${encodeURIComponent(change.id)}`), el('p', null, change.reason), el('p', 'route-detail', change.action));
      list.append(row);
    }
    box.append(list, el('p', 'home-note', 'Это шаги для проверки условий, а не гарантия зачисления. Перед оплатой экзамена сверь требования у программы.'));
  } else {
    box.append(el('p', null, view.checked
      ? 'Не нашли программу, для которой можно назвать одно проверенное изменение. Сними фильтры по стране или направлению и сравни условия других программ. Меняй ответы в анкете только если они неверны или появился новый результат.'
      : 'В каталоге не осталось программ с непрошедшим сроком или без указанного срока. Проверь следующий набор на официальных страницах, не меняя ответы анкеты ради результата.'));
  }
  box.append(link('Открыть весь каталог', '#programs'));
  return box;
}

function geographyIntro(view, today) {
  const { preferences } = view;
  const names = preferences.countries.map(({ country }) => countryName(country));
  const countries = preferences.countries.filter(({ yes }) => yes);
  const box = el('section', 'home-start');
  box.dataset.chooseGeography = preferences.yes ? 'matches' : 'no-exact-match';
  box.append(el('p', 'home-note', `Твой выбор: ${names.join(', ')}.`));
  const title = preferences.yes
    ? `В выбранных странах есть ${preferences.yes} ${plural(preferences.yes, 'совпадение', 'совпадения', 'совпадений')} по условиям`
    : 'В выбранных странах пока нет точных совпадений';
  if (!preferences.yes) {
    const near = preferences.countries.reduce((sum, row) => sum + row.likely + row.check, 0);
    box.append(el('p', null, near ? 'В выбранных странах есть варианты, где нужно уточнить условия или подтвердить результат.'
      : 'Добавь страну, которую готов рассмотреть. Сроки и правила можно сравнить до выбора цели.'));
    box.append(link('Измени страны поиска', '#profile/countries', 'button'));
    if (near) for (const { country, likely, check } of preferences.countries) {
      if (likely || check) box.append(link(`Проверить условия: ${countryName(country)}`, `#country/${country}`));
    }
  } else {
    box.append(el('p', null, 'Сравни сроки и расходы, затем добавь одну программу в план. Совпадение условий не означает, что приём открыт или тебя зачислят.'));
    if (countries.length === 1) box.append(link('Сравни программы в выбранных странах', `#country/${countries[0].country}`, 'button'));
    else {
      const picker = el('details', 'fold');
      picker.append(el('summary', null, 'Сравни программы в выбранных странах'));
      const options = el('ul', 'route-gaps');
      for (const { country, yes } of countries) {
        const row = el('li');
        row.append(link(`${countryName(country)} · ${yes} по условиям`, `#country/${country}`));
        options.append(row);
      }
      picker.append(options);
      box.append(picker);
    }
    box.append(link('Измени страны поиска', '#profile/countries'));
  }
  const formatRows = (matches) => matches.map(row => dateRow({
    date: row.closes, title: row.name, href: `#program/${encodeURIComponent(row.id)}`,
    note: `${countryName(row.country)} · ${!row.closes ? 'срок не назван'
      : row.expected ? 'срок примерный' : `${daysText(daysBetween(today, row.closes))} до срока${row.clock ? ` · до ${row.clock} по твоему времени` : ''}`}`,
  }));
  const parts = [head(title), box];
  if (preferences.yes) parts.push(rows('Совпадения в выбранных странах', formatRows(view.rows)));
  else if (preferences.elsewhere.yes) {
    const outside = rows('Совпадения по условиям в других странах', formatRows(preferences.elsewhere.rows), link('Весь каталог', '#programs'));
    outside.dataset.chooseElsewhere = '';
    outside.append(el('p', 'home-note', 'Это не выбранные тобой страны. Открой карточку, чтобы сверить срок и стоимость; совпадение условий не гарантирует приём.'));
    parts.push(outside);
  }
  return parts;
}

function renderChoose(root, props) {
  const { profile, programs, today, handlers } = props;
  const view = homeChoose(profile, programs, today);
  if (view.preferences) {
    const parts = geographyIntro(view, today);
    if (!view.preferences.yes && view.preferences.changes.length) parts.push(noFitHelp({ changes: view.preferences.changes }));
    const changed = renderGoalChange(props.goalChange, props);
    if (changed) parts.push(changed);
    root.replaceChildren(...parts, savedLine(props.account, { choosing: true }));
    return;
  }
  const box = el('section', 'home-start');
  const title = view.yes
    ? `По условиям подходишь к ${view.yes} ${plural(view.yes, 'программе', 'программам', 'программам')}`
    : 'Пока нет программ, где всё сходится';
  if (!view.yes && view.check) box.append(el('p', null, 'В каталоге видно, где осталось доделать одно-два дела.'));
  if (view.yes) box.append(el('p', null, 'Это число по всему каталогу, не только по выбранным странам. Выбери одну-две программы, чтобы получить план.'));
  if (view.likely) box.append(el('p', 'home-note', `Ещё ${view.likely} ${plural(view.likely, 'программа', 'программы', 'программ')}: похоже, подходишь, но точных чисел ${plural(view.likely, 'она не называет', 'они не называют', 'они не называют')}.`));
  box.append(button(view.yes ? 'Выбрать программу' : 'Посмотреть программы', handlers.onChooseGoals));
  const parts = [head(title), box];
  if (!view.yes) parts.push(noFitHelp(view));
  const goalChange = renderGoalChange(props.goalChange, props);
  if (goalChange) parts.push(goalChange);
  if (view.rows.length) parts.push(rows('Ближайшие сроки', view.rows.map((row) => dateRow({
    date: row.closes, title: row.name, href: `#program/${encodeURIComponent(row.id)}`,
    note: `${daysText(daysBetween(today, row.closes))} до срока${row.clock ? ` · до ${row.clock} по твоему времени` : ''}`,
  }))));
  const links = el('p', 'home-links');
  links.append(link('Изменить ответы', '#check'), link('Добавить экзамен или балл', '#check'));
  root.replaceChildren(...parts, links, savedLine(props.account, { choosing: true }));
}

// Дело из маршрута, когда в неделе его нет: та же карточка, галочка — в маршрут.
function stepCard(step, handlers) {
  const card = el('section', 'today-now');
  card.append(el('p', 'today-tag', 'Следующее дело'), el('h3', 'today-now-title', planTaskLabel(step)));
  if (stepFor(step)) card.append(el('p', 'route-detail', stepFor(step)));
  const how = howBlock(step);
  if (how) card.append(how);
  const actions = el('div', 'today-actions');
  actions.append(button('Готово', () => handlers.onToggle(step.id)));
  card.append(actions);
  return card;
}

function pastCard(goal, handlers) {
  const card = el('section', 'home-past');
  const actions = el('div', 'today-actions');
  actions.append(button('Отметить: подал', () => handlers.onGoalStatus(goal.id, 'submitted'), 'button button-quiet'),
    button('Убрать из плана', () => handlers.onRemoveGoal(goal.id), 'link-button'));
  const date = formatDue(goal.closes, goal.clock);
  card.append(el('p', null, goal.expected
    ? `Ожидаемая дата программы «${goal.name}» (${date}) прошла. Сверь, объявлен ли официальный срок.`
    : `Срок программы «${goal.name}» прошёл ${date}.`), actions);
  return card;
}

function goalRow(goal, today, handlers, past) {
  if (past) return dateRow({ date: past.closes, title: goal.name, note: past.expected ? 'примерный срок прошёл, проверь новый у программы' : 'срок прошёл', run: () => handlers.onOpenApplication(goal.id) });
  const left = goal.sent ? goal.line : `осталось ${goal.left} ${plural(goal.left, 'дело', 'дела', 'дел')}`;
  const when = goal.sent ? '' : goal.closes ? `${goal.days === 0 ? 'сегодня' : daysText(goal.days)}${goal.expected ? ' (примерный срок)' : ''}${goal.clock ? ` · до ${goal.clock} по твоему времени` : ''} · ` : 'срок не назван · ';
  return dateRow({ date: goal.sent ? null : goal.closes, title: goal.name, note: when + left, run: () => handlers.onOpenApplication(goal.id) });
}

const ROLES = { dream: 'Мечта', realistic: 'Реальный вариант', backup: 'Запас' };

function upcomingWeeks(plan, props, previous) {
  const weeks = plan.weeks.slice(1).filter((week, index) => index === 0 || week.tasks.length);
  if (!weeks.length) weeks.push({ start: shiftSchoolDay(plan.week.start, 7), end: shiftSchoolDay(plan.week.end, 7), tasks: [], minutes: 0 });
  // Подробности могут приехать после открытия списка. Переносим раскрытия
  // и фокус на ту же дату, но не тащим их за собой при смене текущей недели.
  if (previous?.dataset.weekStart !== plan.week.start) previous = null;
  const before = new Map(Array.from(previous?.querySelectorAll('details') ?? [], item => [item.dataset.weekStart, item]));
  const active = document.activeElement;
  const box = el('details', 'fold');
  box.id = 'upcoming-weeks';
  box.dataset.weekStart = plan.week.start;
  box.open = previous?.open ?? false;
  const heading = el('summary', null, 'Следующие недели');
  let restoreFocus = previous?.firstElementChild === active ? heading : null;
  box.append(heading, el('p', 'route-detail', 'План обновляется раз в неделю. Точные сроки проверь на сайте вуза.'));
  const expand = () => {
    if (box.querySelector('details')) return;
    for (const week of weeks) {
      const prior = before.get(week.start);
      const item = el('details', 'route-more');
      item.dataset.weekStart = week.start;
      item.open = prior?.open ?? false;
      const label = el('summary', null, `${formatDate(week.start)} — ${formatDate(week.end)} · ${week.minutes} мин`);
      if (prior?.firstElementChild === active) restoreFocus = label;
      item.append(label);
      const tasks = el('ul', 'route-gaps');
      for (const task of week.tasks) {
        const due = privateDueText(task.dueOn, props.today, task.done, task.checkpointKind);
        tasks.append(el('li', null, `${weekTaskTitle(task, props)} · ${task.minutes} мин${due ? ` · ${due}` : ''}`));
      }
      if (week.tasks.length) {
        // Не вычисляем причины для закрытых недель на пути первого дела.
        const explain = () => {
          if (!item.open) return;
          week.tasks.forEach((task, index) => appendWeekWhy(tasks.children[index], task, props, week));
          item.removeEventListener('toggle', explain);
        };
        if (item.open) explain();
        else item.addEventListener('toggle', explain);
      }
      item.append(week.tasks.length ? tasks : el('p', 'route-detail', 'Пока нет запланированных дел.'));
      box.append(item);
    }
  };
  if (box.open) expand();
  else box.addEventListener('toggle', () => { if (box.open) expand(); });
  return { box, restoreFocus, expand };
}

function appendDecision(node, { id, decision, reason }, props) {
  const why = el('p', 'route-detail', `Почему: ${reason}`);
  if (decision?.rule) why.dataset.planDecision = decision.rule;
  const source = decisionSource(decision, id, props.details?.programs);
  const action = link(source.label, source.href, null);
  if (source.applicationId && props.handlers.onOpenApplication) action.addEventListener('click', event => {
    event.preventDefault(); props.handlers.onOpenApplication(source.applicationId);
  });
  why.append(' ', action);
  node.append(why);
}

function outsideWeek(rows) {
  if (!rows?.length) return null;
  const box = el('section','home-block');
  box.dataset.weekEssentials = '';
  box.append(el('h3', null, 'Обязательное вне недели'),
    el('p', 'route-detail', 'Эти проверки не стоят в делах этой недели. Не добавляем часы или даты. Сначала используй то, что у тебя уже есть.'));
  const list = el('ul','route-gaps');
  for (const row of rows) {
    const item = el('li');
    item.append(el('strong',null,row.title),
      el('p','route-detail',`${row.heading}: ${row.hint}`),link('Официальные условия',row.url,null));
    list.append(item);
  }
  box.append(list);
  return box;
}

function checkpoints(plan, props) {
  if (!plan.goals.length) return null;
  const box = el('section', 'home-block');
  box.dataset.planCheckpoints = '';
  box.append(el('h3', null, 'Следующий шаг по каждой программе'));
  const rows = el('ul', 'route-gaps');
  const byId = new Map(plan.weeks.flatMap(week => week.tasks.map(task => [task.taskId, {task,week}])));
  for (const goal of plan.goals) {
    const row = el('li');
    row.append(link(goal.name.split(' — ')[0], `#program/${encodeURIComponent(goal.id)}`));
    if (ROLES[goal.role]) row.append(el('p', 'route-detail', ROLES[goal.role]));
    const point = goal.checkpoint;
    if (point) {
      const {task,week} = byId.get(point.taskId) ?? {};
      row.append(el('p', null, task ? weekTaskTitle(task, props) : point.title));
      const date = checkpointDateText(goal, task, props.today);
      if (date) row.append(el('p', point.privateDue && point.date < props.today ? 'route-warn' : 'route-detail', date));
      const trace = explainCheckpointTask(goal,task,props,week);
      if (trace) appendWeekWhy(row,task,props,week,trace,'Почему этот шаг');
    }
    if (goal.reason) appendDecision(row, goal, props);
    rows.append(row);
  }
  box.append(rows);
  if (plan.backup) {
    const reserve = el('section', 'route-week');
    reserve.dataset.planBackup = plan.backup.status;
    reserve.append(el('h4', 'route-phase-title', plan.backup.status === 'conditional' ? 'Запас: проверь расходы' : 'Запас'));
    if (plan.backup.id) {
      reserve.append(link(plan.backup.name, `#program/${encodeURIComponent(plan.backup.id)}`),
        el('p', 'route-detail', 'Предложение, не сохранённая цель.'));
    }
    appendDecision(reserve, plan.backup, props);
    box.append(reserve);
  }
  return box;
}

let courseHours;
function courseList(plan, props) {
  if (!plan.courses.length) return null;
  const box = el('details', 'fold');
  box.dataset.planCourses = '';
  box.append(el('summary', null, 'Мои курсы'));
  if (plan.courses.some(({ kind }) => kind === 'exam')) box.append(link('Подобрать темп к экзамену', '#route/exam-course'));
  for (const course of plan.courses) {
    const item = el('details', 'route-more');
    item.append(el('summary', null, course.title));
    if (course.kind === 'application-money') {
      item.append(renderApplicationMoney(course, { el, link }));
      box.append(item);
      continue;
    }
    const thisWeek = plan.week.tasks.filter((task) => task.courseId === course.id);
    for (const task of thisWeek) item.append(el('p', 'route-detail', `${weekTaskTitle(task, props)} · ${task.minutes} мин`));
    item.append(el('p', 'route-detail', 'Время занятия примерное. Требования и сроки выдачи проверь у вуза. Оценка времени не обещает балл.'));
    if (course.note) item.append(el('p', 'route-detail', course.note));
    if (course.kind === 'essay') item.append(link('Открыть курс и требования', '#route/essays'));
    if (course.kind === 'recommendation' && !course.mode) item.append(link('Открыть рекомендации и памятку', '#route/recommenders'));
    if (course.kind === 'interview' || course.kind === 'interview-track') {
      item.append(link(course.kind === 'interview' ? 'Открыть репетицию' : 'Указать тип подачи',
        `#route/interview/${encodeURIComponent(course.goalIds[0])}`));
    }
    const accessLink = (source) => {
      const url = safeHttpUrl(source?.url);
      if (!url) return null;
      const line = el('p', 'route-detail');
      const a = link(source.title, url);
      a.target = '_blank';
      a.rel = 'noopener';
      line.append(a, document.createTextNode(` · ${source.access}`));
      return line;
    };
    courseHours ??= new Intl.NumberFormat('ru', { maximumFractionDigits: 2 });
    const asHours = (minutes) => `${courseHours.format(minutes / 60)} ч`;
    const modules = el('ol', 'route-gaps');
    const resources = new Map();
    for (const module of course.modules ?? []) {
      const row = el('li', null, `${module.title} · ${asHours(module.minutes)}`);
      if ((module.id?.startsWith('after:') || module.id?.endsWith('-preview')) && module.hint) row.append(el('p', 'route-detail', module.hint));
      if (module.source) resources.set(module.source.url, module.source);
      modules.append(row);
    }
    if (modules.children.length) item.append(modules);
    const point = course.checkpoint;
    if (point) {
      item.append(el('p', null, `Контрольная: ${point.title} · ${asHours(point.minutes)} (оценка)`),
        el('p', 'route-detail', point.check), el('p', 'route-detail', `Если не получилось: ${point.retry}`));
      resources.set(point.source.url, point.source);
    }
    if (course.alternate) resources.set(course.alternate.url, course.alternate);
    for (const source of resources.values()) {
      const a = accessLink(source);
      if (a) item.append(a);
    }
    box.append(item);
  }
  return box;
}

// Каталог уточняет запасные варианты уже после первого показа. Не
// закрываем раздел, который ученик успел открыть за это время.
function keepCourseDetails(previous, next) {
  if (!previous || !next) return null;
  const summary = row => row.querySelector(':scope > summary');
  const key = row => summary(row)?.textContent;
  const before = new Map([previous, ...previous.querySelectorAll('details')]
    .map(row => [key(row), row]));
  let restore = null;
  for (const row of [next, ...next.querySelectorAll('details')]) {
    const old = before.get(key(row));
    if (!old) continue;
    row.open = old.open;
    if (summary(old) === document.activeElement) restore = summary(row);
  }
  return restore;
}

// То же для остальных разделов плана. Числа в заголовке («0 из 11») меняются
// после отметки, поэтому раздел узнаём по словам и порядку. Новая неделя
// начинается свёрнутой, а разделы с датой недели следят за раскрытием сами.
function keepOpenSections(root, parts) {
  const shown = (boxes) => boxes.map(box => box.querySelector('[data-current-week]')).find(Boolean)?.dataset.currentWeek;
  if (shown([root]) !== shown(parts)) return;
  const named = (boxes) => {
    const seen = new Map();
    return boxes.flatMap(box => [...box.querySelectorAll('details:not([data-week-start])')]).map(row => {
      const words = (row.querySelector(':scope > summary')?.textContent ?? '').replace(/\d+/gu, '#');
      const at = seen.get(words) ?? 0;
      seen.set(words, at + 1);
      return [`${words}|${at}`, row];
    });
  };
  const before = new Map(named([root]));
  for (const [key, row] of named(parts)) if (before.has(key)) row.open = before.get(key).open;
}

function budgetPicker(routeState, handlers) {
  if (!handlers.onPlanBudget) return null;
  const box = el('details', 'fold');
  box.dataset.planBudget = '';
  box.append(el('summary', null, 'Бюджет на подачу'));
  const form = el('form');
  const label = el('label', null, 'Какой взнос можешь заплатить, USD ');
  const input = el('input');
  input.type = 'number'; input.min = '0'; input.max = '1000000'; input.step = 'any';
  input.value = routeState?.planBudgetUsd ?? '';
  label.append(input);
  const submit = el('button', 'button button-quiet', 'Сохранить бюджет');
  submit.type = 'submit';
  form.append(label, el('p', 'route-detail', 'Оставь поле пустым, если не знаешь сумму. Введи 0, если сейчас не можешь платить.'), submit);
  form.addEventListener('submit', (event) => { event.preventDefault(); if (form.reportValidity()) handlers.onPlanBudget(input.value === '' ? null : input.valueAsNumber); });
  box.append(form);
  return box;
}

function weekTimePicker(routeState, week, handlers, previousOutside) {
  if (!handlers.onWeekHours || !week?.capacity) return null;
  const box = el('section', 'route-week');
  box.dataset.weekHours = '';
  box.append(el('h3', 'route-phase-title', 'Время на неделю'));
  const form = el('form');
  const select = el('select');
  const current = routeState.hoursPerWeek;
  for (const hours of [...new Set([...WEEK_HOURS, current])].sort((a, b) => a - b)) {
    const option = el('option', null, WEEK_HOURS.includes(hours) ? `${hours} ч` : `${hours} ч (сохранённое время)`);
    option.value = String(hours);
    select.append(option);
  }
  select.value = String(current);
  const label = el('label', null, 'Часов в неделю ');
  label.append(select);
  const submit = el('button', 'button button-quiet', 'Применить');
  submit.type = 'submit';
  form.append(label, submit);
  form.addEventListener('submit', (event) => { event.preventDefault(); handlers.onWeekHours(Number(select.value)); });
  box.append(form);

  const { completedMinutes, spareMinutes, outside, outsideMinutes } = week.capacity;
  const pending = week.tasks.filter(task => !task.done).reduce((sum, task) => sum + task.minutes, 0);
  const info = [`На эту неделю: ${week.budget} мин`, `в очереди: ${pending} мин`,
    ...(completedMinutes ? [`отмечено сделанным: ${completedMinutes} мин`] : []), `свободно: ${spareMinutes} мин`];
  const totals = el('p', 'route-detail', `${info.join(' · ')}. Минуты дел — оценки.`);
  totals.setAttribute('role', 'status');
  box.append(totals);
  if (completedMinutes > week.budget) box.append(el('p', 'route-detail',
    'Отметки остались в журнале. По оценкам сделанные дела уже заняли больше текущего лимита.'));
  if (!outside.length) return box;

  const details = el('details', 'fold');
  details.dataset.weekHoursOutside = '';
  details.dataset.weekStart = week.start ?? '';
  details.dataset.hours = String(current);
  details.append(el('summary', null, `Не вошло в неделю: ${outside.length} · ещё ${outsideMinutes} мин по оценке`));
  const showOverflow = () => {
    if (!details.open || details.querySelector('ul')) return;
    details.removeEventListener('toggle', showOverflow);
    const list = el('ul');
    const appendTasks = rows => {
      for (const task of rows) {
        const row = el('li', null, `${task.title} · ${task.minutes} мин по оценке`);
        if (task.partial) row.append(' · оставшееся время');
        if (task.movedTo) row.append(` · место на неделе с ${formatDate(task.movedTo)}`);
        if (task.officialDue && task.programName) row.append(` · срок подачи «${task.programName}»: ${formatDate(task.officialDue)}`);
        if (task.source) row.append(' ', link(task.deadlineSource ? 'Источник срока' : 'Официальная страница программы', task.source));
        list.append(row);
      }
    };
    const shown = 6;
    appendTasks(outside.slice(0, shown));
    details.append(el('p', 'route-detail',
      'Выбери, что важнее: сначала проверь ближайшую подачу и перенеси необязательную подготовку. Увеличь лимит, только если есть дополнительное время.'), list);
    if (outside.length > shown) {
      const more = button(`Показать ещё ${outside.length - shown}`, () => {
        appendTasks(outside.slice(shown));
        const firstNew = list.children[shown];
        firstNew.tabIndex = -1;
        firstNew.focus({ preventScroll: true });
        more.remove();
      }, 'link-button');
      details.append(more);
    }
  };
  details.addEventListener('toggle', showOverflow);
  if (previousOutside?.open && previousOutside.dataset.weekStart === details.dataset.weekStart && previousOutside.dataset.hours === details.dataset.hours) {
    details.open = true;
    showOverflow();
  }
  box.append(details);
  return box;
}

function schoolWeekPicker(routeState, week, handlers) {
  if (!handlers.onSchoolWeek || !week) return null;
  const details = el('details', 'fold');
  details.dataset.schoolWeek = '';
  details.append(el('summary', null, 'Неделя школьных экзаменов'));
  const form = el('form');
  const when = el('select');
  const starts = [week.start, shiftSchoolDay(week.start, 7)];
  for (const [index, start] of starts.entries()) {
    const option = el('option', null, `${index === 0 ? 'Эта неделя' : 'Следующая неделя'} · с ${formatDate(start)}`);
    option.value = start; when.append(option);
  }
  const whenLabel = el('label', null, 'Когда школьные экзамены? ');
  whenLabel.append(when);
  const minutes = el('input');
  minutes.type = 'number'; minutes.min = '0'; minutes.max = '900'; minutes.step = '1'; minutes.required = true;
  const minuteLabel = el('label', null, 'Сколько минут у тебя на подготовку за неделю? ');
  minuteLabel.append(minutes);
  const days = el('fieldset');
  const dayInputs = [];
  const drawDays = () => {
    const saved = routeState?.schoolWeek?.start === when.value ? routeState.schoolWeek : null;
    minutes.value = saved?.minutes ?? '';
    days.replaceChildren(el('legend', null, 'Отметь занятые дни'));
    dayInputs.splice(0);
    for (let i = 0; i < 7; i++) {
      const day = shiftSchoolDay(when.value, i);
      const checkbox = el('input');
      checkbox.type = 'checkbox'; checkbox.checked = saved?.blockedDays.includes(day) === true; checkbox.value = day;
      const label = el('label'); label.append(checkbox, ` ${formatDate(day)}`);
      const row = el('p'); row.append(label); days.append(row);
      dayInputs.push(checkbox);
    }
  };
  if (starts.includes(routeState?.schoolWeek?.start)) when.value = routeState.schoolWeek.start;
  when.addEventListener('change', drawDays);
  drawDays();
  const save = el('button', 'button button-quiet', 'Сохранить лимит на неделю');
  save.type = 'submit';
  form.append(whenLabel, el('p', 'route-detail', 'Укажи, сколько времени остаётся на выбранной неделе. Можно ввести 0.'),
    minuteLabel, days, save);
  if (routeState?.schoolWeek) form.append(button('Вернуть обычную нагрузку', () => handlers.onSchoolWeek(null), 'button button-quiet'));
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (form.reportValidity()) handlers.onSchoolWeek({ start: when.value, minutes: minutes.valueAsNumber,
      blockedDays: dayInputs.filter(input => input.checked).map(input => input.value) });
  });
  details.append(form);
  return details;
}

function nextCycleCard(cycle, props) {
  const box = el('section', 'home-block');
  box.dataset.planEdge = 'closed-cycle';
  box.append(el('h3', null, 'Подтверждённые сроки всех ещё не поданных заявок прошли'),
    el('p', null, `${cycle.year} — ориентир для подготовки, не объявление нового набора. Сайт не подтверждает открытие, даты или повтор прежних условий.`));
  const steps = el('ol');
  for (const text of [
    'Проверь объявления о новом наборе и требования к своему году выпуска на сайтах программ.',
    'Собери имеющиеся оценки и документы. С переводом и оплатой подожди до подтверждения требований.',
    'Начни с бесплатной подготовки. Перед записью на экзамен проверь, какой сертификат принимают и до какого дня нужен результат.',
  ]) steps.append(el('li', null, text));
  box.append(steps);
  const sources = cycle.goals.map(goal => ({
    ...goal, official: safeHttpUrl(props.details?.programs?.[goal.id]?.source?.url),
  }));
  const first = sources.find(goal => goal.official) ?? sources[0];
  if (first) box.append(link(first.official ? `Проверь следующий набор: ${first.name}` : `Сверь источники следующего набора: ${first.name}`,
    first.official ?? `#program/${encodeURIComponent(first.id)}`, 'button'));
  const links = el('ul', 'route-gaps');
  for (const goal of sources) {
    const row = el('li');
    row.append(link(goal.official ? `Официальные условия: ${goal.name}` : `Карточка и источники: ${goal.name}`,
      goal.official ?? `#program/${encodeURIComponent(goal.id)}`));
    links.append(row);
  }
  box.append(links, link('Сравнить другие программы в каталоге', '#programs'));
  return box;
}

function renderPlan(root, props, model = todayModel(props)) {
  const { handlers, route, routeState, today } = props;
  const personal = props.weekly?.personalPlan;
  const previousCourses = root.querySelector('[data-plan-courses]');
  let courseFocus;
  if (personal) props = { ...props, copyHints: planCopyHints(personal, props.personalCopy, { offline: globalThis.navigator?.onLine === false }).hints };
  const view = homePlan(model, { route, routeState, today });
  const main = el('div', 'home-main');
  if (view.nextCycle && !props.todayFocus) main.append(nextCycleCard(view.nextCycle, props));
  for (const goal of view.past) main.append(pastCard(goal, handlers));
  const schoolNote = personal?.warnings.find(({ code }) => code === 'school-exam-week');
  if (schoolNote) {
    main.append(el('p', 'route-detail', schoolNote.text));
    if (personal.week.historyOutsideBudget) main.append(el('p', 'route-detail',
      'Отмеченные дела уже заняли больше времени, чем новый лимит. Отметки остались в журнале. Новых дел пока нет.'));
  }
  if (model.next || props.todayFocus || personal && !view.nextCycle) main.append(nowCard(model, props));
  else if (view.now && !view.nextCycle) main.append(stepCard(view.now, handlers));
  else if (view.finish) {
    const card = el('section', 'today-now');
    card.append(el('p', 'today-tag', 'Следующее дело'), el('h3', 'today-now-title', view.finish.text));
    card.append(link(`Открыть программу ${view.finish.name}`, `#program/${encodeURIComponent(view.finish.id)}`, 'button'));
    main.append(card);
  }
  const previousOutside = root.querySelector('[data-week-hours-outside]');
  const hadOutsideSummaryFocus = Boolean(previousOutside && previousOutside.firstElementChild === document.activeElement);
  const hours = weekTimePicker(routeState, model.week, handlers, previousOutside);
  if (hours) main.append(hours);
  const changed = renderGoalChange(props.goalChange, props);
  if (changed) main.append(changed);
  const readiness = renderReadiness(personal?.readiness, props);
  if (readiness) main.append(readiness);
  const weeks = personal && upcomingWeeks(personal, props, root.querySelector('#upcoming-weeks'));
  if (weeks) {
    const preview = button('Посмотреть следующую неделю', () => {
      weeks.box.open = true;
      weeks.expand();
      const next = weeks.box.querySelector('details');
      next.open = true;
      const summary = next.querySelector('summary');
      summary.focus({ preventScroll: true });
      summary.scrollIntoView({ block: 'center' });
    }, 'link-button');
    preview.setAttribute('aria-controls', weeks.box.id);
    preview.dataset.nextWeekLink = '';
    main.append(preview);
  }
  for (const part of [renderOfferActions(model.offerActions, props), recommendationPart(props),
    personal ? renderWeekRecovery(personal.recovery, handlers) : props.weekly ? renderWeekReview(props.weekly.review, handlers) : null]) if (part) main.append(part);
  if (!personal && view.next.length) main.append(rows('Дальше', view.next.map((step) => dateRow({
    date: step.due ?? null, title: planTaskLabel(step), note: [step.kind === 'document' ? 'Документ' : '', stepFor(step)].filter(Boolean).join(' · ') || 'без срока', run: () => handlers.onOpenStep(step.id),
  })), link('Все дела', '#route/preparation')));

  const cols = el('div', 'home-cols');
  cols.append(main);
  if (model.goals.length) {
    const side = el('div', 'home-side');
    side.append(rows(`Мои цели (${model.goals.length})`, model.goals.map((goal) => goalRow(goal, today, handlers, view.past.find((item) => item.id === goal.id))),
      link('Добавить программу', '#programs')));
    cols.append(side);
  } else main.append(link('Выбрать программу', '#programs'));

  if (personal) {
    const urgent = personal.warnings.filter(({ code, actionDue }) => code === 'application-capacity' && actionDue && actionDue <= personal.week.end);
    for (const warning of urgent) {
      const goal = personal.goals.find(({ id }) => id === warning.goalId);
      const name = goal?.name.split(' — ')[0];
      const clock = goal?.deadline?.closes === warning.actionDue ? goal.deadline.clock : null;
      const row = el('p', 'route-warn', `Срок подачи${name ? ` в ${name}` : ''}: ${formatDue(warning.actionDue, clock)}. ${warning.text}`);
      if (warning.goalId) row.append(' ', link('Открыть условия подачи', `#program/${encodeURIComponent(warning.goalId)}`));
      main.append(row);
    }
    const notices = personal.warnings.filter(({ code }) => code === 'language-readiness');
    if (notices.length) {
      const box = el('section', 'route-week');
      box.dataset.languageCheck = '';
      box.append(el('h3', 'route-phase-title', 'Язык обучения и подача'));
      for (const notice of notices) {
        const goal = personal.goals.find(({ id }) => id === notice.goalId);
        const title = goal?.name.split(' — ')[0];
        const row = el('div', 'route-week-item');
        if (title) row.append(el('p', 'route-step-title', title));
        row.append(el('p', notice.checkBeforeFiling ? 'route-warn' : 'route-detail', notice.text));
        for (const source of notice.notes) row.append(el('p', 'route-detail', source));
        if (notice.url) row.append(link('Условия программы', notice.url));
        box.append(row);
      }
      main.append(box);
    }
  }
  // Ниже первого экрана: неделя, уровень и даты. Их дом — «Мой план», задача 0019.
  const more = el('div', 'home-more');
  if (model.week?.tasks.length) {
    const week = el('details', 'fold');
    const list = weekList(model, props);
    const nero = neroLink(model, props);
    if (nero) list.append(nero);
    if (handlers.onCalendar) {
      const result = el('p', 'route-detail');
      result.setAttribute('role', 'status');
      const calendar = button('Скачать календарь (.ics)', async () => {
        calendar.disabled = true;
        try { result.textContent = await handlers.onCalendar(); }
        finally { calendar.disabled = false; }
      }, 'button button-quiet');
      list.append(calendar, result);
    }
    week.append(el('summary', null, `Вся неделя · ${model.doneCount} из ${model.tasks.length} · ${model.week.minutes} из ${model.week.budget} мин`), list);
    week.open = Boolean(personal);
    (personal ? main : more).append(week);
  }
  if (personal) {
    const examNotices = personal.warnings.filter(({ code }) => ['exam-result-check', 'exam-too-late', 'exam-closed'].includes(code));
    if (examNotices.length) {
      const box = el('section', 'route-week');
      box.dataset.examFallback = '';
      box.append(el('h3', 'route-phase-title', 'Если результат не успеет'));
      for (const notice of examNotices) {
        const title = personal.goals.find(({ id }) => id === notice.goalId)?.name.split(' — ')[0];
        const row = el('div', 'route-week-item');
        if (title) row.append(el('p', 'route-step-title', title));
        row.append(el('p', 'route-detail', notice.text));
        if (notice.url) row.append(link('Сверить официальные условия', notice.url));
        if (notice.freeUrl) row.append(' ', link(notice.freeLabel, notice.freeUrl));
        box.append(row);
      }
      main.append(box);
    }
    for (const warning of personal.warnings) {
      if (examNotices.includes(warning)) continue;
      if (warning.code === 'language-readiness' || warning.code === 'school-exam-week' || warning.code === 'application-capacity' && warning.actionDue && warning.actionDue <= personal.week.end) continue;
      const name = personal.goals.find((goal) => goal.id === warning.goalId)?.name.split(' — ')[0];
      const note = [warning.text, warning.privateAction && privateDueText(warning.dueOn, today)].filter(Boolean).join(' ');
      const row = el('p', 'route-warn', name ? `${name}: ${note}` : note);
      const source = safeHttpUrl(warning.url);
      const free = safeHttpUrl(warning.freeUrl);
      if (source) row.append(' ', link('Сверить официальные условия', source));
      if (free) row.append(' ', link(warning.freeLabel, free));
      main.append(row);
    }
    const courses = courseList(personal, props);
    courseFocus = keepCourseDetails(previousCourses, courses);
    for (const part of [checkpoints(personal, props), outsideWeek(personal.essentialOutside), courses, weeks?.box, renderFutureReadiness(personal.readiness, today), schoolWeekPicker(routeState, model.week, handlers), budgetPicker(routeState, handlers)]) {
      if (part) main.append(part);
    }
  }
  if (props.weekly?.workBacklog) more.append(el('p', 'route-detail', `Шагов работ вне плана недели: ${props.weekly.workBacklog}. Проверь доступное время и выбранные дни; лишние работы можно поставить на паузу в «Моём плане».`));
  const reference = el('details', 'fold');
  reference.append(el('summary', null, 'Уровень и даты'));
  for (const block of [levelBlock(model), datesBlock(model), model.goals.length ? null : applicationsBlock(model)]) if (block) reference.append(block);
  if (reference.children.length > 1) more.append(reference);
  const heading = head(view.title, view.line);
  const card = main.firstElementChild;
  let preview = null;
  // В копии нет личных ответов, заметок, работ, тем эссе и действий по
  // офферу. Берём только обычное ближайшее дело и только текст до формы.
  if (model.next && !props.todayFocus && !model.next.privateAction && !model.next.dueOn
    && !model.next.experienceId && model.next.priorityKind !== 'booking'
    && ['exam-choice', 'exam', 'documents', 'inquiry', 'fees', 'apply'].includes(model.next.checkpointKind)
    && card?.className === 'today-now') {
    const rows = [];
    for (const node of card.children) {
      const kind = {'today-tag': 'tag', 'today-now-title': 'title', 'route-detail': 'detail'}[node.className];
      if (!kind || node.hidden || node.childElementCount && !node.hasAttribute('data-week-why')) break;
      const content = node.hasAttribute('data-week-why') ? node.firstChild?.textContent : node.textContent;
      if (content) rows.push([kind, content]);
    }
    preview = { heading: [view.title, view.line], rows, side: model.goals.length > 0 };
  }
  const earlyLink = document.activeElement?.closest('[data-week-first-paint] a')?.getAttribute('href');
  globalThis.__nerioWeekPreview?.hydrate(heading, card);
  keepOpenSections(root, [cols, more]);
  root.replaceChildren(heading, cols, more, savedLine(props.account));
  if (earlyLink) {
    const nextCard = main.querySelector('.today-now');
    const oldAction = Array.from(nextCard?.querySelectorAll('a') ?? []).find(link => link.getAttribute('href') === earlyLink);
    const target = oldAction ?? nextCard?.querySelector('h3');
    if (target && !oldAction) target.tabIndex = -1;
    target?.focus({ preventScroll:true });
  } else (weeks?.restoreFocus ?? courseFocus ?? (hadOutsideSummaryFocus ? hours?.querySelector('[data-week-hours-outside] > summary') : null))?.focus({ preventScroll: true });
  return { ...view, preview };
}

// Вернёт вид плана — по нему main.js запоминает последний вид Главной.
export function renderHome(root, props) {
  const model = !props.weekly?.week.tasks.length && !props.waiting && !props.loading && !props.failed ? todayModel(props) : undefined;
  const hasTasks = Boolean(props.weekly?.week.tasks.length || model?.offerActions.length);
  const stage = homeStage({ waiting: props.waiting, loading: props.loading, failed: props.failed, hasAnswers: props.profileDone,
    hasGoals: props.hasGoals, hasTasks });
  root.dataset.stage = stage;
  if (stage === 'wait') renderWait(root, 'Загружаю твой план', 'Сверяю этот браузер с аккаунтом.');
  else if (stage === 'loading') renderWait(root, 'Главная', 'Загружаю данные.');
  else if (stage === 'failed') {
    globalThis.__nerioWeekPreview?.discard();
    root.replaceChildren(head('Главная', 'Не получилось загрузить данные. Проверь интернет.'), button('Попробовать ещё раз', props.handlers.onRetryHome));
  } else {
    const conflict = props.profile && profileConflict(props.profile, props.today);
    const savedApplications = props.routeState?.goals?.some(id => isSent(statusOf(props.routeState, id).status));
    if (!props.todayFocus && (conflict || props.hasGoals && !props.profileDone && props.profile)) {
      if (savedApplications && stage === 'plan') {
        // Уже отправленные заявки и офферы должны оставаться доступны.
        const view = renderPlan(root, props, model);
        const note = el('p', 'route-warn', conflict ?? 'Для проверки новых программ заполни основные поля анкеты.');
        note.dataset.planEdge = conflict ? 'conflict' : 'empty';
        note.append(' ', link('Открыть анкету', '#profile'));
        root.firstElementChild.append(note);
        return { ...view, preview: null };
      }
      root.dataset.stage = 'profile-hold';
      renderProfileHold(root, props, conflict);
    } else if (stage === 'start') renderStart(root, props);
    else if (stage === 'choose') renderChoose(root, props);
    else return renderPlan(root, props, model);
  }
  return null;
}
