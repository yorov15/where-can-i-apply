import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadWeekPackets, weekPacketPath } from '../js/shell/week-data.js';

const generation = 'abcdef123456'.repeat(2);
const version = 1;
const packet = id => ({ version, generation, program: { id, name: { ru: id }, eligibility: {} }, details: { applyUrl: 'https://example.edu/apply' },
  conditions: [{ kind: 'documents', doc: 'passport' }], prepared: { id, tests: ['ielts'] },
  examCodes: ['ielts'], documentCodes: ['passport'], essaySpec: { id, essays: [] } });
const reply = value => new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });
const code = (url) => url.split('/').at(-1).split('.')[0];

test('loads only public goal ids and deduplicates shared prep, while preserving the ordered goals', async () => {
  const requests = [];
  const result = await loadWeekPackets(['beta', 'alpha', 'alpha'], { fetcher: (path, options) => {
    requests.push(path);
    assert.ok(path.endsWith('?fresh=1'));
    assert.deepEqual(options, { credentials: 'omit', cache: 'no-store', redirect: 'error' });
    return reply(path.includes('/shared/') ? { version, generation, value: { code: code(path) } } : packet(code(path)));
  } });
  assert.deepEqual(requests, ['beta', 'alpha', 'ielts', 'passport'].map((id, n) =>
    n < 2 ? weekPacketPath(id) : `data/week/v1/shared/${n === 2 ? 'exam' : 'doc'}/${id}.json?fresh=1`));
  assert.deepEqual(result.programs.map(program => program.id), ['beta', 'alpha']);
  assert.deepEqual(Object.keys(result.tracks), ['ielts']);
  assert.deepEqual(Object.keys(result.documents), ['passport']);
  assert.deepEqual(Object.keys(result.essays), ['beta', 'alpha']);
});

test('uses a common asset only if all its tracks are requested', async () => {
  const all = ['act', 'duolingo', 'ielts', 'sat', 'toefl'];
  const item = packet('beta');
  item.prepared.tests = all;
  item.examCodes = all;
  item.documentCodes = [];
  item.conditions = [];
  const seen = [];
  const result = await loadWeekPackets(['beta'], {
    preloaded: { beta: reply(item) },
    fetcher: path => {
      seen.push(path);
      return reply({ version, generation, values: Object.fromEntries(all.map(code => [code, { code }])) });
    },
  });
  assert.deepEqual(seen, ['data/week/v1/shared/exam/common.json?fresh=1']);
  assert.deepEqual(Object.keys(result.tracks), all);
});

test('early anonymous request is consumed without refetching; essay-only appears in selection', async () => {
  const early = packet('beta');
  early.prepared = null;
  early.examCodes = [];
  early.documentCodes = [];
  early.conditions = [];
  const result = await loadWeekPackets(['beta'], { preloaded: { beta: Promise.resolve(reply(early)) },
    fetcher: () => assert.fail('the existing response must be consumed') });
  assert.deepEqual(result.route, { prepared: [], essayPrograms: ['beta'] });
});

test('does not send arbitrary storage values as public packet paths', async () => {
  for (const id of ['../private', 'passport?school=TJ', '__proto__', 'constructor', '', null]) {
    assert.equal(weekPacketPath(id), null);
    assert.equal(await loadWeekPackets([id], { fetcher: () => assert.fail('private input must not be passed to fetch') }), null);
  }
});

test('fails closed on stale/incomplete/mixed versions without promising a complete plan', async () => {
  for (const change of [
    path => path.includes('/alpha.') && reply({ ...packet('alpha'), generation: '0123456789abcdef01234567' }),
    path => path.includes('/alpha.') && new Response('', { status: 404 }),
    path => path.includes('/alpha.') && reply(packet('different')),
    path => path.includes('/shared/doc/') && reply({ version, generation: '0123456789abcdef01234567', value: { code: 'passport' } }),
    path => path.includes('/shared/exam/') && Promise.reject(new Error('offline')),
  ]) {
    const result = await loadWeekPackets(['beta', 'alpha'], { fetcher: path => change(path) ||
      reply(path.includes('/shared/') ? { version, generation, value: { code: code(path) } } : packet(code(path))) });
    assert.equal(result, null, pathMeaning(change));
  }
});
function pathMeaning(change) { return String(change); }
