// Путь нового человека: лендинг (пустой адрес) → экран аккаунта (#signup,
// #login) → анкета. Здесь только правила: кого куда вести и что показать.
// Без аккаунта сайт тоже работает — это тихая ссылка на экране аккаунта.
export const LOGIN_BACK_KEY = 'nerio-login-back';   // куда вернуть после входа
export const LOGIN_FROM_KEY = 'nerio-login-from';   // вход начат с экрана аккаунта
export const NOTE_OUT = 'Без аккаунта ответы остаются только на этом устройстве.';
export const NOTE_IN = 'Ответы и план сохраняются в твоём аккаунте.';

export const isAuth = hash => hash === '#signup' || hash === '#login';
// Пустой адрес — лендинг для нового человека; у остальных там Главная. #about
// показывает лендинг всем: у кого есть план, тот иначе его не увидит.
export const ABOUT = '#about';
export const isLanding = (hash, { hasAnswers, hasGoals, hasWorks, signedIn = false }) => hash === ABOUT
  || (hash === '' && !hasAnswers && !hasGoals && !hasWorks && !signedIn);

// known — сервер уже ответил; hint — раньше здесь входили. До ответа ссылку
// видит тот, кто не входил: иначе она появлялась бы с задержкой.
export const showLogin = (state, { known, hint }) => !state?.user && (known ? Boolean(state?.enabled) : !hint);
// Пока сайт ждёт ответа «какой план оставить», обещать синхронизацию рано.
export const loginLine = state => (state?.enabled && state.user && !state.ask ? NOTE_IN : NOTE_OUT);

// Адрес, на который можно вернуть: только свой, без разметки; сам экран
// аккаунта возвратом не считается.
export const safeBack = saved => (typeof saved === 'string' && /^#[\w/%.:~-]+$/.test(saved) && !isAuth(saved) ? saved : null);

// Человек с аккаунтом оказался на лендинге или на экране входа: куда его
// вести. null — ждём, пока сайт сверит план с аккаунтом.
export function afterLogin(state, { back = null } = {}) {
  if (!state?.user) return null;
  if (state.ask || state.error) return '#me';
  if (!state.ready) return null;
  return safeBack(back) ?? '#today';
}

const AUTH_TEXT = {
  '#signup': ['Создай аккаунт', 'План, сроки и анкета будут и на телефоне, и на компьютере.', 'Уже есть аккаунт?', 'Войти', '#login'],
  '#login': ['С возвращением', 'Войди, и план откроется на этом устройстве.', 'Ещё нет аккаунта?', 'Создать аккаунт', '#signup'],
};

export function paintAuth(root, hash, { note = null, waiting = false, off = false } = {}) {
  const [title, lead, ask, link, href] = AUTH_TEXT[hash] ?? AUTH_TEXT['#signup'];
  const set = (name, text) => {
    const node = root.querySelector(`[data-auth="${name}"]`);
    if (node.textContent !== text) node.textContent = text;
    return node;
  };
  // off — сервер ответил, что входа нет: кнопки Google не будет, и звать в аккаунт нечестно.
  set('title', waiting ? 'Открываю твой план…' : off ? 'Вход сейчас недоступен' : title);
  set('lead', waiting ? 'Сверяю этот браузер с аккаунтом.' : off ? 'Попробуй позже или продолжи без аккаунта.' : lead);
  set('ask', ask);
  set('switch', link).setAttribute('href', href);
  set('note', note ?? '').hidden = !note || waiting;
  root.querySelector('[data-auth="actions"]').hidden = waiting;
}

export function paintLogin(root, state, when) {
  const show = showLogin(state, when);
  for (const node of root.querySelectorAll('[data-login]')) node.hidden = !show;
  for (const note of root.querySelectorAll('[data-login-note]')) note.textContent = loginLine(state);
}
