import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deadlineState } from '../js/lib/deadline.js';

const load = id => JSON.parse(readFileSync(new URL(`../data/programs/${id}.json`, import.meta.url), 'utf8'));

test('К7: при платном T-курсе Фрайберга срок относится к первой заявке, а не к экзамену', () => {
  const p = load('freiberg-technical-preparation');
  assert.equal(deadlineState(p.deadline, '2027-03-31'), 'upcoming');
  assert.equal(deadlineState(p.deadline, '2027-04-01'), 'open');
  assert.equal(deadlineState(p.deadline, '2027-06-16'), 'closed');
  assert.equal(p.textConditions.find(c => c.fee)?.fee.amount, 100);
  assert.equal(p.coverage.living, null);
});

test('К7: отдельные сборы перед бесплатным бакалавриатом остаются видимыми', () => {
  for (const id of ['htw-dresden-zittau','htwk-leipzig-zittau','zittau-goerlitz-fsp']) {
    const p = load(id);
    assert.match(p.coverage.note.ru, /2 100/);
    assert.equal(p.coverage.living, null);
  }
  assert.equal(load('braunschweig-hannover-stk').textConditions.find(c => c.fee)?.fee.amount, 75);
  assert.match(load('goettingen-hannover-stk').coverage.note.ru, /€65.+освобождения/);
  assert.match(load('haw-kiel-preparatory').coverage.note.ru, /зачисление берут €100/);
  const k = load('kaiserslautern-isk-t-w');
  assert.equal(deadlineState(k.deadline, '2027-04-16'), 'closed');
  assert.ok(k.textConditions.some(c => c.ru.includes('15 мая')));
});

test('К7: неподтверждённый следующий турецкий конкурс не обещает текущего полного покрытия', () => {
  for (const id of ['izu-international-full','fsmvu-international-tuition']) {
    const p = load(id);
    assert.equal(p.coverage.tuition, null);
    assert.equal(p.coverage.living, false);
    assert.equal(deadlineState(p.deadline, '2026-12-18'), 'unknown');
    if (id === 'izu-international-full') {
      const actionable = p.textConditions.filter(c => c.kind !== 'note');
      assert.equal(actionable.length, 1);
      assert.match(actionable[0].ru, /правила следующего конкурса/);
      assert.doesNotMatch(actionable[0].ru, /SAT|YÖS|рекомендац/i);
    }
  }
});
