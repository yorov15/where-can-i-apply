import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { test } from 'node:test';

async function program(id) {
  return JSON.parse(await readFile(new URL(`../data/programs/${id}.json`, import.meta.url), 'utf8'));
}

test('Hanyang does not infer an exemption or an admission window from general guidance', async () => {
  const card = await program('hanyang');
  assert.equal(card.deadline.closes, null);
  assert.equal(card.eligibility.language.definedBy, 'institution');
  assert.ok(card.textConditions.every(({ ru }) => !ru.includes('без IELTS и без TOPIK подать можно')));
  assert.equal(card.textConditions.find(({ evidence }) => evidence.startsWith('Online application: Every year')).kind, 'note');
});

test('MIT keeps its admissions date when affected students get financial aid deadline relief', async () => {
  const card = await program('mit');
  assert.equal(card.deadline.closes, '2027-01-04');
  const relief = card.textConditions.find(({ evidence }) => evidence.includes('extended for anyone affected'));
  assert.equal(relief?.kind, 'note');
  assert.match(relief.ru, /На срок заявки на поступление это не влияет/);
  assert.match(card.applyChannel.routes[0].url, /^https:\/\/apply\.mitadmissions\.org\//);
});

test('Vanderbilt uses a signed current admission source and does not extend ISFAA', async () => {
  const card = await program('vanderbilt-university');
  assert.equal(card.deadline.closes, '2027-01-01');
  assert.ok(card.source.pages.some(({ url }) => url === 'https://admissions.vanderbilt.edu/apply'));
  assert.ok(card.source.pages.every(({ url }) => !url.includes('international.php')));
  assert.equal(card.textConditions.find(({ evidence }) => evidence.includes('extended from January 1'))?.kind, 'note');
  assert.ok(card.textConditions.some(({ ru, kind }) => kind === 'note' && ru.includes('перенос для неё не объявлен')));
});
