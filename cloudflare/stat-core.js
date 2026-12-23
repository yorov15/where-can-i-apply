// Чистая часть счётчика: разбор запроса и страница с цифрами. Без привязок к Cloudflare.
import { COUNTED_STEPS } from '../js/lib/count.js';

const HOUR = 3600000;
// День считаем по Душанбе (UTC+5).
export const dayOf = (ms) => new Date(ms + 5 * HOUR).toISOString().slice(0, 10);
export const isToday = (httpDate, now) => {
  const at = Date.parse(httpDate ?? '');
  return Number.isFinite(at) && at <= now && dayOf(at) === dayOf(now);
};

export function cleanHit(query, { host, country }) {
  const path = query.get('p') ?? '';
  if (!/^\/[\w./-]{0,120}$/.test(path)) return null;
  const step = path.startsWith('/event/');
  if (step && !COUNTED_STEPS.includes(path.slice(7))) return null;
  let ref = '';
  try {
    const from = new URL(query.get('r'));
    if (/^https?:$/.test(from.protocol) && from.host !== host) ref = from.hostname.slice(0, 80);
  } catch { /* источника нет */ }
  return { path, step, ref, country: /^[A-Z]{2}$/.test(country ?? '') ? country : '??', fresh: !step && query.get('ht') === '1' };
}

const escape = (value) => String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const STEP_NAMES = { 'check-done': 'Прошли проверку', 'plan-added': 'Добавили программу в план', 'link-shared': 'Поделились ссылкой',
  'mentor-asked': 'Спросили Nero о неделе', 'mentor-step': 'Спросили Nero о шаге', 'nero-chat': 'Написали в чат Nero', 'returned-7d': 'Вернулись через неделю' };

function table(title, head, rows) {
  const body = rows.length ? rows.map((row) => `<tr>${row.map((cell) => `<td>${escape(cell)}</td>`).join('')}</tr>`).join('')
    : `<tr><td colspan="${head.length}">Пока пусто</td></tr>`;
  return `<h2>${title}</h2><table><tr>${head.map((cell) => `<th>${cell}</th>`).join('')}</tr>${body}</table>`;
}

export function statsPage({ days, paths, countries, refs, steps }) {
  const three = (rows) => rows.map((row) => [row.name, row.people, row.views]);
  return `<!DOCTYPE html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Посещения Nerio</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:720px;margin:24px auto;padding:0 16px;color:#1d1b19;background:#fff}table{border-collapse:collapse;width:100%}td,th{text-align:left;padding:6px 8px;border-bottom:1px solid #ddd;overflow-wrap:anywhere}td+td,th+th{text-align:right;white-space:nowrap}h2{margin:32px 0 8px;font-size:20px}</style>
<h1>Посещения за 30 дней</h1><p>Люди считаются по дням: кто зашёл в понедельник и во вторник, посчитан дважды. Дни по Душанбе.</p>
${table('По дням', ['День', 'Люди', 'Просмотры'], days.map((row) => [row.day, row.people, row.views]))}
${table('Шаги', ['Шаг', 'Люди'], steps.map((row) => [STEP_NAMES[row.name] ?? row.name, row.views]))}
${table('Страницы', ['Адрес', 'Люди', 'Просмотры'], three(paths))}
${table('Страны', ['Страна', 'Люди', 'Просмотры'], three(countries))}
${table('Откуда пришли', ['Сайт', 'Люди', 'Просмотры'], three(refs))}</html>`;
}
