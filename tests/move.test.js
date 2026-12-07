// Переезд на свой домен: кого зовём забрать файл и что этот файл переносит.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isOldHost, loginHref, showMoveNotice } from '../js/lib/site.js';
import { exportFile, exportState, importState, profileFromFile } from '../js/route/route-state.js';
import { emptyProfile } from '../js/profile/profile.js';

const addresses = { oldOrigin: 'https://old.example.app', siteOrigin: 'https://new.example' };

test('объявление — только на старом адресе после переезда и только тому, у кого есть записи', () => {
  assert.equal(showMoveNotice({ ...addresses, host: 'old.example.app', empty: false }), true);
  assert.equal(showMoveNotice({ ...addresses, host: 'old.example.app', empty: true }), false);
  for (const host of ['new.example', 'localhost:8765', 'someone.github.io', 'nerio.someone.workers.dev']) {
    assert.equal(showMoveNotice({ ...addresses, host, empty: false }), false, host);
  }
  // До переключения адрес один: звать некуда.
  assert.equal(showMoveNotice({ oldOrigin: addresses.oldOrigin, siteOrigin: addresses.oldOrigin, host: 'old.example.app', empty: false }), false);
});

test('старые адреса: объявление и вход на новом', () => {
  for (const host of ['nerio-app.vercel.app', 'kuda-podat.vercel.app', 'where-can-i-apply.vercel.app']) {
    assert.equal(isOldHost(host), true, host);
    assert.equal(showMoveNotice({ host, empty: false }), true, host);
    assert.equal(loginHref(host), 'https://nerio.study/api/auth', host);
  }
  for (const host of ['nerio.study', 'localhost:8765', 'yorov15.github.io', '']) {
    assert.equal(isOldHost(host), false, host);
    assert.equal(loginHref(host), '/api/auth', host);
  }
});

test('файл переносит маршрут и анкету', () => {
  const state = importState(JSON.stringify({ version: 2, goals: ['eth-zurich'], done: {} }));
  const profile = { ...emptyProfile(), citizenship: 'TJ', schoolYears: 11, gpa: { value: 4.7, scale: 'TJ_5' },
    exams: [{ test: 'SAT', score: 1400 }], priorityCountries: ['CH'] };
  const text = exportFile(state, profile);
  assert.deepEqual(importState(text), state);
  assert.deepEqual(profileFromFile(text), profile);
});

test('старый файл без анкеты загружается, чужие поля и неверные типы не проходят', () => {
  const old = exportState(importState(JSON.stringify({ version: 2, goals: [], done: {} })));
  assert.ok(importState(old));
  assert.equal(profileFromFile(old), null);
  assert.equal(profileFromFile('не json'), null);
  const odd = profileFromFile(JSON.stringify({ profile: { citizenship: 'TJ', exams: 'SAT', languageTests: [null], admin: true } }));
  assert.deepEqual(odd, { ...emptyProfile(), citizenship: 'TJ' });
});
