// Четыре раздела сайта: Неделя, Программы (анкета, каталог, страны, конкурсы),
// План (дела, заявки, портфолио) и Nero. «Я» — кружок в шапке: аккаунт, ответы,
// тема и справка. На телефоне вкладки — нижняя панель: большой палец достаёт до
// низа экрана. Те же вкладки стоят на отдельных страницах обычными ссылками на
// index.html. Решение Мурода 01.12.2026 (docs/decisions/0009-four-tabs.md).
//
// Выбор вкладки и буква — чистые функции, они покрыты тестом. setupTabbar только
// слушает нажатия и, как вся работа с DOM в проекте, тестами не покрыта.

// home — вкладка для пустого адреса: у вернувшегося там Неделя, а у нового
// человека — лендинг, где вкладка не горит.
export function activeTab(hash, home = null) {
  if (!hash) return home;
  if (hash === '#about') return null;
  if (hash === '#me' || hash.startsWith('#me/') || hash === '#route/files') return 'me';
  if (hash === '#nero' || hash === '#route/nero') return 'nero';
  if (hash === '#week' || hash === '#today' || hash.startsWith('#today/')) return 'home';
  for (const base of ['#plan', '#route']) {
    if (hash === base || hash.startsWith(`${base}/`)) return 'plan';
  }
  return 'programs';
}

// Первая буква имени, а без имени — почты. Не вошёл — пусто, стоит значок.
export function meLetter(user) {
  const text = [user?.name, user?.email].map((value) => String(value ?? '').trim()).find(Boolean) ?? '';
  return ([...text][0] ?? '').toLocaleUpperCase('ru');
}

// bar — панель, me — кружок «Я»; hash говорит, что сейчас на экране;
// go(name) переключает экран; watch — узел, нажатия в котором меняют фильтр.
export function setupTabbar({ bar, me, hash, go, watch, home = () => null }) {
  const tabs = [...bar.querySelectorAll('[data-tab]'), me];
  const letter = me.querySelector('.me-letter');

  const sync = () => {
    const now = activeTab(hash(), home());
    for (const tab of tabs) {
      if (tab.dataset.tab === now) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    }
  };

  for (const tab of tabs) {
    tab.addEventListener('click', (event) => {
      event.preventDefault();
      go(tab.dataset.tab);
      sync();
    });
  }
  // Фильтр меняется своим обработчиком на кнопке; мы стоим выше и успеваем после него.
  watch?.addEventListener('click', sync);

  return {
    sync,
    setUser(user) { letter.textContent = meLetter(user); },
    show(on) { bar.hidden = !on; me.hidden = !on; },
  };
}
