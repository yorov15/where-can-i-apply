// Экран «Главная»: пустой адрес, #today и логотип. Отвечает на два вопроса:
// где я и что дальше. Что показать, решает home.js; здесь только разметка.
import { formatDate, dateTile, daysBetween, plural, displayTitle } from '../lib/format.js';
import { renderOfferActions } from '../application/application-view.js';
import { renderRecommenderToday } from '../application/recommenders-view.js';
import { neroLink } from '../nero/mentor-view.js';
import { howBlock } from '../route/route-view.js';
import { NOTE_IN, NOTE_OUT, loginLine } from '../account/login-entry.js';
import { savedWhen } from '../account/account-view.js';
import { todayModel, nowCard, weekList, levelBlock, datesBlock, applicationsBlock } from './today-view.js';
import { renderWeekReview } from './weekly-view.js';
import { homeStage, homePlan, homeChoose, stepFor, daysText } from './home.js';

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
  box.append(el('p', null, 'Ответь на вопросы — сайт покажет, куда ты можешь подать документы.'),
    button('Ответить на вопросы', props.handlers.onStartProfile),
    el('p', 'home-note', '5 шагов, 2–3 минуты. Баллов не знаешь — пропусти.'),
    link('Сначала посмотреть программы', '#programs'));
  root.replaceChildren(head('С чего начать'), box, savedLine(props.account, { choosing: true }));
}

function renderChoose(root, props) {
  const { profile, programs, today, handlers } = props;
  const view = homeChoose(profile, programs, today);
  const box = el('section', 'home-start');
  const title = view.yes
    ? `По условиям подходишь к ${view.yes} ${plural(view.yes, 'программе', 'программам', 'программам')}`
    : 'Пока нет программ, где всё сходится';
  if (!view.yes && view.check) box.append(el('p', null, 'В каталоге видно, где осталось доделать одно-два дела.'));
  if (view.yes) box.append(el('p', null, 'Приём у них ещё не закрыт. Выбери одну-две, и план появится здесь.'));
  if (view.likely) box.append(el('p', 'home-note', `Ещё ${view.likely} ${plural(view.likely, 'программа', 'программы', 'программ')}: похоже, подходишь, но точных чисел ${plural(view.likely, 'она не называет', 'они не называют', 'они не называют')}.`));
  box.append(button(view.yes ? 'Выбрать программу' : 'Посмотреть программы', handlers.onChooseGoals));
  const parts = [head(title), box];
  if (view.rows.length) parts.push(rows('Ближайшие сроки', view.rows.map((row) => dateRow({
    date: row.closes, title: row.name, href: `#program/${encodeURIComponent(row.id)}`,
    note: `${daysText(daysBetween(today, row.closes))} до срока`,
  }))));
  const links = el('p', 'home-links');
  links.append(link('Изменить ответы', '#check'), link('Добавить экзамен или балл', '#check'));
  root.replaceChildren(...parts, links, savedLine(props.account, { choosing: true }));
}

// Дело из маршрута, когда в неделе его нет: та же карточка, галочка — в маршрут.
function stepCard(step, handlers) {
  const card = el('section', 'today-now');
  card.append(el('p', 'today-tag', 'Следующее дело'), el('h3', 'today-now-title', displayTitle(step)));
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
  card.append(el('p', null, `Срок программы «${goal.name}» прошёл ${formatDate(goal.closes)}.`), actions);
  return card;
}

function goalRow(goal, today, handlers, past) {
  if (past) return dateRow({ date: past.closes, title: goal.name, note: 'срок прошёл', run: () => handlers.onOpenApplication(goal.id) });
  const left = goal.sent ? goal.line : `осталось ${goal.left} ${plural(goal.left, 'дело', 'дела', 'дел')}`;
  const when = goal.sent ? '' : goal.closes ? `${goal.days === 0 ? 'сегодня' : daysText(goal.days)}${goal.expected ? ' (ожидаемо)' : ''} · ` : 'срок не назван · ';
  return dateRow({ date: goal.sent ? null : goal.closes, title: goal.name, note: when + left, run: () => handlers.onOpenApplication(goal.id) });
}

function renderPlan(root, props) {
  const { handlers, route, routeState, today } = props;
  const model = todayModel(props);
  const view = homePlan(model, { route, routeState, today });
  const main = el('div', 'home-main');
  for (const goal of view.past) main.append(pastCard(goal, handlers));
  if (model.next || props.todayFocus) main.append(nowCard(model, props));
  else if (view.now) main.append(stepCard(view.now, handlers));
  else if (view.finish) {
    const card = el('section', 'today-now');
    card.append(el('p', 'today-tag', 'Следующее дело'), el('h3', 'today-now-title', view.finish.text));
    card.append(link(`Открыть программу ${view.finish.name}`, `#program/${encodeURIComponent(view.finish.id)}`, 'button'));
    main.append(card);
  }
  for (const part of [renderOfferActions(model.offerActions, props), renderRecommenderToday(props),
    props.weekly ? renderWeekReview(props.weekly.review, handlers) : null]) if (part) main.append(part);
  if (view.next.length) main.append(rows('Дальше', view.next.map((step) => dateRow({
    date: step.due ?? null, title: displayTitle(step), note: [step.kind === 'document' ? 'Документ' : '', stepFor(step)].filter(Boolean).join(' · ') || 'без срока', run: () => handlers.onOpenStep(step.id),
  })), link('Все дела', '#route/preparation')));

  const cols = el('div', 'home-cols');
  cols.append(main);
  if (model.goals.length) {
    const side = el('div', 'home-side');
    side.append(rows(`Мои цели (${model.goals.length})`, model.goals.map((goal) => goalRow(goal, today, handlers, view.past.find((item) => item.id === goal.id))),
      link('Добавить программу', '#programs')));
    cols.append(side);
  } else main.append(link('Выбрать программу', '#programs'));

  // Ниже первого экрана: неделя, уровень и даты. Их дом — «Мой план», задача 0019.
  const more = el('div', 'home-more');
  if (model.week?.tasks.length) {
    const week = el('details', 'fold');
    const list = weekList(model, props);
    const nero = neroLink(model, props);
    if (nero) list.append(nero);
    week.append(el('summary', null, `Вся неделя · ${model.doneCount} из ${model.tasks.length}`), list);
    more.append(week);
  }
  if (props.weekly?.workBacklog) more.append(el('p', 'route-detail', `Шагов работ вне плана недели: ${props.weekly.workBacklog}. Проверь доступное время и выбранные дни; лишние работы можно поставить на паузу в «Моём плане».`));
  const reference = el('details', 'fold');
  reference.append(el('summary', null, 'Уровень и даты'));
  for (const block of [levelBlock(model), datesBlock(model), model.goals.length ? null : applicationsBlock(model)]) if (block) reference.append(block);
  if (reference.children.length > 1) more.append(reference);
  root.replaceChildren(head(view.title, view.line), cols, more, savedLine(props.account));
  return view;
}

// Вернёт вид плана — по нему main.js запоминает последний вид Главной.
export function renderHome(root, props) {
  const hasTasks = Boolean(props.weekly?.week.tasks.length) || todayModel(props).offerActions.length > 0;
  const stage = homeStage({ waiting: props.waiting, loading: props.loading, failed: props.failed, hasAnswers: props.profileDone,
    hasGoals: props.hasGoals, hasTasks });
  root.dataset.stage = stage;
  if (stage === 'wait') renderWait(root, 'Загружаю твой план', 'Сверяю этот браузер с аккаунтом.');
  else if (stage === 'loading') renderWait(root, 'Главная', 'Загружаю данные.');
  else if (stage === 'failed') root.replaceChildren(head('Главная', 'Не получилось загрузить данные. Проверь интернет.'), button('Попробовать ещё раз', props.handlers.onRetryHome));
  else if (stage === 'start') renderStart(root, props);
  else if (stage === 'choose') renderChoose(root, props);
  else return renderPlan(root, props);
  return null;
}
