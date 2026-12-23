import { essayDraft, essayCount, essayCourseStages, essayOutline } from './essay.js';
import { safeHttpUrl } from '../lib/url.js';
import { formatDate } from '../lib/format.js';

const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
};
function sourceLink(source, label) {
  const url = safeHttpUrl(source?.url);
  if (!url) return null;
  const link = el('a', null, label ?? (source.lastVerified ? `Источник · проверено ${formatDate(source.lastVerified)}` : 'Открыть требования программы'));
  link.href = url; link.target = '_blank'; link.rel = 'noopener';
  return link;
}

const STUDY_PLAN = { 'csc-china': 'csc', 'gks-korea': 'gks', 'mext-japan': 'mext' };
const FIT_FIELDS = {
  'columbia-university': 'why-columbia',
  'duke-kunshan': 'dku-required',
  'duke-university': 'duke-fit',
  'uchicago': 'why-uchicago',
  'rice-university': 'rice-experience',
};
// Точные идентификаторы: короткий ответ о себе и вопрос о выборе вуза — не одно поле.
const fieldLesson = (goalId, field) => field === 'common-app' ? 'personal'
  : field === 'ucas-personal-statement' ? 'europe'
    : FIT_FIELDS[goalId] === field ? 'why-us' : null;

const openedGuides = new Set();
export function essayCourseGuide(context = {}, { startOpen = false } = {}) {
  const key = context.goal ? `${context.goal.id}:${context.item?.id ?? context.type}` : 'all';
  const details = el('details', 'route-more');
  details.dataset.essayCourse = key;
  details.open = startOpen || openedGuides.has(key);
  details.append(el('summary', null, context.goal ? 'Разобрать этот тип текста' : 'Как писать: примеры и советы по типам текста'));
  const slot = el('div');
  details.append(slot);
  let loading = false;
  async function load() {
    if (!details.open || !details.isConnected || loading) return;
    loading = true;
    slot.textContent = 'Открываю курс…';
    try {
      const { mountEssayCourse } = await import('./essay-course-v2-view.js');
      if (details.isConnected) mountEssayCourse(slot, context);
    } catch {
      slot.textContent = 'Курс не загрузился. Закрой и открой его ещё раз.';
      loading = false;
    }
  }
  details.addEventListener('toggle', () => {
    if (!details.isConnected) return;
    if (details.open) openedGuides.add(key); else openedGuides.delete(key);
    load();
  });
  if (details.open) queueMicrotask(load);
  return details;
}

function textField(goal, item, onSaveVersion, onVersionSaved, info, today) {
  const field = el('details', 'route-more');
  field.dataset.essayField = item.id;
  field.append(el('summary', null, item.title));
  if (item.scope) field.append(el('p', 'route-detail', item.scope));
  field.append(el('p', 'route-detail', item.language ? `Язык ответа: ${item.language}.` : 'Язык ответа не подтверждён. Сверь форму.'));
  if (item.worksheet === false) {
    if (item.guidanceOnly) {
      if (item.excerpt) field.append(el('blockquote', null, item.excerpt));
      for (const note of item.requirements ?? []) field.append(el('p', 'route-detail', note));
    } else {
      field.append(el('p', 'route-detail', 'Этот вопрос открой в официальной форме. Не записывай личные или семейные сведения в Nerio.'));
    }
    const link = sourceLink(item.source);
    if (link) field.append(link);
    return field;
  }
  if ((!item.guidanceOnly && item.prompt) || item.excerpt) {
    field.append(el('p', 'route-detail', item.excerpt ? 'Фрагмент задания из источника' : 'Задание из источника'));
    field.append(el('blockquote', null, item.prompt ?? item.excerpt));
  } else {
    field.append(el('p', 'route-detail', 'Точную формулировку вопроса не подтвердили. Смотри свою форму по ссылке.'));
  }
  const type = fieldLesson(goal.id, item.id);
  if (type && info.policy?.review !== 'blocked') field.append(essayCourseGuide({
    goal, item, type, cycle: info.cycle, today, source: item.source,
  }));
  const saved = essayDraft(goal.id, item.id);
  if (item.requirements?.length) {
    for (const [i, requirement] of item.requirements.entries()) {
      const line = el('label', 'row'), check = el('input');
      check.type = 'checkbox'; check.checked = saved.checks[i] === true;
      check.addEventListener('change', () => { saved.checks[i] = check.checked; });
      line.append(check, document.createTextNode(requirement)); field.append(line);
    }
  }
  const link = sourceLink(item.source);
  if (link) field.append(link);
  const label = el('label', null, 'Черновик для счётчика (необязательно)'), input = el('textarea');
  input.rows = 6; input.maxLength = 10000; input.autocomplete = 'off'; input.spellcheck = false;
  input.value = saved.text;
  label.append(input);
  field.append(label, el('p', 'route-detail', 'Текст не отправляется и исчезает при перезагрузке. Не вставляй личные данные.'));
  const count = el('p', 'route-detail');
  count.dataset.essayCount = '';
  const refresh = () => {
    const result = essayCount(input.value, item);
    count.textContent = result.text;
    count.className = result.over || result.under ? 'route-warn' : 'route-detail';
  };
  input.addEventListener('input', () => { saved.text = input.value; refresh(); });
  refresh();
  field.append(count);
  if (onSaveVersion) {
    const status = el('p', 'route-detail');
    status.setAttribute('role', 'status');
    const save = el('button', 'button button-quiet', 'Сохранить версию для заявки');
    save.type = 'button';
    save.addEventListener('click', () => {
      const result = onSaveVersion(goal.id, item, input.value);
      status.textContent = result.message;
      if (result.ok) onVersionSaved?.(goal.id, item.id);
    });
    field.append(save, el('p', 'route-detail',
      'Только по этой кнопке текст сохраняется в материалах и файле маршрута. Если включена синхронизация, он попадёт в копию аккаунта.'), status);
  }
  return field;
}

export function renderEssays(goals, specs, onRetry, { today, fallback = {}, onSaveVersion, onVersionSaved } = {}) {
  const entries = goals.filter(goal => Object.hasOwn(specs, goal.id) || fallback[goal.id] || Object.hasOwn(STUDY_PLAN, goal.id));
  if (!entries.length) return null;
  const section = el('section', 'route-main');
  section.dataset.essays = '';
  section.append(el('p', 'journey-meta', 'Программы из плана, которым нужен текст. Внутри задание, объём и место для черновика.'));
  for (const goal of entries) {
    const spec = specs[goal.id], info = essayOutline(spec, today);
    const box = el('details', 'fold');
    box.dataset.essayProgram = goal.id;
    box.append(el('summary', null, goal.name.split(' — ')[0]));
    if (!spec && Object.hasOwn(specs, goal.id)) {
      box.append(el('p', 'route-warn', 'Требования не загрузились.'));
      const retry = el('button', 'button button-quiet', 'Повторить загрузку');
      retry.type = 'button'; retry.addEventListener('click', onRetry); box.append(retry);
    }
    if (info.verified) {
      box.append(el('p', 'route-detail', info.cycle.label));
      box.append(el('p', 'route-detail', info.count == null ? 'Число текстов не подтверждено.'
        : `Обязательных текстов ${info.cycle.countScope ?? 'по источнику'}: ${info.count}.`));
      const alternative = info.cycle.alternativeRoute;
      if (alternative) {
        box.append(el('p', 'route-detail', alternative.note));
        const link = sourceLink(alternative.source, 'Правило для общей заявки с Duke University');
        if (link) box.append(link);
      }
    } else box.append(el('p', 'route-detail',
      'Для действующего набора не подтвердили задание, язык и объём. Открой требования программы. Не бери тему прошлого набора.'));
    if (info.policy?.review === 'blocked') {
      box.append(el('p', 'route-warn', info.policy.note));
      const link = sourceLink(info.policy.source, 'Правило программы');
      if (link) box.append(link);
    }
    if (!info.items.length) {
      const link = sourceLink(spec?.essayCycle?.source ?? spec?.essays?.[0]?.source ?? fallback[goal.id], 'Открыть официальные требования');
      if (link) box.append(link);
    }
    if (info.items.length || fallback[goal.id] || info.verified && info.cycle?.writing === true) {
      const steps = el('ol');
      for (const stage of essayCourseStages(spec, today)) {
        steps.append(el('li', null, `${stage.title}. ${stage.hint} Около ${stage.minutes} мин.`));
      }
      box.append(steps);
    }
    if (Object.hasOwn(STUDY_PLAN, goal.id) && info.policy?.review !== 'blocked') {
      box.append(essayCourseGuide({ goal, type: STUDY_PLAN[goal.id], source: fallback[goal.id] }));
    }
    for (const item of info.items) box.append(textField(goal, item, onSaveVersion, onVersionSaved, info, today));
    section.append(box);
  }
  return section;
}
