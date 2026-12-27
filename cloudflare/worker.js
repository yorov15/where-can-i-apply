// Вход Cloudflare Worker. Страницы отдаёт хранилище статики (wrangler.jsonc),
// сюда доходят /api/*, /stat/*, адреса папок и то, чего среди файлов нет.
import { AI_ORIGIN } from '../js/lib/site.js';

// Вход и копии планов остались функциями на Vercel: имя файла с планом
// считается из SESSION_SECRET, а его Vercel обратно не отдаёт. Передаём запрос
// туда как есть. Адрес сайта прежний, поэтому cookie и возврат из Google не
// меняются. ИИ (/api/explain) браузер зовёт напрямую, js/lib/config.js.
const PASSED = new Set(['/api/auth', '/api/account']);
const HIDDEN = /^(cf-|x-forwarded-|x-real-ip$|x-vercel-|host$|connection$|content-length$|accept-encoding$)/i;

export async function passToVercel(request, url, send = fetch) {
  const headers = new Headers();
  for (const [name, value] of request.headers) if (!HIDDEN.test(name)) headers.set(name, value);
  const body = request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.arrayBuffer();
  try {
    const reply = await send(`${AI_ORIGIN}${url.pathname}${url.search}`, { method: request.method, headers, body, redirect: 'manual' });
    const own = new Headers(reply.headers);
    for (const name of [...own.keys()]) if (/^(x-vercel-|server$|content-encoding$|content-length$|transfer-encoding$|age$)/i.test(name)) own.delete(name);
    own.set('Cache-Control', 'no-store');
    return new Response(reply.body, { status: reply.status, headers: own });
  } catch {
    return new Response('{"error":"storage"}', { status: 502, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
  }
}

// Почта вошедшего человека: спрашиваем ту же функцию, что и сайт.
async function whoami(request, send = fetch) {
  const cookie = request.headers.get('cookie');
  if (!cookie) return null;
  try {
    const reply = await send(`${AI_ORIGIN}/api/account?do=status`, { headers: { cookie } });
    return (await reply.json()).user?.email ?? null;
  } catch {
    return null;
  }
}

// Те же переезды адресов, что в vercel.json. Редиректы со старых хостов
// остаются на Vercel: только он получает запросы на те имена.
const MOVED = {
  '/index.html': '/',
  '/countries/index.html': '/countries/',
  '/programs/index.html': '/programs/',
  '/topics/index.html': '/topics/',
};

const asset = (env, url, path) => env.ASSETS.fetch(new Request(new URL(path, url)));

// Заголовки страниц: первые два Vercel ставит сам, остальные — из vercel.json. Для файлов они же записаны в _headers;
// ответы, собранные здесь, получают их отсюда.
// frame-ancestors запрещает чужому сайту показать Nerio в рамке; остальная
// политика (CSP) стоит в самих страницах, вторую полную сюда не добавлять.
export const PAGE_HEADERS = {
  'Strict-Transport-Security': 'max-age=63072000',
  'Access-Control-Allow-Origin': '*',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Content-Security-Policy': "frame-ancestors 'none'",
};

function dressed(response, url, status = response.status) {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(PAGE_HEADERS)) headers.set(name, value);
  if (url.hostname.endsWith('.workers.dev')) headers.set('X-Robots-Tag', 'noindex');
  return new Response(response.body, { status, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (PASSED.has(url.pathname)) return passToVercel(request, url);
    if (url.pathname.startsWith('/stat/')) {
      // Отдельный файл: он зовёт cloudflare:workers, которого нет в Node.
      const { handleStat } = await import('./counter.js');
      const exists = async (path) => (await asset(env, url, path.endsWith('/') ? `${path}index.html` : path)).ok;
      return await handleStat(request, env, url, { whoami, exists }) ?? dressed(await asset(env, url, '/404.html'), url, 404);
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
