// Аккаунт после входа. Все запросы — со своего сайта, сессия в cookie.
//   GET  /api/account?do=status  — включён ли вход и кто вошёл
//   GET  /api/account?do=data    — копия плана и анкеты (или null)
//   PUT  /api/account?do=data    — сохранить копию; 409 — на сервере уже
//                                  другая версия (она в ответе), 412 — вошёл
//                                  другой человек, чем думает вкладка
//   POST /api/account?do=logout  — выйти на этом устройстве
//   POST /api/account?do=delete  — удалить копию с сервера и выйти
// Настройки — в api/auth.js.
import {
  accountConfig, verifySession, parseCookies, clearCookie, validateWrite, userPath, ownerId, blobRead, saveDoc, blobDelete,
  sameSiteWrite, SESSION_COOKIE, MAX_DOC_BYTES,
} from './_account-core.js';

function send(res, status, json, cookies = []) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (cookies.length) res.setHeader('Set-Cookie', cookies);
  res.end(JSON.stringify(json));
}

async function readBody(req) {
  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > MAX_DOC_BYTES) return null;
  const parts = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > MAX_DOC_BYTES) return null;
    parts.push(part);
  }
  return Buffer.concat(parts).toString('utf8');
}

export default async function handler(req, res) {
  const config = accountConfig(process.env);
  const action = new URL(req.url, config.baseUrl).searchParams.get('do');
  const user = config.enabled ? verifySession(parseCookies(req.headers.cookie)[SESSION_COOKIE], config.sessionSecret) : null;
  if (action === 'status' && req.method === 'GET') {
    return send(res, 200, { enabled: config.enabled, user: user ? { id: ownerId(user.sub, config.sessionSecret), email: user.email, name: user.name } : null });
  }
  if (!config.enabled) return send(res, 404, { error: 'off' });
  const write = req.method !== 'GET';
  if (write && !sameSiteWrite(req.headers, config)) return send(res, 403, { error: 'origin' });
  if (action === 'logout' && req.method === 'POST') return send(res, 200, { ok: true }, [clearCookie(SESSION_COOKIE)]);
  if (!user) return send(res, 401, { error: 'login' }, [clearCookie(SESSION_COOKIE)]);
  const path = userPath(user.sub, config.sessionSecret);
  const owner = ownerId(user.sub, config.sessionSecret);
  try {
    if (action === 'data' && req.method === 'GET') return send(res, 200, { owner, doc: (await blobRead(fetch, config.blobToken, path)).doc });
    if (action === 'data' && req.method === 'PUT') {
      const body = validateWrite(await readBody(req));
      if (!body) return send(res, 400, { error: 'doc' });
      if (body.owner !== owner) return send(res, 412, { error: 'owner' });
      const saved = await saveDoc(fetch, config.blobToken, path, body);
      if (saved.conflict) return send(res, 409, { error: 'rev', doc: saved.doc });
      return send(res, 200, { ok: true, rev: saved.doc.rev, updatedAt: saved.doc.updatedAt });
    }
    if (action === 'delete' && req.method === 'POST') {
      await blobDelete(fetch, config.blobToken, path);
      return send(res, 200, { ok: true }, [clearCookie(SESSION_COOKIE)]);
    }
  } catch {
    return send(res, 502, { error: 'storage' });
  }
  return send(res, 405, { error: 'method' });
}
