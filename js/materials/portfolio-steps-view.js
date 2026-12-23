// Раздел «Материалы»: один список того, что собирают для заявки, и экраны,
// которые из него открываются. Экран выбирает адрес: #route — список,
// #route/gaps (и прежний #route/needs) — чего не хватает, #route/work
// (и прежний #route/new) — опыт, #route/pack — список для анкеты вуза.
import { renderQuestions } from '../portfolio/portfolio-inventory-view.js';
import { renderPortfolio } from '../portfolio/portfolio-view.js';
import { renderGaps, catalogLink } from './portfolio-gaps-view.js';
import { renderPack } from './portfolio-pack-view.js';
import { portfolioOf } from '../portfolio/portfolio.js';
import { portfolioMode } from '../portfolio/materials-plan.js';
import { applicationNotesOf } from '../application/application-notes.js';
import { recommendersOf } from '../application/recommenders.js';
import { goalCards, modeLine } from './portfolio-plan.js';
import { plural } from '../lib/format.js';

const el = (tag, cls, text) => { const node = document.createElement(tag); if (cls) node.className = cls; if (text != null) node.textContent = text; return node; };

const SCREENS = { gaps: 'gaps', needs: 'gaps', work: 'work', new: 'work', pack: 'pack' };
export const materialScreen = hash => SCREENS[hash.split('/')[1]] ?? 'list';

// Строки списка: название, что уже есть, адрес. Чистая функция, покрыта тестом.
export function materialRows(state) {
  const works = portfolioOf(state).experiences.length, notes = applicationNotesOf(state), people = recommendersOf(state).people.length;
  const count = (n, one, few, many) => n ? `${n} ${plural(n, one, few, many)}` : 'Пока пусто';
  return [
    ['Опыт и достижения', count(works, 'запись', 'записи', 'записей'), '#route/work'],
    ['Эссе', 'Что просят вузы и как написать', '#route/essays'],
    ['Истории из жизни', count(notes.stories.length, 'история', 'истории', 'историй'), '#route/stories'],
    ['Рекомендации', count(people, 'человек', 'человека', 'человек'), '#route/recommenders'],
    ['Сведения о школе', notes.school ? 'Записаны' : 'Пока пусто', '#route/school'],
    ['Собеседование', 'Вопросы для тренировки', '#route/interview'],
  ];
}

function renderList(props) {
  const box = el('section', 'journey-panel');
  box.dataset.materials = '';
  if (props.routeState?.goals?.length) {
    const check = el('a', 'button', 'Проверить, чего не хватает');
    check.href = '#route/gaps';
    box.append(check);
  } else box.append(el('p', 'journey-empty', 'Собирать можно уже сейчас. Когда добавишь программы, здесь будет видно, чего они просят.'), catalogLink());
  const list = el('ul', 'link-rows');
  const rows = materialRows(props.handlers.getRouteState());
  // Паспорт и табель ищут и здесь, а лежат они среди дел.
  if (props.routeState?.goals?.length) rows.unshift(['Документы', 'Паспорт, табель, справки: в «Делах»', '#route/preparation']);
  for (const [title, state, href] of rows) {
    // Волонтёрство и олимпиады ищут глазами: называем, что сюда писать.
    const note = href === '#route/work' && state === 'Пока пусто' ? 'Проекты, волонтёрство, работа, олимпиады' : state;
    const row = el('li'), link = el('a', null, title);
    link.href = href;
    link.append(el('small', 'journey-meta', note));
    row.append(link);
    list.append(row);
  }
  box.append(list);
  return box;
}

function modeBanner(props) {
  const goals = (props.routeState?.goals ?? []).filter(id => props.programs?.some(item => item.id === id));
  const line = goals.length ? modeLine(portfolioMode({ goals, cards: goalCards(props.programs, goals, props.route), today: props.today }), props.programs) : null;
  if (!line) return [];
  const box = el('p', 'route-detail', `${line.lead}. ${line.text}`);
  box.dataset.mode = line.mode;
  return [box];
}

export function renderPortfolioSteps(props) {
  const screen = materialScreen(location.hash);
  if (screen === 'list') return renderList(props);
  if (screen === 'pack') return renderPack(props);
  const wrap = el('div');
  if (screen === 'gaps') { wrap.append(...modeBanner(props), renderGaps(props)); return wrap; }
  let works = renderPortfolio(props);
  const questions = renderQuestions(props, message => {
    const next = renderPortfolio(props, message);
    works.replaceWith(next);
    works = next;
  });
  wrap.append(works, questions);
  return wrap;
}
