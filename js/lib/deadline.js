// Только полный официальный момент с явным смещением. Часы без зоны и
// календарная дата сами по себе не становятся полуночью ученика.
export function officialInstant(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value)) return null;
  // RFC 3339 -00:00 означает, что настоящее местное смещение неизвестно.
  if (value.endsWith('-00:00')) return null;
  const day = Date.parse(`${value.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== value.slice(0, 10)) return null;
  const stamp = Date.parse(value);
  return Number.isFinite(stamp) ? stamp : null;
}

// Форматтер зоны дороже самого форматирования; каталог обходит сотни
// дат. Кэшируем только явную зону, чтобы системная могла меняться на ходу.
let lastZone;
let zoneFormat;
export function deadlineLocalTime(value, timeZone) {
  const instant = officialInstant(value);
  if (instant === null) return null;
  try {
    let formatter = timeZone && timeZone === lastZone ? zoneFormat : null;
    if (!formatter) {
      formatter = new Intl.DateTimeFormat('en-CA', {
        ...(timeZone ? { timeZone } : {}),
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
      });
      if (timeZone) { lastZone = timeZone; zoneFormat = formatter; }
    }
    const parts = Object.fromEntries(formatter.formatToParts(instant).map(({ type, value }) => [type, value]));
    return { day: `${parts.year}-${parts.month}-${parts.day}`, clock: `${parts.hour}:${parts.minute}` };
  } catch { return null; }
}

export function programDeadlineInstant(deadline) {
  if (deadline?.confidence !== 'confirmed' || typeof deadline.closesAt !== 'string'
    || deadline.closesAt.slice(0, 10) !== deadline.closes) return null;
  return officialInstant(deadline.closesAt);
}

const TIMING = Symbol('local deadline view');

// Browser entry point supplies the clock explicitly. Source calendar dates
// stay unchanged for admission/age rules and for deterministic offline tools.
export function withDeadlineTiming(programs, timing) {
  return programs.map(program => {
    const deadline = program.deadline;
    const supporting = programDeadlineInstant(deadline?.supporting) === null ? null : { ...deadline.supporting, [TIMING]: timing };
    return !supporting && programDeadlineInstant(deadline) === null ? program : { ...program,
      deadline: { ...deadline, ...(supporting ? { supporting } : {}), [TIMING]: timing } };
  });
}

export function deadlineSchedule(deadline, timing = deadline?.[TIMING]) {
  const { now, timeZone } = timing ?? {};
  const instant = programDeadlineInstant(deadline);
  const local = instant === null || now == null ? null : deadlineLocalTime(deadline.closesAt, timeZone);
  return {
    day: local?.day ?? deadline?.closes ?? null,
    clock: local?.clock ?? null,
    expired: local !== null && new Date(now).getTime() >= instant,
  };
}

// Состояние приёма — отдельный признак карточки, а не часть вердикта.
// Не пройти по возрасту и опоздать на две недели — разные вещи с разными
// действиями, и красить их одним цветом значит врать.
//
// Даты в формате YYYY-MM-DD сравниваются как строки: лексикографический
// порядок совпадает с хронологическим, парсить не нужно.
export function deadlineState(deadline, today, timing) {
  const schedule = deadlineSchedule(deadline, timing);
  if (!schedule.day) return 'unknown';
  if (schedule.expired || today > schedule.day) return 'closed';
  // Без даты открытия известен только срок. Раньше это считалось «приём
  // идёт», и карточка HKUST писала так в сентябре, когда система подачи
  // открывалась лишь в октябре. «Приём идёт» — утверждение, и делать его
  // можно только зная, когда приём начался.
  if (!deadline.opens) return 'due';
  if (today < deadline.opens) return 'upcoming';
  return 'open';
}

// Для фильтра каталога. «Идёт» — только когда программа назвала и начало, и
// конец приёма (см. выше). «Скоро» — до срока не больше 30 дней, включая
// сегодняшний: это видно по одной дате закрытия.
export const SOON_DAYS = 30;
export const deadlineDay = deadline => deadlineSchedule(deadline).day;
export function compareDeadlines(a, b) {
  const day = (deadlineDay(a) ?? '9999-12-31').localeCompare(deadlineDay(b) ?? '9999-12-31');
  const left = programDeadlineInstant(a), right = programDeadlineInstant(b);
  return day || (left !== null && right !== null ? left - right : 0);
}

export function deadlineWindow(deadline, today) {
  const state = deadlineState(deadline, today);
  if (state === 'unknown' || state === 'closed') return { open: false, soon: false };
  const [y, m, d] = today.split('-').map(Number);
  const limit = new Date(Date.UTC(y, m - 1, d + SOON_DAYS)).toISOString().slice(0, 10);
  return { open: state === 'open', soon: deadlineDay(deadline) <= limit };
}

// Следующий набор у прошедшего срока: тот же месяц через год. Это оценка по
// прошлому году, и подписывать её надо именно так. Если программа называла
// начало приёма, оценка — по нему: человеку важно, когда подача откроется.
// Без даты срока или без пометки «каждый год» оценки нет. Месяц, который и
// через год уже прошёл, не показываем: по открытию — берём срок, по сроку —
// данные устарели, не угадываем.
const plusYear = (iso) => {
  const [y, m] = iso.split('-').map(Number);
  return { year: y + 1, month: m };
};
const monthKey = ({ year, month }) => `${year}-${String(month).padStart(2, '0')}`;

export function nextIntake(deadline, today) {
  if (deadlineState(deadline, today) !== 'closed' || deadline.recurring !== 'annual') return null;
  for (const iso of [deadline.opens, deadline.closes]) {
    if (!iso) continue;
    const next = plusYear(iso);
    if (monthKey(next) >= today.slice(0, 7)) return next;
  }
  return null;
}
