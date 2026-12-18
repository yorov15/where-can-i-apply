import test from 'node:test';
import assert from 'node:assert/strict';
import { diagnosticFocuses, diagnosticSource, diagnosticLabel, normalizeDiagnostic, planExamCourse } from '../js/exams/exam-diagnostic.js';

const plan = (patch = {}) => planExamCourse({ test: 'IELTS', target: 6.5, current: 5.5, confidence: 'mixed', hours: 3, ...patch });

test('самопроверка предлагает проверенный вид материала, а не обещает полный пробник', () => {
  const options = [
    ['IELTS', 6.5, '', 'ielts.org', 'sample'],
    ['TOEFL_IBT_2026', 5, '', 'www.ets.org', 'sample'],
    ['DUOLINGO', 120, '', 'englishtest.duolingo.com', 'practice'],
    ['SAT', 1450, '', 'satsuite.collegeboard.org', 'practice'],
    ['TOPIK', 4, 'pbt', 'www.topik.go.kr', 'sample'],
    ['TOPIK', 2, 'ibt', 'www.topik.go.kr', 'preview'],
    ['HSK', 4, '', 'www.chinesetest.cn', 'sample'],
    ['HSK', 4, '2.0', 'admin.chinesetest.cn', 'sample'],
    ['JLPT', 4, '', 'www.jpf.go.jp', 'unavailable'],
  ];
  for (const [test, target, format, host, kind] of options) {
    const source = diagnosticSource(test, target, format);
    const url = new URL(source.url);
    assert.equal(url.protocol, 'https:');
    assert.equal(url.hostname, host);
    assert.equal(source.state, kind);
    assert.ok(source.note);
  }
  const jlpt = diagnosticSource('JLPT', 4);
  assert.match(jlpt.note, /задания JLPT пока недоступны/);
  assert.equal(jlpt.alternate.state, 'skills');
  assert.match(jlpt.alternate.note, /не пробник JLPT/);
  assert.match(diagnosticSource('TOPIK', 4, 'pbt').url, /sGrade=2/u);
  assert.match(diagnosticSource('HSK', 4).note, /сверь её/iu);
  assert.match(diagnosticSource('SAT', 1450).note, /аккаунт/u);
  assert.equal(diagnosticSource('TOEFL_IBT', 99), null);
});

test('длина и занятия меняются от цели, самооценки и времени, но не предсказывают балл', () => {
  const first = plan({ focus: 'W' });
  const slower = plan({ focus: 'W', hours: 1.5 });
  const stronger = plan({ current: 6.5, confidence: 'steady' });
  const harder = plan({ target: 8, confidence: 'hard' });
  assert.ok(harder.weeks > first.weeks && first.weeks > stronger.weeks);
  assert.ok(slower.weeks > first.weeks);
  assert.equal(first.allocatedMinutes, slower.allocatedMinutes);
  assert.equal(first.stages[0].skills[0].part, 'W');
  assert.match(first.stages[0].title, /Напиши ответ/);
  assert.match(first.accessNote, /не обещание результата/u);
  assert.equal(first.stages.reduce((sum, stage) => sum + stage.minutes, 0), first.allocatedMinutes);
  assert.ok(first.stages.every(s => s.lastWeek <= first.weeks));
  const differentTarget = plan({ target: 8, focus: 'W' });
  assert.ok(differentTarget.allocatedMinutes > first.allocatedMinutes);
  assert.ok(plan({confidence: 'hard'}).allocatedMinutes > plan({confidence: 'mixed'}).allocatedMinutes);
});

test('минуты не выходят за позднюю неделю или за дату, если она известна', () => {
  const late = plan({ hours: 1.5, daysAvailable: 5, current: null });
  assert.equal(late.trimmed, true);
  assert.equal(late.weeks, 1);
  assert.ok(late.allocatedMinutes <= 5 * late.weeklyMinutes / 7);
  assert.match(late.accessNote, /не помещается/);
  const noTime = plan({ daysAvailable: -2 });
  assert.deepEqual([noTime.weeks, noTime.allocatedMinutes, noTime.stages.length], [0, 0, 0]);
  assert.match(noTime.accessNote, /не осталось/);
});

test('неизвестный результат остаётся неизвестным, а несопоставимую шкалу нельзя ввести', () => {
  const unknown = plan({ current: null, target: null, confidence: 'new' });
  assert.equal(unknown.current, null);
  assert.match(unknown.aim, /Уточни/);
  assert.match(unknown.start, /не измерен/);
  assert.equal(plan({ test: 'TOEFL_IBT_2026', target: 110, current: null }), null);
  assert.equal(plan({ test: 'HSK', target: 180, current: null }), null);
  assert.equal(plan({ test: 'DUOLINGO', current: 110, target: 125, upper: 95 }), null);
  assert.equal(plan({ test: 'DUOLINGO', current: 110, target: 125, upper: null }), null);
  const det = plan({ test: 'DUOLINGO', current: 105, target: 120, upper: 130 });
  assert.match(det.start, /105–130/);
  assert.match(det.start, /нижнюю границу|нижней границе/);
  assert.equal(diagnosticLabel('JLPT', 1), 'N5');
  assert.equal(diagnosticLabel('JLPT', 5), 'N1');
  const hsk = plan({ test: 'HSK', current: 3, target: 6 });
  assert.match(hsk.start, /не измерен/);
  const level = plan({ test: 'TOPIK', current: 2, target: 4, format: 'pbt' });
  assert.match(level.start, /Указанный результат: 2/);
  assert.equal(diagnosticFocuses('TOPIK', 2).some(({ part }) => part === 'W'), false);
  assert.equal(diagnosticFocuses('TOPIK', 4).some(({ part }) => part === 'W'), true);
  assert.equal(normalizeDiagnostic('IELTS', { confidence: 'steady', hours: 15.5 }), null);
  assert.equal(normalizeDiagnostic('IELTS', { confidence: 'steady', hours: 0.5, focus: 'X' }).focus, '');
});
