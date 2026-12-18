// Офлайн-срез того, что сегодня получает ученик. Сеть и ключи не нужны.
// Запуск: node tests/paired-learner-eval.mjs [--json]
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { emptyProfile, profileReady } from '../js/profile/profile.js';
import { evaluate } from '../js/catalog/verdict.js';
import { bucketOf } from '../js/catalog/wording.js';
import { deadlineState } from '../js/lib/deadline.js';
import { orderByPriority } from '../js/lib/priority.js';
import { isSent, statusOf, hasPreparationGoals } from '../js/lib/goal-status.js';
import { loadRouteState, setGoals, setStudyHours, toggleStep, recordMock, setGoalStatus } from '../js/route/route-state.js';
import { buildCombinedRoute } from '../js/route/route-combined.js';
import { examPlan } from '../js/exams/exam-plan.js';
import { buildStudyPlan } from '../js/exams/study-plan.js';
import { scheduleRoute } from '../js/catalog/agenda.js';
import { prepareCurrentWeek } from '../js/today/weekly.js';
import { homeChoose, homePlan } from '../js/today/home.js';
import { todayModel } from '../js/today/today-view.js';
import { startPortfolioWork } from '../js/portfolio/portfolio.js';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const { asOf, pairs } = read('./fixtures/paired-learner-eval.json');
const { programs, generatedAt } = read('../data/index.json');
const pages = read('../data/details.json').programs;
const routeData = read('../data/route.json');
const byId = new Map(programs.map((program) => [program.id, program]));
const preparedById = new Map(routeData.prepared.map((item) => [item.id, item]));
const docCodes = new Set(routeData.documents);
const conditionCache = new Map();
function conditionsFor(id) {
  if (!conditionCache.has(id)) conditionCache.set(id, read(`../data/conditions/${id}.json`).textConditions ?? []);
  return conditionCache.get(id);
}

export const cases = pairs.flatMap(({ id, about, base, change }) => {
  const [varied] = Object.keys(change);
  return [base, { ...base, ...change }].map((input, index) => ({
    id: `${id}-${index ? 'b' : 'a'}`, pair: id, about, varied, today: input.today ?? asOf, input,
  }));
});

function build(c) {
  const { input, today } = c;
  const schoolYears = input.schoolYears ?? 11;
  const yearsLeft = schoolYears - input.grade;
  const profile = {
    ...emptyProfile(),
    citizenship: input.country,
    schoolCountry: input.schoolCountry ?? input.country,
    schoolYears,
    graduationYear: 2027 + yearsLeft,
    birthDate: `${2009 - Number(schoolYears === 12) + yearsLeft}-06-25`,
    gpa: input.gpa,
    languageTests: input.languageTests ?? [],
    exams: input.exams ?? [],
    priorityCountries: input.priorityCountries ?? [],
  };
  if (!profileReady(profile)) throw new Error(`Анкета ${c.id} не готова`);
  let state = setStudyHours(setGoals(loadRouteState(), input.goals), input.hours);
  for (const id of input.done ?? []) state = toggleStep(state, id, today);
  if (input.submitted) state = setGoalStatus(state, input.submitted, 'submitted', today);
  if (input.mock) {
    const { code, ...score } = input.mock;
    state = recordMock(state, code, { ...score, date: today }, today);
    if (!state) throw new Error(`Пробник ${c.id} не принят действующей формой`);
  }
  if (input.work) state = startPortfolioWork(state, {
    id: 'school-reads', templateId: 'data', title: 'Разобрать журнал школьной библиотеки',
    aim: 'Узнать, какие книги одноклассники берут чаще',
    expectedResult: 'Таблица из обезличенных записей', goals: [],
  }, today);
  const selected = input.goals.map((id) => {
    const program = byId.get(id);
    if (!program) throw new Error(`Нет цели ${id} в каталоге`);
    return { program, prepared: preparedById.get(id) ?? null, conditions: conditionsFor(id), page: pages[id] ?? null };
  });
  // Тот же набор треков и шаблонов документов, который запрашивает refreshRoute.
  const tracks = Object.fromEntries([...new Set(selected.flatMap((ctx) => ctx.prepared?.tests ?? []))]
    .map((code) => [code, read(`../data/prep/exams/${code}.json`)]));
  const documents = Object.fromEntries([...new Set(selected.flatMap(({ conditions }) => conditions
    .flatMap((condition) => [condition.doc, ...(condition.docExtras ?? []).map((extra) => extra.code)])))]
    .filter((code) => docCodes.has(code)).map((code) => [code, read(`../data/prep/docs/${code}.json`)]));
  let route = selected.length ? buildCombinedRoute({ contexts: selected, profile, today, tracks, documents, state })
    : { goals: [], steps: [], week: [] };
  const plans = Object.fromEntries(route.steps.filter((step) => tracks[step.track]).map((step) => {
    const goals = route.goals.filter((goal) => step.programIds.includes(goal.id) && goal.deadline.closes);
    const open = goals.filter(({ deadline }) => deadline.state !== 'closed');
    const deadline = (open.length ? open : goals).sort((a, b) => a.deadline.closes.localeCompare(b.deadline.closes))[0]?.deadline;
    return [step.id, examPlan({ step, track: tracks[step.track], state, profile, today, deadline })];
  }));
  route = scheduleRoute(route, plans, documents, today);
  const routine = hasPreparationGoals(route, state) ? route : { ...route, steps: [], week: [] };
  const study = buildStudyPlan({ steps: routine.steps, tracks, plans, state, today });
  const weekly = prepareCurrentWeek(state, routine, study, today);
  const model = todayModel({ route, routeState: weekly.state, weekly, study, today });
  const home = homePlan(model, { route, routeState: weekly.state, today });
  const picked = route.goals.map((goal) => ({ ...goal, status: statusOf(state, goal.id).status }));
  const choose = picked.length ? [] : homeChoose(profile, programs, today).rows;
  const rows = programs.map((program) => ({ program, verdict: evaluate(profile, program, today) }));
  // Сортировка применяется внутри групп каталога, не поверх вердиктов.
  const priorities = { countries: profile.priorityCountries, majors: profile.priorityMajors };
  const ready = ['yes', 'likely', 'check'].map((bucket) => orderByPriority(
    rows.filter(({ program, verdict }) => bucketOf(verdict) === bucket && deadlineState(program.deadline, today) !== 'closed'),
    priorities,
  ).slice(0, 3).map(({ program }) => program.id));
  return {
    picked, choose, week: weekly.week, study, plans, route, model, home,
    verdicts: Object.fromEntries(selected.map(({ program }) => [program.id, evaluate(profile, program, today)])),
    ready,
  };
}

// Проверяем именно структурные утверждения, а не угадываем источник по цифрам в тексте.
export function factErrors(p) {
  const issues = [];
  for (const goal of [...p.picked, ...p.choose]) {
    const program = byId.get(goal.id);
    if (!program) {
      issues.push(`нет программы ${goal.id}`);
      continue;
    }
    const closes = goal.deadline?.closes ?? goal.closes ?? null;
    if (closes !== (program.deadline?.closes ?? null)) issues.push(`${goal.id}: дата не из каталога`);
    if (goal.deadline && (goal.deadline.confidence === 'confirmed') !== (program.deadline?.confidence === 'confirmed')) {
      issues.push(`${goal.id}: изменена уверенность в дате`);
    }
    if (goal.coverage && JSON.stringify(goal.coverage) !== JSON.stringify(program.coverage)) issues.push(`${goal.id}: изменено покрытие`);
  }
  for (const step of p.route.steps.filter(({ target }) => target)) {
    const { test, min, recommendedMin } = step.target;
    const indexedRules = step.programIds.flatMap((id) => {
      const eligibility = byId.get(id)?.eligibility;
      return [eligibility?.language, eligibility?.exam].filter(Boolean);
    });
    const contains = (score, advisory) => indexedRules.some((rule) => !rule.optional
      && (rule.advisory === true) === advisory && rule.anyOf?.some((option) => option.test === test && option.min === score));
    if (min != null && !contains(min, false)) issues.push(`${step.id}: минимум не из обязательного правила программы`);
    if (recommendedMin != null && !contains(recommendedMin, true)) issues.push(`${step.id}: рекомендация не из правила программы`);
  }
  return issues;
}

const reasonSignature = (p, field) => Object.values(p.verdicts)
  .map((verdict) => [verdict.status, verdict.reasons.filter((reason) => reason.field === field).map(({ code }) => code)]);
const examSignature = (p) => p.study.active.map(({ plan }) => [plan.test, plan.target, plan.hasTime]);
const contrast = {
  hours: (p) => p.week.minutes,
  today: (p) => [examSignature(p), p.picked.map(({ deadline }) => deadline.daysLeft)],
  budgetUsd: () => null, // В текущем входе плана этого ограничения нет.
  languageTests: (p) => [reasonSignature(p, 'language'), examSignature(p)],
  mock: (p) => p.study.active.map(({ plan, weak }) => [plan.code, weak]),
  grade: (p) => reasonSignature(p, 'graduationYear'),
  done: (p) => p.route.steps.filter((step) => step.done).map(({ id }) => id),
  goals: (p) => [p.picked.map(({ id }) => id), p.choose.length],
  gpa: (p) => reasonSignature(p, 'gpa'),
  priorityCountries: (p) => p.ready,
  work: (p) => p.week.tasks.filter(({ kind }) => kind === 'portfolio').map(({ taskId }) => taskId),
  submitted: (p) => p.week.tasks.map(({ taskId }) => taskId),
};
const hasHardBlock = (p, id) => p.verdicts[id]?.reasons.some(({ status, field }) => status === 'fail'
  && ['citizenship', 'schoolCountry', 'graduationYear', 'age'].includes(field));

function evaluateProjection(c, p, reacts) {
  const pending = p.picked.filter(({ status }) => !isSent(status));
  const open = pending.filter(({ deadline, id }) => deadline.state !== 'closed' && !hasHardBlock(p, id));
  const visibleSteps = p.week.tasks.flatMap(({ routeId }) => p.route.steps.filter(({ id }) => id === routeId));
  const invalidWeekStep = visibleSteps.some((step) => !step.programIds.some((id) => open.some((goal) => goal.id === id)));
  const lateStudy = p.study.active.some(({ plan, end }) => plan.tooLate || (end != null && end < c.today));
  const knownOpen = open.filter(({ deadline }) => deadline.closes);
  const own = (id) => p.route.steps.filter(({ programIds }) => programIds.includes(id));
  const next = p.model.next;
  const nextStep = visibleSteps.find(({ id }) => id === next?.routeId);
  return {
    realism: {
      weeklyMinutes: p.week.minutes <= c.input.hours * 60 && p.week.tasks.every(({ minutes }) => Number.isInteger(minutes) && minutes > 0),
      noImpossibleWeek: !invalidWeekStep && !lateStudy,
      // null — нет ограничения в сценарии, не начисляем за него балл.
      budget: c.input.budgetUsd == null ? null : false,
    },
    personal: {
      respondsToPair: reacts,
      nextFromState: p.picked.length === 0 ? p.choose.length > 0
        : open.length === 0 ? !next || next.kind === 'portfolio'
          : Boolean(next && (['practice', 'mock', 'portfolio'].includes(next.kind)
            || nextStep?.programIds.some((goalId) => open.some(({ id }) => id === goalId)))),
      // У текущих сохранённых целей нет разметки по роли в плане.
      goalRoles: p.picked.length === 0 ? null : false,
    },
    complete: {
      datedSubmit: knownOpen.length ? knownOpen.every(({ id, deadline }) => own(id)
        .some((step) => step.kind === 'apply' && step.due === deadline.closes && step.dueKind === 'application')) : null,
      weeksThroughApplication: knownOpen.length ? knownOpen.every(({ id, deadline }) => {
        // Практика на несколько недель не заменяет распределение дел подачи.
        const applicationWeek = p.week.start <= deadline.closes && deadline.closes <= p.week.end
          && p.week.tasks.some(({ routeId }) => routeId === `apply:${id}`);
        return applicationWeek;
      }) : null,
      // Готовые условия оффера уже отображаются, если их ввёл человек.
      // Здесь проверяем другое: понятно ли, куда записать ещё не полученный ответ.
      nextAfterSubmit: p.picked.some(({ status }) => isSent(status))
        ? !p.model.next && p.home.line.includes('«Заявках»') : null,
    },
  };
}

export function runEvaluation() {
  const built = cases.map(build);
  const rows = cases.map((c, i) => {
    const project = contrast[c.varied];
    const peer = built[i ^ 1];
    const reacts = JSON.stringify(project(built[i])) !== JSON.stringify(project(peer));
    const checks = evaluateProjection(c, built[i], reacts);
    return { id: c.id, country: c.input.country, varied: c.varied, checks, factErrors: factErrors(built[i]) };
  });
  const totals = Object.fromEntries(['realism', 'personal', 'complete'].map((dim) => {
    const values = rows.flatMap((row) => Object.values(row.checks[dim])).filter((value) => value !== null);
    return [dim, { passed: values.filter(Boolean).length, measured: values.length }];
  }));
  return {
    asOf, generatedAt, profiles: rows.length, pairs: pairs.length,
    totals, factualErrors: rows.reduce((sum, row) => sum + row.factErrors.length, 0), rows,
  };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const result = runEvaluation();
  if (process.argv.includes('--json')) console.log(JSON.stringify(result, null, 2));
  else {
    const share = ({ passed, measured }) => `${passed}/${measured}`;
    console.log(`Дата сравнения ${result.asOf}; каталог ${result.generatedAt}; ${result.profiles} профилей, ${result.pairs} пар`);
    console.log(`Реалистичность ${share(result.totals.realism)}; личность ${share(result.totals.personal)}; полнота до срока и после подачи ${share(result.totals.complete)}`);
    console.log(`Неподтверждённых структурных фактов: ${result.factualErrors}; живую модель не вызывали.`);
    for (const row of result.rows) if (row.factErrors.length) console.log(`${row.id}: ${row.factErrors.join('; ')}`);
  }
  if (result.factualErrors) process.exitCode = 1;
}
