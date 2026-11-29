// Три раздела сайта: Программы (анкета, каталог, страны, конкурсы), Мой план
// (Сегодня и дела по целям) и Я (профиль, файлы, настройки). Справка — не
// вкладка, а ссылка «?» рядом с кнопкой темы. На телефоне это нижняя панель:
// большой палец достаёт до низа экрана. Та же панель стоит на отдельных
// страницах, там вкладки — обычные ссылки на index.html. Решение Мурода
// 29.11.2026, этап 1 перестройки.
//
// Выбор вкладки — чистая функция, она покрыта тестом. setupTabbar только
// слушает нажатия и, как вся работа с DOM в проекте, тестами не покрыта.

// home — вкладка для пустого адреса: у вернувшегося с целями там «Сегодня»,
// то есть «Мой план», а у нового человека — главная, где вкладка не горит.
export function activeTab(hash, home = null) {
  if (!hash) return home;
  if (hash === '#start') return null;
  if (hash === '#me' || hash.startsWith('#me/') || hash === '#route/files') return 'me';
  if (hash.startsWith('#plan') || hash === '#today' || hash.startsWith('#today/')) return 'plan';
  if (hash === '#route' || hash.startsWith('#route/')) return 'plan';
  return 'programs';
}

// bar — сама панель; hash и bucket говорят, что сейчас на экране;
// go(name) переключает экран; watch — узел, нажатия в котором меняют фильтр.
export function setupTabbar({ bar, hash, go, watch, home = () => null }) {
  const tabs = [...bar.querySelectorAll('[data-tab]')];
  const count = bar.querySelector('.tab-count');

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
    setPlanCount(n) { count.textContent = n > 0 ? String(n) : ''; },
    show(on) { bar.hidden = !on; },
  };
}
