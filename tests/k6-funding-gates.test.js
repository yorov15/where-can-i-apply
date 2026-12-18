import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {deadlineState} from '../js/lib/deadline.js';

const get = id => JSON.parse(readFileSync(new URL('../data/programs/' + id + '.json', import.meta.url)));
const asOf = '2026-12-18';

test('срок поступления или конкурса не заменяется более поздней датой выбора победителей', () => {
  for (const id of ['cambridge-caius-barclay-smith', 'cambridge-trinity-international-bursary', 'cambridge-rowan-williams', 'oxford-ellison']) {
    assert.equal(deadlineState(get(id).deadline, asOf), 'closed', id);
  }
  assert.equal(get('huron-weston').deadline.closes, '2027-02-01');
  assert.equal(get('huron-weston').coverage.travel, false);
});

test('исторический полный пакет не превращается в текущий подтверждённый набор', () => {
  for (const id of ['ucl-uwc-ish', 'oxford-st-johns-big']) {
    const p = get(id);
    assert.equal(p.deadline.closes, null);
    assert.equal(p.deadline.recurring, null);
    assert.equal(p.coverage.tuition, null);
    assert.equal(p.coverage.living, null);
  }
});

test('Ellison: срок и закрытие подтверждены организатором, а не объявлением другого вуза', () => {
  const p = get('oxford-ellison');
  assert.equal(p.deadline.closes, '2026-07-31');
  assert.ok(p.source.pages.some(page => new URL(page.url).hostname === 'eit.org'));
  assert.ok(p.source.pages.some(page => new URL(page.url).hostname === 'ellisonscholars.eit.org'));
  assert.ok(!p.source.pages.some(page => page.url.includes('uoregon.edu')));
});

test('Rowan Williams: расчёт содержания на одного человека не ограничивает число победителей', () => {
  const p = get('cambridge-rowan-williams');
  assert.ok(p.coverage.note.ru.includes('Содержание рассчитано на одного человека'));
  assert.ok(p.eligibility.citizenship.evidence.includes('overseas applicants'));
});
