import test from 'node:test';
import assert from 'node:assert/strict';
import { setupCatalogFilter } from '../js/catalog/filter-view.js';

test('поиск, введённый до загрузки фильтра, применяется', () => {
  const card = (name) => ({ dataset: { title: name, orig: name, bucket: 'yes', country: 'US', order: '0' }, hidden: false,
    querySelector: () => null, querySelectorAll: () => [] });
  const cards = [card('Smith College'), card('KAIST')];
  const group = { className: 'group yes', hidden: false, append() {}, querySelector: () => null, querySelectorAll: () => cards };
  const resultsNode = { querySelectorAll: (what) => (what === '.group' ? [group] : cards) };
  const field = (value = '') => ({ value, checked: false, options: [], dataset: {}, hidden: false, textContent: '', on: {},
    addEventListener(type, run) { this.on[type] = run; } });
  const fields = { '#catalog-search': field('Smith') };
  const root = { querySelector: (id) => (fields[id] ??= field()), querySelectorAll: () => [] };
  setupCatalogFilter({ root, resultsNode });
  // Любое следующее действие пересчитывает список с учётом поиска.
  fields['#catalog-sort'].on.change();
  assert.deepEqual(cards.map(({ hidden }) => hidden), [false, true]);
});
