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
  };
}

export const localStorage = safeStorage();
