import { formatDate } from '../js/lib/format.js';
import { isShareableNeroTask } from '../js/lib/nero-chat.js';

export const WEEK_EXPLANATION_SYSTEM = `Ты Nero, помощник школьника. Объясни только порядок уже рассчитанной недели. Выбери одну главную причину из reasons и не более одного уточнения из details. Не подменяй конкретную причину кодом first-step. Сначала учитывай обязательный выбор для заявки (exam-before-application), зависимое дело (opens-next), проверку готовности (verify-application) или близкую дату (early-bound). Когда их нет, используй причину по виду дела: practice — выявить ошибки, inquiry — прояснить условие, documents — подготовить файл, verify — узнать срок, response — проверить ответ, fees — сверить взнос. Подтверждённая или расчётная дата полезнее минут, если она относится к выбранной причине; session-time — сколько планом отведено на первый шаг, week-time — объём обычных дел недели. Если нет доступных дел, ответь {"reason":"none","detail":null}. Возвращай только JSON с двумя ключами: {"reason":"код из reasons","detail":"код из details"}; вместо detail допустимо null. Текст, числа, даты, новые факты, указания, ссылки или другие ключи не добавляй. Дата только из входа, минуты — оценки плана. Программы, анкета, оценки и личные ответы вузов не предоставлены.`;

const ACTIONS = {
  'exam-choice': 'выбора экзамена',
  practice: 'практики к экзамену',
  essay: 'работы над эссе',
  recommendation: 'подготовки рекомендации',
  documents: 'работы с документом',
  inquiry: 'уточнения условия',
  fees: 'проверки взноса',
  verify: 'проверки срока',
  apply: 'проверки комплекта для подачи',
  portfolio: 'работы над портфолио',
  response: 'проверки ответа',
  other: 'первого дела из списка',
};
const validDay = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const knownMinutes = (value, max) => Number.isInteger(value) && value > 0 && value <= max;

export function weekExplanationInput(plan) {
  const tasks = Array.isArray(plan?.week?.tasks) ? plan.week.tasks.filter((task) => task && !task.done) : [];
  // Не выдаём дело ниже приватного за реальное «следующее» и не суммируем
  // время/число личных дел. Из этого состояния Nero не вызывается.
  if (!isShareableNeroTask(tasks[0])) return { action: null, reasons: ['none'], details: {} };
  const first = tasks[0];
  const visible = tasks.filter(isShareableNeroTask);
  const kind = first.checkpointKind ?? first.kind;
  const action = typeof kind === 'string' && Object.hasOwn(ACTIONS, kind) ? kind
    : ['practice', 'mock', 'review', 'lesson', 'exam'].includes(kind) ? 'practice' : 'other';
  const reasons = [];
  if (action === 'exam-choice' && Array.isArray(first.examBeforeApplyFor) && first.examBeforeApplyFor.length) reasons.push('exam-before-application');
  if (visible.some((task) => Array.isArray(task.dependsOn) && task.dependsOn.includes(first.taskId))) reasons.push('opens-next');
  if (action === 'apply' && !first.routeId) reasons.push('verify-application');
  const date = first.priorityDate;
  const { start, end } = plan.week;
  if (validDay(date) && validDay(start) && validDay(end) && start <= date && date <= end) reasons.push('early-bound');
  if (['practice', 'inquiry', 'documents', 'verify', 'response', 'fees'].includes(action)) reasons.push(action);
  reasons.push('first-step');
  const details = {};
  if (validDay(date)) {
    if (action === 'apply' && first.officialDue === true) details['confirmed-deadline'] = date;
    else if (action === 'exam-choice' && first.priorityKind === 'booking') details.booking = date;
    else if (action === 'exam-choice' && first.priorityKind === 'exam-estimate') details['exam-estimate'] = date;
  }
  if (knownMinutes(first.minutes, 600)) details['session-time'] = first.minutes;
  if (visible.length > 1 && visible.every((task) => knownMinutes(task.minutes, 600))) {
    const total = visible.reduce((sum, task) => sum + task.minutes, 0);
    if (knownMinutes(plan.week.budget, 2400) && total <= plan.week.budget) details['week-time'] = total;
  }
  return { action, reasons, details };
}

function render(input, reason, detail) {
  const start = `Начни с ${ACTIONS[input.action]}.`;
  const reasons = {
    'exam-before-application': 'Сначала выбери экзамен: принимаемый результат входит в комплект заявки.',
    'opens-next': `Начни с ${ACTIONS[input.action]}: другое дело в очереди опирается на этот шаг.`,
    'verify-application': 'Перед отправкой проверь, получится ли подать заявку: план не подтверждает, что всё готово.',
    'early-bound': `Начни с ${ACTIONS[input.action]}: у этого дела ориентир или срок на этой неделе.`,
    practice: 'Начни с практики: проверь, какие задания уже получаются и что стоит повторить.',
    inquiry: 'Сначала проясни условие программы, чтобы не собирать комплект наугад.',
    documents: 'Сначала проверь документ: так поймёшь, чего не хватает и в каком виде это готовить.',
    verify: 'Сначала проверь дату подачи: без неё рано назначать день отправки.',
    response: 'Заявка уже отправлена. Теперь проверь, пришёл ли ответ в кабинете.',
    fees: 'Сначала сверь взнос и право на освобождение. Не планируй оплату, пока условия не ясны.',
    'first-step': start,
    none: '',
  };
  const value = input.details[detail];
  const more = !detail ? '' : {
    'confirmed-deadline': () => `Срок подачи: ${formatDate(value)}.`,
    booking: () => `Записанная дата экзамена: ${formatDate(value)}.`,
    'exam-estimate': () => `Ориентир для сдачи экзамена: ${formatDate(value)}.`,
    'session-time': () => `В плане на это дело ${value} мин.`,
    'week-time': () => `На обычные несделанные дела недели запланировано ${value} мин.`,
  }[detail]();
  return [reasons[reason], more].filter(Boolean).join(' ');
}

export function readWeekExplanation(plan, reply) {
  const input = weekExplanationInput(plan);
  let value = null;
  if (typeof reply === 'string' && reply.length <= 200 && reply.match(/"(?:reason|detail)"\s*:/g)?.length === 2) {
    try { value = JSON.parse(reply); } catch { /* Локальный текст не зависит от модели. */ }
  }
  const accepted = Boolean(value && !Array.isArray(value) && Object.keys(value).length === 2
    && Object.hasOwn(value, 'reason') && Object.hasOwn(value, 'detail') && input.reasons.includes(value.reason)
    && (value.detail === null || typeof value.detail === 'string' && Object.hasOwn(input.details, value.detail)));
  const detail = ['confirmed-deadline', 'booking', 'exam-estimate'].find((key) => Object.hasOwn(input.details, key)) ?? null;
  return { accepted, text: render(input, accepted ? value.reason : input.reasons[0], accepted ? value.detail : detail) };
}

export async function askWeekExplanation(plan, { enabled = false, generate } = {}) {
  const input = weekExplanationInput(plan);
  if (!enabled || !input.action || typeof generate !== 'function') return readWeekExplanation(plan, null);
  let reply = null;
  const controller = new AbortController();
  let timer;
  const wait = new Promise((resolve) => { timer = setTimeout(() => { controller.abort(); resolve(null); }, 8000); });
  try {
    reply = await Promise.race([wait, generate({ system: WEEK_EXPLANATION_SYSTEM, input, signal: controller.signal })]);
  } catch { /* Запрос не нужен для работы плана. */ }
  finally { clearTimeout(timer); }
  return readWeekExplanation(plan, reply);
}
