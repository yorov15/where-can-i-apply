// Функции из api/ написаны под Vercel: обработчик(req, res) в духе Node.
// Здесь из Request собирается ровно то, чем они пользуются, а из их ответа —
// Response. Так один и тот же код работает на обоих хостингах, пока идёт переезд.

// Эти заголовки с адресом клиента Vercel переписывал сам. Cloudflare пропускает
// присланное клиентом как есть: меняя их, можно обойти все лимиты на один IP.
const SPOOFABLE = ['x-vercel-forwarded-for', 'x-real-ip', 'x-forwarded-for'];

export function toNodeRequest(request) {
  const url = new URL(request.url);
  const headers = Object.fromEntries(request.headers);
  for (const name of SPOOFABLE) delete headers[name];
  const ip = request.headers.get('cf-connecting-ip');
  if (ip) headers['x-real-ip'] = ip;
  return {
    method: request.method,
    url: url.pathname + url.search,
    headers,
    socket: {},
    // Тело отдаём частями: потолок по байтам обработчик считает сам.
    async *[Symbol.asyncIterator]() {
      if (!request.body) return;
      for await (const part of request.body) yield Buffer.from(part);
    },
  };
}

export async function runNodeHandler(handler, request) {
  const headers = new Headers();
  let body = null;
  const res = {
    statusCode: 200,
    headersSent: false,
    setHeader(name, value) {
      headers.delete(name);
      // Несколько cookie — это несколько заголовков, а не строка через запятую.
      for (const item of Array.isArray(value) ? value : [value]) headers.append(name, String(item));
    },
    end(chunk) {
      body = chunk ?? null;
      res.headersSent = true;
    },
  };
  await handler(toNodeRequest(request), res);
  const empty = [204, 205, 304].includes(res.statusCode);
  return new Response(empty ? null : body, { status: res.statusCode, headers });
}
