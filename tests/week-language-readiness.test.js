import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildCase, cases } from './paired-learner-eval.mjs';
import { languageNotice } from '../js/route/language-readiness.js';
import { evaluate } from '../js/catalog/verdict.js';

const read = (path) => JSON.parse(readFileSync(new URL(`../data/${path}`, import.meta.url), 'utf8'));
const index = read('index.json');
const details = read('details.json').programs;
const fixture = (goalId, languageTests) => {
  const program = index.programs.find(({ id }) => id === goalId);
  const profile = { languageTests };
  const conditions = read(`conditions/${goalId}.json`).textConditions;
  const verdict = evaluate(profile, program, '2026-12-18');
  return languageNotice({ goalId, profile, conditions, verdict, page: details[goalId], rule: program.eligibility.language });
};

test('BNU: HSK 3 и HSK 5 честно различаются; две ветки видны из условий даже в плане с CSC', () => {
  for (const suffix of ['a', 'b']) {
    const item = cases.find(({ id }) => id === `tm-hsk-${suffix}`);
    const { plan } = buildCase(item);
    const language = plan.warnings.find(({ goalId, code }) => goalId === 'bnu' && code === 'language-readiness');
    assert.ok(language);
    assert.match(language.notes.join(' '), /на китайском.*(?:4-й уровень|HSK\s*4).*(?:5-й уровень|HSK\s*5)/iu);
    assert.match(language.text, suffix === 'a' ? /HSK 3: это ниже обоих указанных уровней/u : /HSK 5\..*для твоей специальности/u);
    assert.doesNotMatch(language.text, /не примут|соответствуешь всем/u);
    assert.equal(new URL(language.url).hostname, 'admission-is.bnu.edu.cn');
    const hints = plan.week.tasks.map(({ hint }) => hint ?? '');
    const structuredHsk = index.programs.find(({ id }) => id === 'bnu').eligibility.language?.anyOf?.some(({ test }) => test === 'HSK');
    if (suffix === 'a' && structuredHsk) assert.ok(hints.some((hint) => /HSK: указан уровень 3.*уровень 4 или 5/u.test(hint)),
      'нельзя обещать один порог всему курсу HSK');
    if (!structuredHsk) assert.ok(hints.every((hint) => !/порог программы 5/u.test(hint)), 'у A4 уровни HSK относятся к условной ветке');
    assert.match(fixture('csc-china', [{ test: 'HSK', score: suffix === 'a' ? 3 : 5 }]).notes.join(' '),
      /на китайском.*HSK.*на английском.*IELTS или TOEFL/u);
  }
});

test('язык обучения, вступительные и выпускные требования не смешиваются', () => {
  const mjsp = fixture('hokkaido-mjsp', [{ test: 'JLPT', score: 3 }]);
  assert.match(mjsp.notes.join(' '), /японский язык знать заранее не нужно.*курс японского с нуля/u);
  assert.match(mjsp.text, /IELTS от 6,5/u);
  const sjtu = fixture('sjtu', [{ test: 'HSK', score: 3 }, { test: 'IELTS', score: 7 }]);
  assert.match(sjtu.notes.join(' '), /на английском, но для выпуска обязателен.*HSK 4/u);
  assert.doesNotMatch(sjtu.text, /HSK от 4|ниже соответствующего/u);
  const icu = fixture('icu-japan', [{ test: 'IELTS', score: 6 }]);
  assert.match(icu.text, /IELTS 6.*IELTS от 6,5.*ниже соответствующего порога/u);
  assert.match(icu.notes.join(' '), /Японский при подаче не нужен, но диплом без него не дадут/u);
});

test('шкалы TOEFL не конвертируются, рекомендации и варианты принимаются только в контексте цели', () => {
  const old = fixture('kaist', [{ test: 'TOEFL_IBT', score: 80 }]);
  assert.match(old.text, /по старой шкале 80.*от 83.*по новой шкале от 4,5/u);
  assert.match(old.text, /не порог отказа/u);
  assert.equal(old.checkBeforeFiling, false);
  const current = fixture('kaist', [{ test: 'TOEFL_IBT_2026', score: 4 }]);
  assert.match(current.text, /по новой шкале 4\..*от 4,5/u);
  const knu = fixture('kyungpook', [{ test: 'TOPIK', score: 4 }]);
  assert.match(knu.notes.join(' '), /либо окончание языкового курса.*Отдельные факультеты требуют больше/u);
  const taiwan = fixture('ncku', [{ test: 'HSK', score: 3 }]);
  assert.match(taiwan.notes.join(' '), /английский CEFR B1.*китайский TOCFL A2/u);
  assert.doesNotMatch(taiwan.text, /HSK от 3/u);
});

test('сертификат после отправки не превращается в блокирующее условие при подаче', () => {
  const nu = fixture('nazarbayev', [{ test: 'IELTS', score: 5.5 }]);
  assert.match(nu.notes.join(' '), /после оплаты заявки и подачи заявления/u);
  assert.equal(nu.checkBeforeFiling, false);
  assert.doesNotMatch(nu.text, /для допуска указан/u);
});

test('проверка ближайшей заявки называет программу, не превращая низкий результат в запрет подать', () => {
  const { model } = buildCase(cases.find(({ id }) => id === 'tj-late-b'));
  assert.equal(model.next.actionDue, '2027-01-14');
  assert.equal(model.next.applicationGoalId, 'tohoku-gateway-college');
  assert.match(model.next.title, /Проверь.*готово для подачи.*Tohoku University, Gateway College/iu);
  assert.equal(model.next.routeId, undefined);
});

test('обновлённая формулировка BNU не теряет китайский язык, выбор 4/5 и условие освобождения от HSK', () => {
  const conditions = [
    { kind: 'must', field: 'language', ru: 'Учёба на китайском. Если подаёшь отчёт HSK, для «Китайский как второй язык» и «Преподавание китайского как иностранного» нужны HSK 4 и минимум 180 баллов, для других специальностей нужны HSK 5 и 180 баллов.' },
    { kind: 'workaround', field: 'language', ru: 'Если по китайскому предмету CSCA у тебя 75 баллов или больше, отчёт HSK не нужен. Это не отменяет остальные требования приёма.' },
  ];
  for (const value of [3, 5]) {
    const notice = languageNotice({ goalId: 'bnu', rule: { notMeasured: true }, profile: { languageTests: [{ test: 'HSK', score: value }] }, conditions });
    assert.deepEqual(notice.scopedHsk, [4, 5]);
    assert.match(notice.text, value === 3 ? /HSK 3: это ниже обоих/u : /HSK 5\..*специальности/u);
    assert.match(notice.notes.join(' '), /Учёба на китайском.*CSCA.*75.*отчёт HSK не нужен/u);
  }
});

test('в шести открытых сценариях Tohoku и Nagoya язык самого бакалавриата виден отдельно от результата экзамена', () => {
  for (const [prefix, goalId, label] of [
    ['tj-late', 'tohoku-gateway-college', 'Tohoku Gateway College'],
    ['uz-mock', 'tohoku-gateway-college', 'Tohoku Gateway College'],
    ['uz-det', 'nagoya-g30', 'Nagoya Global 30'],
  ]) for (const suffix of ['a', 'b']) {
    const { plan } = buildCase(cases.find(({ id }) => id === `${prefix}-${suffix}`));
    const notice = plan.warnings.find((row) => row.goalId === goalId && row.code === 'language-readiness');
    assert.ok(notice?.notes.includes(`Язык обучения в ${label} — английский.`));
    assert.match(notice.text, /IELTS от 6/u);
  }
});

test('Nagoya: официальный школьный табель размечен отдельным документом, без смешения с переводом или поздней отправкой', () => {
  const { textConditions } = read('conditions/nagoya-g30.json');
  const rows = textConditions.filter((item) => item.kind === 'documents' && item.doc === 'transcript');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].docVariant, 'nagoya-g30-school');
  assert.match(rows[0].ru, /два последних года.*печать школы или подпись/u);
  assert.doesNotMatch(rows[0].ru, /перевод|веренн|после зачисления/u);
});
