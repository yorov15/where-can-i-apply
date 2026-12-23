// «Вспомнить по вопросам» под списком записей: один вопрос за раз, «да» —
// черновик из трёх строк. Саму запись дополняют в списке (portfolio-view.js).
import { PROOF_KINDS, answerSurvey, portfolioOf } from './portfolio.js';
import { INVENTORY, nextQuestion, surveyProgress } from './portfolio-inventory.js';

const el = (tag, cls, text) => { const node = document.createElement(tag); if (cls) node.className = cls; if (text != null) node.textContent = text; return node; };
const button = (text, cls, run) => { const node = el('button', cls, text); node.type = 'button'; node.addEventListener('click', run); return node; };

// Отложенные вопросы живут до перезагрузки, как черновики форм.
const skipped = new Set();
let open = null;

function input(form, title, name, { max, required = false, placeholder = '' }) {
  const label = el('label', null, title), field = el('input');
  field.name = name; field.maxLength = max; field.required = required; field.placeholder = placeholder;
  label.append(field); form.append(label); return field;
}

function draftForm(question, props, done) {
  const form = el('form', 'journey-form');
  const title = input(form, 'Как это назвать?', 'title', { max: 160, required: true, placeholder: question.title });
  input(form, 'Что делал лично ты? · необязательно', 'role', { max: 1000 });
  input(form, 'Когда и как долго? · необязательно', 'period', { max: 120, placeholder: 'Например: 2024 — сейчас, 3 часа в неделю' });
  const proof = el('fieldset', 'proof-pick');
  proof.append(el('legend', null, 'Чем можно подтвердить?'));
  for (const [code, text] of PROOF_KINDS) {
    const label = el('label', 'chip'), radio = el('input');
    radio.type = 'radio'; radio.name = 'proof'; radio.value = code; radio.checked = code === 'none';
    label.append(radio, document.createTextNode(text)); proof.append(label);
  }
  form.append(proof);
  const say = el('p', 'route-status'); say.setAttribute('role', 'status');
  const actions = el('div', 'ask-actions');
  const save = el('button', 'button', 'Сохранить черновик'); save.type = 'submit';
  actions.append(save, button('Отмена', 'button button-quiet', () => done(null)));
  form.append(actions, say);
  form.addEventListener('submit', event => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    const response = props.handlers.onSaveExperience({ ...data, id: crypto.randomUUID(), kind: question.kind, goals: [] });
    say.textContent = response.message;
    if (!response.ok) return;
    const answered = answerSurvey(props.handlers.getRouteState(), question.id, 'yes');
    if (answered) props.handlers.onSavePortfolio(answered, response.message);
    done(`Черновик «${data.title.trim()}» сохранён.`);
  });
  queueMicrotask(() => title.focus());
  return form;
}

function askCard(props, portfolio, redraw, saved) {
  const question = nextQuestion(portfolio, skipped);
  const card = el('div', 'ask-card');
  const { answered, total } = surveyProgress(portfolio);
  if (!question) {
    card.append(el('p', 'ask-count', answered === total ? `Все ${total} вопросов пройдены` : 'Отложенные вопросы — до следующего раза'));
    card.append(el('p', 'ask-question', 'Если вспомнишь ещё что-то, добавь запись вручную.'));
    const again = button('Пройти вопросы заново', 'link-button', () => {
      skipped.clear();
      const next = answerSurvey(props.handlers.getRouteState(), null);
      if (next) props.handlers.onSavePortfolio(next, 'Вопросы снова открыты. Готовые записи остались.');
      redraw('Вопросы снова открыты. Готовые записи остались.');
    });
    card.append(again);
    return card;
  }
  const number = INVENTORY.indexOf(question) + 1;
  card.append(el('p', 'ask-count', `Вопрос ${number} из ${total}`), el('p', 'ask-question', question.question), el('p', 'journey-meta', question.hint));
  const actions = el('div', 'ask-actions');
  const yes = button('Да, есть', 'button', () => {
    actions.replaceWith(draftForm(question, props, message => { if (message) saved(message); redraw(''); }));
  });
  const no = button('Нет', 'button button-quiet', () => {
    const next = answerSurvey(props.handlers.getRouteState(), question.id, 'no');
    const response = next ? props.handlers.onSavePortfolio(next, 'Вопрос убран.') : { ok: false, message: 'Не удалось сохранить ответ.' };
    redraw(response.ok ? '' : response.message);
  });
  const later = button('Отложить', 'link-button', () => { skipped.add(question.id); redraw(''); });
  actions.append(yes, no, later);
  card.append(actions);
  return card;
}

export function renderQuestions(props, onSaved) {
  const box = el('details', 'journey-edit'), slot = el('div');
  box.dataset.inventory = '';
  box.append(el('summary', null, 'Вспомнить опыт по вопросам'), slot);
  // Записей ещё нет — вопросы и есть первый шаг, поэтому сразу раскрыты.
  box.open = open ?? !portfolioOf(props.handlers.getRouteState()).experiences.length;
  box.addEventListener('toggle', () => { if (box.isConnected) open = box.open; });
  function draw(message = '') {
    const say = el('p', 'route-status', message); say.setAttribute('role', 'status');
    slot.replaceChildren(askCard(props, portfolioOf(props.handlers.getRouteState()), draw, onSaved), say);
  }
  draw();
  return box;
}
