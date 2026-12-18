import { safeHttpUrl } from '../lib/url.js';
import { money } from '../catalog/cost.js';
import { moneyVerifiedOn } from '../application/application-money.js';

const MONTH = new Intl.DateTimeFormat('ru', { month: 'long', year: 'numeric', timeZone: 'UTC' });

function sourceLine({ el, link }, source, title = 'Официальный источник') {
  const url = safeHttpUrl(source?.url);
  if (!url) return null;
  const row = el('p', 'route-detail');
  const a = link(title, url);
  a.target = '_blank';
  a.rel = 'noopener';
  row.append(a);
  if (moneyVerifiedOn(source)) row.append(document.createTextNode(` · ${moneyVerifiedOn(source)}`));
  return row;
}

export function renderApplicationMoney(course, dom) {
  const { el, link } = dom;
  const body = el('div', null);
  body.dataset.applicationMoney = '';
  body.append(el('p', 'route-detail', 'План по месяцам подачи, не даты платежей. Итоги показывают только известные взносы до возможного освобождения. Валюты не пересчитываем; неизвестные расходы не входят.'));
  for (const bucket of course.months) {
    const block = el('details', 'route-more');
    block.dataset.moneyMonth = bucket.month ?? 'unknown';
    const heading = bucket.month ? MONTH.format(new Date(`${bucket.month}-01T00:00:00Z`)) : 'Месяц оплаты не определён';
    const total = bucket.totals.map(t => money(t.amount, t.currency)).join(' · ');
    block.append(el('summary', null, total ? `${heading} · ${total}` : heading));
    for (const row of bucket.rows) {
      const entry = el('div', null);
      const rate = row.amount != null && row.amount > 0 ? money(row.amount, row.currency) : null;
      entry.append(el('p', null, [row.title, rate, row.status].filter(Boolean).join(' · ')));
      if (row.detail) entry.append(el('p', 'route-detail', row.detail));
      if (row.bundleNote) entry.append(el('p', 'route-detail', row.bundleNote));
      for (const line of [sourceLine(dom, row.source), sourceLine(dom, row.prep, `Бесплатная подготовка: ${row.prep?.title ?? ''}`)]) if (line) entry.append(line);
      if (row.waiver) {
        entry.append(el('p', 'route-detail', row.waiver.detail));
        const proof = sourceLine(dom, row.waiver.source, 'Официальные условия снятия взноса');
        if (proof) entry.append(proof);
      }
      block.append(entry);
    }
    body.append(block);
  }
  const plan = el('details', 'route-more');
  plan.open = course.zero;
  plan.append(el('summary', null, 'Если денег на подачу нет'));
  const steps = el('ol', 'route-gaps');
  for (const step of course.zeroPlan) steps.append(el('li', null, step));
  plan.append(steps);
  body.append(plan);
  return body;
}
