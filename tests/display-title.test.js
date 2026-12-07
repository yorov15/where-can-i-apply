import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { clipTitle, isTask, AFTER_ADMISSION } from '../js/route/route.js';
import { displayTitle } from '../js/lib/format.js';

const shown = (ru) => displayTitle({ title: clipTitle(ru), sourceTitle: ru });

test('вместо обрывка на экране вся фраза', () => {
  const ru = 'Школьный отчёт (secondary school report) школа присылает напрямую в приёмную комиссию вуза. Второе предложение сюда не нужно.';
  assert.ok(clipTitle(ru).endsWith('…'));
  assert.equal(shown(ru), 'Школьный отчёт (secondary school report) школа присылает напрямую в приёмную комиссию вуза');
});

test('короткое название и название без источника не меняются', () => {
  assert.equal(displayTitle({ title: 'Подготовить IELTS от 6.5' }), 'Подготовить IELTS от 6.5');
  assert.equal(displayTitle({ title: 'Оборвано…' }), 'Оборвано…');
});

test('на всех условиях каталога название не рвётся внутри скобок и не растёт в абзац', () => {
  const dir = new URL('../data/programs/', import.meta.url);
  const bad = [];
  for (const file of readdirSync(dir)) {
    for (const { ru, docTitle } of JSON.parse(readFileSync(new URL(file, dir), 'utf8')).textConditions ?? []) {
      if (docTitle || !clipTitle(ru).endsWith('…')) continue;
      const out = shown(ru);
      const balance = [...out].reduce((sum, ch) => sum + ('(«'.includes(ch) ? 1 : ')»'.includes(ch) ? -1 : 0), 0);
      // Скобки, непарные уже в самом источнике, не наша вина.
      const source = [...ru].reduce((sum, ch) => sum + ('(«'.includes(ch) ? 1 : ')»'.includes(ch) ? -1 : 0), 0);
      if (out.length > 200 || (balance !== 0 && source === 0)) bad.push(`${file}: ${out}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('сведения не встают на Главную как дела', () => {
  const info = 'Экзамен по английскому можно вообще не сдавать';
  assert.equal(isTask({ kind: 'inquiry', title: info }), false);
  assert.equal(isTask({ kind: 'document', title: 'Школьные отчёты школа может дослать после срока' }), false);
  assert.equal(isTask({ kind: 'inquiry', title: 'Уточнить у приёмной комиссии, принимают ли 11-летнюю школу' }), true);
  assert.equal(isTask({ kind: 'document', title: 'Копия паспорта' }), true);
});

test('бумаги для зачисленных уходят в «После подачи», а не в дела до срока', () => {
  assert.match('Итоговый табель (final transcript) поступающий обязан прислать до конца июня.', AFTER_ADMISSION);
  assert.match('Final School Report — только для зачисленных.', AFTER_ADMISSION);
  assert.doesNotMatch('В uni-assist загружают школьный аттестат и итоговый транскрипт с перечнем предметов и оценок.', AFTER_ADMISSION);
  assert.doesNotMatch('Личное заявление о планах после выпуска.', AFTER_ADMISSION);
  assert.equal(isTask({ kind: 'document', phase: 'after', title: 'Итоговый табель' }), false);
});
