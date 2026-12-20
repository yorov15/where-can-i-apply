# 0001. Разгрузить js/main.js

**Что нужно человеку.** Правки плана не ломают другие экраны, а два агента могут работать одновременно.

**Что сделано (20.12.2026).** `renderRouteView` и связанное с ним состояние экрана (`fullPlanView`, `planViewRequest`, `mentorAsk`, `stepAsk`, `clearDrafts`, `clearNotesDrafts`) вынесены без изменения поведения в [js/shell/route-screen-view.js](../js/shell/route-screen-view.js) (489 строк). Динамический импорт `guide/glossary-view.js` передаётся из `js/main.js` через `loadGlossary`, чтобы сохранить порядок разделов (`shell` не зависит от `guide`). В `index.html` добавлена строка `<link rel="modulepreload" href="js/shell/route-screen-view.js">` внутри `<template id="app-module-preloads">` (блок `#early-data` не трогали). Размер `js/main.js`: **1660 → 1256 строк** (−404 строки).

**Чем проверено.**
- `node --check js/main.js` и `node --check js/shell/route-screen-view.js` — 0 ошибок.
- `node --test tests/structure.test.js tests/modulepreload.test.js` — 14/14 pass.
- `node --test tests/*.test.js` — **1421/1421 pass** (0 падений, 12.26 с).
- `PYTHONUTF8=1 python -m pytest -q` — **626 passed, 584 subtests passed** (105.42 с).
- Playwright (headless Chromium), 375×812 и 1280×800, светлая и тёмная темы: `#today` и `#route/preparation` открываются (`steps=12`), переключение шага `test:sat` сохраняется в `localStorage` после перезагрузки, `overflow=False`, `console_errors=0`, `page_errors=0`.
- `tests/wave15-landing-browser.py` — все 5 прогонов `PASS` (360/375/1280, светлая/тёмная; на выходе `daemon`-поток `ThreadingHTTPServer` выдал предупреждение закрытия stderr в Python 3.12).
- `tests/week-packet-entry-browser.py` падает тем же `AssertionError: (375, 'light', '/#week', [])` и на чистом `origin/main` (`72e2360c`) — не регрессия от этого выноса.
