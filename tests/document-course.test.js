import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildCombinedRoute } from '../js/route/route-combined.js';
import { buildPersonalPlan } from '../js/route/personal-plan.js';

const json = (file) => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
const docs = Object.fromEntries(['passport', 'diploma', 'transcript', 'translation', 'legalization', 'medical']
  .map(code => [code, json(`../data/prep/docs/${code}.json`)]));
const today = '2026-12-14';
const application = {
  id: 'fixture', hostCountry: 'KR', kind: 'scholarship', name: { ru: 'Проверенная программа' },
  deadline: { closes: '2027-01-18', confidence: 'confirmed' },
};
const state = { hoursPerWeek: 4, weekPlan: {}, done: {}, statuses: {} };
const condition = (doc, ru, docExtras = [], docVariant) => ({ kind: 'documents', doc, ru, docExtras, docVariant });
const conditions = [
  condition('diploma', 'Аттестат с апостилем или консульской легализацией.',
    [{ code: 'legalization', variant: 'fixture-diploma', title: 'Проверить заверение аттестата' }], 'fixture-diploma'),
  condition('passport', 'Копия паспорта или ID.'),
  condition('medical', 'Медицинская справка по форме программы.'),
];
function scenario(citizenship, schoolCountry, { selected = conditions, closes = application.deadline.closes, routeState = state } = {}) {
  const program = { ...application, deadline: { ...application.deadline, closes } };
  const profile = { citizenship, schoolCountry };
  const route = buildCombinedRoute({ contexts: [{ program, conditions: selected }], profile, today, state: routeState, documents: docs });
  return { route, plan: buildPersonalPlan({ route, routeState, profile, programs: [program], today, conditions: { fixture: selected } }) };
}

test('пять стран: время относится к местной процедуре и источнику, а не сроку вуза', () => {
  for (const [country, max] of [['TJ', 7], ['UZ', 10], ['KZ', 15], ['KG', 2], ['TM', null]]) {
    const { route, plan } = scenario(country, country);
    const acceptance = route.steps.find(step => step.documentCode === 'legalization');
    assert.equal(acceptance.documentCourse.local?.wait?.max ?? null, max, country);
    const tasks = plan.weeks.flatMap(week => week.tasks);
    const cert = tasks.find(task => task.routeId === 'doc:legalization:fixture-diploma');
    const school = tasks.find(task => task.routeId === 'doc:diploma:fixture-diploma');
    const passport = tasks.find(task => task.routeId === 'doc:passport');
    const medical = tasks.find(task => task.routeId === 'doc:medical');
    assert.ok(cert?.dependsOn.includes(school.taskId), country);
    assert.ok(!passport?.dependsOn, country);
    assert.ok(!medical?.dependsOn, country);
    assert.equal(cert?.officialDue, undefined, country);
    assert.equal(medical?.plannedBy, undefined, country);
    assert.match(medical.hint, /Срок выдачи не подтверждён/u, country);
    assert.equal(plan.courses.find(course => course.id === 'course:filing-documents').modules.length, 4);
  }
});

test('паспорт зависит от гражданства, апостиль от страны выдавшей школы', () => {
  const { route } = scenario('TJ', 'KZ');
  assert.match(route.steps.find(step => step.documentCode === 'passport').docSource.url, /consular[.]tj/);
  assert.match(route.steps.find(step => step.documentCode === 'legalization').docSource.url, /egov[.]kz/);
  assert.match(route.steps.find(step => step.documentCode === 'legalization').documentGuidance, /страна выдачи.*Казахстан.*не гражданство/iu);
  assert.match(route.steps.find(step => step.documentCode === 'passport').documentGuidance, /гражданств.*Таджикистан/iu);
  const unknown = scenario('TJ', null).route.steps.find(step => step.documentCode === 'legalization');
  assert.equal(unknown.documentCourse.local, null);
});

test('ни апостиль, ни справка о здоровье не появляются без подтверждённого вида документа', () => {
  const { plan } = scenario('TM', 'TM', { selected:[condition('diploma', 'Оригинал аттестата.')], closes:null });
  const tasks = plan.weeks.flatMap(week => week.tasks);
  assert.ok(tasks.some(task => task.routeId === 'doc:diploma'));
  assert.ok(!tasks.some(task => ['doc:medical','doc:legalization'].includes(task.routeId)));
  assert.ok(!tasks.find(task => task.routeId === 'doc:diploma').plannedBy);
});

test('апостиль с недостаточным запасом: срок подачи остаётся, отправка не предлагается без сверки', () => {
  const closes = '2026-12-16';
  const { plan } = scenario('KZ', 'KZ', { closes });
  const tasks = plan.weeks.flatMap(week => week.tasks);
  assert.ok(plan.warnings.some(w => w.code === 'document-buffer' && w.actionDue === closes));
  const app = tasks.find(task => task.applicationGoalId === 'fixture');
  assert.equal(app.actionDue, closes);
  assert.match(app.title, /Проверь, всё ли готово/u);
  assert.equal(app.routeId, undefined);
});

test('нотариальное заверение появляется только по тексту программы, после исходника и перевода', () => {
  const selected = [condition('diploma', 'Аттестат с нотариально заверенным переводом на английский.',
    [{ code: 'translation', variant: 'fixture-diploma', title: 'Подготовить перевод аттестата' }], 'fixture-diploma')];
  const { route, plan } = scenario('UZ', 'UZ', { selected });
  const tasks = plan.weeks.flatMap(week => week.tasks);
  const original = tasks.find(task => task.routeId === 'doc:diploma:fixture-diploma');
  const prep = tasks.find(task => task.preparesRouteId === 'doc:translation:fixture-diploma');
  const final = tasks.find(task => task.routeId === 'doc:translation:fixture-diploma');
  assert.ok(!route.steps.find(step => step.documentCode === 'diploma').documentCourse.notarial);
  assert.ok(prep.dependsOn.includes(original.taskId));
  assert.ok(final.dependsOn.includes(prep.taskId));
  assert.match(final.title, /нотариальн/u);
});

test('квота РФ: курс ссылается на её собственный источник, не на пример другой программы', () => {
  const program = json('../data/index.json').programs.find(p => p.id === 'russia-quota');
  const conditions = json('../data/conditions/russia-quota.json').textConditions;
  const page = json('../data/details.json').programs['russia-quota'];
  assert.ok(conditions.some(row => row.doc === 'medical'));
  assert.equal(page.applyUrl, null);
  const profile = { citizenship: 'TJ', schoolCountry: 'TJ', schoolYears: 11, graduationYear: 2027 };
  const route = buildCombinedRoute({ contexts: [{ program, conditions, page }], profile, today, state, documents: docs });
  const plan = buildPersonalPlan({ route, routeState: state, profile, programs: [program], today,
    conditions: { 'russia-quota': conditions }, pages: { 'russia-quota': page } });
  const course = plan.courses.find(row => row.id === 'course:filing-documents');
  for (const module of course.modules) {
    const passport = module.id.startsWith('doc:passport:');
    assert.equal(module.source.url, passport ? docs.passport.countryServices.TJ.source.url : page.source.url, module.id);
    assert.match(module.source.title, passport ? /ведомство/u : /источник программы/u);
  }
  assert.ok(route.steps.find(step => step.documentCode === 'medical').docSourceIsExample);
});

test('если источник выбранной программы не загружен, ссылки на чужой шаблон в курсе нет', () => {
  const { route, plan } = scenario('TJ', 'TJ', { selected: [condition('medical', 'Медицинская справка по форме программы.')] });
  assert.ok(route.steps.find(step => step.documentCode === 'medical').docSourceIsExample);
  const course = plan.courses.find(row => row.id === 'course:filing-documents');
  assert.equal(course.modules[0].source, undefined);
  assert.equal(plan.week.tasks.find(task => task.routeId === 'doc:medical').url, undefined);
});


test('местный апостиль не предлагается, если условие называет только консульскую легализацию', () => {
  const selected = [condition('diploma', 'Аттестат с консульской легализацией.',
    [{ code: 'legalization', variant: 'fixture-diploma', title: 'Проверить заверение аттестата' }], 'fixture-diploma')];
  const step = (country) => scenario(country, country, { selected }).route.steps.find(row => row.documentCode === 'legalization');
  assert.equal(step('TJ').documentCourse.local, null);
  assert.match(step('TM').documentCourse.local.source.url, /mfa[.]gov[.]tm/u);
});

test('POSTECH: заверенные оригиналы — после предварительного решения, не блок подачи', () => {
  const source = json('../data/programs/postech.json');
  const program = { ...application, id: 'postech' };
  const conditions = source.textConditions;
  const profile = { citizenship: 'KZ', schoolCountry: 'KZ' };
  const route = buildCombinedRoute({ contexts: [{ program, conditions }], profile, today, state, documents: docs });
  const authentication = route.steps.filter(step => step.documentCode === 'legalization');
  assert.equal(authentication.length, 2);
  for (const step of authentication) {
    assert.equal(step.phase, 'after');
    assert.deepEqual(step.taskProgramIds, []);
    assert.ok(!step.documentCourse);
    assert.match(step.detail, /После предварительного решения POSTECH/u);
    assert.match(step.docSource.url, /egov[.]kz/u);
  }
  const primary = route.steps.filter(step => ['diploma', 'transcript'].includes(step.documentCode));
  assert.equal(primary.length, 2);
  assert.ok(primary.every(step => step.phase === 'docs' && !/апостил|легализ/iu.test(step.conditionText)));
  const plan = buildPersonalPlan({ route, routeState: state, profile, programs: [program], today,
    conditions: { postech: conditions } });
  const tasks = plan.weeks.flatMap(week => week.tasks);
  assert.ok(tasks.some(task => task.applicationGoalId === 'postech'));
  assert.ok(!tasks.some(task => /doc:legalization/.test(task.taskId)));
  const advisory = plan.courses.find(course => course.id === 'course:after-documents:postech');
  assert.match(advisory.note, /не требуется.*до подачи/iu);
  assert.ok(advisory.modules.some(module => /заверен|легализац/iu.test(module.title)));
});

test('Korea University: отдельно проверить заверение табеля и перевод для своего набора', () => {
  const source = json('../data/programs/korea-university.json');
  const program = { ...application, id: source.id, deadline: source.deadline };
  const profile = { citizenship: 'TJ', schoolCountry: 'KZ' };
  const conditions = source.textConditions;
  const route = buildCombinedRoute({ contexts: [{ program, conditions }], profile, today, state, documents: docs });
  const byCode = new Map(route.steps.map(step => [step.documentCode, step]));
  assert.match(byCode.get('passport').documentCourse.local.source.url, /consular[.]tj/u);
  assert.match(byCode.get('legalization').documentCourse.local.source.url, /egov[.]kz/u);
  assert.ok(byCode.get('legalization').documentCourse.optional);
  assert.equal(byCode.get('legalization').documentCourse.prerequisite, 'doc:transcript:ku-transcript');
  assert.ok(byCode.get('translation').documentCourse.optional);
  assert.equal(byCode.get('translation').documentCourse.prerequisite, null);
  assert.match(byCode.get('translation').conditionText, /не на английском или корейском/u);
  const plan = buildPersonalPlan({ route, routeState: state, profile, programs: [program], today,
    conditions: { [program.id]: conditions }, pages: { [program.id]: source } });
  const modules = plan.courses.find(course => course.id === 'course:filing-documents').modules;
  assert.ok(modules.some(module => module.id === 'doc:diploma:ku-diploma' && module.source.url === source.source.url));
  assert.ok(!plan.weeks.flatMap(week => week.tasks).some(task => task.officialDue));
});

test('Brunei: оригинал перед заверенным переводом; справка о здоровье только после отбора', () => {
  const data = json('../data/programs/brunei-bdgs.json');
  const program = { ...application, id: data.id };
  const pages = { [data.id]: { source: data.source } };
  const profile = { citizenship: 'TJ', schoolCountry: 'TJ' };
  const route = buildCombinedRoute({ contexts: [{program, conditions: data.textConditions, page: pages[data.id]}],
    profile, today, state, documents: docs });
  const plan = buildPersonalPlan({ route, routeState: state, profile, programs: [program], today, pages });
  const planned = plan.weeks.flatMap(week => week.tasks);
  const original = planned.find(task => /:diploma:brunei-academic$/u.test(task.routeId ?? ''));
  const copy = planned.find(task => /:translation:brunei-academic$/u.test(task.routeId ?? ''));
  assert.ok(copy?.dependsOn.includes(original.taskId));
  assert.ok(route.steps.find(step => step.id === 'doc:translation:brunei-academic').documentCourse.optional);
  assert.equal(route.steps.find(step => step.documentCode === 'medical').phase, 'after');
  assert.ok(!planned.some(task => /medical/.test(task.routeId ?? '')));
});
