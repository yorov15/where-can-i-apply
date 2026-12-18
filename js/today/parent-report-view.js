import { BUDGET_NOTE, NO_BUDGET, NO_TEACHER, PARENT_DOCUMENTS, REPORT_LABELS, parentReport } from './parent-report.js';

function renderSheet(report, doc) {
  const make = (tag, text) => {
    const node = doc.createElement(tag);
    if (text) node.textContent = text;
    return node;
  };
  const article = make('article');
  article.append(make('h3', report.title), make('p', report.stamp));
  for (const [id, label] of Object.entries(REPORT_LABELS)) {
    const section = make('section');
    section.dataset.reportSection = id;
    section.append(make('h4', label));
    if (id === 'budget') section.append(make('p', BUDGET_NOTE));
    const entries = id === 'budget' && !report.budget.length ? [NO_BUDGET]
      : id === 'teacher' && !report.teacher.length ? [NO_TEACHER] : report[id];
    for (const item of entries) {
      const row = make('p', typeof item === 'string' ? item : id === 'goals' ? `${item.number}. ${item.text}` : item.text);
      if (id === 'goals') row.dataset.reportGoal = item.number;
      if (id === 'budget' && typeof item !== 'string') row.dataset.reportMonth = item.period ?? 'unknown';
      section.append(row);
    }
    if (id === 'parents') section.append(make('p', PARENT_DOCUMENTS));
    article.append(section);
  }
  return article;
}

function printSheet(sheet, win) {
  const doc = sheet.ownerDocument;
  doc.getElementById('parent-print')?.remove();
  const printed = sheet.cloneNode(true);
  printed.id = 'parent-print';
  printed.hidden = true;
  doc.body.append(printed);
  doc.body.classList.add('is-parent-print');
  const cleanup = () => {
    printed.remove();
    doc.body.classList.remove('is-parent-print');
    win.removeEventListener('afterprint', cleanup);
  };
  win.addEventListener('afterprint', cleanup, { once: true });
  try { win.print(); } catch (error) { cleanup(); throw error; }
}

export function mountParentReport(container, input) {
  const doc = container.ownerDocument;
  const sheet = renderSheet(parentReport(input), doc);
  const addButton = text => {
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'button button-quiet';
    button.textContent = text;
    return button;
  };
  const print = addButton('Распечатать или сохранить PDF');
  const copy = addButton('Скопировать лист');
  const status = doc.createElement('p');
  status.setAttribute('role', 'status');
  const win = doc.defaultView;
  print.addEventListener('click', () => {
    try { printSheet(sheet, win); } catch { status.textContent = 'Браузер не открыл печать. Можно скопировать текст листа.'; }
  });
  copy.addEventListener('click', async () => {
    const text = Array.from(sheet.querySelectorAll('h3,h4,p'), node => node.textContent).join('\n');
    try {
      await win.navigator.clipboard.writeText(text);
      status.textContent = 'Лист скопирован. Он никуда не отправлен.';
    } catch { status.textContent = 'Выдели и скопируй текст листа вручную или сохрани PDF.'; }
  });
  container.replaceChildren(sheet, print, copy, status);
}
