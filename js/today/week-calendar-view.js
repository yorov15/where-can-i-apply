import { plural } from '../lib/format.js';
import { preparePlanCalendar } from './week-calendar.js';

export function downloadPlanCalendar(input) {
  const { text, events } = preparePlanCalendar({ ...input, now: Date.now() });
  if (!events) return 'Сроков или дел для календаря пока нет.';
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
  link.href = url;
  link.download = 'nerio-marshrut.ics';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return `Скачано: ${events} ${plural(events, 'событие', 'события', 'событий')}. Импортируй .ics на телефоне и проверь напоминания за 14, 7 и 2 дня. Календарь может синхронизировать файл с твоим аккаунтом.`;
}
