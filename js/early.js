// Запускает запросы сразу, пока качаются модули: раньше fetch начинался только
// когда main.js скачан и разобран, и на медленной сети данные ждали всю очередь
// скриптов. Классический скрипт без зависимостей: стоит в начале <head>.
// Каждый запрос один раз забирает takeEarly в js/shell/data.js.
(function () {
  var early = globalThis.__nerioEarly = {};
  var requested = new Set();
  function ask(path, init) {
    if (requested.has(path)) return null;
    requested.add(path);
    return early[path] = fetch(path, init || { cache: 'no-cache' }).catch(function () { return null; });
  }
  // Берём копию, чтобы app и ранний поиск зависимостей не делили один body.
  function inspect(request, use) {
    if (request) request.then(function (res) { if (res && res.ok) return res.clone().json(); })
      .then(function (value) { if (value) use(value); }).catch(function () {});
  }
  function prep(folder, code) {
    if (typeof code === 'string' && /^[a-z0-9-]+$/.test(code)) ask('data/prep/' + folder + code + '.json');
  }
  function read(key) { try { return JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch (e) { return {}; } }
  // На прямой ссылке качаем именно нужный экран до разбора всего приложения.
  function hint(path) {
    var link = document.createElement('link');
    link.rel = 'modulepreload';
    link.href = path;
    document.head.append(link);
  }
  var hash = location.hash;
  if (/^#(?:plan|route)(?:\/|$)/.test(hash) || hash === '#nero' || (hash !== '#me/profile' && /^#me(?:\/|$)/.test(hash))) {
    hint('js/route/route-view.js');
    hint('js/guide/glossary-view.js');
  } else if (hash.indexOf('#program/') === 0) {
    hint('js/catalog/program-view.js');
    hint('js/guide/glossary-view.js');
  }

  var plan = read('eligibility-route');
  var form = read('eligibility-profile');
  var goals = Array.isArray(plan.goals) ? plan.goals.slice(0, 5).filter(function (id) { return typeof id === 'string'; }) : [];
  var week = ['', '#today', '#week', '#welcome', '#start'].indexOf(hash) >= 0;
  var fast = null;
  try {
    var meta = JSON.parse(localStorage.getItem('nerio-sync') || '{}');
    if (['', '#today', '#week'].indexOf(hash) >= 0 && !new URLSearchParams(location.search).has('login')
      && meta && typeof meta === 'object' && !Array.isArray(meta) && Object.keys(meta).length === 0
      && plan.version === 2 && !plan.migrationNotice && form.citizenship
      && Array.isArray(plan.goals) && plan.goals.length > 0 && plan.goals.length <= 8
      && new Set(plan.goals).size === plan.goals.length
      && plan.goals.every(function (id) { return typeof id === 'string' && /^[a-z0-9-]+$/.test(id); })) {
      var packets = Object.fromEntries(plan.goals.map(function (id) {
        return [id, ask('data/week/v1/' + id + '.json?fresh=1', {cache:'no-store', credentials:'omit', redirect:'error'})];
      }));
      fast = globalThis.__nerioFastWeek = {
        ids:plan.goals, packets:packets, hash:hash,
        profile:localStorage.getItem('eligibility-profile'), route:localStorage.getItem('eligibility-route'),
      };
      // Общие материалы уже в очереди, пока браузер разбирает HTML.
      // Проверку версии и выбор общего файла выполняет тот же загрузчик.
      fast.packetController = new AbortController();
      fast.packetData = import('./shell/week-data.js').then(function (module) {
        return module.loadWeekPackets(fast.ids, {preloaded:fast.packets,signal:fast.packetController.signal});
      }).catch(function () { return null; });
      // Только импорты первого дела. Без этого парсер раскрывает граф по слоям.
      [
        'app-entry.js',
        'shell/week-data.js',
        'today/week-start-view.js',
        'lib/dates.js',
        'lib/deadline.js',
        'lib/format.js',
        'lib/url.js',
        'lib/goal-status.js',
        'profile/profile.js',
        'route/route-state.js',
        'lib/limits.js',
        'route/school-week.js',
        'exams/study-plan.js',
        'exams/course-library.js',
        'route/filing-readiness.js',
        'application/application-plan.js',
        'application/after-submission.js',
        'application/visa-guides.js',
        'application/recommenders-plan.js',
        'portfolio/portfolio-state.js',
        'portfolio/portfolio-work-state.js',
        'portfolio/portfolio-learning-state.js',
        'application/interview-plan.js',
        'portfolio/spotlight.js',
        'application/application-notes.js',
        'today/week-kernel.js',
        'catalog/agenda-schedule.js',
        'exams/exam-plan.js',
        'route/route-combined.js',
        'route/route-core.js',
        'catalog/verdict.js',
        'catalog/rules.js',
        'lib/scales.js',
        'catalog/wording.js',
        'catalog/cost.js',
        'catalog/card-extra.js',
        'application/document-course.js',
        'lib/countries.js',
        'route/personal-plan-core.js',
        'application/essay-plan.js',
        'route/week-priority.js',
        'route/goal-roles.js',
        'lib/majors.js',
        'lib/priority.js',
        'route/week-task-copy.js',
        'route/plan-history.js',
        'route/language-readiness.js',
        'route/document-queue.js',
        'route/plan-constraints.js',
        'lib/task-key.js',
        'today/weekly-core.js',
        'today/week-heading.js',
        'today/week-why.js',
      ].forEach(function (path) { hint('js/' + path); });
    }
  } catch (e) { /* Нет проверенного локального маршрута. */ }
  function legacyData() {
    ask('data/index.json', {cache:'no-cache', priority:'high'});
    var needPrep = week || hash.indexOf('#today/work/') === 0;
    if (goals.length) {
      var route = ask('data/route.json');
      if (needPrep) inspect(route, function (data) {
        var prepared = Array.isArray(data.prepared) ? data.prepared : [];
        var essayIds = Array.isArray(data.essayPrograms) ? data.essayPrograms : [];
        goals.forEach(function (id) {
          var goal = prepared.find(function (entry) { return entry && entry.id === id; });
          if (goal && Array.isArray(goal.tests)) goal.tests.forEach(function (code) { prep('exams/', code); });
          if ((goal && goal.hasEssays) || essayIds.indexOf(id) >= 0) prep('', id);
        });
      });
      goals.forEach(function (id) {
        var conditions = ask('data/conditions/' + encodeURIComponent(id) + '.json');
        if (needPrep) inspect(conditions, function (data) {
          if (!Array.isArray(data.textConditions)) return;
          data.textConditions.forEach(function (condition) {
            if (!condition) return;
            prep('docs/', condition.doc);
            if (Array.isArray(condition.docExtras)) condition.docExtras.forEach(function (extra) {
              if (extra) prep('docs/', extra.code);
            });
          });
        });
      });
    }
  }
  if (fast) fast.legacyData = legacyData;
  else {
    legacyData();
    document.addEventListener('DOMContentLoaded', function () {
      var preloads = document.getElementById('app-module-preloads');
      if (preloads && !preloads.dataset.active) {
        preloads.dataset.active = 'true';
        document.head.append(preloads.content.cloneNode(true));
      }
    }, {once:true});
  }
  // Кто вошёл: ответ нужен сразу, от него зависит, что показать.
  var login = /[?&]login=ok\b/.test(location.search);
  var signed = read('nerio-sync').on === true || login;
  if (signed) {
    document.documentElement.setAttribute('data-signed', '');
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
  var home = week || (login && /^#(login|signup)$/.test(from));
  if (home && signed) html.setAttribute('data-home', 'wait');
  else if (home && mine) html.setAttribute('data-home', 'mine');
  var preview = false;
  try { preview = home && mine && localStorage.getItem('nerio-home') !== null; } catch (e) { /* нет копии */ }
  if (fast || signed || preview) ask('/api/account?do=status', { credentials: 'same-origin', cache: 'no-store' });
}());
