import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ESSAY_LESSONS, essayCourseRequirement } from '../js/application/essay-course-v2.js';

const load = id => JSON.parse(readFileSync(new URL(`../data/prep/${id}.json`, import.meta.url)));
const today = '2026-12-19';
const field = (id, field, options = {}) => {
  const data = load(id);
  return { item: data.essays.find(item => item.id === field), cycle: data.essayCycle, today,
    goal: { id, deadline: { confidence: 'confirmed', closes: '2027-01-28', state: 'open' } }, ...options };
};

test('шесть разных учебных дорожек: вопросы к себе, свой план и проверка', () => {
  assert.deepEqual(Object.keys(ESSAY_LESSONS), ['personal','why-us','csc','gks','mext','europe']);
  for (const lesson of Object.values(ESSAY_LESSONS)) {
    assert.equal(lesson.questions.length,3);
    assert.ok(lesson.questions.every(line => line.endsWith('?')));
    assert.equal(lesson.outline.length,3);
    assert.equal(lesson.checks.length,3);
  }
  assert.match(ESSAY_LESSONS.mext.caution, /не требование отдельного исследовательского плана/);
  assert.match(ESSAY_LESSONS.europe.caution, /не действуют для всей Европы/);
  assert.match(ESSAY_LESSONS.csc.caution, /не переноси.*другие страны/iu);
});

test('точное поле вывело свой предел и ссылку; соседний ответ не даёт чисел общему эссе', () => {
  const why = essayCourseRequirement(field('columbia-university','why-columbia'));
  assert.equal(why.limit,'до 150 слов');
  assert.match(why.source.url,/columbia/);
  assert.equal(why.prompt,null);
  const dk = essayCourseRequirement(field('duke-kunshan','common-app'));
  assert.equal(dk.limit,null);
  assert.equal(dk.prompt,null);
  const sourced = essayCourseRequirement(field('duke-kunshan','dku-required'));
  assert.match(sourced.prompt,/good match/);
  assert.equal(sourced.fullPrompt,false);
});

test('ограничения UCAS общие на три поля, не три самостоятельных лимита и не слова', () => {
  const rule = essayCourseRequirement(field('warwick','ucas-personal-statement'));
  assert.equal(rule.limit,'от 350 знаков на каждый ответ; до 4 000 знаков на все три вместе');
  assert.doesNotMatch(rule.limit,/слов/);
  assert.equal(essayCourseRequirement({ ...field('warwick','ucas-personal-statement'),
    goal: { id:'warwick',deadline:{ state:'closed' } } }), null);
});

test('не показываем условие без проверенного снимка, после закрытия, старую форму и приватный вопрос', () => {
  const base = field('columbia-university','why-columbia');
  assert.equal(essayCourseRequirement({ ...base, today: '2028-01-01' }),null);
  assert.equal(essayCourseRequirement({ ...base, today: '2027-02-01' }),null);
  assert.equal(essayCourseRequirement({ ...base, item: {...base.item,source:{url:base.item.source.url}} }),null);
  assert.equal(essayCourseRequirement({ ...base, item: {...base.item,source:{...base.item.source,url:'javascript:alert(0)'}} }),null);
  assert.equal(essayCourseRequirement(field('unist','challenges')),null);
  assert.equal(essayCourseRequirement({ goal: {id:'csc-china',deadline:{state:'closed'}}, today }),null);
});

test('курс эссе не входит в модули раннего старта', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url),'utf8');
  assert.doesNotMatch(html,/modulepreload[^>]*essay-course-v2/);
  for (const id of ['week-start-view','week-kernel','home-view']) {
    const js = readFileSync(new URL(`../js/today/${id}.js`, import.meta.url),'utf8');
    assert.doesNotMatch(js,/essay-course-v2/);
  }
});
