import { AI_ORIGIN } from './site.js';

// Адрес прокси с ИИ-объяснением (api/explain.js, развёрнутый на Vercel).
//
// Функция развёрнута на Vercel, сайт стоит на GitHub Pages: адрес полный,
// а в самой функции по умолчанию разрешены адреса Pages, nerio-app.vercel.app и прежний kuda-podat.vercel.app. Если
// поставить null, кнопки «Объяснить» на сайте не будет вовсе, и он
// вернётся к работе без единого запроса наружу.
export const EXPLAIN_URL = `${AI_ORIGIN}/api/explain`;

// Наш счётчик посещений Counterscale на Cloudflare. Пустая строка — выключен:
// ни одного запроса. Включая: адрес воркера без косой черты в конце, он же в
// connect-src в index.html и абзац в privacy.html (проверяет tests/beacon.test.js).
export const COUNTERSCALE_URL = '';
export const COUNTERSCALE_SITE = 'nerio';

// Наставник на Главной (режим mentor-week той же функции). Включать только
// после экзамена tools/mentor-exam.mjs на живой функции: 0 выдумок, не меньше 9 из 10.
export const MENTOR_ON = true;
// Наставник у шага маршрута в «Моём пути» (режим mentor-step). Включать только
// после экзамена tools/mentor-step-exam.mjs на живой функции: 0 выдумок, не меньше 9 из 10.
export const MENTOR_STEP_ON = true;
// Свободный вопрос к Nero (режим chat той же функции) в панели кнопки и на
// вкладке Nero. Пока false, поля ввода нет: вместо него «Чат с Nero скоро
// заработает», быстрые кнопки работают. Включать после того, как серверная
// ветка выложит режим chat и пройдёт свой экзамен.
export const CHAT_ON = true;

// Короткое объяснение недели не использует существующие режимы чата.
// При включении сюда нужен явный адаптер async ({ system, input, signal }) => строка JSON.
export const WEEK_EXPLANATION_ON = false;
export const WEEK_EXPLANATION_PROVIDER = null;
