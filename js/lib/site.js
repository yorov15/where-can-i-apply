// Официальный адрес сайта. При переезде на свой домен меняется здесь и в
// tools/address.py; остальные места перечислит tests/site-address.test.js.
export const SITE_ORIGIN = 'https://nerio-app.vercel.app';
export const SITE_HOST = new URL(SITE_ORIGIN).host;

// Где работает ИИ. Остаётся на Vercel и после переезда сайта (02.12.2026): на
// бесплатном Cloudflare чат не укладывается в 10 мс процессора.
export const AI_ORIGIN = 'https://nerio-app.vercel.app';

// Прежний адрес. Пока он совпадает с SITE_ORIGIN, объявления о переезде нет:
// оно появится само, когда при переключении сменят SITE_ORIGIN.
export const OLD_ORIGIN = 'https://nerio-app.vercel.app';

// Звать ли забрать свой файл: только на старом адресе после переезда и только
// того, у кого в этом браузере есть что терять.
export function showMoveNotice({ host, empty, siteOrigin = SITE_ORIGIN, oldOrigin = OLD_ORIGIN }) {
  const old = new URL(oldOrigin).host;
  return host === old && old !== new URL(siteOrigin).host && !empty;
}
