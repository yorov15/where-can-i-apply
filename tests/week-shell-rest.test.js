import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as routes from '../js/shell/routes.js';
import { activeTab } from '../js/shell/tabbar.js';
import { routeSection } from '../js/route/route-view.js';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('анкета из «Я» открывается с сохранённой вкладкой; старые адреса по-прежнему работают', () => {
  assert.equal(routes.toInternal('#me/profile'), '#me/profile');
  assert.equal(activeTab('#me/profile'), 'me');
  assert.equal(routes.toInternal('#me/settings'), '#route/files');
  assert.equal(routes.toInternal('#check'), '#profile');
  assert.equal(activeTab('#profile'), 'programs');
  assert.equal(routes.toInternal('#plan/materials/stories'), '#route/stories');
  assert.equal(routes.toInternal('#plan/materials/school'), '#route/school');
  assert.equal(routeSection(routes.toInternal('#plan/materials/recommenders')), 'recommenders');
  assert.equal(routeSection(routes.toInternal('#nero')), 'nero');
});

test('заголовок плана, а не общая подготовка, на экранах материалов, Nero и «Я»', () => {
  for (const [hash, title] of [
    ['#plan/materials', 'Материалы для заявок'],
    ['#route/needs', 'Материалы для заявок'],
    ['#route/school', 'Материалы для заявок'],
    ['#me/settings', 'Аккаунт и настройки'],
    ['#nero', 'Nero'],
    ['#route/preparation', 'Мои цели и подготовка'],
  ]) assert.equal(routes.routeHeading(routes.toInternal(hash))[1], title, hash);
});

test('прямые страницы стран и подборок имеют общий порядок разделов и читаемый HTML', () => {
  for (const path of ['countries/index.html', 'countries/ca.html', 'topics/polnoe-finansirovanie.html']) {
    const html = read(path);
    const nav = html.match(/<nav class="tabbar"[^>]*>(.*?)<\/nav>/)?.[1];
    const tabs = [...(nav ?? '').matchAll(/href="\.\.\/#(today|programs|plan|nero)"/g)].map((match) => match[1]);
    assert.deepEqual(tabs, ['today', 'programs', 'plan', 'nero'], path);
    assert.match(nav, /href="\.\.\/#programs" aria-current="true"/, path);
    assert.match(html, /<main id="main" tabindex="-1">[\s\S]*?<h1>/, path);
    assert.match(html, /<script src="\.\.\/js\/theme\.js"><\/script>/, path);
    assert.match(html, /href="\.\.\/#me" aria-label="Я/, path);
    assert.match(html, /rel="canonical"/, path);
  }
});
