// Наставник недели и вкладка Nero (#route/nero). Наставник
// раскладывает дела недели по дням с «зачем» и «первым шагом»; сами дела,
// минуты и сроки те же, что на Главной: ответ модели прошёл проверку на
// сервере, а дни ставятся только по кнопке человека. На Главной от
// наставника осталась одна строка-ссылка сюда.
import { formatDate } from '../lib/format.js';
import { MENTOR_ON } from '../lib/config.js';
import { neroChat } from './nero-chat-view.js';
import { mentorTaskAvailable } from './mentor.js';
import { DAYS, weekDates } from './week-view.js';

const shortName = (name) => String(name ?? '').split(' — ')[0];
const dayName = (day) => DAYS[(new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7];

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};

// model — { week, tasks, dates }: неделя из weekly.js и даты из weekDates.
export function mentorBlock(model, props) {
  const { mentor, handlers } = props;
  if (!mentor || !model.tasks.some(mentorTaskAvailable)) return null;
  const box = el('section', 'route-week');
  box.dataset.mentor = '';
  box.append(el('h3', null, 'Разложить неделю по дням'));
  const status = el('p', 'route-detail');
  status.setAttribute('role', 'status');
  status.tabIndex = -1;
  const ask = el('button', 'button button-quiet', mentor.busy ? 'Nero думает, до минуты…' : mentor.plan ? 'Разложить заново' : 'Разложить дела');
  ask.type = 'button';
  ask.dataset.mentorAsk = '';
  ask.disabled = mentor.busy || mentor.left <= 0;
  ask.addEventListener('click', () => handlers.onMentorAsk(model.week, model.dates));
  if (!mentor.plan) {
    box.append(el('p', 'route-detail', 'Разложит обычные дела недели по дням и подскажет, с чего начать. Сроки не меняет. Личные дела по ответам вузов Nero не получает.'), ask);
  } else {
    box.append(el('p', null, mentor.plan.focus));
    const list = el('ul', 'route-week-list');
    // По порядку дней недели: модель может прислать их вперемешку.
    for (const item of [...mentor.plan.days].sort((a, b) => a.day.localeCompare(b.day))) {
      const row = el('li', 'route-week-item');
      row.append(el('p', 'today-tag', `${dayName(item.day)} · ${formatDate(item.day)}`),
        el('p', 'route-step-title', item.title), el('p', 'route-detail', item.why));
      const first = el('p');
      first.append(el('b', null, 'Первые 15 минут: '), item.firstStep);
      row.append(first);
      list.append(row);
    }
    box.append(list);
    const row = el('div', 'today-actions');
    const current = new Map(model.tasks.map((task) => [task.taskId, task.day ?? '']));
    if (mentor.plan.days.some((item) => current.get(item.taskId) !== item.day)) {
      const apply = el('button', 'button', 'Поставить эти дни');
      apply.type = 'button';
      apply.addEventListener('click', () => handlers.onMentorApply(model.week.key, mentor.plan.days));
      row.append(apply);
    } else status.textContent = 'Дни из совета стоят в плане недели.';
    row.append(ask);
    box.append(row);
  }
  if (mentor.error) status.textContent = mentor.error;
  else if (mentor.left <= 0) status.textContent = 'На сегодня вопросы к Nero закончились.';
  box.append(status);
  return box;
}

// Вкладка Nero: сначала вопрос, под ним неделя, если в ней есть что раскладывать.
export function renderNero(root, props) {
  const week = props.weekly?.week ?? null;
  const model = { week, tasks: week?.tasks ?? [], dates: weekDates(props) };
  const page = el('div');
  page.dataset.nero = '';

  const chat = el('section', 'route-week');
  // Пришёл со страницы программы: вопрос про неё, и это видно до отправки.
  const about = props.neroProgram;
  if (about) chat.append(el('h3', null, `Спросить про ${shortName(about.name)}`));
  chat.append(neroChat({ context: () => ({ screen: about ? 'program' : 'path', programId: about?.id ?? '', goalIds: props.routeState?.goals ?? [], week, today: props.today }) }));
  if (about) {
    const row = el('div', 'ask-actions');
    const back = el('a', 'link-button', '← К программе');
    back.href = `#program/${encodeURIComponent(about.id)}`;
    const other = el('button', 'link-button', 'Спросить о другом');
    other.type = 'button';
    other.addEventListener('click', props.handlers.onNeroOther);
    row.append(back, other);
    chat.append(row);
  }
  page.append(chat);
  const mentor = week && MENTOR_ON ? mentorBlock(model, props) : null;
  if (mentor) page.append(mentor);
  root.append(page);
}
