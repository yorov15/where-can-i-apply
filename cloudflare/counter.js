// Свой счётчик посещений. Принимает запросы js/lib/beacon.js (протокол
// Counterscale) и хранит суммы по дням в Durable Object с SQLite: день, адрес,
// страна, сайт-источник. Ни IP, ни cookie, ни номера посетителя здесь нет.
// «Новый за день» браузер определяет сам по своему кэшу (/stat/cache).
import { DurableObject } from 'cloudflare:workers';
import { cleanHit, dayOf, isToday, statsPage } from './stat-core.js';

const DAY_ROWS = 20000; // потолок строк в день: чужой скрипт не раздует таблицу

export class Counter extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS hits (day TEXT, path TEXT, country TEXT, ref TEXT,
      views INTEGER, people INTEGER, PRIMARY KEY (day, path, country, ref)) WITHOUT ROWID`);
  }

  add({ day, path, country, ref, fresh }) {
    const sql = this.ctx.storage.sql;
    const known = sql.exec('SELECT 1 FROM hits WHERE day=? AND path=? AND country=? AND ref=?', day, path, country, ref).toArray().length;
    if (!known && sql.exec('SELECT COUNT(*) AS n FROM hits WHERE day=?', day).one().n >= DAY_ROWS) return;
    sql.exec(`INSERT INTO hits VALUES (?,?,?,?,1,?) ON CONFLICT DO UPDATE SET views=views+1, people=people+excluded.people`,
      day, path, country, ref, fresh ? 1 : 0);
  }

  report(since) {
    const all = (query) => this.ctx.storage.sql.exec(query, since).toArray();
    const pages = `FROM hits WHERE day>=? AND path NOT LIKE '/event/%'`;
    return {
      days: all(`SELECT day, SUM(people) AS people, SUM(views) AS views ${pages} GROUP BY day ORDER BY day DESC`),
      paths: all(`SELECT path AS name, SUM(people) AS people, SUM(views) AS views ${pages} GROUP BY path ORDER BY views DESC LIMIT 30`),
      countries: all(`SELECT country AS name, SUM(people) AS people, SUM(views) AS views ${pages} GROUP BY country ORDER BY views DESC LIMIT 20`),
      refs: all(`SELECT ref AS name, SUM(people) AS people, SUM(views) AS views ${pages} AND ref<>'' GROUP BY ref ORDER BY views DESC LIMIT 20`),
      steps: all(`SELECT substr(path, 8) AS name, SUM(views) AS views FROM hits WHERE day>=? AND path LIKE '/event/%' GROUP BY path ORDER BY views DESC`),
    };
  }
}

const counter = (env) => env.COUNTER.get(env.COUNTER.idFromName('nerio'));
const plain = (status, body = null, headers = {}) => new Response(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

// whoami(request) отдаёт почту вошедшего; exists(path) — есть ли такая страница.
export async function handleStat(request, env, url, { whoami, exists }) {
  const now = Date.now();
  if (url.pathname === '/stat/cache' && request.method === 'GET') {
    const seen = isToday(request.headers.get('if-modified-since'), now);
    return new Response(JSON.stringify({ ht: seen ? 2 : 1 }), { headers: { 'Content-Type': 'application/json',
      'Cache-Control': 'private, no-cache', 'Last-Modified': new Date(now).toUTCString() } });
  }
  if (url.pathname === '/stat/collect' && request.method === 'GET') {
    const hit = cleanHit(url.searchParams, { host: url.host, country: request.cf?.country });
    // Чужая страница не должна крутить счёт: браузер сам ставит этот заголовок.
    const own = (request.headers.get('sec-fetch-site') ?? 'same-origin') === 'same-origin';
    if (hit && own && env.COUNTER && (hit.step || await exists(hit.path))) {
      await counter(env).add({ ...hit, day: dayOf(now) });
    }
    return plain(204);
  }
  if (url.pathname === '/stat/' && request.method === 'GET') {
    const email = await whoami(request);
    const owner = String(env.OWNER_EMAIL ?? '').trim().toLowerCase();
    if (!owner || !email || email.toLowerCase() !== owner) return null;
    const html = statsPage(await counter(env).report(dayOf(now - 29 * 86400000)));
    return plain(200, html, { 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" });
  }
  return null;
}
