import { localDay } from '../lib/dates.js';
import { officialInstant } from '../lib/deadline.js';

// Стоимость, доступность и сроки — отдельные факты. Неизвестный срок
// не превращается в открытый набор, бесплатная регистрация не бессрочна.
const isDay = when => typeof when === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(when);
const dayAt = when => isDay(when) ? when : localDay(when);

function expired(day, instant, when) {
  const close = officialInstant(instant);
  if (close !== null && !isDay(when)) return new Date(when).getTime() > close;
  return Boolean(day && day < dayAt(when));
}
export const freeRegistrationClosed = (item, when) => expired(item.freeUntil, item.freeUntilAt, when);

export function opportunityStatus(item, today) {
  if (item.state === 'closed' || expired(item.deadline, item.deadlineAt, today)) return 'closed';
  if (!item.deadline || item.state !== 'confirmed') return 'unknown';
  if (item.opens && item.opens > dayAt(today)) return 'upcoming';
  return 'open';
}

export function opportunityCostText(item, today) {
  if (item.cost !== 'free') return 'Стоимость участия не подтверждена.';
  const status = opportunityStatus(item, today);
  if (status === 'closed') return 'В этом выпуске участие было бесплатным.';
  if (freeRegistrationClosed(item, today)) return 'Бесплатный срок регистрации прошёл. Текущую стоимость уточни у организатора.';
  return 'Участие бесплатно.';
}

export function selectOpportunities(items, { query = '', type = '', openOnly = true, freeOnly = true, today }) {
  const words = query.toLocaleLowerCase('ru').trim().split(/\s+/).filter(Boolean);
  return items.filter(item => {
    if (type && item.type !== type) return false;
    if (openOnly && opportunityStatus(item, today) !== 'open') return false;
    if (freeOnly && (item.cost !== 'free' || freeRegistrationClosed(item, today))) return false;
    const text = [item.name, item.organizer, item.action, item.eligibility].join(' ').toLocaleLowerCase('ru');
    return words.every(word => text.includes(word));
  }).sort((a, b) => (a.freeUntil || a.deadline || '9999').localeCompare(b.freeUntil || b.deadline || '9999') || a.name.localeCompare(b.name));
}
