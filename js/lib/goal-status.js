// Статус заявки по каждой цели и строка «что осталось». Чистые функции: экраны
// «Мой путь» и «Сегодня» рисуют то, что вернули они, и ничего не досчитывают.
// Идея — из трекеров Naviance, Scoir и ApplyBoard (docs/PLATFORMS.md): список
// «рассматриваю → подаю → подал» и «чего не хватает» по каждой заявке.
import { formatDate, splitTitle, displayTitle, planStepTitle } from './format.js';

export const GOAL_STATUSES = [
  ['thinking', 'Рассматриваю'],
  ['preparing', 'Готовлю документы'],
  ['submitted', 'Подал заявку'],
  ['answered', 'Получил ответ'],
];

const CODES = new Set(GOAL_STATUSES.map(([code]) => code));
export const isGoalStatus = (code) => CODES.has(code);

// Пока человек ничего не выбрал, цель «рассматривается»: это не отметка
// «подал», и срок подачи по ней продолжает считаться.
export function statusOf(state, goalId) {
  const entry = state?.statuses?.[goalId];
  return entry && isGoalStatus(entry.status) ? entry : { status: 'thinking', since: null };
}

// Подана или уже с ответом: отсчёт «до подачи» по такой цели больше не нужен.
export const isSent = (status) => status === 'submitted' || status === 'answered';
export const hasPreparationGoals = (route,state) => (route?.goals??[]).some(goal=>!isSent(statusOf(state,goal.id).status));

const ACTION = /^(?:Уточнить|Запросить|Подготовить|Заказать|Получить|Попросить|Заполнить|Загрузить|Приложить|Оплатить|Проверить|Связаться|Отправить|Перевести|Собрать|Зарегистрироваться|Написать|Подписать|Описать|Скачать|Выбрать)(?:\s|$)/u;
const INFO = /необязательн|не обязательн|не нужн|не требу|по желанию|(?<![а-яё])(?:можно|может|могут)\s+(?:дополнительно\s+|вообще\s+)?(?:не\s|дослать|запросить|потребовать|попросить|понадобиться)/iu;
const REQUIRED_DOCUMENT = /(?<![а-яё])(?<!не\s)(?:обязател(?:ен|ьн(?:ый|ая|ое|ые|а|о|ы))|обязан[аоы]?)(?=[\s.,;:()]|$)/iu;
const NOT_REQUIRED_DOCUMENT = /(?<![а-яё])не\s+(?:требу(?:ется|ются)|нуж(?:ен|на|но|ны))[.!]?$/iu;
const CONDITIONAL = /(?<![а-яё])(?:если|когда|кроме)\s/iu;
const OPTIONAL_DOCUMENT = /(?:^|[—(]\s*)(?:по желанию|(?:желательн[а-яё]*,\s*но\s+)?не\s?обязател[а-яё]*)(?=[\s.,:;()]|$)/iu;
const OPTIONAL_AT_FILING = /можно\s+(?:приложить|загрузить|подать|представить)\s+при подаче(?: заявки)?\s+по желанию/iu;
const ON_REQUEST_DOCUMENT = /^(?:другие|дополнительные|прочие)\s+документы\s*\(?по запросу(?=[\s.,:;()]|$)/iu;
const VOLUNTARY_DOCUMENT = /;\s*это добровольно(?=[\s.,:;()]|$)/iu;
const AFTER_FILING = /(?:^после|(?<![а-яё])(?:заполн[а-яё]+|пода(?:ют|ётся|ется)|загруз[а-яё]+|присыла[а-яё]+|отправля[а-яё]+)\s+[^.,:;!?]*после)\s+(?:подачи заявки|зачисления)(?=[\s.,:;!?()]|$)/iu;
export const hasActionTitle = (title) => ACTION.test(title);

function isReferenceDocument(step) {
  // У размеченного документа уже есть дело: «решить, прикладывать ли»
  // не то же самое, что потребовать необязательную бумагу.
  if (step.documentCode) return false;
  const source = step.sourceTitle ?? step.title ?? '';
  // Срок должен относиться к действию, а не к пояснению в скобках.
  if (AFTER_FILING.test(source.replace(/\([^()]*\)/gu, ' '))) return true;
  // Первая часть описывает основную бумагу. За «;» может быть второй
  // документ по желанию или требование, которое включится после поступления.
  const opening = source.split(/;|[.!?]\s+(?=[А-ЯЁA-Z])/u, 1)[0];
  if (REQUIRED_DOCUMENT.test(opening)) return false;
  const notRequired = NOT_REQUIRED_DOCUMENT.test(opening) && !CONDITIONAL.test(opening);
  return notRequired || OPTIONAL_DOCUMENT.test(opening) || OPTIONAL_AT_FILING.test(opening) || ON_REQUEST_DOCUMENT.test(opening)
    || VOLUNTARY_DOCUMENT.test(source) || INFO.test(displayTitle(step).split(';', 1)[0]);
}

// Справку оставляем в маршруте, но не выдаём за дело ученика до подачи.
export function isTask(step) {
  if (step.taskProgramIds) return step.taskProgramIds.length > 0;
  if (step.referenceOnly || step.phase === 'after') return false;
  if (step.kind === 'apply') return Boolean(step.due);
  if (step.kind === 'inquiry') return hasActionTitle(step.title);
  return step.kind !== 'document' || !isReferenceDocument(step);
}

export const isTaskForGoal = (step, goalId) => (step.taskProgramIds ?? step.programIds)?.includes(goalId) === true && isTask(step);
export const isStepDoneForGoal = (step, goalId) => step.done === true || step.doneProgramIds?.includes(goalId) === true;
export const needsTaskForGoal = (step, goalId) => isTaskForGoal(step, goalId) && !isStepDoneForGoal(step, goalId);
export const planTaskLabel = (step) => isTask(step) ? planStepTitle(step) : displayTitle(step);

// Сколько дел по цели сделано и что не хватает. Общие дела (один IELTS на
// шесть программ) считаются у каждой из программ, куда они входят.
export function goalProgress(route, goalId) {
  const steps = (route?.steps ?? []).filter((step) => isTaskForGoal(step, goalId));
  const missing = steps.filter((step) => !isStepDoneForGoal(step, goalId))
    .map((step, order) => ({ id: step.id, title: splitTitle(planTaskLabel(step)).short, due: step.due ?? null, order }))
    .sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.order - b.order);
  return { total: steps.length, done: steps.length - missing.length, missing };
}

const SHOWN = 2;

// Одна строка под названием цели.
// Это запись ученика, а не подтверждение от вуза.
export function savedStatusText(entry, today) {
  if (!isSent(entry?.status)) return null;
  const date = entry.since;
  const since = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(date) && Number.isFinite(Date.parse(date))
    && new Date(date).toISOString().slice(0,10) === date && (!today || date <= today) ? ` ${formatDate(date)}` : '';
  return `Ты отметил ${entry.status === 'answered' ? 'получение ответа' : 'подачу'}${since}.`;
}

export const PREP_LINE = 'Пока готовься. Что понадобится, видно в «Делах».';
export function progressLine(progress, entry) {
  const { status, since } = entry;
  const when = since ? ` ${formatDate(since)}` : '';
  if (status === 'submitted') return `Заявка подана${when}. Дальше — ответ вуза.`;
  if (status === 'answered') return `Ответ получен${when}.`;
  if (!progress.total) return 'Для этой программы дел в плане пока нет. Сверь требования на её сайте.';
  const head = `${progress.done} из ${progress.total} дел`;
  if (!progress.missing.length) return `${head}: всё отмечено.`;
  const shown = progress.missing.slice(0, SHOWN).map((item) => (item.due ? `${item.title} (до ${formatDate(item.due)})` : item.title));
  const rest = progress.missing.length - SHOWN;
  return `${head} · не хватает: ${shown.join('; ')}${rest > 0 ? ` и ещё ${rest}` : ''}`;
}
