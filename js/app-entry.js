// Вход на Неделю не загружает общий модуль до первого дела.
import { loadWeekPackets } from './shell/week-data.js';

const boot = globalThis.__nerioFastWeek;
const accountStatus = '/api/account?do=status';
const stillGuestWeek = () => {
  try {
    const meta = JSON.parse(localStorage.getItem('nerio-sync') || '{}');
    return (location.hash === boot.hash || boot.hash === '#week' && location.hash === '#today') && !new URLSearchParams(location.search).has('login')
      && meta && typeof meta === 'object' && !Array.isArray(meta) && Object.keys(meta).length === 0
      && localStorage.getItem('eligibility-profile') === boot.profile
      && localStorage.getItem('eligibility-route') === boot.route;
  } catch { return false; }
};
const fullApp = seeded => {
  if (!seeded) boot?.legacyData();
  const preloads = document.getElementById('app-module-preloads');
  if (preloads && !preloads.dataset.active) {
    preloads.dataset.active = 'true';
    document.head.append(preloads.content.cloneNode(true));
  }
  const main = import('./main.js');
  const insight = document.createElement('script');
  insight.src = '/_vercel/insights/script.js';
  insight.async = true;
  document.head.append(insight);
  return main;
};
async function start() {
  let seeded = false;
  if (boot && stillGuestWeek()) {
    const controller = boot.packetController ?? new AbortController();
    const result = Promise.all([
      boot.packetData ?? loadWeekPackets(boot.ids, {preloaded:boot.packets,signal:controller.signal}),
      globalThis.__nerioEarly?.[accountStatus]?.then(res=>res?.ok ? res.clone().json() : null),
      import('./today/week-start-view.js'),
    ]);
    let timer;
    try {
      const [packets,account,view] = await Promise.race([
        result,
        new Promise(resolve=>{ timer=setTimeout(()=>resolve([]),2200); }),
      ]);
      if (packets && account?.user === null && typeof account.enabled === 'boolean' && stillGuestWeek()) {
        const seed = view.firstWeek(packets, boot.ids, Date.now(), boot.timeZone);
        if (seed && stillGuestWeek()) {
          view.paintFirstWeek(seed);
          globalThis.__nerioWeekSeed = { ...seed, packets, guestEnabled:account.enabled, matches:stillGuestWeek };
          seeded = true;
        }
      }
    } catch { /* Недоступный пакет не мешает полному приложению. */ }
    finally { clearTimeout(timer); controller.abort(); }
  }
  boot?.packetController?.abort();
  return fullApp(seeded);
}

start().catch(() => {
  // У штатной оболочки остаются ссылки «Попробовать снова» и «Каталог».
  document.getElementById('app-boot').hidden = false;
});
