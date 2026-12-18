import { displayTitle, formatDate } from '../lib/format.js';
import { planTaskLabel } from '../lib/goal-status.js';
import { safeHttpUrl } from '../lib/url.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const shortName = (program) => (program?.name?.ru ?? program?.id ?? '').split(' — ')[0];

function link(text, url, className) {
  const safe = safeHttpUrl(url);
  if (!safe) return null;
  const node = el('a', className, text);
  node.href = safe;
  node.target = '_blank';
  node.rel = 'noopener';
  return node;
}

// «Как сделать»: текст шага построчно и ссылки из данных программы.
// Отдельные абзацы вместо переносов строк — без нового CSS.
export function stepHelp(step) {
  const nodes = String(step.detail ?? '').split('\n').filter(line => line.trim()).map(line => el('p', 'route-detail', line));
  const source = step.kind === 'document' && !step.documentCode ? step.sourceTitle : '';
  if (source && !source.startsWith('Запросить список документов') && planTaskLabel(step) !== displayTitle(step) && !step.detail?.includes(source)) {
    nodes.unshift(el('p', 'route-detail', `Требование программы: ${source}`));
  }
  for (const item of step.links ?? []) {
    const node = link(item.label, item.url);
    if (!node) continue;
    const p = el('p', 'route-detail');
    p.append(node, item.lastVerified ? ` · проверено ${formatDate(item.lastVerified)}` : '');
    nodes.push(p);
  }
  return nodes;
}

export function howBlock(step) {
  const nodes = stepHelp(step);
  if (!nodes.length) return null;
  const more = el('details', 'route-more');
  more.append(el('summary', null, 'Как сделать'), ...nodes);
  return more;
}
