// Карточка «Аккаунт» в разделе «Я». Вход — обычная ссылка на /api/auth:
// никаких скриптов Google на странице нет.
import { isOldHost, loginHref, SITE_HOST } from '../lib/site.js';

const LOGIN_NOTES = {
  ok: 'Вход через Google прошёл.',
  cancel: 'Вход отменён.',
  off: 'Вход через Google пока не включён.',
  state: 'Вход не завершился. Попробуй ещё раз.',
  google: 'Google не подтвердил вход. Попробуй ещё раз.',
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

const when = iso => {
  const date = new Date(iso);
  return Number.isFinite(date.getTime()) ? date.toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : null;
};

// «1 декабря в 15:12» — когда план последний раз сошёлся с аккаунтом.
export const savedWhen = account => (account?.lastSync ? when(account.lastSync) : null);

export function loginNote(search) {
  const value = new URLSearchParams(search).get('login');
  return value && Object.hasOwn(LOGIN_NOTES, value) ? LOGIN_NOTES[value] : null;
}

const NOTICES = {
  deleted: 'Копию удалили на другом устройстве, поэтому здесь мы вышли из аккаунта. План в этом браузере на месте.',
  removed: 'Копия удалена с сервера, ты вышел. План в этом браузере на месте.',
  again: 'Пока ты выбирал, план в аккаунте изменился. Выбери ещё раз.',
};
const ERRORS = {
  net: 'Не получилось связаться с аккаунтом. Изменения сохранены в этом браузере и уйдут, когда связь появится.',
  storage: 'Браузер не дал сохранить копию: мало места. Освободи место и открой сайт заново.',
  route: 'План в аккаунте сохранён более новой версией сайта. Обнови страницу.',
};
const ASKS = {
  other: 'В этом браузере лежит план, сохранённый из другого аккаунта. Сам он в твой аккаунт не попадёт. Какой план оставить?',
  both: 'План есть и в этом браузере, и в аккаунте, и они разные. Какой оставить?',
  big: 'Объединить планы не вышло: записей больше предела. Какой план оставить?',
};

// Вопрос «какой план оставить». Без ответа ничего не отправляется.
function askButtons(account, { reason, hasServer }) {
  const box = el('div', 'journey-actions');
  const add = (text, choice, warning, quiet = true) => {
    const button = el('button', quiet ? 'button button-quiet' : 'button', text);
    button.type = 'button';
    button.addEventListener('click', () => { if (!warning || confirm(warning)) account.resolve(choice); });
    box.append(button);
  };
  if (reason === 'both') add('Объединить', 'merge', null, false);
  if (hasServer) add('Взять план из аккаунта', 'account', 'План и анкета в этом браузере заменятся планом из аккаунта. Если они нужны, сначала скачай их файлом ниже. Продолжить?');
  else add('Начать с пустого плана', 'account', 'План и анкета в этом браузере сотрутся. Если они нужны, сначала скачай их файлом ниже. Продолжить?');
  add('Оставить план из браузера', 'browser', hasServer ? 'План в аккаунте заменится планом из этого браузера. Продолжить?' : 'План из этого браузера сохранится в твоём аккаунте. Продолжить?');
  return box;
}

// account — объект из createAccount; note — текст после возврата от Google.
export function renderAccount(account, note = null) {
  const card = el('div', 'file-card');
  const draw = (current) => {
    card.replaceChildren();
    if (!current.enabled) { card.hidden = true; return; }
    card.hidden = false;
    card.append(el('h4', null, 'Аккаунт'));
    if (note) card.append(el('p', 'route-detail', note));
    if (NOTICES[current.notice]) card.append(el('p', 'route-detail', NOTICES[current.notice]));
    if (!current.user) {
      card.append(el('p', 'journey-meta', 'Войди через Google, и план с анкетой из этого браузера сохранятся в аккаунте и откроются на телефоне и компьютере. Без входа всё хранится только в этом браузере.'));
      const host = globalThis.location?.host ?? '';
      if (isOldHost(host)) card.append(el('p', 'route-warn', `Вход откроет ${SITE_HOST}. Записи из этого браузера туда сами не перейдут: сначала скачай файл ниже.`));
      const login = el('a', 'button', 'Войти через Google');
      login.href = loginHref(host);
      card.append(login);
      return;
    }
    const who = current.user.email ?? current.user.name ?? 'аккаунт Google';
    const synced = current.lastSync ? when(current.lastSync) : null;
    card.append(el('p', 'journey-meta', current.ask ? `Ты вошёл как ${who}.`
      : `Ты вошёл как ${who}. План и анкета сохраняются в аккаунте и открываются на любом устройстве, где ты войдёшь.`));
    if (current.error) card.append(el('p', 'route-warn', ERRORS[current.error] ?? ERRORS.net));
    if (current.ask) card.append(el('p', 'route-warn', ASKS[current.ask.reason]), askButtons(account, current.ask));
    else if (synced) card.append(el('p', 'route-detail', `Сохранено в аккаунте: ${synced}`));
    const logout = el('button', 'button button-quiet', 'Выйти');
    logout.type = 'button';
    logout.addEventListener('click', () => { note = null; account.logout(); });
    const remove = el('button', 'link-button', 'Удалить копию из аккаунта');
    remove.type = 'button';
    remove.addEventListener('click', async () => {
      if (!confirm('Удалить план и анкету с сервера? В этом браузере они останутся.')) return;
      note = (await account.removeCopy().catch(() => false)) ? null : 'Не получилось удалить. Попробуй позже.';
      draw(account.state());
    });
    card.append(logout, remove);
  };
  draw(account.state());
  // Экран перерисовывается целиком: старая карточка отписывается сама.
  let painted = false;
  const off = account.subscribe((current) => {
    if (card.isConnected) { painted = true; draw(current); } else if (painted) off();
  });
  return card;
}
