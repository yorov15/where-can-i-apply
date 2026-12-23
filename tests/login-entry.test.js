import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { showLogin, loginLine, safeBack, isAuth, isLanding, afterLogin, paintAuth, paintLogin, NOTE_IN, NOTE_OUT } from '../js/account/login-entry.js';
import { demoRows, topCountries } from '../js/start/landing-view.js';

const user = { id: 'a', email: 'a@example.com' };
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const none = { hasGoals: false, hasWorks: false, hasAnswers: false };

test('пустой адрес — лендинг только для нового человека', () => {
  assert.equal(isLanding('', none), true);
  assert.equal(isLanding('', { ...none, hasAnswers: true }), false);
  assert.equal(isLanding('', { ...none, signedIn: true }), false);
  assert.equal(isLanding('', { ...none, hasGoals: true }), false);
  assert.equal(isLanding('', { ...none, hasWorks: true }), false);
  assert.equal(isLanding('#programs', none), false);
  // «О Nerio» — тот же лендинг для тех, у кого план уже есть.
  assert.equal(isLanding('#about', { ...none, hasGoals: true }), true);
});

test('экран аккаунта живёт на #signup и #login', () => {
  for (const hash of ['#signup', '#login']) assert.equal(isAuth(hash), true);
  for (const hash of ['', '#me', '#loginx', null]) assert.equal(isAuth(hash), false);
});

test('ссылка «Войти»: до ответа сервера видна новому, после — если вход включён и человек не вошёл', () => {
  const out = { enabled: true, user: null };
  assert.equal(showLogin({ enabled: false, user: null }, { known: false, hint: false }), true);
  assert.equal(showLogin({ enabled: false, user: null }, { known: false, hint: true }), false);
  assert.equal(showLogin(out, { known: true, hint: true }), true);
  assert.equal(showLogin({ enabled: false, user: null }, { known: true, hint: false }), false);
  assert.equal(showLogin({ enabled: true, user }, { known: false, hint: false }), false);
});

test('строка обещает аккаунт только вошедшему и без открытого вопроса', () => {
  assert.equal(loginLine({ enabled: true, user }), NOTE_IN);
  assert.equal(loginLine({ enabled: true, user, ask: { reason: 'both' } }), NOTE_OUT);
  assert.equal(loginLine({ enabled: true, user: null }), NOTE_OUT);
  assert.equal(loginLine(undefined), NOTE_OUT);
});

test('после входа — на Главную или туда, откуда вошли', () => {
  const ready = { enabled: true, user, ready: true };
  assert.equal(afterLogin(ready), '#today');
  assert.equal(afterLogin(ready, { back: '#login' }), '#today');
  assert.equal(afterLogin(ready, { back: '#program/kaist' }), '#program/kaist');
});

test('после входа ждём сверки; вопрос и ошибку показывает «Я»; гостя никуда не ведём', () => {
  assert.equal(afterLogin({ enabled: true, user, ready: false }), null);
  assert.equal(afterLogin({ enabled: true, user, ask: { reason: 'both' } }, { back: '#programs' }), '#me');
  assert.equal(afterLogin({ enabled: true, user, error: 'net' }), '#me');
  assert.equal(afterLogin({ enabled: true, user: null }), null);
  assert.equal(afterLogin(undefined), null);
});

test('вернуть можно только на свой адрес', () => {
  assert.equal(safeBack('#program/yale-college'), '#program/yale-college');
  for (const bad of ['', null, '#signup', '#login', 'https://example.com', '#<img>', '//x']) assert.equal(safeBack(bad), null, String(bad));
});

test('paintLogin показывает и прячет ссылки и меняет строку', () => {
  const links = [{ hidden: true }, { hidden: true }];
  const notes = [{ textContent: '' }];
  const root = { querySelectorAll: selector => (selector === '[data-login]' ? links : notes) };
  const when = { known: true, hint: false };
  paintLogin(root, { enabled: true, user: null }, when);
  assert.deepEqual([links.map(link => link.hidden), notes[0].textContent], [[false, false], NOTE_OUT]);
  paintLogin(root, { enabled: true, user }, when);
  assert.deepEqual([links.map(link => link.hidden), notes[0].textContent], [[true, true], NOTE_IN]);
});

test('paintAuth: регистрация и вход — разные тексты, во время сверки кнопок нет', () => {
  const nodes = {};
  const root = {
    querySelector(selector) {
      const name = selector.match(/"(.+)"/)[1];
      nodes[name] ??= { textContent: '', hidden: false, attrs: {}, setAttribute(key, value) { this.attrs[key] = value; } };
      return nodes[name];
    },
  };
  paintAuth(root, '#signup');
  assert.equal(nodes.title.textContent, 'Создай аккаунт');
  assert.equal(nodes.switch.attrs.href, '#login');
  assert.equal(nodes.note.hidden, true);
  paintAuth(root, '#login', { note: 'Вход отменён.' });
  assert.equal(nodes.title.textContent, 'Вход');
  assert.equal(nodes.switch.attrs.href, '#signup');
  assert.deepEqual([nodes.note.textContent, nodes.note.hidden], ['Вход отменён.', false]);
  paintAuth(root, '#login', { waiting: true });
  assert.equal(nodes.actions.hidden, true);
  paintAuth(root, '#signup', { off: true });
  assert.equal(nodes.title.textContent, 'Вход сейчас недоступен');
  assert.equal(nodes.actions.hidden, false);
});

test('страны лендинга — только коды, без счётчиков и пустых ссылок', () => {
  const p = hostCountry => ({ hostCountry });
  assert.deepEqual(topCountries([p('JP'), p('US'), p('US'), p(null), p('KR')], 2), ['US', 'JP']);
  assert.deepEqual(topCountries(undefined), []);
});

test('пример на лендинге: настоящий ответ движка, закрытые программы выпадают', () => {
  const { programs } = JSON.parse(readFileSync(new URL('../data/index.json', import.meta.url), 'utf8'));
  const rows = demoRows(programs, '2026-11-30');
  assert.equal(rows.length, 3);
  assert.ok(rows.every(row => row.verdict && row.deadline));
  // Сроки и вердикты меняются вместе с данными; важно, что ответы разные.
  assert.equal(new Set(rows.map(row => row.bucket)).size, 3);
  // Имена в разметке те же: до загрузки данных строки не пустые и не меняются.
  for (const row of rows) assert.ok(html.includes(`<a href="#program/${row.id}"><b>${row.name}</b><span>${row.country}</span></a>`), row.id);
  const closed = programs.map(program => (program.id === rows[0].id ? { ...program, deadline: { ...program.deadline, closes: '2026-11-29' } } : program));
  assert.ok(!demoRows(closed, '2026-11-30').some(row => row.id === rows[0].id));
  const allClosed = programs.map(program => ({
    ...program,
    deadline: { opens: '2028-01-01', closes: '2028-12-31', confidence: 'confirmed' },
  }));
  assert.deepEqual(demoRows(allClosed, '2030-01-01'), []);
  const polimi = programs.find(program => program.id === 'polimi');
  assert.equal(polimi.deadline.closes, null); // Даты экзамена TOL не являются сроком заявки.
  assert.ok(demoRows(programs, '2030-01-01').some(row => row.id === 'polimi'));
});

test('index.html: лендинг открыт, экран аккаунта и вкладки скрыты, вход — отдельный экран', () => {
  assert.match(html, /<section id="landing"[^>]*aria-label="[^"]+">/);
  assert.match(html, /<section id="auth"[^>]* hidden>/);
  assert.match(html, /<nav id="tabbar"[^>]* hidden>/);
  assert.equal((html.match(/data-landing-cta href="#check"/g) ?? []).length, 2);
  assert.match(html, /data-login data-login-open href="#login">Войти</);
  assert.match(html, /href="\/api\/auth" data-google>/);
  assert.match(html, /href="#today" data-guest>/);
});

test('план пересобирается после загрузки программ и при пустом адресе', () => {
  const main = readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
  assert.match(main, /const onPlanScreen = \(\) => !routeScreen\.hidden \|\| !todayScreen\.hidden;/);
  assert.match(main, /if \(onPlanScreen\(\)\) openRoute\(/);
});

test('лендинг обещает сверку условий и дела по неделям уже в HTML, а не размер каталога', () => {
  const [, landing] = html.split('<section id="landing"');
  const content = landing.split('<section id="auth"')[0];
  assert.match(content, /Сравни сроки, условия и расходы/u);
  assert.match(content, /план по неделям: экзамены, документы и эссе/u);
  assert.match(content, /Отбор проводит сам вуз/u);
  assert.doesNotMatch(content, /data-landing-line|(?:[0-9]+|сотн[ияю]|тысяч[иау])\s+(?:программ|стран)/iu);
  assert.match(content, /data-landing-countries><li><a href="countries\/">Список стран/u);
});
