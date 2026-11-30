// Запускает загрузку индекса сразу, пока качаются модули: раньше fetch начинался
// только когда main.js скачан и разобран, и на медленной сети данные ждали
// всю очередь скриптов. Классический скрипт без зависимостей: его можно
// поставить в начало <head>. data.js забирает этот запрос и очищает ссылку.
globalThis.__nerioIndex = fetch('data/index.json', { cache: 'no-cache' }).catch(() => null);

// Лендинг лежит в HTML и виден сразу. Кто пришёл по ссылке на раздел или уже
// бывал здесь, видеть его не должен: прячем, пока экран не выберет main.js.
(function () {
  var known = location.hash !== '';
  try {
    var plan = JSON.parse(localStorage.getItem('eligibility-route') || '{}') || {};
    var form = JSON.parse(localStorage.getItem('eligibility-profile') || '{}') || {};
    var sync = JSON.parse(localStorage.getItem('nerio-sync') || '{}') || {};
    known = known || Boolean((plan.goals && plan.goals.length) || (plan.portfolio && plan.portfolio.experiences && plan.portfolio.experiences.length) || form.citizenship || sync.on);
  } catch (e) { /* приватный режим: показываем лендинг */ }
  if (known) document.documentElement.setAttribute('data-known', '');
}());
