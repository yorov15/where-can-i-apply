import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { activeTab, meLetter } from '../js/shell/tabbar.js';
import { routeSection } from '../js/route/route-view.js';

test('программы, анкета и страницы программ — вкладка «Программы»', () => {
  assert.equal(activeTab('#programs'), 'programs');
  assert.equal(activeTab('#profile'), 'programs');
  assert.equal(activeTab('#program/x'), 'programs');
  assert.equal(activeTab('#countries'), 'programs');
  assert.equal(activeTab('#country/jp'), 'programs');
});

test('Неделя и её дела — вкладка «Неделя»', () => {
  assert.equal(activeTab('#today'), 'home');
  assert.equal(activeTab('#week'), 'home');
  assert.equal(activeTab('#today/work/test-id'), 'home');
});

test('дела и цели — вкладка «План»', () => {
  assert.equal(activeTab('#route/preparation'), 'plan');
  assert.equal(activeTab('#route/applications'), 'plan');
  assert.equal(activeTab('#plan/goals'), 'plan');
});

test('Nero — своя вкладка', () => {
  assert.equal(activeTab('#route/nero'), 'nero');
  assert.equal(activeTab('#nero'), 'nero');
});

test('файлы и «Я» — кружок «Я» в шапке', () => {
  assert.equal(activeTab('#route/files'), 'me');
  assert.equal(activeTab('#me'), 'me');
  assert.equal(activeTab('#me/settings'), 'me');
});

test('на пустом адресе вкладка горит, только когда открыта Неделя, а не лендинг', () => {
  assert.equal(activeTab(''), null);
  assert.equal(activeTab('', 'home'), 'home');
  assert.equal(activeTab('#about'), null);
});

test('буква в кружке «Я» — первая из имени, иначе из почты', () => {
  assert.equal(meLetter({ name: 'аня', email: 'z@x.org' }), 'А');
  assert.equal(meLetter({ name: ' ', email: 'z@x.org' }), 'Z');
  assert.equal(meLetter({ name: '😀я' }), '😀');
  assert.equal(meLetter(null), '');
  assert.equal(meLetter({}), '');
});

test('на всех страницах одни и те же четыре вкладки и кружок «Я»', () => {
  for (const page of ['index', 'faq', 'glossary', 'opportunities', 'privacy', '404']) {
    const html = readFileSync(new URL(`../${page}.html`, import.meta.url), 'utf8');
    const bar = html.slice(html.indexOf('<nav id="tabbar"') < 0 ? html.indexOf('<nav class="tabbar"') : html.indexOf('<nav id="tabbar"')).split('</nav>')[0];
    const tabs = [...bar.matchAll(/<a class="tab"[^>]*href="([^"]+)"[^>]*>.*?<\/a>/gs)].map(([all, href]) => [href.replace(/^(\.\/|\/|index\.html)/, ''), all.replace(/<[^>]+>/g, '').trim()]);
    assert.deepEqual(tabs, [['#today', 'Неделя'], ['#programs', 'Программы'], ['#plan', 'План'], ['#nero', 'Nero']], page);
    assert.ok(/<a class="me-link"[^>]*href="[^"]*#me"[^>]*aria-label="Я/.test(html), page);
    assert.ok(!/help-link|ai-fab/.test(html), page);
    // Тема на страницах без «Я» под рукой остаётся в шапке, справка — ссылкой.
    assert.ok(/id="theme-toggle"/.test(html), page);
    assert.ok(/href="[^"]*faq\.html"/.test(html), page);
  }
});

test('во всех экранах «Я» есть тема и справка', () => {
  const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  const me = read('js/route/route-view.js');
  for (const part of ["'faq.html'", "'glossary.html'", 'dataset.themeToggle']) assert.ok(me.includes(part), part);
  assert.match(read('js/theme.js'), /data-theme-toggle/);
});

test('отдельной кнопки Nero больше нет', () => {
  for (const path of ['js/nero/ai-fab.js', 'js/lib/ai-fab.js']) assert.equal(existsSync(new URL(`../${path}`, import.meta.url)), false, path);
  for (const path of ['css/style.css', 'index.html', 'js/main.js']) assert.doesNotMatch(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'), /ai-fab|ai-panel|has-fab/, path);
});

test('ссылки на разделы пути открывают нужный слой, неизвестная ссылка возвращает работы', () => {
  assert.equal(routeSection('#route'), 'works');
  assert.equal(routeSection('#route/new'), 'works');
  assert.equal(routeSection('#route/preparation'), 'preparation');
  assert.equal(routeSection('#route/applications'), 'applications');
  assert.equal(routeSection('#route/files'), 'files');
  assert.equal(routeSection('#route/nero'), 'nero');
  assert.equal(routeSection('#route/unknown'), 'works');
});

test('границы адресов: #planets и #measure не считаются разделами плана и «Я»', () => {
  assert.equal(activeTab('#planets'), 'programs');
  assert.equal(activeTab('#measure'), 'programs');
  assert.equal(activeTab('#plan'), 'plan');
  assert.equal(activeTab('#plan/materials'), 'plan');
  assert.equal(activeTab('#route'), 'plan');
});

test('«Я» и Nero — отдельные экраны, в разделах плана их нет', async () => {
  const source = await (await import('node:fs/promises')).readFile(new URL('../js/route/route-view.js', import.meta.url), 'utf8');
  const sections = source.match(/const PATH_SECTIONS = \[[\s\S]*?\]\];/)[0];
  assert.doesNotMatch(sections, /#route\/(files|nero)/);
  // Разделы плана показаны только на трёх верхних экранах, у вложенных в шапке ссылка назад.
  assert.match(source, /\['preparation', 'applications'\]\.includes\(section\);\s+if \(top\) root\.append\(pathNav\(section\)\)/);
  for (const href of ['#me/profile', '#route/applications', 'privacy.html']) assert.ok(source.includes(`'${href}'`), href);
});
