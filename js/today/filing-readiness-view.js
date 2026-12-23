import { formatDate, formatDue, plural } from '../lib/format.js';
import { countLine, RECOMMENDER_STATUSES } from '../application/recommenders-plan.js';
import { remember } from './today-view.js';
import { readinessProgress, READINESS_NOTE_LIMIT } from '../route/filing-readiness.js';

const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
};
const nameOf = audit => audit.name.split(' — ')[0];
const stageOf = audit => audit.stage === 'recommendation' ? 'отправки рекомендаций' : 'подачи заявки';
const link = (text, href) => { const node = el('a', null, text); node.href = href; return node; };
const OPTIONS = [
  ['unchecked', 'Не проверил'], ['pending', 'Ещё нет'], ['partial', 'Часть готова'],
  ['done', 'Проверил: всё готово'], ['na', 'Не нужно на этом этапе'],
];
const REQUIREMENT = {
  required: 'Сверь, кто уже отправил письмо и принято ли оно.',
  optional: 'Письмо по желанию. Если ты его выбрал, сверь, кто отправил и принято ли оно.',
  conditional: 'Письмо может быть нужно не всем. Проверь условие для своей подачи, а затем сверь, кто отправил.',
  'school-reference': 'Если подаёшься через школу, проверь, добавила ли она рекомендацию в UCAS. Если подаёшься самостоятельно, сверь порядок в UCAS.',
  'referee-contact': 'На этапе подачи нужен email рекомендателя в анкете. Самостоятельно загружать или отправлять письмо не нужно.',
  separate: 'У рекомендаций отдельный срок. Сверь его в расписании и следи за отдельной проверкой.',
  notRequired: 'В опубликованных условиях сказано, что рекомендация не нужна.',
  unknown: 'Не нашли подтверждённого требования. Открой условия для своего пути; отсутствие сведений не означает, что письмо не нужно.',
};
const FILE_LINES = {
  draft: item => `Версия ${item.lastNumber} сохранена как черновик. Отметки об отправке нет.`,
  'marked-sent': item => `Версия ${item.sentNumber} отмечена отправленной ${formatDate(item.sentOn)}; приём надо проверить отдельно.`,
  'other-cycle': item => `Есть отметка об отправке ${formatDate(item.sentOn)}, но она не подтверждает подачу в этом наборе.`,
};

// Догрузка данных перерисовывает неделю сразу после сохранения: ответ не должен пропасть.
let lastSaved = {};

function renderMaterialProgress(materials) {
  if (!materials.length) return null;
  const box = el('details', 'route-more');
  box.append(el('summary', null, 'Что отмечено в «Заявках»'));
  const list = el('ul', 'route-gaps');
  for (const item of materials) {
    const later = item.sentNumber && item.sentNumber !== item.lastNumber ? ` Версия ${item.lastNumber} сохранена отдельно.` : '';
    const row = el('li', null, `${item.title}: ${FILE_LINES[item.status](item)}${later}`);
    row.dataset.readinessMaterial = item.status;
    list.append(row);
  }
  box.append(list);
  return box;
}

function renderRecommendation(audit, people) {
  const section = el('div');
  const { need, count } = audit.recommendation;
  section.dataset.readinessRecommendation = need;
  const number = ['required', 'conditional', 'optional'].includes(need) ? countLine(count) : null;
  section.append(el('h5', 'route-step-title', 'Кто отправил рекомендацию'),
    el('p', 'route-detail', [REQUIREMENT[need], number ? `В условиях указано: ${number}.` : ''].filter(Boolean).join(' ')));
  if (['separate', 'referee-contact', 'notRequired', 'unknown'].includes(need)) return section;
  if (people.length) {
    const list = el('ul', 'route-gaps');
    for (const { name, status } of people) {
      const text = status === 'sent' ? 'отмечено: отправил(а); сверь приём и набор'
        : RECOMMENDER_STATUSES.find(([id]) => id === status)?.[1].toLowerCase();
      const row = el('li', null, `${name}: ${text}`);
      row.dataset.readinessSender = status;
      list.append(row);
    }
    section.append(list);
  } else section.append(el('p', 'route-detail', 'Отметок об отправке рекомендателем пока нет.'));
  const links = el('p', 'route-detail');
  links.append(link('Открыть список рекомендателей', '#route/recommenders'));
  section.append(links);
  return section;
}

function field(form, key, title, hint, saved, noteTitle) {
  const label = el('label', null, title);
  label.append(el('small', null, hint));
  const select = el('select');
  select.name = key;
  for (const [value, text] of OPTIONS.filter(([value]) => key !== 'contact' || !['na', 'partial'].includes(value))) {
    const option = el('option', null, text);
    option.value = value;
    select.append(option);
  }
  select.value = saved?.status ?? 'unchecked';
  label.append(select);
  form.append(label);
  if (!noteTitle) return;
  const noteLabel = el('label', null, noteTitle);
  const note = el('input');
  note.name = `${key}-note`;
  note.maxLength = READINESS_NOTE_LIMIT;
  note.value = saved?.note ?? '';
  note.placeholder = 'Только названия, без личных данных';
  const update = () => { noteLabel.hidden = note.disabled = select.value === 'na'; };
  select.addEventListener('change', update);
  update();
  noteLabel.append(note);
  form.append(noteLabel);
}

function renderAudit(audit, { routeState, today, handlers }) {
  const card = remember(el('details', 'route-more'), `audit:${audit.goalId}:${audit.stage}`);
  card.dataset.readinessAudit = audit.goalId;
  card.dataset.readinessDays = String(audit.daysBefore);
  card.dataset.readinessStage = audit.stage;
  card.append(el('summary', null, `${nameOf(audit)}: за ${audit.daysBefore} ${plural(audit.daysBefore, 'день', 'дня', 'дней')} до ${stageOf(audit)}, срок ${formatDue(audit.closes, audit.clock)}`));
  const source = audit.source ? link('Сверить официальный срок', audit.source) : null;
  const links = el('p', 'route-detail');
  if (source) {
    source.target = '_blank';
    source.rel = 'noopener';
    links.append(source, ' · ');
  }
  links.append(link('Условия программы', `#program/${encodeURIComponent(audit.goalId)}`));
  card.append(links);
  const progress = readinessProgress(audit, routeState, today);
  const rec = renderRecommendation(audit, progress.recommenders);
  if (audit.stage === 'recommendation') {
    card.append(el('p', 'route-detail', 'Загрузка и подписи самой заявки не относятся к этому сроку.'), rec);
    return card;
  }
  const form = el('form');
  const last = el('p', 'route-detail', progress.check
    ? `Последняя отметка: ${formatDate(progress.check.checkedOn)}. Проверь, не изменилось ли что-то.`
    : 'Отметь то, что уже сверил. Эти записи не отправляются вузу.');
  const fields = progress.check?.fields;
  form.append(last);
  field(form, 'files', 'Что загружено или отправлено',
    'Сверь статус в кабинете или в инструкции к пакету. Сохранённый файл сам по себе не отправлен.', fields?.files, 'Какие материалы уже отправлены');
  const materials = renderMaterialProgress(progress.materials);
  if (materials) form.append(materials);
  field(form, 'signatures', 'Что подписано', 'Сверь подписи только там, где их требуют.', fields?.signatures, 'Какие формы уже подписаны');
  form.append(rec);
  if (audit.recommendation.need === 'referee-contact') field(form, 'contact', 'Email рекомендателя',
    'Отметь, когда согласуешь адрес и проверишь его в анкете. Здесь сам адрес не нужен.', fields?.contact);
  const save = el('button', 'button button-quiet button-small', 'Сохранить отметки');
  const status = el('p', 'plan-status');
  status.setAttribute('role', 'status');
  const key = `${audit.goalId}:${audit.stage}:${today}`;
  if (lastSaved.key === key) status.textContent = lastSaved.text;
  form.append(save, status);
  form.addEventListener('submit', event => {
    event.preventDefault();
    const data = new FormData(form);
    const next = {};
    for (const id of ['files', 'signatures', 'contact']) if (data.has(id)) {
      next[id] = { status: data.get(id), ...(data.has(`${id}-note`) ? { note: data.get(`${id}-note`) } : {}) };
    }
    const response = handlers.onSaveReadiness(audit, { fields: next });
    status.textContent = response.message;
    lastSaved = { key, text: response.message };
    if (response.ok) last.textContent = `Последняя отметка: ${formatDate(today)}. Проверь, не изменилось ли что-то.`;
  });
  card.append(form);
  return card;
}

export function renderReadiness(schedule, props) {
  const due = (schedule ?? []).filter(item => item.on === props.today);
  if (!due.length) return null;
  const box = el('section', 'route-week');
  box.dataset.readiness = '';
  box.append(el('h3', 'route-phase-title', 'Проверь готовность к сроку'));
  for (const audit of due) box.append(renderAudit(audit, props));
  return box;
}

export function renderFutureReadiness(schedule, today) {
  const future = (schedule ?? []).filter(item => item.on > today);
  if (!future.length) return null;
  const box = el('details', 'route-more');
  box.dataset.readinessUpcoming = '';
  box.append(el('summary', null, 'Когда сверить готовность к срокам'));
  const list = el('ul', 'route-gaps');
  for (const item of future) {
    list.append(el('li', null, `${formatDate(item.on)} · ${nameOf(item)}: проверка за ${item.daysBefore} ${plural(item.daysBefore, 'день', 'дня', 'дней')} до ${stageOf(item)}`));
  }
  box.append(list);
  return box;
}
