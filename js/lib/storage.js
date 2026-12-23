// Память браузера. Запрет cookie и часть встроенных браузеров не дают к ней
// обратиться: чтение localStorage бросает ошибку или возвращает null. Тогда
// записи живут до закрытия вкладки, а сайт об этом говорит (js/main.js).
export function safeStorage(scope = globalThis) {
  try {
    const real = scope.localStorage;
    if (real) { real.getItem('theme'); return real; }
  } catch { /* доступ запрещён */ }
  const data = new Map();
  return {
    temporary: true,
    getItem: key => data.get(key) ?? null,
    setItem(key, value) { data.set(key, String(value)); },
    removeItem(key) { data.delete(key); },
    keys: () => [...data.keys()],
  };
}

export const localStorage = safeStorage();

// «Очистить» стирает всё своё. Раньше ключи перечислялись по одному, и новые
// (вопросы к Nero, план занятий) оставались следующему человеку за этим
// компьютером. Остаётся только то, что не рассказывает об ученике: связь с
// аккаунтом закрывает сам выход, счётчики — дневной предел Nero.
const KEEP = ['nerio-sync', 'nerio-chat-usage', 'nerio-essay-usage'];
export function clearOwn(storage = localStorage) {
  try {
    const keys = storage.keys?.() ?? Object.keys(storage);
    for (const key of keys) if (/^(eligibility|nerio)-/.test(key) && !KEEP.includes(key)) storage.removeItem(key);
  } catch { /* приватный режим: стирать нечего */ }
}
