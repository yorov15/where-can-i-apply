// Оболочку не берём из кэша отдельных URL: новая версия скриптов
// несовместима со старой страницей, особенно с адресом /?login=ok.
const CACHE = 'nerio-static-v3';
const WEEK_CACHE = 'nerio-week-v1';
const WEEK_PAGE = '/offline-week.html';
const WEEK_ASSETS = ['/css/offline-week.css?v=1', '/js/today/offline-week-view.js?offline=1'];
const SLOW_MS = 4000;
const APP_PAGES = new Set(['/', '/index.html']);
const REFERENCE_PAGES = new Set(['/glossary.html', '/opportunities.html']);
const REFERENCE_ASSETS = new Set([
  '/css/style.css', '/js/theme.js', '/js/guide/offline-page.js',
  '/js/glossary-page.js', '/js/guide/glossary.js',
  '/js/opportunities-page.js', '/js/guide/opportunities.js', '/js/lib/dates.js', '/js/lib/deadline.js',
  '/manifest.webmanifest', '/icons/icon-192.png',
  '/fonts/onest-cyrillic.woff2', '/fonts/onest-latin.woff2',
]);

self.addEventListener('install', event => {
  // Оболочка приложения не кешируется. Этот отдельный мини-экран и его
  // точные ресурсы устанавливаются вместе и никогда не берутся по одному из сети.
  event.waitUntil(caches.open(WEEK_CACHE).then(cache => cache.addAll([WEEK_PAGE, ...WEEK_ASSETS].map(
    path => new Request(new URL(path, self.location.origin), { cache: 'reload', credentials: 'omit', redirect: 'error' }),
  ))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  // Эти кэши принадлежат Nerio; в самом старом могли лежать ответы аккаунта.
  event.waitUntil(Promise.all(['nerio-v2', 'kuda-podat-v1'].map(key => caches.delete(key)))
    .then(() => self.clients.claim()));
});

function offlinePage() {
  return new Response(`<!doctype html>
<html lang="ru"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>Nerio недоступен</title>
<main><h1>Не удалось открыть Nerio</h1>
<p>Нет проверенной офлайн-копии. Подключись к интернету, чтобы открыть план.</p>
<p>Сохранённые на этом устройстве ответы и дела не удалены.</p>
<p><a href="/">Попробовать снова</a></p></main></html>`, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

async function offlineWeek() {
  try {
    const cache = await caches.open(WEEK_CACHE);
    const [page, ...assets] = await Promise.all([WEEK_PAGE, ...WEEK_ASSETS]
      .map(path => cache.match(new URL(path, self.location.origin))));
    if (page && assets.every(Boolean)) return page;
  } catch { /* браузер убрал копию или запретил кэш */ }
  return offlinePage();
}

function fresh(request) {
  return fetch(request, { cache: 'no-store' });
}

// Модули и стили всегда сверяем с сервером: неизменённый файл он подтвердит
// коротким ответом 304, и на телефоне не качается заново весь код. Без сети
// такой запрос заканчивается ошибкой, старый модуль сюда не попадёт.
function checked(request) {
  return fetch(request, { cache: 'no-cache' });
}

// Эти ответы самостоятельны: данные для открытого приложения и справочник.
// Ни один адрес оболочки, результат входа или ответ /api не попадает сюда.
function publicCopy(event) {
  const { request } = event;
  const open = () => caches.open(CACHE);
  const cached = () => open().then(cache => cache.match(request)).catch(() => undefined);
  const network = fetch(request).then(
    async (response) => {
      if (response.ok) {
        if (!response.redirected) {
          const copy = response.clone();
          event.waitUntil(open().then(cache => cache.put(request, copy)).catch(() => {}));
        }
        return response;
      }
      if (response.type === 'opaqueredirect') return response;
      return (await cached()) ?? response;
    },
    async (problem) => {
      const copy = await cached();
      if (copy) return copy;
      throw problem;
    },
  );
  const slow = new Promise((resolve) => setTimeout(resolve, SLOW_MS))
    .then(cached)
    .then((copy) => copy ?? network);
  return Promise.race([network, slow]);
}

async function referenceAsset(event) {
  // Общий файл (например, style.css) может просить и приложение.
  // Копия разрешена только для вкладки справочника; без клиента берём сеть.
  const client = event.clientId && await self.clients.get(event.clientId).catch(() => null);
  if (client && REFERENCE_PAGES.has(new URL(client.url).pathname)) return publicCopy(event);
  return checked(event.request);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  const { pathname, search } = url;
  if (request.method !== 'GET' || url.origin !== self.location.origin || pathname === '/api' || pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate' && APP_PAGES.has(pathname)) {
    // Отдельный публичный GET не наследует режим повторной навигации
    // браузера, который при обрыве сети может отдать старый HTTP-кэш.
    const live = search ? fresh(request) : fetch(url.href, {
      cache: 'no-store', credentials: 'same-origin', redirect: 'manual',
    });
    event.respondWith(live.catch(() => search ? offlinePage() : offlineWeek()));
  } else if (WEEK_ASSETS.includes(pathname + search)) {
    event.respondWith(caches.open(WEEK_CACHE).then(cache => cache.match(request)).then(
      copy => copy ?? Response.error(), () => Response.error(),
    ));
  } else if (!search && (REFERENCE_PAGES.has(pathname) || (pathname.startsWith('/data/') && pathname.endsWith('.json')))) {
    event.respondWith(publicCopy(event));
  } else if (!search && REFERENCE_ASSETS.has(pathname)) {
    event.respondWith(referenceAsset(event));
  } else if (pathname.startsWith('/js/') || pathname.startsWith('/css/')) {
    // HTTP-кэш не должен молча подставлять прежний модуль под свежий HTML.
    event.respondWith(checked(request));
  }
});
