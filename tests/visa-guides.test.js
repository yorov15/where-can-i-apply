import { test } from 'node:test';
import assert from 'node:assert/strict';
import { visaGuide } from '../js/application/visa-guides.js';

test('учебный визовый маршрут — подходящий официальный источник, а не срок или гарантия', () => {
  const expected = { US: 'travel.state.gov', GB: 'www.gov.uk', JP: 'www.mofa.go.jp',
    AU: 'immi.homeaffairs.gov.au', CA: 'www.canada.ca', FR: 'france-visas.gouv.fr',
    DE: 'www.auswaertiges-amt.de', CN: 'cs.mfa.gov.cn', HK: 'www.immd.gov.hk',
    TR: 'en.goc.gov.tr', NZ: 'www.immigration.govt.nz', NL: 'ind.nl',
    IT: 'studyinitaly.esteri.it', QA: 'hukoomi.gov.qa' };
  for (const [country, hostname] of Object.entries(expected)) {
    for (const passport of ['TJ', 'UZ', 'KZ', 'KG', 'TM']) {
      const result = visaGuide(passport, country);
      const url = new URL(result.url);
      assert.equal(url.protocol, 'https:');
      assert.equal(url.hostname, ['TJ', 'UZ'].includes(passport) && country === 'IT'
        ? 'ambtashkent.esteri.it' : hostname);
      assert.deepEqual(Object.keys(result), ['url', 'title', 'note']);
    }
  }
  assert.match(visaGuide('TJ', 'KR').url, /\/tj-tg\//);
  assert.match(visaGuide('KZ', 'KR').url, /\/kz-kk\//);
});

test('не выводит визовых требований для внутренней учёбы, неизвестного паспорта или неподтверждённой пары', () => {
  for (const pair of [['KG', 'KG'], [null, 'US'], ['US', 'US'], ['US', 'GB'],
    ['TJ', null], ['TM', 'KR'], ['UZ', 'ZZ'], ['TJ', 'toString']]) {
    assert.equal(visaGuide(...pair), null);
  }
});
