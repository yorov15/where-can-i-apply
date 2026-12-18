import { ESSAY_LESSONS, essayCourseRequirement } from './essay-course-v2.js';
import { safeHttpUrl } from '../lib/url.js';

const el = (tag, klass, value) => {
  const node = document.createElement(tag);
  if (klass) node.className = klass;
  if (value != null) node.textContent = value;
  return node;
};
const addSource = (box, url, label) => {
  const href = safeHttpUrl(url);
  if (!href) return;
  const source = el('a', null, label);
  source.href = href;
  source.target = '_blank';
  source.rel = 'noopener noreferrer';
  const line = el('p', null);
  line.append(source);
  box.append(line);
};
const numbered = (box, title, lines) => {
  const list = el('ol');
  for (const line of lines) list.append(el('li', null, line));
  box.append(el('h4', null, title), list);
};
const fieldKey = ({ goal, item, cycle }) => goal
  ? `${goal.id}:${item?.id ?? 'study-plan'}:${cycle?.year ?? 'practice'}` : 'practice';
const inMemory = new Map();

function progress(key) {
  if (inMemory.has(key)) return inMemory.get(key);
  try {
    const values = JSON.parse(sessionStorage.getItem(key) ?? '[]');
    return new Set(Array.isArray(values) ? values.filter(v => Number.isInteger(v) && v >= 0 && v < 6) : []);
  } catch { return new Set(); }
}
function remember(key, values) {
  inMemory.set(key, values);
  try { sessionStorage.setItem(key, JSON.stringify([...values])); } catch { /* Отметки остаются до перезагрузки. */ }
}

export function mountEssayCourse(container, context = {}) {
  const fixed = Object.hasOwn(ESSAY_LESSONS, context.type) ? context.type : null;
  const choices = el('label', null, 'Тип текста');
  const select = el('select');
  for (const [type, lesson] of Object.entries(ESSAY_LESSONS)) {
    const option = el('option', null, lesson.title);
    option.value = type;
    select.append(option);
  }
  choices.append(select);
  const area = el('div');
  container.replaceChildren();
  if (!fixed) container.append(choices);
  container.append(area);
  const draw = type => {
    const lesson = ESSAY_LESSONS[type];
    if (!lesson) return;
    area.replaceChildren(el('h3', null, lesson.title),
      el('p', null, 'Отвечай на вопросы про себя. Здесь нет готового текста или места для личных сведений.'));
    const requirement = fixed && essayCourseRequirement(context);
    if (requirement) {
      if (requirement.cycle) area.append(el('p', null, requirement.cycle));
      if (context.item.scope) area.append(el('p', null, context.item.scope));
      area.append(el('p', null, requirement.limit ? `Объём по источнику: ${requirement.limit}.` : 'Объём не подтверждён. Сверь своё поле в форме.'));
      if (requirement.prompt) {
        area.append(el('p', null, requirement.fullPrompt ? 'Задание из источника' : 'Фрагмент задания. Полный вопрос смотри по ссылке.'));
        area.append(el('blockquote', null, requirement.prompt));
      } else {
        area.append(el('p', null, 'Точная формулировка не подтверждена. Открой своё поле в официальной форме.'));
      }
      if (requirement.requirements.length) numbered(area, 'Как читать это задание', requirement.requirements);
      addSource(area, requirement.source.url, 'Открыть проверенный источник программы');
    } else {
      area.append(el('p', null, 'Это тренировка. Лимит слов для твоего набора не подтверждён. Сверь форму, прежде чем писать для подачи.'));
      if (context.goal?.deadline?.state === 'closed') {
        area.append(el('p', null, 'Этот набор закрыт. Не переноси его формулировки и объём на следующий.'));
      }
      addSource(area, context.source?.url, 'Сверить официальный источник цели');
    }
    area.append(el('p', null, lesson.caution));
    addSource(area, lesson.reference?.url, lesson.reference?.title);
    numbered(area, 'Вопросы к себе', lesson.questions);
    numbered(area, 'Собери свой план текста', lesson.outline);
    const checks = [
      ...lesson.checks,
      'Ответ написан мной; я не придумал события или достижения.',
      'Я сверил язык, объём и все части вопроса в форме.',
      'Я перечитал именно ту версию, которую собираюсь подать.',
    ];
    const key = `nerio-essay-course-v2:${type}:${fieldKey(context)}`;
    const done = progress(key);
    const status = el('p');
    status.setAttribute('role', 'status');
    const refresh = () => { status.textContent = `Проверено: ${done.size} из ${checks.length}. Отметки не отправляют заявку.`; };
    area.append(el('h4', null, 'Проверь перед отправкой'));
    checks.forEach((line, index) => {
      const label = el('label', 'row');
      const check = el('input');
      check.type = 'checkbox';
      check.checked = done.has(index);
      check.addEventListener('change', () => {
        if (check.checked) done.add(index); else done.delete(index);
        remember(key, done);
        refresh();
      });
      label.append(check, document.createTextNode(line));
      area.append(label);
    });
    refresh();
    area.append(status, el('p', null, 'Галочки остаются в этой вкладке. В аккаунт и файл плана они не попадают.'));
  };
  select.addEventListener('change', () => draw(select.value));
  draw(fixed ?? select.value);
}
