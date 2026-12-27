import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { orderByPriority } from '../js/lib/priority.js';
import { bucketOf } from '../js/catalog/wording.js';
import { sortRows } from '../js/catalog/render.js';
import { matchesFilter } from '../js/catalog/filter.js';
import { planStepTitle } from '../js/lib/format.js';
import { matchedRules } from '../js/catalog/program-fit.js';
import { evaluate } from '../js/catalog/verdict.js';
import { buildCombinedRoute } from '../js/route/route-combined.js';
import { buildPersonalPlan } from '../js/route/personal-plan.js';
import { loadRouteState } from '../js/route/route-state.js';
import worker from '../cloudflare/worker.js';

const read = rel => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const json = rel => JSON.parse(read(rel));

test('закрытые дедлайны всегда ниже открытых даже при совпадении приоритетных стран', () => {
  const rows = [
    { program: { hostCountry: 'KR', majors: ['cs'] }, deadline: 'closed' },
    { program: { hostCountry: 'DE', majors: ['any'] }, deadline: 'open' },
    { program: { hostCountry: 'US', majors: ['any'] }, deadline: 'unknown' },
  ];
  const ordered = orderByPriority(rows, { priorityCountries: ['KR'], priorityMajors: ['cs'] });
  assert.deepEqual(ordered.map(r => r.program.hostCountry), ['DE', 'US', 'KR']);
});

test('language.not-measured уходит в check, а не в обманчивое likely', () => {
  assert.equal(bucketOf({ status: 'check', reasons: [{ status: 'unknown', code: 'language.not-measured' }] }), 'check');
  assert.equal(bucketOf({ status: 'check', reasons: [{ status: 'unknown', code: 'gpa.not-measured' }] }), 'likely');
});

test('sortRows: полное финансирование и комфортные сроки выше панических и холистик-ловушек', () => {
  const today = '2026-12-27';
  const row = (id, { tuition, living, closes, attested = [] }) => ({
    program: { id, coverage: { tuition, living }, deadline: { closes, confidence: 'confirmed' } },
    verdict: { status: 'yes', reasons: [], attested },
    deadline: closes ? 'open' : 'unknown',
  });
  const rows = [
    row('paid-soon', { tuition: false, living: false, closes: '2027-01-03' }),
    row('full-holistic', { tuition: true, living: true, closes: '2027-02-01', attested: ['a', 'b', 'c', 'd', 'e'] }),
    row('full-panic', { tuition: true, living: true, closes: '2027-01-02' }),
    row('full-comfort', { tuition: true, living: true, closes: '2027-02-15' }),
    row('tuition-only', { tuition: true, living: false, closes: '2027-02-01' }),
  ];
  const sorted = sortRows(rows, today);
  assert.deepEqual(sorted.map(r => r.program.id), [
    'full-comfort', 'full-panic', 'full-holistic', 'tuition-only', 'paid-soon',
  ]);
});

test('поиск по направлениям: короткий ASCII-запрос «IT» не ловит University/Italy, а синонимы находят CS', () => {
  const items = [
    { bucket: 'yes', country: 'IT', kind: 'university', majors: ['humanities'], title: 'University of Bologna (Италия)', orig: 'University of Bologna', tuitionFree: false, studyLivingAid: false, langNoLimit: false },
    { bucket: 'yes', country: 'KR', kind: 'university', majors: ['cs', 'engineering'], title: 'KAIST (Южная Корея)', orig: 'KAIST', tuitionFree: true, studyLivingAid: false, langNoLimit: false },
  ];
  const find = (f) => items.filter(it => matchesFilter(it, { bucket: 'all', ...f })).map(it => it.country);
  assert.deepEqual(find({ query: 'IT' }), ['KR']);
  assert.deepEqual(find({ query: 'айти' }), ['KR']);
  assert.deepEqual(find({ major: 'cs' }), ['KR']);
  assert.deepEqual(find({ query: 'бесплатно' }), ['KR']);
});

test('грамматика planStepTitle: не превращает «Подготовить сертификат» в «Подготовься к сертификат»', () => {
  assert.equal(planStepTitle({ kind: 'test', title: 'Подготовить сертификат английского для KAIST' }), 'Подготовь сертификат английского для KAIST');
  assert.equal(planStepTitle({ kind: 'test', title: 'Подготовить результат IELTS или TOEFL' }), 'Подготовь результат IELTS или TOEFL');
  assert.equal(planStepTitle({ kind: 'test', title: 'Подготовить IELTS от 6.5' }), 'Подготовься к IELTS от 6.5');
});

test('matchedRules показывает возраст и кросс-шкальный GPA (TJ_5 против PERCENT)', () => {
  const tb = json('data/programs/turkiye-burslari.json');
  const profile = {
    citizenship: 'TJ', schoolCountry: 'TJ', schoolYears: 11, graduationYear: 2027,
    birthDate: '2009-03-01', gpa: { value: 4.8, scale: 'TJ_5' }, languageTests: [], exams: [],
  };
  const v = evaluate(profile, tb, '2026-12-27', { includePassed: true });
  const lines = matchedRules(tb, profile, v.passed);
  assert.ok(lines.some(line => /Возраст: подходит/.test(line)), lines.join(' | '));
  assert.ok(lines.some(line => /Средний балл: у тебя 4\.8 \(≈96%\)\. Нужно от 70%/.test(line)), lines.join(' | '));
});

test('ключевые исправления данных: SH URL, 12-летка, Türkiye Bursları, Gyeongsang, зарубежные ЦА/РФ', () => {
  for (const id of ['stipendium-hungaricum', 'sh-elte-computer-science', 'sh-obuda-mechatronics']) {
    assert.equal(json(`data/programs/${id}.json`).applyUrl, 'https://apply.stipendiumhungaricum.hu/', id);
  }
  const p11 = { citizenship: 'KZ', schoolCountry: 'KZ', schoolYears: 11, graduationYear: 2027, birthDate: '2009-03-01', gpa: { value: 4.9, scale: 'TJ_5' }, languageTests: [{ test: 'IELTS', score: 7.0 }], exams: [{ test: 'SAT', score: 1450 }] };
  for (const id of ['keio-pearl', 'icu-japan']) {
    const rec = json(`data/programs/${id}.json`);
    assert.equal(rec.eligibility.schoolYears.notMeasured, true, id);
    assert.equal(rec.eligibility.schoolYears.askBelow, 12, id);
    const v = evaluate(p11, rec, '2026-12-27');
    assert.notEqual(v.status, 'no', `${id} must not hard-reject 11-year students`);
  }
  const tb = json('data/programs/turkiye-burslari.json');
  assert.ok(tb.textConditions.some(c => c.doc === 'essay'), 'TB must include Letter of Intent essay');
  assert.ok(tb.textConditions.every(c => !/PhD|GRE|GMAT/.test(c.ru)), 'TB bachelor card must not mention PhD/GRE/GMAT');
  const tbMat = json('data/materials/turkiye-burslari.json');
  assert.ok(tbMat.items.every(it => !/PhD/.test(it.ru)), 'TB materials must not include PhD item');

  const gn = json('data/programs/gyeongsang.json');
  assert.equal(gn.coverage.living, false);
  assert.ok(gn.eligibility.citizenship.deny.includes('KR'));

  for (const [id, host, neighbor] of [
    ['hse', 'RU', 'TJ'], ['itmo', 'RU', 'KZ'], ['enu', 'KZ', 'TJ'], ['kbtu', 'KZ', 'UZ'],
    ['sdu', 'KZ', 'KG'], ['inha', 'UZ', 'TJ'], ['newuu', 'UZ', 'KZ'], ['osh-state', 'KG', 'TJ'],
    ['kfu-foreign-subject-olympiads', 'RU', 'TJ'], ['ranepa-foreign-quota-contest', 'RU', 'UZ'],
  ]) {
    const rec = json(`data/programs/${id}.json`);
    assert.equal(evaluate({ ...p11, citizenship: host }, rec, '2026-12-27').status, 'no', `${id} must reject domestic ${host}`);
    assert.notEqual(evaluate({ ...p11, citizenship: neighbor }, rec, '2026-12-27').reasons.find(r => r.field === 'citizenship')?.status, 'fail', `${id} should accept ${neighbor}`);
  }
});

test('materials-index.json покрывает ровно все файлы в data/materials', () => {
  const index = json('data/materials-index.json');
  const files = readdirSync(new URL('../data/materials', import.meta.url)).filter(n => n.endsWith('.json')).map(n => n.slice(0, -5)).sort();
  assert.deepEqual(index, files);
});

test('topics/index.html существует, в sitemap.xml, отдаётся 200 воркером, а faq.html обновлён', async () => {
  assert.ok(existsSync(new URL('../topics/index.html', import.meta.url)));
  assert.ok(read('sitemap.xml').includes('<loc>https://nerio.study/topics/</loc>'));
  assert.doesNotMatch(read('faq.html'), /Маршрут до оффера/u);
  const env = { ASSETS: { fetch: async (req) => new URL(req.url).pathname === '/topics/index.html' ? new Response('ok', { status: 200 }) : new Response(null, { status: 404 }) } };
  assert.equal((await worker.fetch(new Request('https://nerio.study/topics/'), env)).status, 200);
  const redir = await worker.fetch(new Request('https://nerio.study/topics/index.html'), env);
  assert.equal(redir.status, 308);
  assert.equal(redir.headers.get('location'), 'https://nerio.study/topics/');
});

test('без сертификата английского маршрут предпочитает IELTS, а 9–10 класс получает бесплатную пробу', () => {
  const kaist = json('data/programs/kaist.json');
  const profile11 = { citizenship: 'TJ', schoolCountry: 'TJ', schoolYears: 11, graduationYear: 2027, languageTests: [], exams: [] };
  const route = buildCombinedRoute({
    contexts: [{ program: kaist, conditions: kaist.textConditions }],
    profile: profile11, today: '2026-12-27', tracks: { ielts: { code: 'ielts', name: 'IELTS' }, toefl: { code: 'toefl', name: 'TOEFL iBT' } }, state: loadRouteState(),
  });
  const eng = route.steps.find(s => s.kind === 'test' && s.group === 'english');
  assert.equal(eng?.id, 'test:ielts');

  const profile9 = { ...profile11, graduationYear: 2029 };
  const plan = buildPersonalPlan({
    profile: profile9,
    route: { goals: [{ id: kaist.id, name: kaist.name.ru, deadline: { ...kaist.deadline, state: 'open' } }], steps: [] },
    routeState: loadRouteState(),
    programs: [kaist],
    conditions: { [kaist.id]: kaist.textConditions },
    pages: { [kaist.id]: { source: kaist.source } },
    today: '2026-12-27',
  });
  const tasks = plan.weeks.flatMap(w => w.tasks);
  assert.ok(tasks.some(t => t.taskId.includes(':prepare-cycle:')));
  assert.ok(tasks.some(t => t.taskId.includes(':prepare-exam:')));
  assert.ok(!tasks.some(t => t.checkpointKind === 'apply'));
});
