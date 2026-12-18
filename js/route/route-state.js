import { localDay } from '../lib/dates.js';
// Единое состояние маршрута и выбранных программ. Старые ключи читаются
// только при миграции; неизвестные отметки остаются в экспорте для переноса.
import { SCORE_LIMITS } from '../lib/limits.js';
import { normalizeSchoolWeek } from './school-week.js';
import { normalizeReadinessChecks } from './filing-readiness.js';
import { emptyProfile } from '../profile/profile.js';
import { weekKey } from '../exams/study-plan.js';
import { isGoalStatus, isSent, statusOf } from '../lib/goal-status.js';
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
// Без тела маршрута доверяем только тем же узким каноническим ключам.
const PORTABLE_DOCS = new Set(['doc:passport', 'doc:passport:applicant-copy', 'doc:transcript', 'doc:diploma']);
const PLAN_KEY = 'eligibility-plan';
const DONE_KEY = 'eligibility-plan-done';
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const safeKey = key => typeof key === 'string' && key.length > 0 && key.length <= 200
  && !['__proto__', 'constructor', 'prototype'].includes(key);
const list = value => Array.isArray(value) ? [...new Set(value.filter(safeKey))] : [];
const day = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(`${value}T00:00:00Z`))
  && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const read = (storage, key) => { try { return JSON.parse(storage?.getItem(key) ?? 'null'); } catch { return null; } };
export const WEEK_HOURS = Object.freeze([3, 6, 10, 15]);
// Не меняем 2/4 часа в уже сохранённом плане.
const STUDY_HOURS = [2, 4, ...WEEK_HOURS];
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
function normalizeGoalChange(value) {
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

function normalize(value) {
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

const copy = state => normalize(state) ?? empty();

export function loadRouteState(storage) {
  const raw = read(storage, ROUTE_STATE_KEY);
  const next = normalize(raw) ?? empty();
  if (raw?.version !== 2) {
    next.goals = list([...next.goals, ...list(read(storage, PLAN_KEY))]);
    for (const id of list(read(storage, DONE_KEY))) next.done[id] = null;
    if (Object.keys(next.done).length) next.migrationNotice = true;
  }
  return next;
}

export function saveRouteState(state, storage) {
  if (!storage?.setItem) return false;
  try {
    const next = normalize(state);
    if (!next) return false;
    storage.setItem(ROUTE_STATE_KEY, JSON.stringify(next));
    // Совместимость со старой вкладкой каталога; источник истины — v2.
    try { storage.setItem(PLAN_KEY, JSON.stringify(next.goals)); } catch { /* маршрут уже сохранён */ }
    return true;
  } catch { return false; }
}

export function setGoals(state, ids, { today, tasks = [], steps = [] } = {}) {
  const next = copy(state);
  const goals = list(ids);
  // Старый длинный план не обрезаем. Новые цели сверх лимита не добавляем.
  if (goals.length > MAX_GOALS && goals.some(id => !next.goals.includes(id))) return next;
  if (day(today) && next.goals.length && (goals.length !== next.goals.length || goals.some(id => !next.goals.includes(id)))) {
    // Старые общие галочки появились до привязки к целям. Без привязки
    // отметка репетиции IELTS или старого перевода стала бы зачётом в новом вузе.
    const related = new Map(steps.flatMap(step => [step.id, ...(step.legacyIds ?? [])].map(id => [id, step])));
    for (const id of Object.keys(next.done)) {
      const step = related.get(id);
      if ((step ? !portableStep(step) : /^(?:test|doc):/.test(id) && !PORTABLE_DOCS.has(id))
          && !next.doneScope?.[id]?.length) {
        (next.doneScope ??= {})[id] = step?.taskProgramIds?.length ? step.taskProgramIds
          : step?.programIds?.length ? step.programIds : next.goals;
      }
    }
  }
  if (day(today) && (next.goalChange || next.goals.some(id => !goals.includes(id)))) {
    const added = goals.filter(id => !next.goals.includes(id));
    const removed = next.goals.filter(id => !goals.includes(id) && !next.goalChange?.added.includes(id));
    const currentWeek = weekKey(today);
    const previous = [...(next.goalChange?.tasks ?? []), ...[
      ...(next.weekPlan[currentWeek] ?? []), ...next.carryTasks, ...tasks,
    ].filter(task => !task.done && task.programIds?.length
      && task.programIds.some(id => removed.includes(id)) && task.programIds.every(id => !goals.includes(id)))];
    const change = normalizeGoalChange({
      removed: [...(next.goalChange?.removed ?? []), ...removed].filter(id => !goals.includes(id)),
      added: [...(next.goalChange?.added ?? []), ...added].filter(id => goals.includes(id) && !next.goalChange?.removed.includes(id)),
      tasks: [...new Map(previous.map(task => [task.routeId ?? task.taskId, task])).values()],
    });
    if (change) next.goalChange = change;
    else delete next.goalChange;
    const retired = next.goals.filter(id => !goals.includes(id));
    const keep = task => task.done || !task.programIds?.some(id => retired.includes(id))
      || task.programIds.some(id => goals.includes(id));
    if (retired.length) {
      next.carryTasks = next.carryTasks.filter(keep);
      for (const week of Object.keys(next.weekPlan)) next.weekPlan[week] = next.weekPlan[week].filter(keep);
    }
  }
  return { ...next, goals };
}

export function replaceGoal(state, from, to, options) {
  const next = copy(state);
  if (!next.goals.includes(from) || !safeKey(to) || next.goals.includes(to) || isSent(statusOf(next, from).status)
      || isSent(statusOf(next, to).status)) return next;
  const changed = setGoals(next, next.goals.map(id => id === from ? to : id), options);
  return changed.goals.includes(to) && changed.dismissed?.includes(to) ? toggleDismissed(changed, to) : changed;
}

export function acknowledgeGoalChange(state) {
  const next = copy(state);
  delete next.goalChange;
  return next;
}

// Совпавшее дело не исчезло: общий документ остался или тот же экзамен
// ещё нужен. Сами черновики и сданные результаты не копируем в новый вуз.
export function goalChangeSummary(state, route, weekly) {
  const change = state?.goalChange;
  if (!change) return null;
  const routeIds = new Set((route?.steps ?? []).flatMap(step => [step.id, ...(step.legacyIds ?? [])]));
  const tasks = weekly?.personalPlan?.weeks.flatMap(week => week.tasks) ?? weekly?.week?.tasks ?? [];
  const current = new Set(tasks.filter(task => !task.done).flatMap(task => [task.taskId, task.code].filter(Boolean)));
  const commonDocuments = [...new Set((route?.steps ?? []).filter(step => step.done && portableStep(step)).map(step => step.title).filter(Boolean))];
  const essayDrafts = state.applications?.materials.filter(material => change.removed.includes(material.goalId)
    && material.versions.some(version => ['essay', 'short-answer'].includes(version.kind))).length ?? 0;
  return { ...change, commonDocuments, essayDrafts, tasks: change.tasks.filter(task => !current.has(task.taskId)
    && (!task.routeId || !routeIds.has(task.routeId)) && (!task.code || !current.has(task.code))) };
}

// Статус заявки по цели. «Рассматриваю» — состояние по умолчанию, его не храним.
// Дата ставится, когда статус меняется, и не сдвигается, если выбрали тот же.
export function setGoalStatus(state, id, status, today = localDay()) {
  const next = copy(state);
  if (!safeKey(id) || !day(today)) return next;
  if (status === 'thinking') delete next.statuses[id];
  else if (isGoalStatus(status)) {
    const same = next.statuses[id]?.status === status;
    next.statuses[id] = { status, since: same ? next.statuses[id].since : today };
  }
  return next;
}

// Отложить программу («Не моё») или вернуть её в список каталога.
export function toggleDismissed(state, id) {
  const next = copy(state);
  if (!safeKey(id)) return next;
  const current = next.dismissed ?? [];
  const dismissed = current.includes(id) ? current.filter(item => item !== id) : [...current, id].slice(-MAX_DISMISSED);
  if (dismissed.length) next.dismissed = dismissed;
  else delete next.dismissed;
  return next;
}

// «Понятно, скрыть» в «Проверке пути». Повторное скрытие ничего не меняет.
export function hideBalance(state, id) {
  const next = copy(state);
  if (!safeKey(id)) return next;
  const current = next.balanceHidden ?? [];
  if (!current.includes(id)) next.balanceHidden = [...current, id].slice(-MAX_BALANCE_HIDDEN);
  return next;
}

export function setGoal(state, id) {
  return setGoals(state, id ? [id] : []);
}

// Базовый документ можно снова достать и использовать. Перевод, заверение,
// эссе и тренировку не трактуем как зачёт по требованиям другого вуза.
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

export function toggleStep(state, stepId, today = localDay(), aliases = [], step = null) {
  const next = copy(state);
  if (!safeKey(stepId) || !day(today)) return next;
  const ids = [stepId, ...aliases.filter(safeKey)];
  const checked = step ? isStepDone(next, step) : ids.some(id => Object.hasOwn(next.done, id));
  const scoped = step && !portableStep(step) ? step.taskProgramIds?.length ? step.taskProgramIds : step.programIds : [];
  const older = [...new Set(ids.flatMap(id => next.doneScope?.[id] ?? []))];
  const olderDate = ids.filter(id => next.doneScope?.[id]?.length).map(id => next.done[id]).filter(day).sort()[0];
  for (const id of ids) {
    delete next.done[id];
    if (next.doneScope) delete next.doneScope[id];
  }
  const goals = checked ? older.filter(id => !scoped?.includes(id)) : [...new Set([...older, ...(scoped ?? [])])];
  if (!checked || goals.length) next.done[stepId] = older.length && olderDate ? olderDate : today;
  if (goals.length) (next.doneScope ??= {})[stepId] = goals;
  return next;
}

export function clearProgress(state) {
  const next = copy(state);
  next.done = {};
  delete next.doneScope;
  for(const entry of next.portfolio?.experiences??[])for(const step of entry.workPlan?.steps??[]){step.done=false;delete step.completedOn;}
  for (const tasks of Object.values(next.weekPlan)) for (const task of tasks) task.done = false;
  return next;
}

export function exportState(state) { return JSON.stringify(copy(state)); }
// Файл «Скачать маршрут»: маршрут и анкета. importState анкету не читает,
// поэтому старые файлы по-прежнему загружаются.
export function exportFile(state, profile) { return JSON.stringify({ ...copy(state), profile }); }
// Анкета из такого файла. Берём только известные поля с подходящим типом.
export function profileFromFile(text) {
  try {
    const saved = JSON.parse(text)?.profile;
    if (!object(saved)) return null;
    const next = emptyProfile();
    for (const key of Object.keys(next)) {
      const value = saved[key];
      if (value == null || Array.isArray(value) !== Array.isArray(next[key])) continue;
      next[key] = Array.isArray(value) ? value.filter(Boolean) : value;
    }
    return next;
  } catch { return null; }
}
export function importState(text) {
  if (typeof text !== 'string' || text.length > 500_000) return null;
  try { return normalize(JSON.parse(text)); } catch { return null; }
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

export function setExamPlan(state, code, { date, format, bufferDays }) {
  const next = copy(state);
  if (!safeKey(code)) return next;
  if (date === '') delete next.examDates[code];
  else if (day(date)) next.examDates[code] = date;
  if (['computer','paper','default'].includes(format)) next.examFormats[code] = format;
  if (Number.isInteger(bufferDays) && bufferDays >= 0 && bufferDays <= 180) next.retakeBuffers[code] = bufferDays;
  return next;
}

// Лимит расходов указывает ученик. Пустое поле — неизвестно, а не ноль.
const validPlanBudget = (value) => Number.isFinite(value) && value >= 0 && value <= 1_000_000;
export function setPlanBudget(state, budgetUsd) {
  const next = copy(state);
  if (budgetUsd == null) delete next.planBudgetUsd;
  else if (validPlanBudget(budgetUsd)) next.planBudgetUsd = budgetUsd;
  return next;
}

export function setSchoolWeek(state, value) {
  const next = copy(state);
  if (value == null) delete next.schoolWeek;
  else {
    const schoolWeek = normalizeSchoolWeek(value);
    if (schoolWeek) next.schoolWeek = schoolWeek;
  }
  return next;
}

export function setStudyHours(state, hours) {
  const next = copy(state);
  if (STUDY_HOURS.includes(hours)) next.hoursPerWeek = hours;
  return next;
}

export function recordMock(state, code, score, today) {
  const tests={ielts:'IELTS',toefl:'TOEFL_IBT_2026',duolingo:'DUOLINGO',sat:'SAT'};
  if (tests[code]!==score.test) return null;
  const limit = SCORE_LIMITS[score.test];
  if (!safeKey(code) || !limit || !day(score.date) || score.date > today || !Number.isFinite(score.overall)
    || score.overall < limit.min || score.overall > limit.max || Math.abs(score.overall / limit.step - Math.round(score.overall / limit.step)) > 1e-8) return null;
  const partLimit = score.test === 'SAT' ? { min:200, max:800, step:10 } : limit;
  const parts = score.parts ?? {};
  if (Object.values(parts).some(value => !Number.isFinite(value) || value < partLimit.min || value > partLimit.max || Math.abs(value / partLimit.step - Math.round(value / partLimit.step)) > 1e-8)) return null;
  const next = copy(state);
  // One self-report per day and scale; editing it does not inflate the history.
  next.scores[code] = [...(next.scores[code] ?? []).filter(item => item.date !== score.date || item.test !== score.test), { ...score, mock:true }].sort((a,b) => a.date.localeCompare(b.date));
  return next;
}

export function toggleStudyTask(state, week, taskId, today = null) {
  const next = copy(state);
  if (!/^\d{4}-W\d{2}$/.test(week) || !safeKey(taskId)) return next;
  const tasks = next.weekPlan[week] ?? [];
  const existing = tasks.find(item => item.taskId === taskId);
  if (existing) { existing.done = !existing.done; if (existing.done&&day(today)) existing.completedAt=today; else delete existing.completedAt; }
  else tasks.push({ taskId, done:true });
  next.weekPlan[week] = tasks;
  return next;
}
