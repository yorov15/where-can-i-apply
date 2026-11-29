# Структура, этап 1: три вкладки и адреса. План реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Внизу три вкладки «Программы / Мой план / Я», Справка — значок «?» в шапке, пустой адрес открывает экран по состоянию человека, новые адреса (`#plan`, `#me`, `#check`…) работают уже сейчас.

**Architecture:** Экраны на этом этапе не меняются. Новый модуль `js/routes.js` переводит новые адреса в нынешние внутренние (`#plan` → `#today`) через `history.replaceState` до того, как экран выбран. Когда экран перестроят на этапах 3–5, направление его строки в таблице перевернут. Панель вкладок и статические страницы получают три вкладки.

**Tech Stack:** ES-модули без сборки, `node --test` (`npm test`), Python-тесты в `tools/tests` (`python -m pytest tools/tests -q`).

**Spec:** `docs/superpowers/specs/2026-11-29-site-structure-design.md` (разделы «Навигация», «Старые адреса → новые», «Порядок работы», этап 1). Листы: `docs/structure/*.svg`.

## Global Constraints

- Без фреймворков и зависимостей.
- `css/style.css` ≤ 51 200 байт (`wc -c css/style.css`); сейчас 51 108. Новые правила только взамен удалённых.
- Ключи localStorage, формат файла маршрута и события `/event/...` не меняются.
- Старые ссылки (`#route/...`, `#today`, `#today/work/<id>`, `#profile`, `#program/<id>`, `#country/XX`) открывают тот же экран, что и до этапа.
- Тексты по-русски, без «ИИ-воды»; новые названия: «Программы», «Мой план», «Я», «Справка».
- В main не пушить и не выкладывать без слова Мурода.

## Review Focus

1. Общая ссылка со старым адресом `#route/interview/<id>` или `#today/work/<id>` открывается как раньше, id с `%20` не портится. Тест в задаче 1.
2. Кнопка «Назад» после перехода по `#plan` не прыгает между `#plan` и `#today`: подмена только через `replaceState`. Проверка в задаче 3, шаг 4.
3. Ссылка `index.html#me` со статической страницы при первой загрузке сразу открывает «Файл и данные», не мелькая главной. Проверка в задаче 3, шаг 4.
4. Человек с ответами анкеты, но без целей, на `/` попадает в Программы, а не на Старт. Тест в задаче 1, проверка в задаче 3.
5. Неизвестный `#plan/что-то` не ведёт в пустой экран: падает на `#today`. Тест в задаче 1.

---

### Task 1: Таблица адресов `js/routes.js`

**Files:**
- Create: `js/routes.js`
- Test: `tests/routes.test.js`

**Interfaces:**
- Produces: `toInternal(hash: string): string` — новый адрес → нынешний внутренний; всё прочее возвращает без изменений.
- Produces: `homeHash({ hasAnswers: boolean, hasGoals: boolean }): string` — куда вести с пустого адреса: `''` при целях (нынешний экран «Сегодня»), `'#programs'` при ответах без целей, `'#start'` без того и другого.

Таблица `toInternal` (точные значения):

| Вход | Выход |
|---|---|
| `#check` | `#profile` |
| `#plan` | `#today` |
| `#plan/goals`, `#plan/goal/<id>` | `#route/applications` |
| `#plan/goal/<id>/interview` | `#route/interview/<id>` (id как есть, без перекодирования) |
| `#plan/materials` | `#route` |
| `#plan/materials/works` | `#route/work` |
| `#plan/materials/stories` | `#route/stories` |
| `#plan/materials/school` | `#route/school` |
| `#plan/materials/recommenders` | `#route/recommenders` |
| `#plan/<любое другое>` | `#today` |
| `#me`, `#me/<любое>` | `#route/files` |
| всё остальное | без изменений |

- [ ] **Step 1: Написать падающие тесты** в `tests/routes.test.js`:
  - `toInternal('#plan') === '#today'`, `toInternal('#me') === '#route/files'`, `toInternal('#check') === '#profile'`;
  - `toInternal('#plan/materials/stories') === '#route/stories'`;
  - `toInternal('#plan/goal/kaist%20ug/interview') === '#route/interview/kaist%20ug'`;
  - `toInternal('#plan/goal/kaist-ug') === '#route/applications'`;
  - `toInternal('#plan/xyz') === '#today'`;
  - старые и чужие адреса не трогаются: `'#today/work/a%20b'`, `'#route/interview/x'`, `'#program/x'`, `'#country/KR'`, `'#programs'`, `''` возвращаются как есть;
  - `homeHash({hasAnswers:false,hasGoals:false}) === '#start'`, `homeHash({hasAnswers:true,hasGoals:false}) === '#programs'`, `homeHash({hasAnswers:true,hasGoals:true}) === ''`, `homeHash({hasAnswers:false,hasGoals:true}) === ''`.
- [ ] **Step 2:** `node --test tests/routes.test.js` — FAIL (нет модуля).
- [ ] **Step 3:** Реализовать обе функции в `js/routes.js`. Комментарий сверху: зачем таблица и что на этапах 3–5 её строки переворачиваются.
- [ ] **Step 4:** `node --test tests/routes.test.js` — PASS.
- [ ] **Step 5:** Коммит `js/routes.js tests/routes.test.js` — «Структура: таблица новых адресов».

### Task 2: Три вкладки и «?» в шапке

**Files:**
- Modify: `js/tabbar.js` (`activeTab`, обработчик клика — убрать особый случай `help`)
- Modify: `index.html:133-139` (панель и кнопка темы)
- Modify: `css/style.css` (`grid-template-columns:repeat(4,1fr)` → `repeat(3,1fr)`; стиль ссылки «?»)
- Test: `tests/tabbar.test.js`

**Interfaces:**
- Produces: `activeTab(hash: string, home?: string|null): 'programs'|'plan'|'me'|null`.
  - `''` → `home`; `#start` → `null`;
  - `#me`, `#me/…`, `#route/files` → `'me'`;
  - `#plan…`, `#today`, `#today/…`, `#route`, `#route/…` (кроме files) → `'plan'`;
  - всё остальное (`#programs`, `#profile`, `#check`, `#program/…`, `#countries`, `#country/…`) → `'programs'`.
- Разметка: `<a class="tab" data-tab="programs" href="#programs">Программы</a>`, `<a class="tab" data-tab="plan" href="#plan">Мой план <span class="tab-count"></span></a>`, `<a class="tab" data-tab="me" href="#me">Я</a>`. Рядом с кнопкой темы: `<a class="help-link" href="faq.html" aria-label="Справка" title="Справка">?</a>`.

- [ ] **Step 1: Переписать тесты** `tests/tabbar.test.js` под новые значения (тесты `routeSection` оставить): `activeTab('#programs')==='programs'`, `activeTab('#profile')==='programs'`, `activeTab('#program/x')==='programs'`, `activeTab('#today')==='plan'`, `activeTab('#route/applications')==='plan'`, `activeTab('#plan/goals')==='plan'`, `activeTab('#route/files')==='me'`, `activeTab('#me')==='me'`, `activeTab('#start')===null`, `activeTab('')===null`, `activeTab('','plan')==='plan'`.
- [ ] **Step 2:** `node --test tests/tabbar.test.js` — FAIL.
- [ ] **Step 3:** Обновить `activeTab`, комментарий в шапке файла (три раздела, решение 29.11.2026), убрать ветку `help` в `setupTabbar`. Обновить разметку `index.html`. Стиль «?»: круг 44×44 с обводкой, как кнопка темы на телефоне (`#app .theme-toggle` — `width:44px`). Сначала попробовать переиспользовать селектор, дописав `.help-link` к правилам `.theme-toggle` без `::before`; итог `wc -c css/style.css` ≤ 51 200.
- [ ] **Step 4:** `npm test` — все PASS.
- [ ] **Step 5:** Коммит `js/tabbar.js tests/tabbar.test.js index.html css/style.css` — «Структура: три вкладки и Справка в шапке».

### Task 3: Подмена адресов и пустой адрес в `main.js`

**Files:**
- Modify: `js/main.js` (импорт `routes.js`; обработчик `hashchange` до всех прочих; первый выбор экрана; `setupTabbar` — `home` и `go`)

**Interfaces:**
- Consumes: `toInternal`, `homeHash` (задача 1), `activeTab` с именами `programs|plan|me` (задача 2).

- [ ] **Step 1:** Функция `applyAlias()` в `main.js`: если `toInternal(location.hash) !== location.hash` — `history.replaceState(null, '', toInternal(location.hash))`. Вызвать её в обработчике `hashchange`, который регистрируется раньше всех остальных `hashchange` в `main.js` (сейчас первый — строка 162), и один раз до первого `syncScreen()`. Проверить `js/glossary-page.js`: там свой `hashchange`, к главной не относится — не трогать.
- [ ] **Step 2:** Пустой адрес при загрузке: после того как анкета восстановлена из хранилища и `routeState` загружен, если `location.hash === ''` — `const to = homeHash({ hasAnswers: profileReady(readForm(form)), hasGoals: routeState.goals.length > 0 })`, и при непустом `to` — `history.replaceState(null, '', to)` до первого `syncScreen()`. Порядок инициализации сверить по коду: если анкета восстанавливается позже первого `syncScreen`, перенести вызов за неё, а не наоборот.
- [ ] **Step 3:** `setupTabbar`: `home: () => (plan.ids.length ? 'plan' : null)`; `go(name)`: `programs` → `#programs`, `plan` → `#plan` при целях, иначе `#plan/materials`, `me` → `#me`.
- [ ] **Step 4: Проверка в браузере** (`python -m http.server` в корне ворктри, Chromium, `?fresh=N` и `fetch(url,{cache:'reload'})` по модулям — локальный сервер кэширует):
  - чистое хранилище, `/` → Старт, ни одна вкладка не горит;
  - анкета пройдена, целей нет, `/` → список программ, горит «Программы»;
  - есть цель, `/` → «Сегодня», горит «Мой план»;
  - `#plan`, `#plan/goals`, `#plan/materials/stories`, `#me`, `#check` → нужные экраны, в адресной строке внутренний адрес;
  - после `#plan` → «Назад» возвращает на прошлый экран, а не на `#plan`;
  - открыть `index.html#me` новой вкладкой — сразу «Файл и данные»;
  - `#route/interview/<id>` и `#today/work/<id>` как раньше;
  - 280, 375, 1280 px, светлая и тёмная тема: три вкладки помещаются, «?» не наезжает на кнопку темы, прокрутки вбок нет; консоль без ошибок (кроме 404 `/_vercel/insights/script.js`).
- [ ] **Step 5:** `npm test` — PASS. Коммит `js/main.js` — «Структура: новые адреса и экран по пустому адресу».

### Task 4: Статические страницы и тексты

**Files:**
- Modify: `faq.html`, `glossary.html`, `privacy.html`, `opportunities.html` (панель: `index.html#programs`, `index.html#plan`, `index.html#me`; «?» рядом с кнопкой темы; на `faq.html` у «?» `aria-current="page"`)
- Modify: `404.html` (то же с путями `/#programs`, `/#plan`, `/#me`, `/faq.html`)
- Modify: `faq.html:46` и схема FAQ в той же странице (ответ «Наверху четыре раздела…» → три вкладки и «?»)
- Modify: видимые тексты с «Мой путь», «Моём пути», «Моего пути», «Каталог», «Подобрать» как названиями вкладок: `index.html:333`, `index.html:406-407`, `js/program-view.js:313-314`, `js/recommenders-view.js:376`, `js/route-view.js:502`, `js/render.js:559`, `js/today-view.js` (строки с текстом, не комментарии). Комментарии в коде не трогать.
- Test: `tools/tests/test_faq_schema.py`, `tools/tests/test_seo.py`, `npm test`

- [ ] **Step 1:** Найти все видимые упоминания: `grep -rn -E '«(Подобрать|Каталог|Мой путь|Моего пути|Моём пути|Справка)»' js index.html *.html` и `grep -n 'Мой путь' index.html`; оставить только строки, которые видит человек.
- [ ] **Step 2:** Заменить: «Мой путь» → «Мой план» (с падежами: «в моём плане», «из моего плана»), «Каталог» → «Программы», «Подобрать» → ссылка на анкету словами «Пройди проверку». Ответ FAQ про разделы: «Внизу три вкладки: Программы, Мой план и Я. Справка — значок «?» вверху». Схему FAQ (`application/ld+json`) обновить тем же текстом.
- [ ] **Step 3:** `npm test` и `python -m pytest tools/tests/test_faq_schema.py tools/tests/test_seo.py -q` — PASS.
- [ ] **Step 4:** Браузер: каждая статическая страница на 375 и 1280 px — три вкладки ведут на нужные экраны, «?» на месте.
- [ ] **Step 5:** Коммит перечисленных файлов — «Структура: три вкладки на всех страницах, тексты под новые названия».

### Task 5: Заметки и сдача

**Files:**
- Modify: `docs/REDESIGN-NOTES.md` (новый раздел «28. Структура, этап 1: три вкладки и адреса (29.11.2026)»)

- [ ] **Step 1:** Раздел заметок: что сделано, таблица подмены адресов и что на этапах 3–5 строки переворачиваются, размер CSS.
- [ ] **Step 2:** `npm test`, `python -m pytest tools/tests -q` (29 падений `test_apply_channel_audit` из-за CRLF в `raw/` — известные, не наши; остальные PASS), `wc -c css/style.css` ≤ 51 200.
- [ ] **Step 3:** Коммит заметок, `git push -u origin claude/structure-1`. Превью Vercel из ворктри — по запросу Мурода; в main — только по его слову.
