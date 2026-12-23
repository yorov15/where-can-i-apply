// Единое состояние маршрута и выбранных программ. Старые ключи читаются
// только при миграции; неизвестные отметки остаются в экспорте для переноса.
import { SCORE_LIMITS } from '../lib/limits.js';
import { normalizeSchoolWeek } from './school-week.js';
import { normalizeReadinessChecks } from './filing-readiness.js';
import { weekKey } from '../exams/study-plan.js';
import { isGoalStatus } from '../lib/goal-status.js';
import { normalizePortfolio } from '../portfolio/portfolio-state.js';
import { normalizeApplications } from '../application/application-plan.js';
import { normalizeInterview } from '../application/interview-plan.js';
import { normalizeRecommenders } from '../application/recommenders-plan.js';
import { normalizeSpotlight } from '../portfolio/spotlight.js';
import { normalizeApplicationNotes } from '../application/application-notes.js';
export const ROUTE_STATE_KEY = 'eligibility-route';
export const ROUTE_VERSION = 2;
export const MAX_GOALS = 8;
export const MAX_DISMISSED = 1000;
// Скрытые предупреждения «Проверки пути». Ключ включает подпись набора целей,
// поэтому старые ключи копятся; храним последние.
export const MAX_BALANCE_HIDDEN = 50;
export const PLAN_KEY = 'eligibility-plan';
const DONE_KEY = 'eligibility-plan-done';
// Исходный текст маршрута, который эта версия не смогла прочитать целиком.
export const BROKEN_ROUTE_KEY = 'eligibility-route-broken';
export const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export const safeKey = key => typeof key === 'string' && key.length > 0 && key.length <= 200
  && !['__proto__', 'constructor', 'prototype'].includes(key);
export const list = value => Array.isArray(value) ? [...new Set(value.filter(safeKey))] : [];
export const day = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(`${value}T00:00:00Z`))
  && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const read = (storage, key) => { try { return JSON.parse(storage?.getItem(key) ?? 'null'); } catch { return null; } };
export const WEEK_HOURS = Object.freeze([3, 6, 10, 15]);
// Не меняем 2/4 часа в уже сохранённом плане.
export const STUDY_HOURS = [2, 4, ...WEEK_HOURS];
const empty = () => ({ version: 2, goals: [], hoursPerWeek: 4, scores: {}, examDates: {}, examFormats: {}, retakeBuffers: {}, done: {}, weekPlan: {}, carryTasks: [], studyStarted: null, lastReview: null, statuses: {} });
const weeklyTask = task => ({ taskId:task.taskId, ...(day(task.day)?{day:task.day}:{}), done:task.done===true,
  ...(task.done===true&&task.archived===true?{archived:true}:{}),
  ...(day(task.completedAt)?{completedAt:task.completedAt}:{}),
  ...(day(task.missedDay)?{missedDay:task.missedDay}:{}),
  ...(!task.privateAction&&day(task.actionDue)?{actionDue:task.actionDue}:{}),
  ...(Array.isArray(task.programIds)&&task.programIds.length?{programIds:list(task.programIds).slice(0,MAX_GOALS)}:{}),
  ...(typeof task.title==='string'?{title:task.title.slice(0,200)}:{}),
  ...(Number.isInteger(task.minutes)&&task.minutes>=0&&task.minutes<=600?{minutes:task.minutes}:{}),
  ...(Number.isInteger(task.workMinutes)&&task.workMinutes>=15&&task.workMinutes<=120?{workMinutes:task.workMinutes}:{}),
  ...Object.fromEntries(['kind','code','routeId','url','experienceId','workStepId','expected','checkpointKind','afterAction','afterScope'].filter(key=>typeof task[key]==='string'&&task[key].length<=2000).map(key=>[key,task[key]])) });

// Храним только список затронутых целей и короткие названия дел, не тексты
// материалов. Старый чек-лист и архив заявок остаются на своих местах.
export function normalizeGoalChange(value) {
  if (!object(value)) return null;
  const removed = list(value.removed).slice(0, MAX_GOALS);
  const added = list(value.added).slice(0, MAX_GOALS);
  if (!removed.length) return null;
  const tasks = Array.isArray(value.tasks) ? value.tasks.filter(task => object(task) && safeKey(task.taskId)
    && typeof task.title === 'string' && task.title.trim()).slice(0, 16).map(task => ({
    taskId: task.taskId, title: task.title.slice(0, 200), ...(safeKey(task.routeId) ? { routeId: task.routeId } : {}),
    ...(safeKey(task.code) ? { code: task.code } : {}),
  })) : [];
  return { removed, added, tasks };
}

export function normalize(value) {
  if (!object(value)) return null;
  if (value.version === 1) {
    if ((value.goal != null && typeof value.goal !== 'string') || !Array.isArray(value.done)) return null;
    return { ...empty(), goals: value.goal ? [value.goal] : [],
      done: Object.fromEntries(list(value.done).map(id => [id, null])), migrationNotice: true };
  }
  if (value.version !== 2 || !Array.isArray(value.goals) || !object(value.done)) return null;
  const next = empty();
  const goalChange = normalizeGoalChange(value.goalChange);
  if (goalChange) next.goalChange = goalChange;
  const readinessChecks = normalizeReadinessChecks(value.readinessChecks);
  if (readinessChecks.length) next.readinessChecks = readinessChecks;
  const schoolWeek = normalizeSchoolWeek(value.schoolWeek);
  if (schoolWeek) next.schoolWeek = schoolWeek;
  if (validPlanBudget(value.planBudgetUsd)) next.planBudgetUsd = value.planBudgetUsd;
  if (Object.hasOwn(value,'applicationNotes')) {
    const notes=normalizeApplicationNotes(value.applicationNotes);
    if(!notes)return null;
    if(notes.stories.length||notes.school)next.applicationNotes=notes;
  }
  if(Object.hasOwn(value,'applications')){next.applications=normalizeApplications(value.applications);if(!next.applications)return null;}
  if (Object.hasOwn(value, 'portfolio')) {
    next.portfolio = normalizePortfolio(value.portfolio);
    if (!next.portfolio) return null;
  }
  // Рекомендатели. Пустой раздел не храним, испорченные записи отбрасываем по одной.
  const recommenders = normalizeRecommenders(value.recommenders);
  if (recommenders) next.recommenders = recommenders;
  // Подборка под цель. Пустую не храним: старые файлы остаются прежними.
  if (Object.hasOwn(value, 'spotlight')) {
    const spotlight = normalizeSpotlight(value.spotlight, next.portfolio ?? { experiences: [] });
    if (!spotlight) return null;
    if (Object.keys(spotlight.goals).length || spotlight.name) next.spotlight = spotlight;
  }
  next.goals = list(value.goals);
  // Репетиция собеседования. Битые ответы отбрасываются по одному, а не
  // роняют весь маршрут; пустую запись не храним.
  const interview = normalizeInterview(value.interview);
  if (interview) next.interview = interview;
  // «Не моё» в каталоге. Пустой список не храним: старые файлы и экспорт без
  // отложенных остаются байт в байт прежними.
  const dismissed = list(value.dismissed).slice(0, MAX_DISMISSED);
  if (dismissed.length) next.dismissed = dismissed;
  // «Проверка пути»: скрытые предупреждения. Пустой список не храним.
  const balanceHidden = list(value.balanceHidden).slice(-MAX_BALANCE_HIDDEN);
  if (balanceHidden.length) next.balanceHidden = balanceHidden;
  if (STUDY_HOURS.includes(value.hoursPerWeek)) next.hoursPerWeek = value.hoursPerWeek;
  next.done = Object.fromEntries(Object.entries(value.done).filter(([id, date]) => safeKey(id) && (date === null || day(date))));
  if (object(value.doneScope)) {
    const entries = Object.entries(value.doneScope).filter(([id]) => Object.hasOwn(next.done, id))
      .map(([id, goals]) => [id, list(goals).slice(0, 100)]).filter(([, goals]) => goals.length);
    if (entries.length) next.doneScope = Object.fromEntries(entries);
  }
  next.examDates = Object.fromEntries(Object.entries(object(value.examDates) ? value.examDates : {})
    .filter(([code, date]) => safeKey(code) && day(date)));
  next.examFormats = Object.fromEntries(Object.entries(object(value.examFormats) ? value.examFormats : {}).filter(([code, format]) => safeKey(code) && ['computer','paper','default'].includes(format)));
  next.retakeBuffers = Object.fromEntries(Object.entries(object(value.retakeBuffers) ? value.retakeBuffers : {}).filter(([code, days]) => safeKey(code) && Number.isInteger(days) && days >= 0 && days <= 180));
  for (const [code, scores] of Object.entries(object(value.scores) ? value.scores : {})) {
    if (!safeKey(code) || !Array.isArray(scores)) continue;
    next.scores[code] = scores.filter(score => object(score) && day(score.date)
      && typeof score.overall === 'number' && Number.isFinite(score.overall) && score.overall >= 0)
      .map(score => ({ date: score.date, overall: score.overall, mock: score.mock === true,
        ...(safeKey(score.test) ? { test: score.test } : {}),
        ...(object(score.parts) ? { parts: Object.fromEntries(Object.entries(score.parts)
          .filter(([part, value]) => safeKey(part) && typeof value === 'number' && Number.isFinite(value) && value >= 0)) } : {}) }));
  }
  for (const [week, tasks] of Object.entries(object(value.weekPlan) ? value.weekPlan : {})) {
    if (!/^\d{4}-W\d{2}$/.test(week) || !Array.isArray(tasks)) continue;
    next.weekPlan[week] = tasks.filter(task => object(task) && safeKey(task.taskId))
      .map(weeklyTask);
  }
  next.carryTasks=(Array.isArray(value.carryTasks)?value.carryTasks:[]).filter(task=>object(task)&&safeKey(task.taskId)).map(weeklyTask);
  if (object(value.recoveryDeadlines)) {
    const records = Object.entries(value.recoveryDeadlines).filter(([id, dates]) => safeKey(id) && Array.isArray(dates))
      .map(([id, dates]) => [id, dates.filter(date => object(date) && day(date.closes)).slice(-2)
        .map(({ closes, clock }) => ({ closes, ...(typeof clock === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/u.test(clock) ? { clock } : {}) }))])
      .filter(([, dates]) => dates.length);
    if (records.length) next.recoveryDeadlines = Object.fromEntries(records);
  }
  next.statuses = Object.fromEntries(Object.entries(object(value.statuses) ? value.statuses : {})
    .filter(([id, entry]) => safeKey(id) && object(entry) && isGoalStatus(entry.status) && entry.status !== 'thinking' && (entry.since === null || day(entry.since)))
    .map(([id, entry]) => [id, { status: entry.status, since: entry.since }]));
  next.lastReview = day(value.lastReview) ? value.lastReview : null;
  next.studyStarted = day(value.studyStarted) ? value.studyStarted : null;
  if (value.migrationNotice === true) next.migrationNotice = true;
  return next;
}

export const copy = state => normalize(state) ?? empty();

// Разделы, из-за которых normalize отклоняет маршрут целиком. Для файла и
// аккаунта это верно, а в своём браузере один нечитаемый раздел не должен
// уносить цели, отметки и остальные записи.
const SECTIONS = ['applicationNotes', 'applications', 'portfolio', 'spotlight'];
function salvage(value) {
  const next = normalize(value);
  if (next || !object(value)) return next;
  const rest = { ...value, version: 2, goals: list(value.goals), done: object(value.done) ? value.done : {} };
  for (const key of SECTIONS) if (!normalize({ version: 2, goals: [], done: {}, ...(Object.hasOwn(rest, key) ? { [key]: rest[key] } : {}) })) delete rest[key];
  return normalize(rest);
}

export function parseRoute(text) {
  try { return normalize(JSON.parse(text)); } catch { return null; }
}

// До первой записи: исходный текст откладываем, на его место кладём копию из
// аккаунта (base) или то, что удалось прочитать. true — часть не прочиталась.
export function rescueRoute(storage, base = null) {
  try {
    const text = storage.getItem(ROUTE_STATE_KEY);
    if (text === null || parseRoute(text)) return false;
    storage.setItem(BROKEN_ROUTE_KEY, text);
    const next = normalize(base) ?? salvage(read(storage, ROUTE_STATE_KEY));
    if (next) storage.setItem(ROUTE_STATE_KEY, JSON.stringify(next));
    return true;
  } catch { return false; }
}

export function loadRouteState(storage) {
  const raw = read(storage, ROUTE_STATE_KEY);
  const next = salvage(raw) ?? empty();
  if (raw?.version !== 2) {
    next.goals = list([...next.goals, ...list(read(storage, PLAN_KEY))]);
    for (const id of list(read(storage, DONE_KEY))) next.done[id] = null;
    if (Object.keys(next.done).length) next.migrationNotice = true;
  }
  return next;
}

export const validPlanBudget = (value) => Number.isFinite(value) && value >= 0 && value <= 1_000_000;

// Без тела маршрута доверяем только тем же узким каноническим ключам.
export const PORTABLE_DOCS = new Set(['doc:passport', 'doc:passport:applicant-copy', 'doc:transcript', 'doc:diploma']);
export const portableStep = step => step.kind === 'document'
  && PORTABLE_DOCS.has(`doc:${step.documentCode}${step.documentVariant ? ':' + step.documentVariant : ''}`);

const markIds = (state, step) => [step.id, ...(step.legacyIds ?? [])].filter(id => isDone(state, id));
const taskGoals = step => step.taskProgramIds?.length ? step.taskProgramIds : step.programIds ?? [];
const sharedMark = (state, step, marks) => portableStep(step) || marks.some(id => !state.doneScope?.[id]?.length);

export function doneStepGoals(state, step) {
  const marks = markIds(state, step);
  if (!marks.length) return [];
  const goals = taskGoals(step);
  if (sharedMark(state, step, marks)) return goals;
  const covered = new Set(marks.flatMap(id => state.doneScope[id]));
  return goals.filter(id => covered.has(id));
}

export function isStepDone(state, step) {
  const marks = markIds(state, step);
  if (!marks.length) return false;
  if (sharedMark(state, step, marks)) return true;
  const goals = taskGoals(step);
  return goals.length > 0 && goals.length === doneStepGoals(state, step).length;
}

export function exportState(state) { return JSON.stringify(copy(state)); }

export function importState(text) {
  return typeof text === 'string' && text.length <= 500_000 ? parseRoute(text) : null;
}
export function isDone(state, stepId) {
  return Array.isArray(state?.done) ? state.done.includes(stepId) : object(state?.done) && Object.hasOwn(state.done, stepId);
}

export function reconcileProgress(state, steps) {
  const next = copy(state);
  // Сначала читаем все старые id, затем удаляем: один старый документ
  // мог соответствовать нескольким общим шагам, порядок не должен решать.
  const known = new Set();
  const canonical = new Set(steps.map(step => step.id));
  const originalScope = { ...next.doneScope };
  const originalDone = { ...next.done };
  for (const step of steps) {
    const aliases = (step.legacyIds ?? []).filter(safeKey);
    const completed = [step.id, ...aliases].filter(id => Object.hasOwn(originalDone, id));
    if (completed.length) {
      const dated = completed.map(id => originalDone[id]).filter(day).sort();
      next.done[step.id] = dated[0] ?? null;
      const scopes = completed.flatMap(id => originalScope[id] ?? []);
      if (scopes.length && completed.every(id => originalScope[id]?.length)) (next.doneScope ??= {})[step.id] = list(scopes);
      else if (next.doneScope) delete next.doneScope[step.id];
      aliases.forEach(id => { if (!canonical.has(id)) known.add(id); });
    }
  }
  known.forEach(id => { delete next.done[id]; if (next.doneScope) delete next.doneScope[id]; });
  return next;
}
