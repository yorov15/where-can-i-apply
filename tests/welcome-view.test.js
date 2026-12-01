import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { welcomeSteps } from '../js/start/welcome-view.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const states = owned => welcomeSteps(owned).map(step => step.state);

test('главный шаг всегда один, остальные сделаны или ждут', () => {
  assert.deepEqual(states({ hasAnswers: false, hasGoals: false }), ['now', 'later', 'later']);
  assert.deepEqual(states({ hasAnswers: true, hasGoals: false }), ['done', 'now', 'later']);
  assert.deepEqual(states({ hasAnswers: true, hasGoals: true }), ['done', 'done', 'now']);
  // Программу можно выбрать и без анкеты: анкета остаётся первым делом.
  assert.deepEqual(states({ hasAnswers: false, hasGoals: true }), ['now', 'done', 'later']);
});

test('шаги ведут на существующие адреса', () => {
  assert.deepEqual(welcomeSteps({}).map(step => step.href), ['#check', '#programs', '#plan']);
});

test('на экране есть три шага, три раздела и ссылка на лендинг', () => {
  const screen = html.slice(html.indexOf('<section id="first-steps"'), html.indexOf('</section>', html.indexOf('<section id="first-steps"')));
  assert.equal((screen.match(/data-welcome-step/g) ?? []).length, 3);
  for (const href of ['#programs', '#plan', '#me', '#about']) assert.ok(screen.includes(`href="${href}"`), href);
});

test('с экрана входа гость тоже попадает на объяснение', () => {
  assert.match(html, /href="#welcome" data-guest/);
});
