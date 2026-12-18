import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { buildCombinedRoute } from '../js/route/route-combined.js';
import { loadRouteState } from '../js/route/route-state.js';

const text = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const json = path => JSON.parse(text(path));
const program = id => json(`data/programs/${id}.json`);

test('ISS F4 не автоматическая: правила весны 2027 подтверждают Form 4 и исключения', () => {
  const ewha = program('ewha');
  const award = ewha.textConditions.find(c => c.kind === 'money' && c.evidence.includes('ISS F4'));
  const form = ewha.textConditions.find(c => c.kind === 'documents' && c.evidence.includes('Scholarship Application Form (Form 4)'));
  const signed = text('raw/ewha/2026-12-02/00.txt');
  assert.match(award.ru, /загрузи Form 4 вместе с онлайн-заявкой/u);
  assert.doesNotMatch(award.ru, /отдельной заявки не требуется/iu);
  assert.ok(signed.includes(form.evidence));
  assert.match(form.evidence, /Other scholarships can only be awarded to scholarship applicants/u);
});

test('у 11 карточек Stipendium Hungaricum нет безусловного задания заказать перевод', () => {
  for (const id of ['sh-obuda-mechatronics','sh-obuda-environmental','sh-elte-computer-science','sh-elte-english-american',
    'sh-mate-food-engineering','sh-mate-horticulture','sh-sze-business-informatics','sh-sze-civil','sh-sze-int-relations',
    'sh-sze-vehicle','stipendium-hungaricum']) {
    const p = program(id), documents = p.textConditions.filter(c => ['diploma','transcript'].includes(c.doc));
    assert.equal(documents.length, 2);
    assert.ok(documents.every(c => /перевод.+если/iu.test(c.ru) && !c.docExtras?.some(e => e.code === 'translation')));
    const route = buildCombinedRoute({ contexts: [{ program: p, conditions: p.textConditions }], state: loadRouteState(), today: '2026-12-19',
      profile: { citizenship:'TJ', schoolCountry:'TJ', schoolYears:11, graduationYear:2027 } });
    assert.ok(route.steps.some(s => s.documentCode === 'diploma'));
    assert.ok(!route.steps.some(s => s.documentCode === 'translation'));
  }
});

test('ATMU и Groningen имеют актуальный адрес официального доказательства и воспроизводимый хеш', () => {
  for (const [id, index, url] of [
    ['azerbaijan-tourism-management-university', 0, 'https://atmu.edu.az/en/international-applicants-eng'],
    ['rug', 3, 'https://www.rug.nl/education/application-enrolment-tuition-fees/admission/non-dutch-qualification/bachelor/bachelor-entry-requirements/vwo-equivalent-qualifications?lang=en'],
  ]) {
    const rec = program(id);
    assert.equal(rec.source.pages[index].url, url);
    const dir = `raw/${id}/2026-12-19`;
    const page = json(`${dir}/meta.json`).pages[index];
    const snapshot = text(`${dir}/${page.file}`).trim();
    assert.equal(page.contentHash, 'sha256:'+createHash('sha256').update(snapshot).digest('hex'));
    assert.equal(rec.source.pages[index].contentHash, page.contentHash);
    const condition = rec.textConditions.find(c => c.evidence.startsWith(id === 'rug'
      ? 'If your diploma country is not mentioned' : 'Currently, there is no admission'));
    assert.ok(snapshot.includes(condition.evidence));
    if (id === 'rug') assert.match(condition.ru, /^Если страны.+не получаешь.+год в вузе или колледже.+не гарантирует допуск/iu);
  }
});
