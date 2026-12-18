import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deadlineState, deadlineWindow, nextIntake } from '../js/lib/deadline.js';

const d = (opens, closes) => ({ opens, closes, recurring: 'annual', confidence: 'confirmed' });

test('приём идёт, если сегодня между датами', () => {
  assert.equal(deadlineState(d('2027-01-10', '2027-02-20'), '2027-01-15'), 'open');
});

test('приём ещё не начался', () => {
  assert.equal(deadlineState(d('2027-01-10', '2027-02-20'), '2026-12-31'), 'upcoming');
});

test('приём закрыт', () => {
  assert.equal(deadlineState(d('2027-01-10', '2027-02-20'), '2027-03-01'), 'closed');
});

test('день закрытия ещё считается открытым', () => {
  assert.equal(deadlineState(d('2027-01-10', '2027-02-20'), '2027-02-20'), 'open');
});

test('без даты закрытия состояние неизвестно', () => {
  assert.equal(deadlineState(d('2027-01-10', null), '2027-01-15'), 'unknown');
});

test('без объекта дедлайна состояние неизвестно', () => {
  assert.equal(deadlineState(null, '2027-01-15'), 'unknown');
});

test('без даты открытия не утверждает, что приём идёт', () => {
  // Известен только срок. Открылась ли подача, неизвестно: у HKUST в
  // сентябре срок стоял в будущем, а система подачи ещё не работала.
  assert.equal(deadlineState(d(null, '2027-02-20'), '2027-01-15'), 'due');
});

test('без даты открытия прошедший срок — всё равно «закрыт»', () => {
  assert.equal(deadlineState(d(null, '2027-02-20'), '2027-03-01'), 'closed');
});

// Фиксированная дата: фильтр «идёт / скоро» не должен зависеть от дня запуска тестов.
const TODAY = '2026-11-04';

test('окно срока: «идёт» только с известным началом, «скоро» — до 30 дней включительно', () => {
  assert.deepEqual(deadlineWindow(d('2026-10-01', '2026-11-20'), TODAY), { open: true, soon: true });
  assert.deepEqual(deadlineWindow(d('2026-10-01', '2027-01-15'), TODAY), { open: true, soon: false });
  // Начало не названо — «идёт» не утверждаем, но близкий срок видно.
  assert.deepEqual(deadlineWindow(d(null, '2026-12-04'), TODAY), { open: false, soon: true });
  assert.deepEqual(deadlineWindow(d(null, '2026-12-05'), TODAY), { open: false, soon: false });
  assert.deepEqual(deadlineWindow(d(null, TODAY), TODAY), { open: false, soon: true });
  assert.deepEqual(deadlineWindow(d(null, '2026-11-03'), TODAY), { open: false, soon: false });
  assert.deepEqual(deadlineWindow(d(null, null), TODAY), { open: false, soon: false });
  assert.deepEqual(deadlineWindow(null, TODAY), { open: false, soon: false });
});

test('следующий набор: тот же месяц через год, только у прошедшего ежегодного срока', () => {
  assert.deepEqual(nextIntake(d(null, '2026-06-30'), TODAY), { year: 2027, month: 6 });
  assert.deepEqual(nextIntake(d(null, '2025-11-30'), TODAY), { year: 2026, month: 11 });
  assert.equal(nextIntake(d(null, '2025-10-31'), TODAY), null);
  assert.equal(nextIntake(d(null, '2027-01-15'), TODAY), null);
  assert.equal(nextIntake({ closes: '2026-06-30', recurring: null }, TODAY), null);
  assert.equal(nextIntake(d(null, null), TODAY), null);
});

test('следующий набор: при известном начале приёма оценка — по месяцу открытия', () => {
  // ITU: приём шёл 24.04–26.06.2026 → откроется ≈ в апреле 2027.
  assert.deepEqual(nextIntake(d('2026-04-24', '2026-06-26'), TODAY), { year: 2027, month: 4 });
  // Начало в прошлом календарном году: СПбГУ 12.11.2025–06.02.2026 → ноябрь 2026, текущий месяц ещё считается.
  assert.deepEqual(nextIntake(d('2025-11-12', '2026-02-06'), TODAY), { year: 2026, month: 11 });
  // Месяц открытия через год уже прошёл, а срок ещё впереди — оценка по сроку.
  assert.deepEqual(nextIntake(d('2025-10-01', '2026-01-15'), TODAY), { year: 2027, month: 1 });
  // Прошли оба месяца — данные устарели, не угадываем.
  assert.equal(nextIntake(d('2025-03-01', '2025-05-01'), TODAY), null);
});

test('следующий набор: срок не прошёл или даты нет — оценки нет', () => {
  assert.equal(nextIntake(d('2026-10-01', '2026-12-15'), TODAY), null);
  assert.equal(nextIntake(d('2026-12-01', '2027-02-01'), TODAY), null);
  assert.equal(nextIntake(d(null, TODAY), TODAY), null);
  assert.equal(nextIntake(d('2026-01-01', null), TODAY), null);
  assert.equal(nextIntake(null, TODAY), null);
  assert.equal(nextIntake({ opens: '2026-01-01', closes: '2026-03-01', recurring: null }, TODAY), null);
});

test('официальный момент пересекает день ученика, но не закрывается раньше точной границы', async () => {
  const { deadlineLocalTime, deadlineSchedule, officialInstant } = await import('../js/lib/deadline.js');
  const value = { ...d(null, '2027-01-10'), closesAt: '2027-01-10T23:59:59Z' };
  const timeZone = 'Asia/Dushanbe', now = Date.parse(value.closesAt);
  assert.deepEqual(deadlineLocalTime(value.closesAt, timeZone), { day: '2027-01-11', clock: '04:59' });
  assert.equal(deadlineState(value, '2027-01-11', { now: now - 1, timeZone }), 'due');
  assert.equal(deadlineState(value, '2027-01-11', { now, timeZone }), 'closed');
  assert.equal(deadlineState(value, '2027-01-11', { now: now + 1, timeZone }), 'closed');
  assert.equal(value.closes, '2027-01-10');
  for (const closesAt of [undefined, '2027-01-10T23:59', '2027-02-31T23:59:00Z', '2027-01-10T24:00:00Z']) {
    assert.equal(officialInstant(closesAt), null);
    const ambiguous = { ...value, closesAt, closesZone: 'Asia/Dushanbe' };
    assert.deepEqual(deadlineSchedule(ambiguous, { now, timeZone }), { day: '2027-01-10', clock: null, expired: false });
    assert.equal(deadlineState(ambiguous, '2027-01-10', { now, timeZone }), 'due');
  }
});

test('итог маршрута и шаг подачи используют местный день только для полного официального момента', async () => {
  const { buildRoute } = await import('../js/route/route.js');
  const value = { ...d(null, '2027-01-10'), closesAt: '2027-01-10T23:59:59+00:00' };
  const program = { id: 'date-fixture', name: { ru: 'Учебный пример' }, eligibility: {}, deadline: value };
  const result = offset => buildRoute({ program, profile: {}, today: '2027-01-11', timing: {
    now: Date.parse(value.closesAt) + offset, timeZone: 'Asia/Bishkek',
  } });
  assert.equal(result(-1).goal.deadline.closes, '2027-01-11');
  assert.equal(result(-1).goal.deadline.sourceDay, '2027-01-10');
  assert.equal(result(-1).steps.find(step => step.kind === 'apply').due, '2027-01-11');
  assert.match(result(-1).steps.find(step => step.kind === 'apply').title, /05:59 по твоему времени/);
  assert.equal(result(1).goal.deadline.state, 'closed');
  assert.ok(!result(1).steps.some(step => step.kind === 'apply' && step.due));
});

test('кэш форматирования не переносит часы между зонами и учитывает сезонное время', async () => {
  const { deadlineLocalTime } = await import('../js/lib/deadline.js');
  const winter = '2027-01-10T23:30:00Z', summer = '2027-07-10T23:30:00Z';
  assert.deepEqual(deadlineLocalTime(winter, 'Europe/Paris'), { day: '2027-01-11', clock: '00:30' });
  assert.deepEqual(deadlineLocalTime(summer, 'Europe/Paris'), { day: '2027-07-11', clock: '01:30' });
  assert.deepEqual(deadlineLocalTime(winter, 'America/New_York'), { day: '2027-01-10', clock: '18:30' });
  assert.equal(deadlineLocalTime(winter, 'not-a-time-zone'), null);
  assert.deepEqual(deadlineLocalTime(winter, 'Europe/Paris'), { day: '2027-01-11', clock: '00:30' });
});
