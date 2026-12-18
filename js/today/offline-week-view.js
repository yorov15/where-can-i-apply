// Маленькая самостоятельная страница не загружает оболочку и не выполняет
// запросы приложения. Снимок хранится только в хранилище этого браузера.
const KEY = 'nerio-offline-week';
const SYNC = 'nerio-sync';
const date = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value))
  && new Date(value).toISOString().slice(0, 10) === value;
const safeTask = task => Boolean(task && typeof task.title === 'string' && task.title.length > 0 && task.title.length <= 1000
  && typeof task.done === 'boolean' && Number.isInteger(task.minutes) && task.minutes >= 0 && task.minutes <= 720
  && (task.day === null || date(task.day)));
const privateRow = task => task.privateAction || task.dueOn
  || [task.taskId, task.routeId].some(id => typeof id === 'string' && /(?:^|:)offer(?::|$)/.test(id));

function guest(storage) {
  try {
    const raw = storage.getItem(SYNC);
    if (raw === null) return true;
    const record = JSON.parse(raw);
    return Boolean(record && typeof record === 'object' && !Array.isArray(record) && !Object.keys(record).length);
  } catch { return false; }
}

export function clearOfflineWeek(storage) {
  try { storage.removeItem(KEY); } catch { /* у браузера нет доступа к хранилищу */ }
}

export function saveOfflineWeek(storage, week, titleOf) {
  if (!guest(storage) || !week || !date(week.start) || !date(week.end)) {
    clearOfflineWeek(storage);
    return false;
  }
  const tasks = week.tasks.filter(task => !privateRow(task)).map(task => ({
    title: titleOf(task), minutes: task.minutes, done: task.done === true, day: task.day ?? null,
  })).filter(safeTask);
  if (!tasks.length) { clearOfflineWeek(storage); return false; }
  try {
    storage.setItem(KEY, JSON.stringify({ v: 1, start: week.start, end: week.end, tasks }));
    return true;
  } catch { clearOfflineWeek(storage); return false; }
}

export function loadOfflineWeek(storage) {
  if (!guest(storage)) { clearOfflineWeek(storage); return null; }
  try {
    const shot = JSON.parse(storage.getItem(KEY));
    if (shot?.v !== 1 || !date(shot.start) || !date(shot.end)
      || Date.parse(shot.end) - Date.parse(shot.start) !== 6 * 86400000
      || !Array.isArray(shot.tasks) || !shot.tasks.length || shot.tasks.length > 100 || !shot.tasks.every(safeTask)) return null;
    return shot;
  } catch { return null; }
}

const root = globalThis.document?.getElementById('saved-week');
if (root) {
  const el = (tag, value) => {
    const node = document.createElement(tag);
    if (value != null) node.textContent = value;
    return node;
  };
  const ddmmyy = day => day.split('-').reverse().join('.');
  function render() {
    // Воркер не видит #адрес, поэтому проверяем его здесь. Из чужих
    // экранов сюда можно перейти только по явной ссылке на неделю.
    const weekPage = ['', '#week', '#today', '#welcome', '#start'].includes(location.hash);
    const status = document.getElementById('copy-status');
    let week = null;
    let signed = false;
    try {
      signed = !guest(localStorage);
      if (weekPage) week = loadOfflineWeek(localStorage);
      const theme = localStorage.getItem('theme');
      if (theme === 'dark' || theme === 'light') document.documentElement.style.colorScheme = theme;
    } catch { /* остаётся пустое состояние */ }
    root.replaceChildren();
    if (!weekPage) {
      status.textContent = 'Без сети открывается только сохранённая Неделя.';
      const link = el('a', 'Открыть Неделю');
      link.href = '/#week';
      root.append(link);
    } else if (!week) {
      status.textContent = signed
        ? 'Неделя из аккаунта недоступна без сети. Подключись к интернету и снова открой план.'
        : 'Нет сохранённой копии недели. Открой план с интернетом и дождись загрузки дел.';
    } else {
      status.textContent = 'Нет сети. Это сохранённая неделя. Чтобы изменить отметки или сверить сроки, подключись к интернету.';
      const done = week.tasks.filter(task => task.done).length;
      root.append(el('h2', `Неделя ${ddmmyy(week.start)} – ${ddmmyy(week.end)}`),
        el('p', `Выполнено ${done} из ${week.tasks.length}`));
      const list = el('ul');
      for (const task of week.tasks) {
        const row = el('li');
        const label = el('label');
        const check = el('input');
        check.type = 'checkbox';
        check.checked = task.done;
        check.disabled = true;
        label.append(check, ` ${task.title} · ${task.minutes > 0 ? `${task.minutes} мин` : 'время не указано'}`);
        row.append(label);
        if (task.day) row.append(el('small', `Выбранный день: ${ddmmyy(task.day)}`));
        list.append(row);
      }
      root.append(list);
    }
  }
  document.getElementById('reload-week').addEventListener('click', () => location.reload());
  addEventListener('storage', render);
  addEventListener('hashchange', render);
  render();
}
