// Аккаунт: вход через Google и копия плана и анкеты на сервере.
// Чистые функции без сети и без process.env: их проверяют тесты, а
// api/auth.js и api/account.js только подставляют настройки и fetch.
//
// Сессия — подписанная HMAC строка в cookie HttpOnly. Ни токен Google, ни
// сессия в JavaScript страницы не попадают. Копия хранится в закрытом
// хранилище Vercel Blob под именем, которое выводится из id Google и
// секрета сервера, поэтому по имени файла человека не узнать.
import { createHmac, createHash, timingSafeEqual, randomBytes } from 'node:crypto';
import { SITE_ORIGIN, OLD_ORIGIN } from '../js/lib/site.js';

export const SESSION_COOKIE = 'nerio_session';
export const STATE_COOKIE = 'nerio_oauth';
export const SESSION_DAYS = 180;
export const STATE_MINUTES = 10;
export const MAX_DOC_BYTES = 600_000;
// Сохранённая копия длиннее запроса: в ней rev и updatedAt вместо owner и base.
const MAX_WRITE_BYTES = MAX_DOC_BYTES - 200;
export const BLOB_API = 'https://vercel.com/api/blob';
export const BLOB_API_VERSION = '13';
const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token';
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

const b64url = (value) => Buffer.from(value).toString('base64url');
const unb64url = (value) => Buffer.from(value, 'base64url').toString('utf8');
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

export function randomToken(bytes = 24) { return randomBytes(bytes).toString('base64url'); }

function mac(text, secret) { return createHmac('sha256', secret).update(text).digest('base64url'); }

function sameText(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && timingSafeEqual(left, right);
}

// Настройки собраны вместе: вход включается, только когда есть всё.
export function accountConfig(env = {}) {
  const config = {
    clientId: (env.GOOGLE_CLIENT_ID || '').trim(),
    clientSecret: (env.GOOGLE_CLIENT_SECRET || '').trim(),
    sessionSecret: (env.SESSION_SECRET || '').trim(),
    blobToken: (env.BLOB_READ_WRITE_TOKEN || '').trim(),
    baseUrl: (env.ACCOUNT_BASE_URL || SITE_ORIGIN).trim().replace(/\/+$/, ''),
  };
  config.enabled = Boolean(config.clientId && config.clientSecret && config.sessionSecret.length >= 32 && blobStoreId(config.blobToken));
  return config;
}

export function signSession(user, secret, now = Date.now()) {
  const payload = b64url(JSON.stringify({ sub: user.sub, email: user.email ?? null, name: user.name ?? null,
    exp: Math.floor(now / 1000) + SESSION_DAYS * 86400 }));
  return `${payload}.${mac(payload, secret)}`;
}

export function verifySession(token, secret, now = Date.now()) {
  if (typeof token !== 'string' || !secret || token.length > 2000) return null;
  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra !== undefined || !sameText(signature, mac(payload, secret))) return null;
  try {
    const user = JSON.parse(unb64url(payload));
    if (!object(user) || typeof user.sub !== 'string' || !user.sub || !Number.isFinite(user.exp)) return null;
    if (user.exp * 1000 <= now) return null;
    return { sub: user.sub, email: typeof user.email === 'string' ? user.email : null, name: typeof user.name === 'string' ? user.name : null };
  } catch { return null; }
}

export function parseCookies(header) {
  const out = {};
  for (const part of String(header ?? '').split(';')) {
    const at = part.indexOf('=');
    if (at < 1) continue;
    const name = part.slice(0, at).trim();
    if (!name || Object.hasOwn(out, name)) continue;
    try { out[name] = decodeURIComponent(part.slice(at + 1).trim()); } catch { /* битый cookie пропускаем */ }
  }
  return out;
}

export function cookie(name, value, { maxAge, path = '/' } = {}) {
  return [`${name}=${encodeURIComponent(value)}`, `Path=${path}`, `Max-Age=${maxAge}`, 'HttpOnly', 'Secure', 'SameSite=Lax'].join('; ');
}
export const clearCookie = (name, path = '/') => cookie(name, '', { maxAge: 0, path });

export function redirectUri(config) { return `${config.baseUrl}/api/auth`; }

export function googleAuthUrl(config, state) {
  const params = new URLSearchParams({ client_id: config.clientId, redirect_uri: redirectUri(config), response_type: 'code',
    scope: 'openid email profile', state, prompt: 'select_account', access_type: 'online' });
  return `${GOOGLE_AUTH}?${params}`;
}

// id_token пришёл прямо от Google по TLS в ответ на обмен кода, поэтому
// подпись повторно не проверяем (OpenID Connect Core, 3.1.3.7), но
// адресата, издателя и срок проверяем.
export function userFromIdToken(idToken, clientId, now = Date.now()) {
  if (typeof idToken !== 'string') return null;
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;
  try {
    const claims = JSON.parse(unb64url(parts[1]));
    const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!audience.includes(clientId) || !ISSUERS.includes(claims.iss)) return null;
    if (!Number.isFinite(claims.exp) || claims.exp * 1000 <= now) return null;
    if (typeof claims.sub !== 'string' || !claims.sub) return null;
    return { sub: claims.sub, email: claims.email_verified === false ? null : (claims.email ?? null), name: claims.name ?? null };
  } catch { return null; }
}

// Копия: анкета, состояние маршрута, версия и время записи. Сами поля
// проверяет сайт при загрузке, сервер следит за формой и размером. Версию
// и время ставит сервер: часам браузера верить нельзя.
export function validateDoc(text) {
  if (typeof text !== 'string' || Buffer.byteLength(text) > MAX_DOC_BYTES) return null;
  try {
    const doc = JSON.parse(text);
    if (!object(doc) || doc.v !== 1 || typeof doc.rev !== 'string' || !doc.rev
      || typeof doc.updatedAt !== 'string' || !Number.isFinite(Date.parse(doc.updatedAt))) return null;
    if (doc.profile !== null && !object(doc.profile)) return null;
    if (doc.route !== null && !object(doc.route)) return null;
    return { v: 1, rev: doc.rev, updatedAt: doc.updatedAt, profile: doc.profile, route: doc.route };
  } catch { return null; }
}

// Запрос на запись: на какой версии основан и чей это план по мнению вкладки.
export function validateWrite(text) {
  if (typeof text !== 'string' || Buffer.byteLength(text) > MAX_WRITE_BYTES) return null;
  try {
    const body = JSON.parse(text);
    if (!object(body) || body.v !== 1 || typeof body.owner !== 'string') return null;
    if (body.base !== null && (typeof body.base !== 'string' || !body.base)) return null;
    if (body.profile !== null && !object(body.profile)) return null;
    if (body.route !== null && !object(body.route)) return null;
    return { owner: body.owner, base: body.base, profile: body.profile, route: body.route };
  } catch { return null; }
}

export function blobStoreId(token) {
  const parts = String(token ?? '').split('_');
  return parts.length >= 5 && parts[0] === 'vercel' && parts[1] === 'blob' && parts[2] === 'rw' ? parts[3] : '';
}

export function userPath(sub, secret) {
  return `users/${createHash('sha256').update(`${secret}:${sub}`).digest('hex').slice(0, 40)}.json`;
}

// Код владельца для браузера: отличает один аккаунт от другого, но ни id
// Google, ни имени файла не выдаёт.
export function ownerId(sub, secret) {
  return createHash('sha256').update(`owner:${secret}:${sub}`).digest('hex').slice(0, 24);
}

const blobHeaders = (token, extra = {}) => ({ authorization: `Bearer ${token}`, 'x-api-version': BLOB_API_VERSION,
  'x-vercel-blob-store-id': blobStoreId(token), ...extra });

// Читаем мимо кэша: по старой копии нельзя решать, изменилась ли она. Битый
// файл — ошибка, а не «копии нет»: иначе поверх него легла бы новая.
export async function blobRead(fetcher, token, path) {
  const url = `https://${blobStoreId(token)}.private.blob.vercel-storage.com/${path}?cache=0`;
  const response = await fetcher(url, { headers: { authorization: `Bearer ${token}` } });
  if (response.status === 404) return { doc: null, etag: null };
  if (!response.ok) throw new Error(`blob read ${response.status}`);
  const doc = validateDoc(await response.text());
  if (!doc) throw new Error('blob doc');
  return { doc, etag: (response.headers?.get('etag') ?? '').replace(/^W\//, '') || null };
}

// Запись с условием: новый файл — только если его ещё нет, старый — только
// если он не изменился с момента чтения (etag).
export async function blobWrite(fetcher, token, path, doc, { create = false, etag = null } = {}) {
  const response = await fetcher(`${BLOB_API}/?${new URLSearchParams({ pathname: path })}`, {
    method: 'PUT', body: JSON.stringify(doc),
    headers: blobHeaders(token, { 'x-vercel-blob-access': 'private', 'x-add-random-suffix': '0', 'x-allow-overwrite': create ? '0' : '1',
      'x-content-type': 'application/json', 'x-cache-control-max-age': '60', ...(!create && etag ? { 'x-if-match': etag } : {}) }),
  });
  if (!response.ok) throw new Error(`blob write ${response.status}`);
  return true;
}

// Сохранить, если на сервере всё ещё версия base (null — копии нет). Иначе
// вернуть ту копию, что там лежит: браузер сольёт и попробует снова.
export async function saveDoc(fetcher, token, path, { base, profile, route }, { rev = randomToken(9), now = new Date().toISOString() } = {}) {
  const current = await blobRead(fetcher, token, path);
  if ((current.doc?.rev ?? null) !== base) return { conflict: true, doc: current.doc };
  const doc = { v: 1, rev, updatedAt: now, profile, route };
  try {
    await blobWrite(fetcher, token, path, doc, { create: !current.doc, etag: current.etag });
    return { conflict: false, doc };
  } catch (error) {
    // Отказ мог значить, что кто-то успел раньше. Проверяем.
    const after = await blobRead(fetcher, token, path);
    if (after.doc?.rev === rev) return { conflict: false, doc };
    if ((after.doc?.rev ?? null) !== base) return { conflict: true, doc: after.doc };
    throw error;
  }
}

export async function blobDelete(fetcher, token, path) {
  const url = `https://${blobStoreId(token)}.private.blob.vercel-storage.com/${path}`;
  const response = await fetcher(`${BLOB_API}/delete`, { method: 'POST', body: JSON.stringify({ urls: [url] }),
    headers: blobHeaders(token, { 'content-type': 'application/json' }) });
  if (!response.ok) throw new Error(`blob delete ${response.status}`);
  return true;
}

// Изменяющие запросы принимаются только со своего сайта и со своим
// заголовком: чужая страница не может отправить его без разрешения CORS.
// Прежний адрес тоже наш: кто вошёл там до переезда, сохраняет копию дальше.
// Ему верим только в запросе на него же.
export function sameSiteWrite(headers, config) {
  const own = headers.origin === config.baseUrl;
  const previous = headers.origin === OLD_ORIGIN && headers.host === new URL(OLD_ORIGIN).host;
  return headers['x-nerio'] === '1' && (own || previous);
}
