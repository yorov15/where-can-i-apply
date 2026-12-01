import test from 'node:test';
import assert from 'node:assert/strict';
import { activeTab } from '../js/shell/tabbar.js';
import { routeSection } from '../js/route/route-view.js';

test('программы, анкета и страницы программ — вкладка «Программы»', () => {
  assert.equal(activeTab('#programs'), 'programs');
  assert.equal(activeTab('#profile'), 'programs');
  assert.equal(activeTab('#program/x'), 'programs');
  assert.equal(activeTab('#countries'), 'programs');
  assert.equal(activeTab('#country/jp'), 'programs');
});

test('«Сегодня», дела и цели — вкладка «Мой план»', () => {
  assert.equal(activeTab('#today'), 'plan');
  assert.equal(activeTab('#today/work/test-id'), 'plan');
  assert.equal(activeTab('#route/applications'), 'plan');
  assert.equal(activeTab('#plan/goals'), 'plan');
});

test('файлы и «Я» — вкладка «Я»', () => {
  assert.equal(activeTab('#route/files'), 'me');
  assert.equal(activeTab('#me'), 'me');
  assert.equal(activeTab('#me/settings'), 'me');
});

test('на главной вкладка горит, только если у человека есть цели', () => {
  assert.equal(activeTab(''), null);
  assert.equal(activeTab('', 'plan'), 'plan');
  assert.equal(activeTab('#start'), null);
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

test('вкладка «Я» — отдельный экран, в разделах плана её нет', async () => {
  const source = await (await import('node:fs/promises')).readFile(new URL('../js/route/route-view.js', import.meta.url), 'utf8');
  const sections = source.match(/const PATH_SECTIONS = \[[\s\S]*?\]\];/)[0];
  assert.doesNotMatch(sections, /#route\/files/);
  assert.match(source, /if \(section !== 'files'\) root\.append\(pathNav\(section\)\)/);
  for (const href of ['#profile', '#route/applications', 'privacy.html']) assert.ok(source.includes(`'${href}'`), href);
});
