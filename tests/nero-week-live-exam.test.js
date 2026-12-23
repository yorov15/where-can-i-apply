import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PROFILES, configuredModel, judgeReply, prepareProfiles, runCli, runExam } from '../tools/nero-week-live-exam.mjs';

const fixture = JSON.parse(readFileSync(DEFAULT_PROFILES, 'utf8'));
const goEnv = { OPENCODE_API_KEY: 'oc_sk_fake-not-a-key' };
const routerEnv = { OPENROUTER_API_KEY: 'sk-or-fake-not-a-key' };
const passed = ({ reasons }) => JSON.stringify({ reason: reasons[0], detail: null });
const result = (content, extras = {}) => ({ ok: true, json: async () => ({
  choices: [{ message: { content, refusal: extras.refusal }, finish_reason: extras.finish ?? 'stop' }],
}) });
const inputOf = (init) => JSON.parse(JSON.parse(init.body).messages[1].content);

test('команда --dry-run проверяет 50 профилей, не читает ключи и не вызывает модель', async () => {
  const cli = new URL('../tools/nero-week-live-exam.mjs', import.meta.url);
  const entry = spawnSync(process.execPath, [fileURLToPath(cli), '--dry-run'], { encoding: 'utf8' });
  assert.equal(entry.status, 0);
  const { inputSha256, ...report } = JSON.parse(entry.stdout);
  assert.match(inputSha256, /^[a-f0-9]{64}$/);
  // Подготовка к своему набору даёт ещё одной анкете конкретное действие.
  assert.deepEqual(report, { mode: 'dry-run', profiles: 50, withAction: 46, requests: 0 });
  const unreadable = new Proxy({}, { get() { assert.fail('не читать переменные с ключами'); } });
  assert.equal(await runCli(['--dry-run'], { siteEnv: unreadable, write: () => {}, fetchImpl: () => assert.fail('без сети') }), 0);
  const wrong = spawnSync(process.execPath, [fileURLToPath(cli), '--live', '--url', 'https://t.example/private-secret'], { encoding: 'utf8' });
  assert.equal(wrong.status, 2);
  assert.doesNotMatch(wrong.stderr + wrong.stdout, /t\.example|private-secret/);
});

test('формат ровно 50 синтетических профилей; неожиданные частные поля и неизвестные цели отклоняются', () => {
  const short = { synthetic: true, profiles: fixture.profiles.slice(1) };
  assert.throws(() => prepareProfiles(short), /ровно на 50/u);
  assert.throws(() => prepareProfiles({ ...fixture, synthetic: false }), /синтетический/u);
  const modified = structuredClone(fixture);
  modified.profiles[0].input.name = 'private-marker';
  assert.throws(() => prepareProfiles(modified), (error) => /Профиль №1/u.test(error.message) && !error.message.includes('private-marker'));
  delete modified.profiles[0].input.name;
  modified.profiles[0].input.goals = ['nonexistent-test-program'];
  assert.throws(() => prepareProfiles(modified), /Профиль №1/u);
});

test('протокол сайта: Go и OpenRouter не получают чужой ключ и не делают fallback', async () => {
  const siteSource = readFileSync(new URL('../api/explain.js', import.meta.url), 'utf8');
  const go = configuredModel(goEnv);
  const router = configuredModel(routerEnv);
  for (const { model } of [go, router]) assert.ok(siteSource.includes(model));
  assert.deepEqual(configuredModel({ OPENROUTER_API_KEY: go.key }), go);
  assert.throws(() => configuredModel(goEnv, 'openrouter/free'), /конкретной модели/u);
  assert.throws(() => configuredModel(goEnv, 'https://bad.example'), /не URL/u);
  for (const [config, expected] of [[go, 'https://opencode.ai/zen/go/v1/chat/completions'], [router, 'https://openrouter.ai/api/v1/chat/completions']]) {
    assert.ok(siteSource.includes(expected));
    const run = await runExam(fixture, { config, fetchImpl: async (url, init) => {
      assert.equal(url, expected);
      assert.equal(init.redirect, 'error');
      assert.equal(init.headers.Authorization, `Bearer ${config.key}`);
      const body = JSON.parse(init.body);
      assert.equal(body.model ?? body.models[0], config.model.replace(/^go\//, ''));
      assert.equal(Boolean(init.headers['x-opencode-session']), config.provider === 'go');
      assert.deepEqual(body.response_format, { type: 'json_object' });
      assert.equal(body.messages[0].role, 'system');
      assert.deepEqual(Object.keys(inputOf(init)).sort(), ['action', 'details', 'reasons']);
      assert.doesNotMatch(init.body, /"profile"|"goalIds"|"taskId"|"gpa"|"case"|auca|TJ_5|fake-not-a-key/);
      return result(passed(inputOf(init)));
    } });
    assert.equal(run.passed, true);
    assert.equal(run.requests, 50);
    assert.equal(run.accepted, 50);
    assert.deepEqual(run.counts, { accepted: 46, abstained: 4 });
    assert.equal(run.length.model.n, 50);
    assert.equal(run.length.shown.n, 46);
    assert.doesNotMatch(JSON.stringify(run), /fake-not-a-key|reason|detail/);
  }
});

test('при выдумке, отказе, обрыве или плохом формате отчёт непроходной; тела не сохраняются', async () => {
  let calls = 0, output;
  const code = await runCli(['--live'], { siteEnv: goEnv, write: (value) => { output = value; }, fetchImpl: async (_url, init) => {
    switch (++calls) {
      case 1: return result('{"reason":"practice","detail":"2030-01-01","private-marker":"secret"}');
      case 2: return result('{"reason":"none","detail":null}');
      case 3: return result('', { refusal: 'private-marker' });
      case 4: return result('');
      case 5: return result('{"reason":"unsupported private-marker","detail":null}', { finish: 'length' });
      case 6: return result('free text private-marker');
      case 7: throw Object.assign(new Error(goEnv.OPENCODE_API_KEY), { name: 'TimeoutError' });
      case 8: throw new Error('private-marker');
      case 9: return { ok: false, status: 429, json: async () => assert.fail('не читать тело сообщения об ошибке') };
      default: assert.fail('после 429 остановиться');
    }
  } });
  assert.equal(code, 1);
  const report = JSON.parse(output);
  assert.equal(report.profiles, 50);
  assert.equal(report.requests, 9);
  assert.equal(report.invented, 1);
  assert.equal(report.refusals, 3);
  assert.deepEqual(report.counts, { unsupported: 1, refused: 2, empty: 1, truncated: 1, malformed: 1, timeout: 1, network: 1, http: 1, not_run: 41 });
  assert.doesNotMatch(output, /private-marker|fake-not-a-key|2030-01-01/);
});

test('дубли ключей и произвольный JSON не обходят рендерер; голые выкладки не считаются достоверным текстом', () => {
  const [{ plan, input }] = prepareProfiles(fixture);
  const allowed = JSON.stringify(input.reasons[0]);
  assert.equal(judgeReply(plan, input, `{"reason":"bad","reason":${allowed},"detail":null}`).status, 'malformed');
  assert.equal(judgeReply(plan, input, `{"reason":${allowed},"detail":{"toString":null}}`).status, 'unsupported');
  assert.equal(judgeReply(plan, input, '{"reason":"pass","detail":null}').status, 'unsupported');
  assert.equal(judgeReply(plan, input, '🤖🧪').modelChars, 2);
});
