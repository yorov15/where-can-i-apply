// Общий маршрут: разделяем один экзамен только там, где есть общий
// принимаемый вариант. TOEFL по разным шкалам не сравниваем как числа.
import { buildRoute, weekOf } from './route-core.js';
import { doneStepGoals, isStepDone } from './route-state-core.js';
import { taskHash } from '../lib/task-key.js';
import { testName } from '../catalog/wording.js';
import { isSent, isTask, statusOf } from '../lib/goal-status.js';

const TRACK = { IELTS: 'ielts', TOEFL_IBT: 'toefl', TOEFL_IBT_2026: 'toefl', SAT: 'sat', ACT: 'act', DUOLINGO: 'duolingo', HSK: 'hsk', TOPIK: 'topik' };
const TEST = { ielts: 'IELTS', toefl: 'TOEFL_IBT_2026', sat: 'SAT', act: 'ACT', duolingo: 'DUOLINGO', hsk: 'HSK', topik: 'TOPIK' };
const GROUP = { ielts: 'english', toefl: 'english', duolingo: 'english', sat: 'standard', act: 'standard', nuet: 'standard', 'uca-test': 'standard', eju: 'standard', hsk: 'chinese', topik: 'korean' };
const uniq = values => [...new Set(values)];
const phaseOrder = ['tests', 'inquiry', 'docs', 'money', 'apply', 'after'];

export function buildCombinedRoute({ contexts = [], profile, today, timing, tracks = {}, documents = {}, state }) {
  const routes = contexts.map(context => ({ context, route: buildRoute({ ...context, profile, today, timing, tracks, documents, state }) }));
  const shared = new Map();
  const hashes = new Map();
  const hash = text => {
    if (!hashes.has(text)) hashes.set(text, taskHash(text));
    return hashes.get(text);
  };
  const exams = [];
  for (const { context, route } of routes) {
    const { program, conditions } = context;
    for (const original of route.steps) {
      const group = original.testGroup ?? GROUP[original.track] ?? original.track;
      const sourceConditions = (conditions ?? []).filter(condition => original.kind === 'test'
        ? condition.test?.group === group || (condition.test?.group === 'language' && group === 'english')
        : (original.mergedTexts ?? [original.conditionText ?? original.sourceTitle ?? original.title]).includes(condition.ru));
      const legacyIds = [original.id, ...(original.legacyIds ?? []), ...sourceConditions.flatMap(condition => {
        const key = hash(condition.ru);
        return [
          `${program.id}:${condition.kind === 'documents' ? 'document' : original.kind}:${key}`,
          `${program.id}#${key}`,
          `${original.kind}:${program.id}:${key}`,
          ...(condition.kind === 'documents' && !condition.test ? [`doc:text-${key}`] : []),
        ];
      })];
      const member = { programId: program.id, name: program.name?.ru ?? program.id, detail: original.detail,
        requirement: original.conditionText ?? original.detail,
        advisory: program.eligibility?.[group === 'standard' ? 'exam' : 'language']?.advisory === true,
        ...(original.examChoice ? { examChoice: original.examChoice } : {}),
        perPart: context.prepared?.perPart ?? {},
        options: original.options ?? program.eligibility?.[group === 'standard' ? 'exam' : 'language']?.anyOf ?? [] };
      if (original.kind === 'test') {
        // Не добавляем IELTS, если исходное правило разрешает только TOEFL.
        const options = member.options.filter(option => (GROUP[TRACK[option.test]] ?? group) === group);
        const candidates = original.referenceOnly ? [] : options.length ? uniq(options.map(option => option.test))
          : original.track ? [TEST[original.track] ?? original.track] : [];
        const compatible = candidates.length && exams.find(entry => entry.group === group
          && entry.candidates.some(code => candidates.includes(code)));
        if (compatible) {
          compatible.candidates = compatible.candidates.filter(code => candidates.includes(code));
          compatible.members.push(member);
          compatible.legacyIds.push(...legacyIds);
        } else exams.push({ ...original, group, candidates, members: [member], legacyIds });
        continue;
      }
      const doc = original.documentCode ?? sourceConditions.find(condition => typeof condition.doc === 'string')?.doc;
      const variant = original.documentVariant;
      const id = original.kind === 'document' ? `doc:${doc ?? `text-${hash(original.title)}`}${variant ? `:${variant}` : ''}`
        : original.kind === 'apply' ? `apply:${program.id}` : `${original.kind}:${program.id}:${hash(original.sourceTitle ?? original.title)}`;
      // До 29.11.2026 длинный документ без кода получал общий заголовок,
      // и все такие документы делили одну галочку. Её отметка переносится.
      if (original.kind === 'document' && !doc && original.sourceTitle && original.sourceTitle !== original.title) legacyIds.push(`doc:text-${hash('Проверить требование к документу')}`);
      const same = shared.get(id);
      // Одинаковая бумага может быть нужна одной программе и лишь предложена другой.
      // Галочка остаётся общей, но в счёт попадают только цели с делом.
      const taskProgramIds = original.kind === 'document' ? (isTask(original) ? [program.id] : []) : null;
      if (same) {
        same.members.push(member);
        same.legacyIds.push(...legacyIds);
        same.links = [...(same.links ?? []), ...(original.links ?? [])];
        if (taskProgramIds) same.taskProgramIds.push(...taskProgramIds);
      } else shared.set(id, { ...original, id, members: [member], legacyIds, ...(taskProgramIds ? { taskProgramIds } : {}) });
    }
  }
  for (const entry of exams) {
    const have = [...(profile?.languageTests ?? []), ...(profile?.exams ?? [])];
    const choice = entry.candidates.find(code => have.some(result => result.test === code && Number.isFinite(result.score)
      && entry.members.every(member => member.advisory || member.options
        .filter(option => option.test === code).every(option => option.min == null || result.score >= option.min))))
      ?? entry.candidates.find(code => have.some(result => result.test === code))
      ?? entry.candidates.find(code => code === 'IELTS')
      ?? entry.candidates.find(code => code === 'TOEFL_IBT_2026') ?? entry.candidates[0];
    const track = TRACK[choice] ?? (choice && tracks[choice] ? choice : entry.track);
    const targets = entry.members.flatMap(member => member.options.filter(option => option.test === choice));
    const minimums = entry.members.filter(member => !member.advisory)
      .flatMap(member => member.options.filter(option => option.test === choice).map(option => option.min))
      .filter(value => typeof value === 'number' && Number.isFinite(value));
    const minimum = minimums.length ? Math.max(...minimums) : null;
    const recommendations = entry.members.filter(member => member.advisory)
      .flatMap(member => member.options.filter(option => option.test === choice).map(option => option.min))
      .filter(value => typeof value === 'number' && Number.isFinite(value));
    const recommended = recommendations.length ? Math.max(...recommendations) : null;
    const idCode = choice === 'TOEFL_IBT' ? 'toefl-legacy' : TRACK[choice] ?? choice;
    const id = idCode ? `test:${idCode}` : `test:${entry.group ?? 'unknown'}:${entry.members[0].programId}`;
    const label = choice ? testName(choice) : null;
    const perPart = {};
    for (const member of entry.members.filter(member => !member.advisory)) {
      for (const [part, value] of Object.entries(member.perPart[choice]?.minimums ?? {})) perPart[part] = Math.max(perPart[part] ?? 0, value);
    }
    shared.set(id, { ...entry, id, track,
      title: label && entry.members.length > 1 ? `Подготовить ${label}${minimum != null ? ` от ${minimum}` : recommended != null ? ` (рекомендуют ${recommended})` : ''}` : entry.title,
      target: choice ? { test: choice, min: minimum, parts: targets.some(option => option.parts === true),
        ...(Object.keys(perPart).length ? { perPart } : {}),
        ...(recommended != null ? { recommendedMin: recommended } : {}) } : null });
  }
  const steps = [...shared.values()].map(step => {
    const programIds = uniq(step.members.map(member => member.programId));
    const done = isStepDone(state, { ...step, programIds });
    const partial = done ? [] : doneStepGoals(state, { ...step, programIds });
    return { ...step, programIds,
      ...(step.taskProgramIds ? { taskProgramIds: uniq(step.taskProgramIds) } : {}),
      legacyIds: uniq(step.legacyIds),
      ...(step.docSource?.program && step.members.some(member => member.programId !== step.docSource.program)
        ? { docSourceIsExample: true } : {}),
      links: [...new Map((step.links ?? []).map(link => [link.url, link])).values()],
      done, ...(partial.length ? { doneProgramIds: partial } : {}),
      detail: step.members.length > 1
        ? [step.documentGuidance, ...step.members.map(member => `${member.name.split(' — ')[0]}: ${step.documentGuidance ? member.requirement : member.detail || step.title}`)].filter(Boolean).join('\n')
        : step.detail,
    };
  }).sort((a, b) => phaseOrder.indexOf(a.phase) - phaseOrder.indexOf(b.phase));
  const goals = routes.map(({ route, context }) => ({ ...route.goal, id: route.id, prepared: route.prepared,
    conditionsLoaded: route.conditionsLoaded, note: context.prepared?.note ?? null }));
  const nearest = goals.filter(goal => goal.deadline.state !== 'closed' && goal.deadline.closes)
    .sort((a, b) => a.deadline.closes.localeCompare(b.deadline.closes))[0];
  const goal = goals.length === 1 ? goals[0] : { name: `${goals.length} целей поступления`, deadline: nearest?.deadline ?? { closes: null, state: 'unknown', daysLeft: null } };
  const total = steps.length;
  const done = steps.filter(step => step.done).length;
  return { id: goals.map(goal => goal.id).join(','), goal, goals, steps,
    prepared: goals.every(goal => goal.prepared), conditionsLoaded: goals.every(goal => goal.conditionsLoaded),
    instructionsLoaded: steps.every(step => !step.documentCode || Boolean(step.docSource)),
    gaps: routes.flatMap(({ route }) => route.gaps.map(reason => ({ ...reason, programName: route.goal.name }))),
    gapNotes: uniq(routes.flatMap(({ route }) => route.gapNotes ?? [])),
    applyNotes: routes.flatMap(({ route }) => route.applyNotes.map(note => `${route.goal.name}: ${note}`)),
    notes: uniq(routes.flatMap(({ route }) => route.notes)),
    week: weekOf(steps, goals.filter(goal => !isSent(statusOf(state, goal.id).status)), today), stats: { total, done, percent: total ? Math.round(done / total * 100) : 0 },
  };
}
