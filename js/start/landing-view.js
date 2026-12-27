// Текст лендинга виден сразу из index.html. Данные нужны для ссылок на страны
// и примера с ответами по программам, а не для счётчиков.
import { countryName } from '../lib/countries.js';
import { countryHref } from '../catalog/country-view.js';
import { evaluate } from '../catalog/verdict.js';
import { deadlineState } from '../lib/deadline.js';
import { cardModel } from '../catalog/card-model.js';
import { shortName } from '../materials/portfolio-plan.js';
import { splitHeadline } from '../catalog/render.js';

// Пример на первом экране: ответ считает тот же движок, что и в каталоге.
// Анкета совпадает с подписью над примером в index.html. Программ больше трёх:
// у первых пройдёт срок — встанут следующие.
const DEMO_PROFILE = { citizenship: 'TJ', schoolCountry: 'TJ', schoolYears: 11, graduationYear: 2027, birthDate: '2009-03-01',
  gpa: { value: 4.7, scale: 'TJ_5' }, languageTests: [{ test: 'IELTS', score: 6.5 }], exams: [{ test: 'SAT', score: 1400 }], priorityCountries: [], priorityMajors: [] };
const DEMO_IDS = ['harvard-college', 'stipendium-hungaricum', 'toronto', 'hkust', 'tsinghua-university', 'hku', 'polimi'];

export function demoRows(programs, today) {
  return DEMO_IDS.map((id) => programs.find((program) => program.id === id))
    .map((program) => ({ program, deadline: deadlineState(program?.deadline, today) }))
    .filter(({ program, deadline }) => program && deadline !== 'closed')
    .slice(0, 3)
    .map(({ program, deadline }) => {
      const model = cardModel({ program, verdict: evaluate(DEMO_PROFILE, program, today), deadline }, null, today);
      return { id: program.id, name: shortName(program).replace(/ \(.*|, .*/, ''), country: countryName(program.hostCountry),
        // Хвост «и ещё N» в примере некуда раскрыть, поэтому его нет.
        bucket: model.bucket, ...splitHeadline(model.headline.replace(/ и ещё \d+$/, '')), deadline: model.deadlineLine,
        // Помощь зависит от дохода семьи: без этих слов «покрывает учёбу» обещало бы лишнее.
        aid: program.kind === 'need-aid' && program.coverage?.tuition ? `${model.coverageLine} по достатку семьи` : '' };
    });
}

const el = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
};

function demoItem(row) {
  const link = el('a');
  link.href = `#program/${row.id}`;
  const verdict = el('span', row.verdict, 'land-verdict');
  verdict.dataset.bucket = row.bucket;
  link.append(el('b', row.name), el('span', row.country), verdict);
  const reason = row.reason.charAt(0).toUpperCase() + row.reason.slice(1);
  for (const text of [reason, row.aid, row.deadline]) if (text) link.append(el('span', text));
  const item = el('li');
  item.append(link);
  return item;
}

// Сначала страны с наибольшим выбором, в интерфейс передаём только коды.
export function topCountries(programs, limit = 12) {
  const count = new Map();
  for (const { hostCountry } of programs ?? []) if (hostCountry) count.set(hostCountry, (count.get(hostCountry) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit).map(([code]) => code);
}

export function paintLanding(root, { programs, today, done = false, planned = false }) {
  for (const cta of root.querySelectorAll('[data-landing-cta]')) {
    cta.textContent = planned ? 'Открыть план' : done ? 'Открыть результаты' : 'Узнать, куда я могу подать';
    cta.setAttribute('href', planned ? '#plan' : done ? '#programs' : '#check');
  }
  if (!programs?.length) return;
  const list = root.querySelector('[data-landing-countries]');
  if (list.dataset.ready) return;
  list.dataset.ready = '1';
  list.replaceChildren(...topCountries(programs).map(code => {
    const link = el('a', countryName(code));
    link.href = countryHref(code);
    const item = el('li');
    item.append(link);
    return item;
  }));
  const demo = root.querySelector('[data-landing-demo]');
  const rows = demoRows(programs, today);
  demo.hidden = !rows.length;
  demo.querySelector('ul').replaceChildren(...rows.map(demoItem));
}
