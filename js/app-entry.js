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
const fullApp = () => {
  boot?.legacyData();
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
const afterPaint = () => new Promise(resolve => {
  // В скрытой вкладке rAF не придёт; не блокируем обычное приложение.
  if (document.hidden) { resolve(); return; }
  const timer = setTimeout(resolve, 250);
  requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(timer); resolve(); }));
});

async function start() {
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
        const seed = view.firstWeek(packets, boot.ids);
        if (seed && stillGuestWeek()) {
          view.paintFirstWeek(seed);
          globalThis.__nerioWeekSeed = { ...seed, packets, matches:stillGuestWeek };
          await afterPaint();
        }
      }
    } catch { /* Недоступный пакет не мешает полному приложению. */ }
    finally { clearTimeout(timer); controller.abort(); }
  }
  boot?.packetController?.abort();
  return fullApp();
}

start().catch(() => {
  // У штатной оболочки остаются ссылки «Попробовать снова» и «Каталог».
  document.getElementById('app-boot').hidden = false;
});
