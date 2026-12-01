// Короткое обучение по месту. Заставку из нескольких экранов перед сайтом
// люди пролистывают, не читая (NN/g, «Mobile-App Onboarding»), поэтому
// подсказка одна строка и появляется там, где нужна: на экране, куда
// человек попал впервые. «Понятно» убирает её навсегда на этом устройстве.
export const TIPS_KEY = 'nerio-tips';

export const TIPS = {
  answer: 'Это каталог. Сверху те, куда ты подходишь по условиям. Нажми на программу — увидишь срок и что собрать, а «В мой план» сохранит её у тебя.',
  program: 'Сверху — срок и что оплачивает программа. «В мой план» сохранит её, «Открыть сайт программы» ведёт на официальную страницу.',
  path: 'Здесь твой план: экзамены, документы и заявки. Сделал дело — отметь его. Не знаешь, с чего начать, — спроси Nero.',
};

// Без анкеты каталог никого не ставит выше: обещать «сверху подходящие» нельзя.
const GUEST_ANSWER = 'Это каталог. Нажми на программу — увидишь срок и что собрать, а «В мой план» сохранит её у тебя. Ответишь на вопросы — сверху встанут те, куда ты подходишь по условиям.';
export const tipText = (key, { hasAnswers }) => (key === 'answer' && !hasAnswers ? GUEST_ANSWER : TIPS[key]);

export function readSeen(storage = globalThis.localStorage) {
  try {
    const value = JSON.parse(storage.getItem(TIPS_KEY) ?? '[]');
    return new Set(Array.isArray(value) ? value : []);
  } catch {
    return new Set();
  }
}

export function markSeen(name, storage = globalThis.localStorage) {
  const seen = readSeen(storage);
  seen.add(name);
  try { storage.setItem(TIPS_KEY, JSON.stringify([...seen])); } catch { /* приватный режим: покажем ещё раз */ }
}

// Какую подсказку показать: экран сайта → ключ TIPS или null.
export function tipFor(screen, { hasPlan, seen, hash = '' }) {
  // Список стран и страна живут на экране программы, «Я» и Nero — на экране плана.
  if (hash === '#countries' || hash.startsWith('#country/') || hash === '#route/files' || hash === '#route/nero') return null;
  const key = screen === 'answer' ? 'answer'
    : screen === 'program' ? 'program'
      : screen === 'route' && hasPlan ? 'path' : null;
  return key && !seen.has(key) ? key : null;
}

export function renderTip(box, key, hasAnswers, onClose) {
  box.textContent = '';
  box.hidden = !key;
  if (!key) return;
  const text = document.createElement('span');
  text.textContent = `${tipText(key, { hasAnswers })} `;
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'link-button';
  close.textContent = 'Понятно';
  close.addEventListener('click', () => { onClose(key); box.hidden = true; });
  box.append(text, close);
}
