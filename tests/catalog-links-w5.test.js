import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';

const records = new URL('../data/programs/', import.meta.url);
const read = id => JSON.parse(readFileSync(new URL(id + '.json', records), 'utf8'));

test('Каталог: у UNIST, EUBA и DUT CTA ведёт к проверенному HTTPS-источнику подачи', () => {
  const retired = [
    ['unist', 'https://www.unist.ac.kr/en/admissions/'],
    ['university-of-economics-bratislava', 'https://euba.sk/en/applicant/fees-related-to-the-study'],
    ['dlut', 'http://iso.dlut.edu.cn'],
  ];
  for (const [id, oldUrl] of retired) {
    const program = read(id);
    assert.notEqual(program.applyUrl, oldUrl, id);
    assert.equal(new URL(program.applyUrl).protocol, 'https:', id);
    assert.ok(program.source.pages.some(page => page.url === program.applyUrl), id);
  }
});

test('Каталог: правила Becas Alumni открываются из карточки, а страница ошибки не предлагается как источник', () => {
  const program = read('navarra-alumni');
  assert.notEqual(program.source.url, 'https://www.unav.edu/admision-y-ayudas/becas-alumni');
  assert.ok(program.source.pages.some(page => page.url === program.source.url));
  assert.ok(program.source.pages.some(page => page.url === program.applyUrl));
});

test('Каталог: таблица цен Melbourne не ведёт на удалённый адрес PDF', () => {
  const { source } = read('melbourne');
  assert.ok(source.pages.some(page => page.url.endsWith('/2027-International-Fee-Tables.pdf')));
  assert.ok(source.pages.every(page => !page.url.endsWith('/2027InternationalFeeTables.pdf')));
});
