// Экзамен одной настроенной модели, а не тест доступности живого сайта.
import { readFileSync, statSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { parseCompletion } from '../api/_explain-core.js';
import { WEEK_EXPLANATION_SYSTEM, readWeekExplanation, weekExplanationInput } from '../js/nero/week-explanation.js';
import { buildCase } from '../tests/paired-learner-eval.mjs';

export const DEFAULT_PROFILES = new URL('./fixtures/nero-week-live-profiles.json', import.meta.url);
const help = 'node tools/nero-week-live-exam.mjs (--dry-run | --live) [--profiles ПУТЬ] [--model ПОСТАВЩИК/МОДЕЛЬ]';
const expected = 50;
const endpoints = Object.freeze({
  go: 'https://opencode.ai/zen/go/v1/chat/completions',
  router: 'https://openrouter.ai/api/v1/chat/completions',
});
// Первые варианты из api/explain.js. Не переключаем модель после неудачи:
// в экзамене нельзя считать ответы запасной модели успехом основной.
const defaults = { go: 'go/deepseek-v4.1-flash', router: 'google/gemma-4-31b-it:free' };
const modelId = /^[a-z0-9][a-z0-9_.-]{0,44}\/[a-z0-9][a-z0-9_.:-]{0,70}$/;
class ExamError extends Error {}
const identifier = /^[a-z0-9][a-z0-9:-]{0,119}$/;
const country = /^[A-Z]{2}$/;
const code = /^[A-Z][A-Z_0-9]{0,32}$/;
const realDate = (value) => typeof value === 'string' && /^20[2-3]\d-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const plain = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const fields = (value, allowed) => plain(value) && Object.keys(value).every((key) => allowed.includes(key));
const listOf = (value, limit, check) => Array.isArray(value) && value.length <= limit && value.every(check);
const finite = (value) => Number.isFinite(value) && value >= 0 && value <= 10000;
const string = (pattern) => (value) => typeof value === 'string' && pattern.test(value);
const tests = (list) => listOf(list, 12, (value) => fields(value, ['test', 'score'])
  && string(code)(value.test) && (value.score === null || finite(value.score)));
const cleanInput = (value) => fields(value, ['country','schoolCountry','schoolYears','grade','gpa','goals','hours',
  'budgetUsd','languageTests','exams','done','submitted','mock','work','priorityCountries'])
  && string(country)(value.country) && (value.schoolCountry === undefined || string(country)(value.schoolCountry))
  && [11, 12, undefined].includes(value.schoolYears)
  && Number.isInteger(value.grade) && 9 <= value.grade && value.grade <= (value.schoolYears ?? 11)
  && fields(value.gpa, ['value', 'scale']) && finite(value.gpa.value) && string(code)(value.gpa.scale)
  && listOf(value.goals, 8, string(identifier)) && [1, 2, 3, 4, 6, 10].includes(value.hours)
  && (value.budgetUsd === undefined || value.budgetUsd === null || Number.isFinite(value.budgetUsd) && value.budgetUsd >= 0 && value.budgetUsd <= 1e6)
  && (value.languageTests === undefined || tests(value.languageTests)) && (value.exams === undefined || tests(value.exams))
  && (value.done === undefined || listOf(value.done, 30, string(identifier)))
  && (value.submitted === undefined || value.goals.includes(value.submitted))
  && (value.work === undefined || typeof value.work === 'boolean')
  && (value.priorityCountries === undefined || listOf(value.priorityCountries, 15, string(country)))
  && (value.mock === undefined || fields(value.mock, ['code', 'test', 'overall', 'parts'])
    && string(identifier)(value.mock.code) && string(code)(value.mock.test) && finite(value.mock.overall)
    && (value.mock.parts === undefined || fields(value.mock.parts, ['L','R','W','S','M','RW','E'])
      && Object.values(value.mock.parts).every(finite)));

export function prepareProfiles(fixture) {
  if (!fields(fixture, ['synthetic', 'profiles']) || fixture.synthetic !== true || !Array.isArray(fixture.profiles)
    || fixture.profiles.length !== expected) throw new ExamError('Нужен синтетический JSON ровно на 50 профилей.');
  return fixture.profiles.map((row, index) => {
    const error = () => new ExamError(`Профиль №${index + 1}: неверные поля или данные не проходят сборку плана.`);
    if (!fields(row, ['today', 'input']) || !realDate(row.today) || !cleanInput(row.input)) throw error();
    try {
      const { plan } = buildCase({ id: `synthetic-${index + 1}`, ...row });
      return { plan, input: weekExplanationInput(plan) };
    } catch { throw error(); }
  });
}

const isGo = (key) => typeof key === 'string' && /^oc_sk_[\w.-]+$/.test(key);
const isRouter = (key) => typeof key === 'string' && !key.startsWith('oc_sk_') && /^[\w.-]+$/.test(key);
const providerOf = (model) => model.startsWith('go/') ? 'go' : 'router';
const validModel = (model) => typeof model === 'string' && modelId.test(model)
  && model !== 'openrouter/free' && !/^sk[-_]|^oc_sk_/i.test(model);

export function configuredModel(env, override) {
  const go = [env.OPENCODE_API_KEY, env.OPENROUTER_API_KEY].find(isGo);
  const router = isRouter(env.OPENROUTER_API_KEY) ? env.OPENROUTER_API_KEY : '';
  const keys = { go, router };
  const configured = (env.EXPLAIN_MODELS ?? '').split(',').map((model) => model.trim()).filter(Boolean);
  const candidates = override !== undefined ? [override] : configured.length ? configured : [go ? defaults.go : defaults.router];
  if (override !== undefined && !validModel(override)) throw new ExamError('Нужно имя конкретной модели в формате поставщик/модель, а не URL, ключ или общий маршрутизатор.');
  if (override === undefined && candidates.some((model) => model !== 'openrouter/free' && !validModel(model))) {
    throw new ExamError('EXPLAIN_MODELS должна содержать имена моделей, а не URL или ключи.');
  }
  const model = candidates.find((candidate) => candidate === 'openrouter/free' ? keys.router : keys[providerOf(candidate)]);
  if (!model) throw new ExamError('Нет ключа для настроенной модели. Задай OPENCODE_API_KEY или OPENROUTER_API_KEY для нужного поставщика.');
  if (!validModel(model)) throw new ExamError('Для экзамена укажи конкретную модель вместо общего маршрутизатора OpenRouter.');
  const provider = providerOf(model);
  return { model, provider, key: keys[provider] };
}

const chars = (text) => Array.from(text).length;
const transport = (status, http) => ({ status, ...(http ? { http } : {}), modelChars: null, shownChars: null });

async function askSiteModel(config, input, fetchImpl) {
  const { provider, model, key } = config;
  if (!validModel(model) || !(provider === 'go' ? isGo(key) : isRouter(key))
    || provider !== providerOf(model) || Object.hasOwn(config, 'url')) return transport('configuration');
  try {
    const go = provider === 'go';
    const response = await fetchImpl(endpoints[provider], {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
      headers: {
        Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'X-Title': 'Nerio',
        'HTTP-Referer': 'https://github.com/yorov15/where-can-i-apply',
        ...(go ? { 'User-Agent': 'nerio-explainer/1.0', 'x-opencode-session': randomUUID() } : {}),
      },
      body: JSON.stringify({
        ...(go ? { model: model.slice(3) } : { models: [model] }),
        messages: [
          { role: 'system', content: WEEK_EXPLANATION_SYSTEM },
          { role: 'user', content: JSON.stringify(input) },
        ],
        temperature: 0.3, max_tokens: 1200, response_format: { type: 'json_object' },
      }),
    });
    if (!response.ok) return transport('http', Number.isInteger(response.status) ? response.status : undefined);
    const data = await response.json().catch(() => null);
    const row = data?.choices?.[0];
    if (!row || !plain(row.message)) return transport('protocol');
    if (row.message.refusal || row.finish_reason === 'content_filter') return transport('refused');
    const reply = parseCompletion(data);
    if (row.finish_reason === 'length') return { ...transport('truncated'), modelChars: chars(reply) };
    return { reply };
  } catch (error) {
    return transport(error?.name === 'TimeoutError' || error?.name === 'AbortError' ? 'timeout' : 'network');
  }
}

export function judgeReply(plan, input, reply) {
  const modelChars = chars(reply);
  if (!modelChars) return { ...transport('empty'), modelChars };
  const result = readWeekExplanation(plan, reply);
  if (result.accepted) return { status: result.text ? 'accepted' : 'abstained', modelChars, shownChars: chars(result.text) };
  let value;
  try { value = JSON.parse(reply); } catch { /* Не знаем, какие факты в свободном тексте; ответ не засчитываем. */ }
  const exact = fields(value, ['reason', 'detail']) && Object.hasOwn(value, 'reason') && Object.hasOwn(value, 'detail');
  const status = exact && value.reason === 'none' && value.detail === null && input.action ? 'refused'
    : exact && input.reasons.includes(value.reason)
      && (value.detail === null || typeof value.detail === 'string' && Object.hasOwn(input.details, value.detail)) ? 'malformed'
      : plain(value) ? 'unsupported' : 'malformed';
  return { ...transport(status), modelChars };
}

const lengthStats = (values) => values.length ? {
  n: values.length, min: Math.min(...values), max: Math.max(...values),
  mean: Math.round(values.reduce((x, y) => x + y, 0) / values.length * 10) / 10,
} : { n: 0, min: null, max: null, mean: null };

export async function runExam(fixture, { config, fetchImpl = globalThis.fetch } = {}) {
  const cases = prepareProfiles(fixture);
  const inputSha256 = createHash('sha256').update(JSON.stringify([WEEK_EXPLANATION_SYSTEM, cases.map(({ input }) => input)])).digest('hex');
  if (!config) return { mode: 'dry-run', inputSha256, profiles: cases.length,
    withAction: cases.filter(({ input }) => input.action).length, requests: 0 };
  const rows = [];
  let stop = false;
  for (const { plan, input } of cases) {
    const result = stop ? transport('not_run') : await askSiteModel(config, input, fetchImpl);
    const row = 'reply' in result ? judgeReply(plan, input, result.reply) : result;
    rows.push({ case: rows.length + 1, ...row });
    if (row.status === 'configuration' || row.status === 'http'
      && ([401, 403, 429].includes(row.http) || 300 <= row.http && row.http < 400)) stop = true;
  }
  const counts = {};
  for (const { status } of rows) counts[status] = (counts[status] ?? 0) + 1;
  const accepted = (counts.accepted ?? 0) + (counts.abstained ?? 0);
  return { mode: 'live', inputSha256, model: validModel(config.model) ? config.model : null, profiles: expected, accepted,
    requests: expected - (counts.not_run ?? 0) - (counts.configuration ?? 0),
    invented: counts.unsupported ?? 0, refusals: (counts.refused ?? 0) + (counts.empty ?? 0), counts,
    passed: accepted === expected, length: { unit: 'characters',
      model: lengthStats(rows.map(({ modelChars }) => modelChars).filter(Number.isInteger)),
      shown: lengthStats(rows.map(({ shownChars }) => shownChars).filter((value) => Number.isInteger(value) && value > 0)) },
    rows };
}

function cliArgs(args) {
  if (args.length === 0 || args.length === 1 && args[0] === '--help') return null;
  const seen = new Set();
  let live, profiles, model;
  for (let i = 0; i < args.length; i++) {
    const flag = args[i];
    if (seen.has(flag)) throw new ExamError('Не повторяй параметры. См. --help.');
    seen.add(flag);
    if (flag === '--live' || flag === '--dry-run') {
      if (live !== undefined) throw new ExamError('Выбери один режим: --dry-run или --live.');
      live = flag === '--live'; continue;
    }
    if (!['--profiles', '--model'].includes(flag) || !args[i+1] || args[i+1].startsWith('-')) throw new ExamError('Неизвестный или неполный параметр. См. --help.');
    const value = args[++i];
    if (flag === '--profiles') profiles = value;
    else model = value;
  }
  if (live === undefined || !live && model !== undefined) throw new ExamError('Укажи режим; --model относится только к --live.');
  return { live, profiles, model };
}

function readFixture(file) {
  try {
    const meta = statSync(file);
    if (!meta.isFile() || meta.size > 262144) throw new Error();
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch { throw new ExamError('Не удалось прочитать локальный синтетический JSON (до 256 КиБ).'); }
}

export async function runCli(args, { siteEnv, write = console.log, fetchImpl } = {}) {
  const options = cliArgs(args);
  if (!options) { write(help); return 0; }
  const fixture = readFixture(options.profiles ?? DEFAULT_PROFILES);
  // Без явного --live даже не читаем переменные окружения с ключами.
  const config = options.live ? configuredModel(siteEnv ?? process.env, options.model) : undefined;
  const report = await runExam(fixture, { config, fetchImpl });
  write(JSON.stringify(report, null, 2));
  return report.mode === 'live' && !report.passed ? 1 : 0;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try { process.exitCode = await runCli(process.argv.slice(2)); }
  catch (error) {
    console.error(error instanceof ExamError ? error.message : 'Не удалось запустить экзамен.');
    process.exitCode = 2;
  }
}
