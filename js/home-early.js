// Копия первых строк Недели видна ещё до модулей. Только гостю, только
// из текущего состояния браузера, только после ответа сервера «нет входа».
(function () {
  var KEY = 'nerio-home';
  var PROFILE = 'eligibility-profile';
  var ROUTE = 'eligibility-route';
  var SYNC = 'nerio-sync';
  var MAX_AGE = 6 * 60 * 60 * 1000;
  var ACCOUNT = '/api/account?do=status';
  // Новичок видит лендинг, на нём только ссылки: пока код едет по медленной
  // сети, нажатие не пропадает, нужный экран откроется после загрузки.
  // Совет «проверь интернет» показываем, когда код и правда не доехал: если
  // убирать его после каждой загрузки, лендинг прыгает под пальцем.
  if (!document.documentElement.hasAttribute('data-known')) {
    document.getElementById('main').inert = false;
    var note = document.getElementById('app-boot');
    note.hidden = true;
    setTimeout(function () { if (!document.body.dataset.screen) note.hidden = false; }, 8000);
  }
  var body = document.getElementById('today-body');
  if (!body) return;
  var initial = Array.from(body.childNodes);
  var mode = document.documentElement.getAttribute('data-home');
  var login = new URLSearchParams(location.search).has('login');
  var types = { tag: ['p', 'today-tag'], title: ['h3', 'today-now-title'], detail: ['p', 'route-detail'] };

  function guest() {
    var raw = localStorage.getItem(SYNC);
    var meta = raw === null ? {} : JSON.parse(raw);
    return !login && meta && typeof meta === 'object' && !Array.isArray(meta) && !Object.keys(meta).length;
  }
  function stamp() {
    var now = new Date();
    return [now.getFullYear(), now.getMonth() + 1, now.getDate(), Intl.DateTimeFormat().resolvedOptions().timeZone].join(':');
  }
  function state() {
    // Это только проверка свежести, не разрешение доступа. Не дублируем
    // анкету и маршрут в копии (в маршруте бывают личные черновики).
    function mark(key) {
      var value = localStorage.getItem(key) || '';
      var hash = 2166136261;
      for (var i = 0; i < value.length; i += 1) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
      return value.length + ':' + (hash >>> 0);
    }
    return mark(ROUTE) + '/' + mark(PROFILE);
  }
  function text(value) { return typeof value === 'string' && value.length <= 500; }
  function record(shot) {
    return shot && shot.v === 2 && typeof shot.state === 'string' && shot.day === stamp()
      && Number.isFinite(shot.saved) && Number.isFinite(shot.until) && shot.saved <= Date.now()
      && Date.now() < shot.until && shot.until <= shot.saved + MAX_AGE
      && Array.isArray(shot.heading) && shot.heading.length === 2 && shot.heading.every(text) && shot.heading[0]
      && Boolean(shot.side) === shot.side && Array.isArray(shot.rows)
      && shot.rows.length >= 2 && shot.rows.length <= 10
      && shot.rows[0][0] === 'tag' && shot.rows[1][0] === 'title'
      && shot.rows.every(function (row) {
        return Array.isArray(row) && row.length === 2 && Object.hasOwn(types, row[0]) && text(row[1]) && row[1];
      });
  }
  function find() {
    try {
      if (!guest()) return null;
      var shot = JSON.parse(localStorage.getItem(KEY));
      return record(shot) && shot.state === state() ? shot : null;
    } catch (e) { return null; }
  }
  function el(tag, cls, value) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (value) node.textContent = value;
    return node;
  }
  function discard() {
    if (!body.querySelector('[data-week-preview]')) return;
    document.documentElement.removeAttribute('data-week-preview-layout');
    body.replaceChildren.apply(body, initial);
  }
  function clear() {
    try { localStorage.removeItem(KEY); } catch (e) { /* хранилище недоступно */ }
    discard();
  }
  function draw(shot) {
    var head = el('header', 'home-head');
    head.setAttribute('data-home-early', '');
    head.append(el('h2', '', shot.heading[0]));
    if (shot.heading[1]) head.append(el('p', '', shot.heading[1]));
    var cols = el('div', 'home-cols');
    var main = el('div', 'home-main');
    var card = el('section', 'today-now');
    card.setAttribute('data-week-preview', '');
    for (var row of shot.rows) {
      var kind = types[row[0]];
      card.append(el(kind[0], kind[1], row[1]));
    }
    main.append(card);
    cols.append(main);
    if (shot.side) cols.append(el('div', 'home-side'));
    body.replaceChildren(head, cols, el('p', 'sr-only', 'Обновляю дела недели.'));
    document.documentElement.setAttribute('data-week-preview-layout', '');
  }
  function remember(preview, until) {
    try {
      if (!preview || !guest()) { clear(); return; }
      var now = Date.now();
      var shot = { v: 2, day: stamp(), state: state(), saved: now, until: Math.min(until, now + MAX_AGE),
        heading: preview.heading, rows: preview.rows, side: preview.side };
      if (record(shot)) localStorage.setItem(KEY, JSON.stringify(shot)); else clear();
    } catch (e) { clear(); }
  }
  function hydrate(head, card) {
    var cached = body.querySelector('[data-week-preview]');
    var old = cached || body.querySelector('.home-main > .today-now:first-child');
    if (!old) return;
    // Оставляем подтверждённый текст в DOM, пока поздние данные уточняют
    // остальной экран. Кнопки и изменившиеся строки всегда новые.
    function keep(before, after) {
      if (!before || !after) return;
      var from = Array.from(before.children);
      var to = Array.from(after.children);
      from.forEach(function (node, i) {
        var next = to[i];
        if (next && !node.hidden && !next.hidden && !node.childElementCount && !next.childElementCount
          && /^(H2|H3|P)$/.test(node.tagName) && node.tagName === next.tagName
          && node.className === next.className && node.textContent === next.textContent) next.replaceWith(node);
      });
    }
    keep(body.firstElementChild, head);
    keep(old, card?.className === 'today-now' ? card : null);
    document.documentElement.removeAttribute('data-week-preview-layout');
  }
  globalThis.__nerioWeekPreview = { remember: remember, clear: clear, hydrate: hydrate, discard: discard };
  addEventListener('storage', function (event) {
    if (event.key === null || [KEY, PROFILE, ROUTE, SYNC].includes(event.key)) discard();
  });

  if (mode === 'wait') {
    body.querySelector('[data-home-early="title"]').textContent = 'Загружаю твой план';
    return;
  }
  var request = globalThis.__nerioEarly?.[ACCOUNT];
  if (mode !== 'mine' || !request || !find()) return;
  request.then(function (res) { return res?.ok ? res.clone().json() : null; }).then(function (account) {
    // Не делаем вывод по пустому или неуспешному ответу; в cookie мог быть
    // новый пользователь, даже если метка в хранилище ещё не поставлена.
    if (!account || typeof account.enabled !== 'boolean' || account.user !== null) return;
    var shot = find();
    if (shot && !body.hasAttribute('data-stage') && document.documentElement.getAttribute('data-home') === 'mine') draw(shot);
  }).catch(function () {});
}());
