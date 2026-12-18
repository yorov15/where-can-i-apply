// Главная до модулей: заголовок, а если план не менялся — последний срок и дело.
// Классический скрипт, стоит сразу после #today-body. Снимок пишет main.js.
(function () {
  var state = document.documentElement.getAttribute('data-home');
  var body = document.getElementById('today-body');
  if (!state || !body) return;
  function read(key) { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; } }
  function put(name, text) { var node = body.querySelector('[data-home-early="' + name + '"]'); node.textContent = text; node.hidden = !text; }
  if (state === 'wait') { put('title', 'Загружаю твой план'); return; }

  var shot = read('nerio-home');
  var plan = read('eligibility-route') || {};
  if (!shot || shot.v !== 1 || JSON.stringify(shot.goals) !== JSON.stringify(plan.goals)) return;
  var parts = String(shot.closes).split('-').map(Number);
  var now = new Date();
  var today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  var days = Math.round((Date.UTC(parts[0], parts[1] - 1, parts[2]) - today) / 86400000);
  // Срок прошёл или снимок испорчен: остаётся заготовка.
  if (!(days > 0)) return;
  var one = days % 10, tens = days % 100;
  var word = one === 1 && tens !== 11 ? 'день' : one >= 2 && one <= 4 && (tens < 12 || tens > 14) ? 'дня' : 'дней';
  put('title', 'До ближайшего срока ' + days + ' ' + word);
  put('line', shot.line);
  put('step', shot.title);
  put('for', shot.for);
  body.querySelector('.today-now').hidden = false;
  body.querySelector('.skeleton-lines').hidden = true;
}());
