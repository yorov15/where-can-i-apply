import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deadlineLocalTime, deadlineState, programDeadlineInstant } from '../js/lib/deadline.js';

const program = id => JSON.parse(readFileSync(new URL(`../data/programs/${id}.json`, import.meta.url), 'utf8'));

test('К8А: приём BDGS 2027/28 проверен, заявка в вуз идёт отдельно', () => {
  const p = program('brunei-bdgs');
  assert.equal(deadlineState(p.deadline, '2026-12-18'), 'open');
  assert.equal(deadlineState(p.deadline, '2027-02-16'), 'closed');
  assert.match(p.applyUrl, /apps\.katalyst\.gov\.bn/);
  assert.ok(p.textConditions.some(c => c.ru.includes('отдельную заявку выбранному вузу')));
  assert.ok(p.textConditions.some(c => c.ru.includes('email рекомендателя')));
  assert.ok(!p.textConditions.some(c => /C1|C2/.test(c.ru)));
  assert.notEqual(p.eligibility.language.notMeasured, undefined);
});

test('К8А: часы BDGS проходят из подписанного правила в индекс и локальное время', () => {
  const canonical = program('brunei-bdgs');
  const index = JSON.parse(readFileSync(new URL('../data/index.json', import.meta.url), 'utf8'));
  const live = index.programs.find(p => p.id === canonical.id).deadline;
  assert.equal(canonical.deadline.closesAt, '2027-02-15T23:59:00+08:00');
  assert.equal(live.closesAt, canonical.deadline.closesAt);
  assert.equal(live.closesEvidence, undefined);
  assert.match(canonical.deadline.closesEvidence, /15 February 2027@23:59/);
  assert.ok(canonical.source.pages.some(page => page.url === canonical.deadline.closesSource));
  assert.ok(canonical.textConditions.some(c => c.evidence.includes('(Brunei Darussalam Time)')));
  const now = programDeadlineInstant(live);
  const timeZone = 'Asia/Dushanbe';
  assert.deepEqual(deadlineLocalTime(live.closesAt, timeZone), { day: '2027-02-15', clock: '20:59' });
  assert.equal(deadlineState(live, '2027-02-15', { now: now - 1, timeZone }), 'open');
  assert.equal(deadlineState(live, '2027-02-15', { now, timeZone }), 'closed');
});

test('К8А: общий вход в компьютерный трек KSU не ведёт на заявку одного пола', () => {
  const p = program('king-saud-distinguished-computing');
  assert.equal(p.applyUrl, 'https://dar.ksu.edu.sa/en/overseas');
  assert.ok(p.source.pages.some(source => source.url === p.applyUrl));
});

test('К8А: для закрытого набора Excellence A не переносятся даты и выплаты', () => {
  const p = program('prince-mugrin-excellence');
  assert.equal(p.deadline.closes, null);
  assert.equal(p.coverage.tuition, null);
  assert.equal(p.coverage.living, null);
  assert.equal(p.coverage.travel, null);
});

test('К8А: ICCR AYUSH и искусство отличаются от общего конкурса и имеют свои ID', () => {
  const common = program('iccr-india');
  const others = ['iccr-ayush-non-bimstec', 'iccr-lata-mangeshkar-arts'].map(program);
  assert.ok(others.every(p => p.id !== common.id));
  for (const p of others) {
    assert.equal(p.eligibility.citizenship.notMeasured, true);
    assert.match(p.eligibility.citizenship.note, /Центральной Азии/);
    assert.equal(p.deadline.closes, null);
  }
});

test('К8А: женский отбор PNU не становится общей карточкой', () => {
  const p = program('princess-nourah-external');
  assert.match(p.womenOnly.evidence, /Gender : Female/);
  assert.equal(p.coverage.tuition, true);
});
