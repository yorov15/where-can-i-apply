import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { essayOutline } from '../js/application/essay.js';
import { renderEssays } from '../js/application/essay-view.js';

const load = id => JSON.parse(readFileSync(new URL(`../data/prep/${id}.json`, import.meta.url), 'utf8'));
const day = '2026-12-18';

test('Эссе2: общий UCAS не превращается в три эссе, UNIST — четыре самостоятельных ответа', () => {
  const uc = essayOutline(load('warwick'), day);
  assert.equal(uc.count, 1);
  assert.equal(uc.items[0].characters, undefined); // 4 000 для трёх ответов вместе
  assert.match(uc.items[0].requirements[0], /4 000.*на все три/);
  const unist = essayOutline(load('unist'), day);
  assert.equal(unist.count, 4);
  assert.equal(unist.items[0].worksheet, false);
  assert.equal(unist.items[1].words.max, 700);
  assert.equal(unist.items[3].language, 'английский');
  assert.equal(essayOutline(load('unist'), '2028-01-01').items.length, 0);
});

test('Эссе2: отображение чтения группы вопросов не создаёт черновик', () => {
  const prior = globalThis.document;
  globalThis.document = { createElement(tagName) {
    return { tagName, textContent: '', dataset: {}, children: [],
      append(...nodes) { this.children.push(...nodes); } };
  } };
  try {
    const spec = { essayCycle: { year: 2027, label: 'Набор 2027' }, essays: [
      { id: 'group', title: 'Группа', requirements: ['Вопрос необязательный.'], excerpt: 'A short excerpt', guidanceOnly: true, worksheet: false },
      { id: 'private', title: 'Личное', requirements: ['Не переносить личные данные'], worksheet: false },
    ] };
    const rendered = renderEssays([{ id: 'sample', name: 'Sample' }], { sample: spec }, () => {}, { today: day });
    const visit = (node, test) => test(node) || node.children.some(child => visit(child, test));
    assert.ok(visit(rendered, node => node.textContent === 'Вопрос необязательный.'));
    assert.ok(visit(rendered, node => node.textContent === 'A short excerpt'));
    assert.ok(visit(rendered, node => node.textContent.includes('Не записывай личные')));
    assert.equal(visit(rendered, node => node.tagName === 'textarea'), false);
    assert.equal(visit(rendered, node => node.textContent === 'Не переносить личные данные'), false);
  } finally {
    globalThis.document = prior;
  }
});
