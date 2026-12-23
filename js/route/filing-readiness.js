// Контрольные точки — подсказки Nerio перед подтверждённым сроком, не сроки вуза.
import { deadlineSchedule, programDeadlineInstant } from '../lib/deadline.js';
import { daysBetween } from '../lib/format.js';
import { isSent } from '../lib/goal-status.js';
import { safeHttpUrl } from '../lib/url.js';
import { applicationsOf } from '../application/application-plan.js';
import { detectRecommendations, recommendationCourse, recommendersOf } from '../application/recommenders-plan.js';

const DAYS = [14, 7, 2];
const STAGES = new Set(['application', 'recommendation']);
const FIELDS = new Set(['files', 'signatures', 'contact']);
const STATUSES = new Set(['unchecked', 'pending', 'partial', 'done', 'na']);
const MAX_CHECKS = 48;
export const READINESS_NOTE_LIMIT = 240;

const object = input => input !== null && typeof input === 'object' && !Array.isArray(input);
const day = input => typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input)
  && Number.isFinite(Date.parse(`${input}T00:00:00Z`)) && new Date(input).toISOString().slice(0, 10) === input;
const shift = (input, offset) => new Date(Date.parse(`${input}T00:00:00Z`) + offset * 86400000).toISOString().slice(0, 10);
const key = input => typeof input === 'string' && input.length <= 200 && /^[a-z0-9][a-z0-9_-]*$/i.test(input);
const sameCutoff = (a, b) => a.goalId === b.goalId && a.stage === b.stage && a.sourceDay === b.sourceDay;

function proofOfRecommendation(conditions, state, goalId) {
  const course = recommendationCourse(conditions, state, goalId);
  if (course?.mode) return { need: course.mode, count: null };
  const confirmed = (conditions ?? []).filter(item => typeof item.recommendationEvidence === 'string')
    .map(item => ({ ...item, evidence: item.recommendationEvidence }));
  const found = detectRecommendations({ textConditions: confirmed });
  return found ? { need: found.need, count: found.count } : { need: 'unknown', count: null };
}

export function readinessSchedule({ goals = [], today, routeState, conditions = {}, pages = {} }) {
  if (!day(today)) return [];
  const schedule = [];
  for (const goal of goals) {
    const { id: goalId, program, name } = goal;
    const filing = program?.deadline;
    // Индекс содержит только подписанные программы. Черновые данные (из
    // расчёта вне сайта) не должны давать контрольную по ожидаемой дате.
    if (!filing || filing.confidence !== 'confirmed' || !day(filing.closes) || goal.profileBlocked || goal.prepOnly || goal.status === 'answered') continue;
    const page = pages[goalId];
    const sources = page?.deadlineSources;
    const supporting = filing.supporting;
    const supportingUrl = safeHttpUrl(sources?.supporting?.url);
    const hasSupporting = programDeadlineInstant(supporting) !== null && Boolean(supportingUrl);
    const recommendation = proofOfRecommendation(conditions[goalId], routeState, goalId);
    const add = (stage, deadline, source, recommendation) => {
      const { day: closes, clock, expired } = deadlineSchedule(deadline);
      if (!day(closes) || closes < today || expired) return;
      const sourceDay = deadline.closes;
      for (const daysBefore of DAYS) {
        const on = shift(closes, -daysBefore);
        if (on >= today) schedule.push({ goalId, name, stage, closes, clock, sourceDay, opens: filing.opens ?? null,
          daysBefore, on, source, recommendation });
      }
    };
    if (!goal.sent && !isSent(goal.status)) add('application', filing,
      safeHttpUrl(sources?.primary?.url ?? page?.source?.url), hasSupporting ? { need: 'separate', count: null } : recommendation);
    if (hasSupporting) add('recommendation', supporting, supportingUrl, recommendation);
  }
  return schedule.sort((a, b) => a.on.localeCompare(b.on) || a.closes.localeCompare(b.closes)
    || a.goalId.localeCompare(b.goalId) || a.stage.localeCompare(b.stage));
}

function cleanField(name, value) {
  if (!FIELDS.has(name) || !object(value) || !STATUSES.has(value.status) || name === 'contact' && value.status === 'na') return null;
  if (value.note != null && (name === 'contact' || typeof value.note !== 'string' || value.note.length > READINESS_NOTE_LIMIT)) return null;
  const note = value.status === 'na' ? '' : value.note?.trim();
  return { status: value.status, ...(note ? { note } : {}) };
}

export function normalizeReadinessChecks(input) {
  if (!Array.isArray(input)) return [];
  const result = new Map();
  for (const entry of input.slice(-MAX_CHECKS)) {
    if (!object(entry) || !key(entry.goalId) || !STAGES.has(entry.stage) || !day(entry.sourceDay)
      || !day(entry.checkedOn) || !object(entry.fields)) continue;
    const fields = Object.fromEntries(Object.entries(entry.fields).flatMap(([name, value]) => {
      const parsed = cleanField(name, value);
      return parsed ? [[name, parsed]] : [];
    }));
    if (Object.keys(fields).length) result.set(`${entry.goalId}:${entry.stage}:${entry.sourceDay}`,
      { goalId: entry.goalId, stage: entry.stage, sourceDay: entry.sourceDay, checkedOn: entry.checkedOn, fields });
  }
  return [...result.values()];
}

export function saveReadinessCheck(state, audit, input, today) {
  if (!state?.goals?.includes(audit?.goalId) || audit.stage !== 'application' || today !== audit.on
    || !DAYS.includes(audit.daysBefore) || !day(audit.closes) || !day(today)
    || daysBetween(today, audit.closes) !== audit.daysBefore || !object(input?.fields)) return null;
  const allowed = audit.recommendation.need === 'referee-contact' ? FIELDS : new Set(['files', 'signatures']);
  if (!Object.entries(input.fields).every(([name, value]) => allowed.has(name) && cleanField(name, value))) return null;
  const checks = normalizeReadinessChecks(state.readinessChecks).filter(item => !sameCutoff(item, audit));
  return { ...state, readinessChecks: normalizeReadinessChecks([...checks, { ...audit, checkedOn: today, fields: input.fields }]) };
}

export function readinessProgress(audit, state, today) {
  const check = normalizeReadinessChecks(state?.readinessChecks).find(item => sameCutoff(item, audit) && item.checkedOn <= today) ?? null;
  const current = date => Boolean(date && date <= today && (!audit.opens || date >= audit.opens));
  const materials = audit.stage !== 'application' ? [] : applicationsOf(state).materials.filter(item => item.goalId === audit.goalId).map(item => {
    const submitted = item.versions.find(version => version.id === item.submittedVersionId);
    const last = item.versions.at(-1);
    return { title: last.title, status: !submitted ? 'draft' : current(item.submittedOn) ? 'marked-sent' : 'other-cycle',
      ...(submitted ? { sentNumber: submitted.number, sentOn: item.submittedOn } : {}), lastNumber: last.number };
  });
  const recommenders = ['unknown', 'notRequired', 'referee-contact', 'separate'].includes(audit.recommendation.need) ? []
    : recommendersOf(state).people.flatMap(person => {
      const goal = person.goals.find(entry => entry.goalId === audit.goalId);
      return goal ? [{ name: person.name, status: goal.status }] : [];
    });
  return { check, materials, recommenders };
}
