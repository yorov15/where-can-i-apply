// Вход через Google. Один адрес на оба шага:
//   /api/auth                 — уводит на страницу выбора аккаунта Google;
//   /api/auth?code=…&state=…  — Google вернул человека: меняем код на
//                               id_token, ставим cookie сессии, ведём в «Я».
// Настройки в Vercel: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, SESSION_SECRET
// (не короче 32 знаков), BLOB_READ_WRITE_TOKEN (закрытое хранилище Blob),
// ACCOUNT_BASE_URL (по умолчанию SITE_ORIGIN из js/lib/site.js). В Google
// Cloud адрес возврата: <ACCOUNT_BASE_URL>/api/auth.
import {
  accountConfig, googleAuthUrl, redirectUri, randomToken, cookie, clearCookie, parseCookies, signSession,
  userFromIdToken, SESSION_COOKIE, STATE_COOKIE, SESSION_DAYS, STATE_MINUTES, GOOGLE_TOKEN,
} from './_account-core.js';

function go(res, location, cookies = []) {
  res.statusCode = 302;
  res.setHeader('Location', location);
  res.setHeader('Cache-Control', 'no-store');
  if (cookies.length) res.setHeader('Set-Cookie', cookies);
  res.end();
}

export default async function handler(req, res) {
  const config = accountConfig(process.env);
  const back = (reason) => go(res, `${config.baseUrl}/?login=${reason}#me`, [clearCookie(STATE_COOKIE, '/api/auth')]);
  if (req.method !== 'GET') { res.statusCode = 405; return res.end(); }
  if (!config.enabled) return back('off');
  const url = new URL(req.url, config.baseUrl);
  const code = url.searchParams.get('code');
  if (!code) {
    if (url.searchParams.get('error')) return back('cancel');
    const state = randomToken();
    return go(res, googleAuthUrl(config, state), [cookie(STATE_COOKIE, state, { maxAge: STATE_MINUTES * 60, path: '/api/auth' })]);
  }
  const expected = parseCookies(req.headers.cookie)[STATE_COOKIE];
  const state = url.searchParams.get('state');
  if (!expected || !state || expected !== state) return back('state');
  try {
    const response = await fetch(GOOGLE_TOKEN, {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code, client_id: config.clientId, client_secret: config.clientSecret,
        redirect_uri: redirectUri(config), grant_type: 'authorization_code' }),
    });
    if (!response.ok) return back('google');
    const user = userFromIdToken((await response.json()).id_token, config.clientId);
    if (!user) return back('google');
    return go(res, `${config.baseUrl}/?login=ok#me`, [
      clearCookie(STATE_COOKIE, '/api/auth'),
      cookie(SESSION_COOKIE, signSession(user, config.sessionSecret), { maxAge: SESSION_DAYS * 86400 }),
    ]);
  } catch {
    return back('google');
  }
}
