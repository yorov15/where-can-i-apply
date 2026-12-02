// Сначала сеть, кэш только когда сети нет или она слишком медленная.
// Кэш здесь — запасной выход для плохого интернета, а не источник данных:
// главное обещание сайта — свежие сроки, поэтому при живой сети всегда
// отвечает сервер. Если что-то сломалось: выложить вместо этого файла
// воркер из одной строки `self.registration.unregister()` — удаление файла
// не поможет, браузер оставит старый воркер работать.
const CACHE = 'nerio-v2';
const SLOW_MS = 4000;

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

// Кладём копию ответа в кэш. Ошибка кэша не должна ломать сам ответ.
function store(request, response) {
  const copy = response.clone();
  caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
  return response;
}

// Сеть стартует сразу, кэш читаем, только если она подвела: на загруженном
// компьютере он отвечает секундами и держал бы каждый файл.
function respond(request) {
  const cached = () => caches.match(request).catch(() => undefined);
  const network = fetch(request).then(
    // Сервер ответил ошибкой, а прежняя копия есть — лучше она. Перенаправление
    // не ошибка: подменив его копией, мы не пустили бы человека на новый адрес.
    async (response) => {
      if (response.ok) return store(request, response);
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

self.addEventListener('fetch', (event) => {
  const { request } = event;
  // Только свои GET и не /api/: старый ответ «кто вошёл» выкинул бы человека
  // из аккаунта, а план в общем кэше остался бы и после выхода.
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  event.respondWith(respond(request));
});
