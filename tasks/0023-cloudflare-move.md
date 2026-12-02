# 0023. Переезд на Cloudflare и свой счётчик посещений

В работе: Claude Sonnet 5.5, ветка `claude/cloudflare-move`, 02.12.2026.

**Что нужно человеку.** Сайт открывается на своём домене с Cloudflare, вход и ИИ работают как раньше, Мурод видит посещения.

**Что уже в ветке.** Обёртка трёх `api` под Cloudflare Workers (`cloudflare/`, `wrangler.jsonc`, `.assetsignore`, `_headers`).
Адрес сайта в `js/lib/site.js` и `tools/address.py`, значение прежнее. Счётчик Counterscale в `js/lib/beacon.js`,
выключен пустым `COUNTERSCALE_URL`. Копии плана остаются в Vercel Blob: Cloudflare ходит туда по тому же токену.

**Что делает Мурод.** Покупает домен. Заводит аккаунт Cloudflare и поддомен workers.dev. Включает Analytics Engine,
делает токен с правом Account Analytics. Вносит секреты в панель Cloudflare. Добавляет адрес возврата в Google.
Разрешает запуск `npx wrangler` и `npx @counterscale/cli`. Установщик Counterscale работает только на macOS и Linux,
на этом компьютере подходящего WSL нет.

**Что проверить на пробном адресе workers.dev** (локально это не проверялось, wrangler не запускался):
- каждый адрес из `sitemap.xml` отвечает 200 без перенаправления;
- `/`, `/countries/`, `/programs/` открываются, неизвестный адрес отдаёт 404;
- служебные папки (`/tools/`, `/docs/`, `/api/_account-core.js`) закрыты;
- у `/` и `/faq.html` есть `X-Robots-Tag: noindex` и `Strict-Transport-Security`;
- все четыре `tools/*-exam.mjs --url <адрес>/api/explain` проходят, ошибок 1102 нет. На бесплатном тарифе
  на запрос даётся 10 мс процессора, укладываются ли режимы ИИ, неизвестно. Для экзаменов в `ALLOWED_ORIGINS`
  пробного адреса нужен текущий `SITE_ORIGIN`;
- вход через Google и копия плана: на пробном адресе `ACCOUNT_BASE_URL` равен ему самому.

**Сверено с живым Vercel 02.12.2026.** Он ставит `Strict-Transport-Security` и `Access-Control-Allow-Origin: *`,
это повторено (без `includeSubDomains; preload`, чтобы не связывать новый домен). `/countries` и `/programs` без черты
он отдаёт, воркер уводит на адрес с чертой. Все адреса sitemap проверяет `tests/cloudflare.test.js` на настоящих
файлах. Через воркер из страниц идут только адреса папок и 404, остальные 400 адресов sitemap отдаются как файлы.

**Помнить.** Счётчики лимитов ИИ живут в памяти и на Cloudflare обнуляются чаще, чем на Vercel: потолок расхода
держать у поставщика моделей. Данные для функций берутся с GitHub Pages, эту копию не выключать.

**При переключении.** Поменять адрес в `js/lib/site.js` и `tools/address.py`, поправить то, что назовёт
`tests/site-address.test.js`, пересобрать страницы. Убрать скрипт `/_vercel/insights/script.js` из `index.html`.
Включая счётчик, заполнить `COUNTERSCALE_URL`, `connect-src` и абзац в `privacy.html`. На Vercel оставить
перенаправления со старых адресов на новый, но первое время без `/api/*`: старые страницы из кэша ещё ходят
на прежний `/api/explain`, а POST с предзапросом по перенаправлению не пройдёт. В Google добавить адрес возврата
`<новый домен>/api/auth`. Люди войдут заново: сессия привязана к адресу.

После установки Counterscale проверить, что повторный заход приходит с `ht` больше 1: если `/cache` не отдаёт
CORS-заголовки, каждый заход посчитается новым человеком.

**Как проверить.** `node --test tests/*.test.js`, `python -m pytest -q`, список выше на пробном адресе.
