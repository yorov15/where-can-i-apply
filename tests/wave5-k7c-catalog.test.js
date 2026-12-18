import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkCitizenship } from '../js/catalog/rules.js';
import { deadlineState } from '../js/lib/deadline.js';

const card = id => JSON.parse(readFileSync(new URL('../data/programs/' + id + '.json', import.meta.url), 'utf8'));
const citizen = (id, code) => checkCitizenship({ citizenship: code }, card(id).eligibility.citizenship).status;

test('К7: квоты бакалавриата Zawacka КЗ и УЗ не считаются открытым конкурсом Польши для всех', () => {
  const id = 'zawacka-kz-uz-first-cycle';
  assert.equal(citizen(id, 'KZ'), 'pass');
  assert.equal(citizen(id, 'UZ'), 'pass');
  assert.equal(citizen(id, 'TJ'), 'fail');
  assert.equal(card(id).coverage.tuition, null);
  assert.equal(deadlineState(card(id).deadline, '2026-12-18'), 'unknown');
});

test('К7: опубликованные часы и даты не переносятся с других конкурсов или прошлых лет', () => {
  for (const [id, last, state] of [
    ['hungarian-diaspora-degree', '2027-02-01', 'open'],
    ['vistula-merit', '2027-01-15', 'open'],
    ['szeged-start', '2027-04-30', 'due'],
    ['ibs-starter', '2027-08-01', 'due'],
  ]) {
    const item = card(id);
    assert.equal(item.deadline.closes, last);
    assert.equal(deadlineState(item.deadline, '2026-12-18'), state);
  }
  for (const id of ['lazarski-merit', 'swps-international-candidate', 'umcs-best-applicant-contest', 'teramo-adsu']) {
    assert.equal(card(id).deadline.closes, null);
  }
  assert.ok(card('hungarian-diaspora-degree').textConditions.some(c => c.ru.includes('14:00')));
});

test('К7: частичное возмещение и прошлый конкурс не превращаются в полную оплату', () => {
  for (const id of ['pecs-business-springboard', 'pecs-business-freshmen', 'ibs-starter', 'miskolc-freshmen', 'kozminski-sustainability-leaders']) {
    assert.equal(card(id).coverage.tuition, false);
  }
  for (const id of ['swps-international-candidate','umcs-best-applicant-contest','lazarski-merit']) {
    assert.equal(card(id).coverage.tuition, null);
  }
  assert.equal(citizen('miskolc-freshmen','HU'),'fail');
  assert.equal(card('ibs-starter').eligibility.age.max,25);
  assert.ok(card('silesian-tech-first-semester').textConditions.some(c => c.evidence.includes('settlement of the first semester tuition fee')));
});

test('К7: наличие жилищной услуги в региональном конкурсе не гарантирует полную оплату жилья', () => {
  for (const id of ['molise-esu', 'sassari-ersu', 'cagliari-ersu', 'aquila-adsu',
    'basilicata-ardsu', 'teramo-adsu', 'catania-ersu', 'puglia-adisu', 'friuli-ardis', 'messina-ersu']) {
    const item = card(id);
    assert.equal(item.coverage.living, null, id);
    assert.equal(item.eligibility.schoolYears.definedBy, 'institution', id);
    assert.equal(item.deadline.closes,null,id);
  }
});

test('К7: продление Vistula не делает весь диплом бесплатным', () => {
  const item = card('vistula-merit');
  assert.equal(item.coverage.tuition, null);
  assert.match(item.coverage.note.ru, /Первый год/);
  assert.match(item.coverage.note.ru, /каждый следующий год/);
  assert.match(item.coverage.note.ru, /4,75/);
  assert.ok(item.textConditions.some(c => c.kind === 'money' && /невозвратный/.test(c.ru)));
});

test('К7: старая форма UMCS не создаёт платных дел на будущее', () => {
  const item = card('umcs-best-applicant-contest');
  assert.equal(item.deadline.closes, null);
  assert.equal(item.coverage.tuition, null);
  assert.deepEqual(item.textConditions.filter(c => c.kind === 'steps').map(c => c.ru), [
    'Проверь, объявил ли UMCS конкурс на 2027/28. До публикации не плати сбор по инструкции 2026 года.',
  ]);
  assert.ok(!item.textConditions.some(c => c.kind === 'documents' || c.kind === 'money'));
});
