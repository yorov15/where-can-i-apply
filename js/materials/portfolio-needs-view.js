// «Что просит каждый вуз» внутри «Чего не хватает»: строка на вуз со сроком,
// под ней его требования. Цитата и ссылка раскрываются у каждого.
import { formatDate } from '../lib/format.js';
import { loadPlan, typeLabel, needLabel, shortName } from './portfolio-plan.js';

const el = (tag, cls, text) => { const node = document.createElement(tag); if (cls) node.className = cls; if (text != null) node.textContent = text; return node; };
const UNITS = { words: 'слов', chars: 'знаков', pages: 'стр.', minutes: 'мин', items: 'пунктов' };
const WHO = { teacher: 'учитель', counselor: 'школьный консультант', principal: 'директор', any: 'любой рекомендатель' };

export const limitText = limit => limit ? `до ${limit.max} ${UNITS[limit.unit] ?? ''}`.trim() : '';

function outLink(url, text) {
  const link = el('a', null, text);
  link.href = url; link.target = '_blank'; link.rel = 'noopener noreferrer';
  return link;
}

const LANGUAGES = { en: 'на английском', ko: 'на корейском', zh: 'на китайском', fr: 'на французском', de: 'на немецком', ru: 'на русском' };
const NEED_ORDER = ['required', 'some', 'optional'];

function needItem(row, item) {
  const li = el('li');
  const who = row.type === 'recommendation' && item.who ? ` · ${WHO[item.who]}` : '';
  const facts = [needLabel(item.need).toLowerCase(), limitText(item.limit), item.language ? (LANGUAGES[item.language] ?? `язык: ${item.language}`) : ''].filter(Boolean).join(' · ');
  li.append(el('b', null, `${typeLabel(row.type)}${who}`), el('small', 'journey-meta', ` ${facts}`), el('p', 'route-detail', item.ru));
  if (item.prompt) li.append(el('p', 'route-goal-meta', `Тема: ${item.prompt}`));
  const source = el('details', 'journey-edit');
  source.append(el('summary', null, `Откуда это · проверено ${formatDate(item.lastVerified)}`),
    el('blockquote', 'route-detail', `«${item.evidence}»`), outLink(item.url, 'Страница программы'));
  li.append(source);
  return li;
}

function goalRow(program, table) {
  const box = el('details', 'route-more');
  box.dataset.goalNeeds = program.id;
  const has = list => list.some(item => item.goalId === program.id);
  const items = table.rows.flatMap(row => row.goals.filter(item => item.goalId === program.id).map(item => [row, item]))
    .sort((a, b) => NEED_ORDER.indexOf(a[1].need) - NEED_ORDER.indexOf(b[1].need));
  const must = items.filter(([, item]) => item.need === 'required').length;
  const closes = program.deadline?.closes;
  const state = has(table.failed) ? 'не загрузилось' : has(table.unchecked) ? 'требования ещё не собраны'
    : !items.length ? 'материалов не просит' : `${must ? `обязательно: ${must}, ` : ''}всего: ${items.length}`;
  const summary = el('summary', null, shortName(program));
  summary.append(el('small', 'journey-meta', ` ${closes ? `до ${formatDate(closes)}` : 'срок не известен'} · ${state}`));
  box.append(summary);
  if (items.length) {
    const list = el('ul', 'route-gaps');
    list.append(...items.map(([row, item]) => needItem(row, item)));
    box.append(list);
  } else {
    const open = el('a', 'link-button', 'Открыть программу');
    open.href = `#program/${encodeURIComponent(program.id)}`;
    box.append(open);
  }
  return box;
}

export function renderNeeds(props) {
  const box = el('section', 'journey-panel');
  box.dataset.needs = '';
  const goals = props.routeState?.goals ?? [];
  const wait = el('p', 'journey-meta', 'Загружаю требования программ…');
  wait.setAttribute('role', 'status');
  box.append(wait);
  loadPlan(props).then(({ table }) => {
    wait.remove();
    if (table.failed.length) box.append(el('p', 'route-warn', 'Часть требований не загрузилась. Проверь интернет и открой раздел ещё раз.'));
    for (const id of goals) {
      const program = props.programs.find(item => item.id === id);
      if (program) box.append(goalRow(program, table));
    }
  });
  return box;
}
