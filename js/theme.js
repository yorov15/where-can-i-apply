// Переключатель темы. Обычный скрипт (не модуль) и стоит в <head>: модуль
// выполняется после первой отрисовки, и тёмный выбор мигал бы светлым.
// CSP запрещает встроенные скрипты, поэтому это отдельный файл.
(function () {
  var KEY = 'theme';
  var root = document.documentElement;

  function stored() {
    try {
      var value = localStorage.getItem(KEY);
      return value === 'dark' || value === 'light' ? value : null;
    } catch (e) {
      return null;
    }
  }

  function current() {
    // По умолчанию светлая (решение Мурода 26.11.2026), тёмная — только по кнопке.
    return root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }

  var saved = stored();
  if (saved) root.setAttribute('data-theme', saved);

  document.addEventListener('DOMContentLoaded', function () {
    var button = document.getElementById('theme-toggle');

    // Кнопка называет то, что случится по нажатию, а не то, что включено сейчас.
    function paint() {
      var next = current() === 'dark' ? 'light' : 'dark';
      var name = next === 'dark' ? 'Тёмная' : 'Светлая';
      // Кнопка в «Я» перерисовывается вместе с разделом, поэтому ищем её каждый раз.
      Array.prototype.forEach.call(document.querySelectorAll('[data-theme-toggle]'), function (node) { node.textContent = name + ' тема'; });
      if (!button) return;
      button.setAttribute('data-to', next);
      button.textContent = name;
      button.setAttribute('aria-label', next === 'dark' ? 'Включить тёмную тему' : 'Включить светлую тему');
    }

    document.addEventListener('click', function (event) {
      if (!event.target.closest || !event.target.closest('#theme-toggle,[data-theme-toggle]')) return;
      var next = current() === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      try { localStorage.setItem(KEY, next); } catch (e) { /* режим без хранилища: тема живёт до закрытия вкладки */ }
      paint();
    });
    if (button) button.hidden = false;
    paint();
  });
})();
