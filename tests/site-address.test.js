// Адрес сайта: код берёт его из js/lib/site.js и tools/address.py, а в
// написанных руками страницах он стоит буквально. При смене домена этот тест
// называет всё, что осталось на старом.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AI_ORIGIN, OLD_ORIGIN, SITE_ORIGIN } from '../js/lib/site.js';
import { EXPLAIN_URL } from '../js/lib/config.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('генераторы и сайт знают один адрес', () => {
  assert.equal(read('tools/address.py').match(/^ORIGIN = "([^"]+)"/m)[1], SITE_ORIGIN);
});

test('canonical, og и sitemap в написанных руками файлах стоят на этом адресе', () => {
  const stale = [];
  for (const page of ['index.html', 'faq.html', 'glossary.html', 'privacy.html', 'opportunities.html']) {
    for (const [tag] of read(page).matchAll(/<(?:link rel="canonical"|meta property="og:(?:url|image)")[^>]*>/g)) {
      if (!tag.includes(`="${SITE_ORIGIN}/`)) stale.push(`${page}: ${tag}`);
    }
  }
  if (!read('robots.txt').includes(`Sitemap: ${SITE_ORIGIN}/sitemap.xml`)) stale.push('robots.txt: Sitemap');
  const csp = read('index.html').match(/connect-src ([^;"]+)/)[1].split(' ');
  if (!csp.includes(SITE_ORIGIN)) stale.push('index.html: connect-src');
  const site = read('index.html').match(/"@type":"WebSite","@id":"([^"]+)#website"/)?.[1];
  if (site !== `${SITE_ORIGIN}/`) stale.push('index.html: JSON-LD WebSite');
  assert.deepEqual(stale, []);
});

test('прежний адрес не меняется вместе с адресом сайта', () => {
  // Иначе объявление о переезде молча не покажется никому.
  assert.equal(OLD_ORIGIN, 'https://nerio-app.vercel.app');
});

test('ИИ остаётся на Vercel, какой бы ни был адрес сайта', () => {
  assert.ok(AI_ORIGIN.endsWith('.vercel.app'));
  assert.equal(EXPLAIN_URL, `${AI_ORIGIN}/api/explain`);
  const csp = read('index.html').match(/connect-src ([^;"]+)/)[1].split(' ');
  assert.ok(csp.includes(AI_ORIGIN), 'index.html: connect-src');
  // Функция на Vercel пускает сайт по его адресу без отдельной настройки.
  assert.match(read('api/explain.js'), /new Set\(\[[^\]]*SITE_ORIGIN/);
  for (const name of ['chat', 'essay', 'mentor', 'mentor-step']) {
    assert.ok(read(`tools/${name}-exam.mjs`).includes("arg('url', EXPLAIN_URL)"), name);
  }
});
