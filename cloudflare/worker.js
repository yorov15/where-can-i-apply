// Вход Cloudflare Worker. Страницы отдаёт хранилище статики (wrangler.jsonc),
// сюда доходят /api/*, адреса папок и то, чего среди файлов нет.
import { runNodeHandler } from './node-adapter.js';

const API = {
  '/api/auth': () => import('../api/auth.js'),
  '/api/account': () => import('../api/account.js'),
  '/api/explain': () => import('../api/explain.js'),
};

// Те же переезды адресов, что в vercel.json. Редиректы со старых хостов
// остаются на Vercel: только он получает запросы на те имена.
const MOVED = {
  '/index.html': '/',
  '/countries/index.html': '/countries/',
  '/programs/index.html': '/programs/',
};

// explain.js читает настройки при загрузке модуля, поэтому process.env
// заполняется до первого import().
function fillEnv(env) {
  for (const [key, value] of Object.entries(env)) {
    if (typeof value === 'string') process.env[key] = value;
  }
}

const asset = (env, url, path) => env.ASSETS.fetch(new Request(new URL(path, url)));

// Заголовки, которые Vercel ставит сам. Для файлов они же записаны в _headers;
// ответы, собранные здесь, получают их отсюда.
export const PAGE_HEADERS = { 'Strict-Transport-Security': 'max-age=63072000', 'Access-Control-Allow-Origin': '*' };

function dressed(response, url, status = response.status) {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(PAGE_HEADERS)) headers.set(name, value);
  if (url.hostname.endsWith('.workers.dev')) headers.set('X-Robots-Tag', 'noindex');
  return new Response(response.body, { status, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const load = API[url.pathname];
    if (load) {
      fillEnv(env);
      return runNodeHandler((await load()).default, request);
    }
    if (url.pathname.startsWith('/api/')) return new Response('Not found', { status: 404 });
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });
    const moved = MOVED[url.pathname];
    if (moved) return Response.redirect(new URL(moved + url.search, url).href, 308);
    // html_handling выключен, чтобы /faq.html не превращался в /faq. Поэтому
    // index.html для адресов папок подставляем сами.
    if (url.pathname.endsWith('/')) {
      const page = await asset(env, url, `${url.pathname}index.html`);
      if (page.ok) return dressed(page, url);
    } else {
      const file = await env.ASSETS.fetch(request);
      if (file.status !== 404) return dressed(file, url);
      // /countries без черты: Vercel отдаёт страницу, мы уводим на адрес папки.
      if ((await asset(env, url, `${url.pathname}/index.html`)).ok) {
        return Response.redirect(new URL(`${url.pathname}/${url.search}`, url).href, 308);
      }
    }
    return dressed(await asset(env, url, '/404.html'), url, 404);
  },
};
