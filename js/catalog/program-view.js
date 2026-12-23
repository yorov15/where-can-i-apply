// Экран «Программа»: одна программа целиком. Список «Куда можно» даёт только
// строку, всё остальное — здесь: срок, что покрывает, взнос, что сделать,
// документы и источники. Данные берутся из тех же cardModel и extraFor, что и
// у списка, поэтому слова и числа на двух экранах не разойдутся.
import { evaluate } from './verdict.js';
import { matchedRules, programNext } from './program-fit.js';
import { deadlineState } from '../lib/deadline.js';
import { cardModel, extraFor } from './card-model.js';
import { PROGRAM_SIDE_STATES } from './wording.js';
import { feeOf, feeCell } from './cost.js';
import { renderFeeWaiver } from '../application/fee-waiver-view.js';
import { safeHttpUrl } from '../lib/url.js';
import { EXPLAIN_URL } from '../lib/config.js';
import { formatDate } from '../lib/format.js';
import { statusOf, goalProgress, PREP_LINE, progressLine } from '../lib/goal-status.js';
import { interviewEntry } from '../application/interview-view.js';
import { loadMaterials } from '../materials/materials-data.js';
import { MATERIAL_TYPES, NEED_LABELS } from '../portfolio/materials-plan.js';
import { countryHref } from './country-view.js';
import { plural } from '../lib/format.js';
import { countryName } from '../lib/countries.js';
import { countStep } from '../lib/count.js';
import {
  splitHeadline, kindLine, explainBlock, skeleton, reasonItem, planButton, bulletList, makeNode as el,
} from './render.js';

// Что в разделе условий — дело человека (собрать документы, подать), а что —
// справка о требованиях. Первое идёт под «Что нужно сделать», второе —
// в свёрнутые «Источники и точные требования».
const TODO_SECTIONS = new Set(['documents', 'steps']);

export function programRow(program, profile, today) {
  const verdict = evaluate(profile, program, today, { includePassed: true });
  return { program, verdict, matches: matchedRules(program, profile, verdict.passed),
    deadline: deadlineState(program.deadline, today) };
}

// Метка у шага: чья это работа. Состояния из PROGRAM_SIDE_STATES человек не
// закроет сам — их называет только вуз, поэтому «Уточнить у вуза».
export function stepTag(reason) {
  const state = reason.code.split('.')[1];
  if (PROGRAM_SIDE_STATES.has(state) || ['ask-school', 'verify-recognition'].includes(state)) return 'Уточнить у вуза';
  return reason.status === 'fail' ? 'Не хватает' : 'Проверить';
}

// На чём держится «Подходишь»: называем ровно то, что сверили с анкетой.
export function checkedLine(matches = []) {
  if (!matches.length) return 'Твоя анкета подходит под названные условия.';
  const names = matches.map((line) => (line.startsWith('Год выпуска') ? 'год выпуска' : line.split(':')[0].toLowerCase()));
  return `Твоя анкета подходит под названные условия. Сверили: ${names.join(', ')}.`;
}

// Что показать на экране. Чистая функция: тесты читают её, а не DOM.
export function programModel(row, details, today) {
  const extra = extraFor(details, row.program.id);
  const model = cardModel(row, extra, today);
  const { verdict, reason } = splitHeadline(model.headline);
  const loading = !model.hasDetails || model.conditionsPending || model.conditionsFailed;
  const applicationFee = loading ? null : feeOf(extra);
  const fee = loading ? null : feeCell(applicationFee);
  const lead = model.bucket === 'yes'
    ? `${checkedLine(row.matches)} Отбор проводит вуз.`
    : reason.charAt(0).toUpperCase() + reason.slice(1);
  return {
    model,
    verdict,
    lead,
    kind: kindLine(row.program),
    matches: row.matches ?? [],
    next: programNext(model),
    feeSource: applicationFee?.source ?? null,
    applicationFee,
    feeWaiver: extra?.feeWaiver ?? null,
    applyRoutes: (Array.isArray(extra?.applyChannel?.routes) ? extra.applyChannel.routes : [])
      .filter(route => route && typeof route.name === 'string' && route.name.trim()
        && (route.url === null || safeHttpUrl(route.url))),
    facts: [
      ['Срок подачи', model.deadlineLine],
      ['Что покрывает', model.coverageLine],
      ['Взнос за заявку', model.conditionsFailed || (!model.hasDetails && details?.status === 'failed') ? 'Не загрузился' : fee ?? 'Загружается…'],
    ],
    steps: model.reasons.map((reason) => ({ reason, tag: stepTag(reason) })),
    todo: model.sections.filter((section) => TODO_SECTIONS.has(section.key)),
    exact: model.sections.filter((section) => !TODO_SECTIONS.has(section.key)),
  };
}

function link(url, text, className) {
  const href = safeHttpUrl(url);
  if (!href) return null;
  const node = el('a', className, text);
  node.href = href;
  node.target = '_blank';
  node.rel = 'noopener';
  return node;
}

// Всё, что нужно не с первого взгляда, лежит в одинаковых строках: название и,
// если есть, сколько внутри. Открыл — прочитал — закрыл.
function fold(title, count) {
  const box = el('details', 'fold');
  box.append(el('summary', null, count ? `${title} · ${count}` : title));
  return box;
}

function exactBlock(view, model) {
  const box = fold('Остальные условия и источники');
  for (const section of view.exact) {
    box.append(el('h4', 'card-section-title', section.title), bulletList(section.items, 'card-list'));
  }
  if (model.more.notes.length) box.append(bulletList(model.more.notes, 'card-list'));
  if (model.more.attested.length) {
    box.append(
      el('p', 'reason-label', 'Не ограничивает — проверено по страницам программы:'),
      bulletList(model.more.attested, 'card-list muted'),
    );
  }
  if (view.feeSource) {
    const note = el('p', 'card-source', `Взнос проверен ${formatDate(view.feeSource.lastVerified)}. `);
    const reference = link(view.feeSource.url, 'Источник взноса');
    if (reference) note.append(reference);
    box.append(note);
  }
  if (model.source) {
    const foot = el('p', model.stale ? 'card-source stale' : 'card-source', `${model.source}. `);
    const source = link(model.sourceUrl, 'Источник');
    if (source) foot.append(source);
    box.append(foot);
  }
  return box;
}

// Что подготовить для заявки: эссе, рекомендации и прочее из data/materials/<id>.json.
// Файл едет отдельно и не у всех программ есть: нет файла — нет и раздела.
const TYPE = Object.fromEntries(MATERIAL_TYPES);
const NEED = Object.fromEntries(NEED_LABELS);
const NEED_ORDER = { required: 0, some: 1, optional: 2 };
const UNIT = {
  words: ['слова', 'слов'], chars: ['знака', 'знаков'], pages: ['страницы', 'страниц'],
  minutes: ['минуты', 'минут'], items: ['пункта', 'пунктов'],
};

export function materialLine(item) {
  // «Другое» ничего не называет: что это, скажет сам текст.
  if (item.type === 'other') return item.need === 'required' ? item.ru : `${NEED[item.need]}. ${item.ru}`;
  const parts = [TYPE[item.type] ?? item.type, NEED[item.need]?.toLowerCase()];
  if (item.count) parts.push(`${item.count} ${plural(item.count, 'штука', 'штуки', 'штук')}`);
  if (item.limit) {
    const [one, many] = UNIT[item.limit.unit];
    parts.push(`до ${item.limit.max} ${plural(item.limit.max, one, many, many)}`);
  }
  const head = parts.filter(Boolean).join(' · ');
  return head ? `${head[0].toUpperCase()}${head.slice(1)}. ${item.ru}` : item.ru;
}

// Обязательное названо прямо в заголовке и под документами: письмо или
// собеседование легко пропустить, если открыть только «Документы».
function materialsBlock(id, documents) {
  const box = el('details', 'fold');
  box.hidden = true;
  loadMaterials([id]).then((found) => {
    const file = found.get(id)?.file;
    if (!box.isConnected || !file?.items.length) return;
    const items = [...file.items].sort((a, b) => NEED_ORDER[a.need] - NEED_ORDER[b.need]);
    const must = [...new Set(items.filter((item) => item.need === 'required' && item.type !== 'other').map((item) => TYPE[item.type]))];
    const named = must.map((name) => name === 'CV' ? name : name.toLowerCase()).join(', ');
    if (named) documents?.append(el('p', 'route-detail', `Это не всё. Ещё нужно: ${named}. Подробности в следующем разделе.`));
    box.append(el('summary', null, named ? `Ещё нужно: ${named}` : `Эссе, рекомендации и другое · ${items.length}`), bulletList(items.map(materialLine), 'card-list'));
    const urls = [...new Set(items.map((item) => item.url))];
    const latest = items.map((item) => item.lastVerified).sort().at(-1);
    const foot = el('p', 'card-source', `Проверено ${formatDate(latest)}. `);
    urls.forEach((url, index) => {
      const reference = link(url, urls.length > 1 ? `Источник ${index + 1}` : 'Источник');
      if (!reference) return;
      if (index) foot.append(document.createTextNode(' · '));
      foot.append(reference);
    });
    box.append(foot);
    box.hidden = false;
  });
  return box;
}

// «Документы» и «Как подавать»: сначала шаги, потом куда подавать и откуда это известно.
function todoBlocks(view) {
  const boxes = view.todo.map((section) => {
    const box = fold(section.title, section.items.length);
    box.dataset.todo = section.key;
    box.append(bulletList(section.items, 'card-list'));
    return box;
  });
  if (!view.applyRoutes.length) return boxes;
  let box = boxes.find((node) => node.dataset.todo === 'steps');
  if (!box) boxes.push(box = fold('Как подавать'));
  for (const route of view.applyRoutes) {
    const item = el('p');
    item.append(link(route.url, route.name) ?? route.name, route.note ? `. ${route.note}` : '');
    box.append(item);
    const reference = link(route.source?.url, 'Источник');
    if (!reference) continue;
    const foot = el('p', 'card-source', `Проверено ${formatDate(route.source.lastVerified)}. `);
    foot.append(reference);
    box.append(foot);
  }
  return boxes;
}

// Ссылка на эту программу: на телефоне — меню «Поделиться», иначе копируем.
function shareButton(title, id) {
  const button = el('button', 'link-button', 'Поделиться ссылкой');
  button.type = 'button';
  button.addEventListener('click', async () => {
    const url = `${location.origin}${location.pathname}#program/${encodeURIComponent(id)}`;
    try {
      if (navigator.share) await navigator.share({ title, url });
      else { await navigator.clipboard.writeText(url); button.textContent = 'Ссылка скопирована'; }
      countStep('link-shared');
    } catch (error) {
      // Закрыл меню сам — молчим. Буфер недоступен — показываем ссылку,
      // чтобы её можно было скопировать руками, а не жать кнопку впустую.
      if (error?.name === 'AbortError') return;
      const field = document.createElement('input');
      field.readOnly = true;
      field.value = url;
      field.setAttribute('aria-label', 'Ссылка на программу — скопируй её');
      button.replaceWith(field);
      field.focus();
      field.select();
    }
  });
  return button;
}

// Что проверить самому: по строке на условие. Что уже совпало — отдельной строкой.
function fitBlock(view) {
  const boxes = view.steps.map(({ reason, tag }) => {
    const box = fold(`${reason.title}: ${tag.charAt(0).toLowerCase()}${tag.slice(1)}`);
    box.append(reasonItem(reason));
    return box;
  });
  if (view.next.kind === 'profile') {
    const form = el('a', 'link-button', 'Дополнить анкету');
    form.href = '#profile';
    boxes.push(form);
  }
  if (view.matches.length) {
    const box = fold('Совпало с анкетой', view.matches.length);
    box.append(bulletList(view.matches, 'card-list'));
    boxes.push(box);
  }
  const section = el('section');
  section.append(el('h3', 'program-section', 'Что дальше'));
  if (view.next.kind !== 'catalog') section.append(el('p', 'route-detail', view.next.detail));
  section.append(...boxes);
  return section;
}

// Одно главное действие — добавить в план. Если приём закрыт или условие не
// совпало, та же кнопка остаётся, но не главной.
function actionsBlock(props, view, id) {
  const { plan, route, routeState, guest } = props;
  const { model } = view;
  const planned = plan.ids.includes(id);
  const box = el('div', 'program-actions');
  const actions = el('div', 'today-actions');
  if (planned) {
    const open = el('a', 'button button-small', 'Открыть в плане');
    open.href = '#route/applications';
    actions.append(open);
  }
  const toggle = planButton(id, plan);
  if (!planned && !model.closed && (guest || model.bucket !== 'no')) toggle.classList.remove('button-quiet');
  actions.append(toggle);
  const site = link(model.applyUrl ?? model.sourceUrl, 'Сайт программы', 'link-button');
  if (site) actions.append(site);
  if (guest) {
    const check = el('a', 'link-button', 'Проверить по анкете');
    check.href = '#profile';
    actions.append(check);
  }
  box.append(actions);
  if (planned && route?.goals.some(goal => goal.id === id)) {
    box.append(el('p', 'route-goal-meta', route.goals.find(goal => goal.id === id).prepOnly ? PREP_LINE : progressLine(goalProgress(route, id), statusOf(routeState, id))));
  }
  return box;
}

// props: { row, loading, details, plan, route, routeState, today, countryTotal, guest, handlers }.
// row — null, пока программу ищем, или когда такой нет.
// Экран перерисовывают догрузка, синхронизация и вторая вкладка: раскрытое
// человеком остаётся раскрытым, пока он на той же программе.
export function renderProgram(root, props) {
  const id = props.row?.program.id ?? '';
  const opened = id && root.dataset?.programId === id
    ? new Set([...root.querySelectorAll('details[open] > summary')].map((node) => node.textContent)) : new Set();
  paintProgram(root, props);
  if (root.dataset) root.dataset.programId = id;
  if (opened.size) for (const node of root.querySelectorAll('details:not([open]) > summary')) {
    if (opened.has(node.textContent)) node.parentElement.open = true;
  }
}

function paintProgram(root, props) {
  const { row, loading, details, today, handlers } = props;
  root.textContent = '';

  const back = el('button', 'link-button', '← Назад');
  back.type = 'button';
  back.addEventListener('click', handlers.onBack);
  root.append(back);

  if (!row) {
    root.append(loading ? skeleton('Программа загружается…') : el('p', 'empty', 'Такой программы на сайте нет. Вернись к списку и выбери из него.'));
    return;
  }

  const view = programModel(row, details, today);
  const { model } = view;
  const id = row.program.id;

  root.append(el('h2', 'program-title', model.title));
  if (view.kind) root.append(el('p', 'card-meta', view.kind));
  if (!props.guest) {
    // Заголовок вердикта, причина и что с ней делать — одним абзацем.
    const lead = el('p', 'program-lead');
    lead.append(el('strong', `card-verdict ${model.bucket}`, view.verdict), ` ${view.lead}`);
    root.append(lead);
  }

  const facts = el('dl', 'facts');
  for (const [name, value] of view.facts) {
    const cell = el('div');
    cell.append(el('dt', null, name), el('dd', null, value));
    facts.append(cell);
  }
  // На широком экране сроки, деньги и кнопки стоят справа и не уезжают.
  const aside = el('div', 'program-aside');
  aside.append(facts, actionsBlock(props, view, id));
  root.append(aside);

  if (!props.guest) root.append(fitBlock(view));
  if (model.conditionsFailed) {
    root.append(el('p', 'details-state', 'Условия программы не загрузились. Проверь интернет и обнови страницу.'));
  }
  if (!model.hasDetails) {
    if (details.status === 'failed') {
      const failed = el('p', 'details-state', 'Подробности не загрузились. Проверь интернет. ');
      const retry = el('button', 'button button-small', 'Попробовать ещё раз');
      retry.type = 'button';
      retry.addEventListener('click', () => details.retry());
      failed.append(retry);
      root.append(failed);
    } else {
      root.append(skeleton('Подробности загружаются…'));
    }
  }
  const todo = el('section');
  const boxes = todoBlocks(view), documents = boxes.find((box) => box.dataset.todo === 'documents');
  const materials = materialsBlock(id, documents);
  todo.append(el('h3', 'program-section', model.closed ? 'Что требовалось для подачи' : 'Что подготовить'),
    ...boxes.flatMap((box) => box === documents ? [box, materials] : [box]), ...(documents ? [] : [materials]), interviewEntry(id));
  const waiver = renderFeeWaiver(view.feeWaiver, view.applicationFee, model.title, today);
  if (waiver) {
    waiver.className = 'fold';
    todo.append(waiver);
  }
  todo.append(exactBlock(view, model));
  root.append(todo);

  if (EXPLAIN_URL && !props.guest) root.append(explainBlock(model));
  const links = el('div', 'today-actions');
  const code = row.program.hostCountry;
  if (code && props.countryTotal) {
    const country = el('a', 'link-button', `Все программы: ${countryName(code)}`);
    country.href = countryHref(code);
    links.append(country);
  }
  links.append(shareButton(model.title, id));
  root.append(links);
}
