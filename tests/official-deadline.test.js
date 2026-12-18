import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deadlineSchedule, deadlineState, deadlineWindow, withDeadlineTiming } from '../js/lib/deadline.js';
import { deadlineLine } from '../js/lib/format.js';
import { planText, buildIcs } from '../js/catalog/plan.js';
import { programRow } from '../js/catalog/program-view.js';
import { countryStats } from '../js/catalog/country-view.js';
import { buildRoute } from '../js/route/route.js';

const date = '2027-06-30', target = '2027-07-01';
const moment = '2027-06-30T19:59:00-04:00'; // Синтетический срок: местная дата ученика уже завтра.
const stamp = Date.parse(moment);
const source = { opens: '2027-06-03', closes: date, closesAt: moment, confidence: 'confirmed' };
const fixture = { id: 'clock-fixture', name: { ru: 'Учебный пример' }, hostCountry: 'US', deadline: source };
const profile = { citizenship: 'TJ' };

test('единый статус до, в момент и после точного срока: страна, фильтр, программа, маршрут и экспорт', () => {
  for (const [timeZone, expectedClock] of [['Asia/Dushanbe', '04:59'], ['Asia/Bishkek', '05:59']]) {
    for (const [delta, state] of [[-1, 'open'], [0, 'closed'], [1, 'closed']]) {
      const [program] = withDeadlineTiming([fixture], { now: stamp + delta, timeZone });
      assert.equal(program.deadline.closes, date);
      assert.equal(deadlineSchedule(program.deadline).day, target);
      assert.equal(deadlineState(program.deadline, target), state);
      assert.equal(programRow(program, profile, target).deadline, state);
      assert.equal(countryStats([program], 'US', target).ahead, Number(delta < 0));
      assert.equal(deadlineWindow(program.deadline, target).open, delta < 0);
      assert.match(deadlineLine(program.deadline, target), new RegExp(`1 июля 2027 в ${expectedClock} по твоему времени`));
      assert.match(planText([program], target), new RegExp(expectedClock));
      const route = buildRoute({ program, profile, today: target });
      assert.equal(route.goal.deadline.state, state);
      assert.equal(route.goal.deadline.clock, expectedClock);
      assert.equal(buildIcs([program], target, '20270101T000000Z').events, Number(delta < 0));
      if (delta < 0) assert.match(buildIcs([program], target, '20270101T000000Z').text, /DTSTART:20270630T235900Z/);
    }
  }
  assert.equal(deadlineSchedule(source).day, date, 'без предоставленного момента отчёт не читает системные часы');
  assert.equal(source.closes, date);
});

test('дата, неизвестное смещение, неподписанный час или несовпадающие дни не превращаются в момент', () => {
  for (const fields of [
    { closesAt: null }, { closesAt: `${date}T19:59:00` }, { closesAt: `${date}T19:59:00-00:00` },
    { closesAt: '2027-07-01T19:59:00-04:00' }, { confidence: 'expected' },
  ]) {
    const [program] = withDeadlineTiming([{ ...fixture, deadline: { ...source, ...fields } }], { now: stamp, timeZone: 'Asia/Dushanbe' });
    assert.equal(deadlineSchedule(program.deadline).clock, null);
    assert.equal(deadlineSchedule(program.deadline).day, date);
    assert.doesNotMatch(deadlineLine(program.deadline, date), /19:59|по твоему времени/);
  }
});
