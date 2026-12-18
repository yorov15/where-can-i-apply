// Запускает запросы сразу, пока качаются модули: раньше fetch начинался только
// когда main.js скачан и разобран, и на медленной сети данные ждали всю очередь
// скриптов. Классический скрипт без зависимостей: стоит в начале <head>.
// Каждый запрос один раз забирает takeEarly в js/shell/data.js.
(function () {
  var early = globalThis.__nerioEarly = {};
  function ask(path, init) { early[path] = fetch(path, init || { cache: 'no-cache' }).catch(function () { return null; }); }
  function read(key) { try { return JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch (e) { return {}; } }
  ask('data/index.json');

  var plan = read('eligibility-route');
  var form = read('eligibility-profile');
  var goals = Array.isArray(plan.goals) ? plan.goals : [];
  if (goals.length) {
    ask('data/route.json');
    goals.slice(0, 5).forEach(function (id) { ask('data/conditions/' + encodeURIComponent(id) + '.json'); });
  }
  // Кто вошёл: ответ нужен сразу, от него зависит, что показать.
  var login = /[?&]login=ok\b/.test(location.search);
  var signed = read('nerio-sync').on === true || login;
  if (signed) {
    document.documentElement.setAttribute('data-signed', '');
    ask('/api/account?do=status', { credentials: 'same-origin', cache: 'no-store' });
  }

  // Лендинг лежит в HTML и виден сразу. Кто пришёл по ссылке на раздел или уже
  // бывал здесь, видеть его не должен: прячем, пока экран не выберет main.js.
  var works = plan.portfolio && plan.portfolio.experiences && plan.portfolio.experiences.length;
  var mine = goals.length || works || form.citizenship;
  var html = document.documentElement;
  if (location.hash !== '' || mine || signed) html.setAttribute('data-known', '');

  // Главная: заголовок и заготовка видны до модулей (js/home-early.js).
  var from = '';
  try { from = sessionStorage.getItem('nerio-login-from') || ''; } catch (e) { /* приватный режим */ }
  var home = ['', '#today', '#week', '#welcome', '#start'].indexOf(location.hash) >= 0 || (login && /^#(login|signup)$/.test(from));
  if (home && mine) html.setAttribute('data-home', 'mine');
  else if (home && signed) html.setAttribute('data-home', 'wait');
}());
