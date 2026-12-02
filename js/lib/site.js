// Официальный адрес сайта. При переезде на свой домен меняется здесь и в
// tools/address.py; остальные места перечислит tests/site-address.test.js.
export const SITE_ORIGIN = 'https://nerio-app.vercel.app';
export const SITE_HOST = new URL(SITE_ORIGIN).host;

// Где работает ИИ. Остаётся на Vercel и после переезда сайта (02.12.2026): на
// бесплатном Cloudflare чат не укладывается в 10 мс процессора.
export const AI_ORIGIN = 'https://nerio-app.vercel.app';
