// Счёт посещений в нашем Counterscale (Cloudflare). Уходит адрес страницы без
// запроса и решётки, имя сайта, откуда пришли (без запроса) и метки utm.
// Анкета, план и даты остаются на устройстве. Протокол повторяет трекер
// Counterscale: сам трекер не берём, он не видит наши переходы и берёт адрес
// из canonical.
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$|\.localhost$|\.github\.io$/;
const UTM = { utm_source: 'us', utm_medium: 'um', utm_campaign: 'uc', utm_term: 'ut', utm_content: 'uco' };

export function cleanReferrer(referrer, host) {
  try {
    const from = new URL(referrer);
    return from.host === host ? '' : `${from.origin}${from.pathname}`;
  } catch {
    return '';
  }
}

export function collectUrl(base, { site, location, path, referrer = '', hit }) {
  const url = new URL(`${base}/collect`);
  const query = url.searchParams;
  query.set('p', path);
  query.set('h', `${location.protocol}//${location.hostname}`);
  query.set('r', cleanReferrer(referrer, location.host));
  query.set('sid', site);
  if (hit !== undefined) query.set('ht', String(hit));
  const own = new URLSearchParams(location.search);
  for (const [name, short] of Object.entries(UTM)) {
    if (own.get(name)) query.set(short, own.get(name));
  }
  return url.href;
}

// Возвращает null, пока адрес не задан или сайт открыт на своей машине или Pages.
export function createBeacon({ base, site, location, request }) {
  if (!base || !site || LOCAL.test(location.hostname)) return null;
  const options = { headers: { 'Content-Type': 'text/plain' }, credentials: 'omit' };
  const collect = (details) => request(collectUrl(base, { site, location, ...details }), { ...options, mode: 'no-cors', keepalive: true });
  // Номер захода Counterscale выводит из кэша браузера: по нему считают людей.
  const hitNumber = async () => {
    try {
      const reply = await request(`${base}/cache?sid=${encodeURIComponent(site)}`, options);
      return (await reply.json()).ht ?? 1;
    } catch {
      return 1;
    }
  };
  const quiet = () => {};
  return {
    visit: (referrer) => hitNumber().then((hit) => collect({ path: location.pathname, referrer, hit })).catch(quiet),
    // Шаги /event/… идут без номера захода: на число посетителей они не влияют.
    step: (path) => Promise.resolve().then(() => collect({ path })).catch(quiet),
  };
}
