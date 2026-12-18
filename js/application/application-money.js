import { safeHttpUrl } from '../lib/url.js';
import { formatDate } from '../lib/format.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/u;
const unpublished = 'Сумма не опубликована';
const moneySource = source => safeHttpUrl(source?.url) && DAY.test(source.lastVerified ?? '')
  ? { url: source.url, date: source.lastVerified } : null;
const officialLink = source => safeHttpUrl(source?.url) ? { url: source.url, date: null } : null;
const monthOf = day => DAY.test(day ?? '') ? day.slice(0, 7) : null;
const nameOf = goal => (goal.program?.name?.ru ?? goal.name?.ru ?? goal.name ?? goal.id).split(' — ')[0];
const currency = fee => typeof fee?.currency === 'string' && /^[A-Z]{3}$/u.test(fee.currency);
const amount = fee => Number.isFinite(fee?.amount) && fee.amount >= 0 && (fee.amount === 0 || currency(fee));

const categories = [
  ['translation', 'Перевод', /перев[а-яё]*\s+(?:на\s|документ|диплом|аттестат|табел)|переводом|перевести|перевод[а-яё]*(?=[\s.,;!?]|$)/iu,
    'Спроси, подойдёт ли уже выданная школой версия на нужном языке. Не заказывай перевод, пока не известен формат.'],
  ['authentication', 'Нотариат и заверение', /нотариал|нотариус|апостил|консульск[^ ]* легализ/iu,
    'Сверь, нужна ли именно нотариальная копия, апостиль или другой способ. Не плати за лишний вид заверения.'],
  ['shipping', 'Отправка документов', /почтов|(?:по|обычной) почте|(?:почтой|курьер|бумажн[^ ]* оригинал|бумажн[^ ]* копи)/iu,
    'Проверь, можно ли загрузить файл или отправить его через школу без бумаги. Если обязательна почта, сверь адрес, срок доставки и тариф по маршруту.'],
];

function waiverFor(page) {
  const waiver = page?.feeWaiver;
  const source = moneySource(waiver?.source);
  if (!source || !['automatic', 'request', 'unavailable'].includes(waiver.mode)) return null;
  const limited = waiver.scope === 'notSpecified' ? 'Источник не уточняет, действует ли правило для иностранцев.' : '';
  return { mode: waiver.mode, detail: [waiver.ru, waiver.action, limited].filter(Boolean).join(' '), source };
}

function applicationRows(goal, page, conditions, today) {
  const name = nameOf(goal);
  const verified = conditions.filter(row => row.fee);
  if (!verified.length) return [{ id: `fee:${goal.id}`, goalIds: [goal.id], title: `Взнос за подачу: ${name}`,
    amount: null, month: null, status: unpublished, source: officialLink(page?.source), waiver: waiverFor(page) }];
  return verified.map(({ fee, ru }, index) => {
    const source = moneySource(fee.source);
    const hasAmount = source && amount(fee);
    const free = hasAmount && fee.amount === 0 && (fee.unconditional === true || !index && goal.program?.feeFree === true);
    const exam = fee.budgetKind === 'test';
    const waivers = !exam && waiverFor(page);
    const unresolved = fee.budgetKind === 'variant' || !free && fee.amount === 0 || verified.length > 1;
    const closing = goal.deadline?.closes;
    const month = !exam && hasAmount && !unresolved && goal.deadline?.confidence === 'confirmed' && closing >= today ? monthOf(closing) : null;
    const shared = fee.budgetKind === 'ucas' ? 'UCAS' : fee.budgetKind === 'sweden' ? 'University Admissions' : null;
    return { id: `fee:${goal.id}:${index}`, goalIds: [goal.id], title: `${exam ? 'Регистрация на экзамен' : 'Взнос за подачу'}: ${name}`,
      amount: hasAmount ? fee.amount : null, currency: fee.currency, month, shared, source: source ?? officialLink(page?.source),
      status: !hasAmount ? unpublished : free ? 'Взноса нет' : unresolved ? 'Применимость опубликованной ставки нужно уточнить' : null,
      detail: hasAmount ? ru : '', waiver: waivers || null, free };
  });
}

function onFiling(row) {
  return ['documents', 'must', 'steps'].includes(row.kind)
    && !/^после\s+(?:зачисления|подачи|при[её]ма|предварительн)|после зачисления|после предварительного решения/iu.test(row.ru ?? '');
}

function documentRows(goal, page, conditions) {
  return categories.map(([kind, title, pattern, action]) => {
    const mentioned = conditions.some(row => onFiling(row) && pattern.test(row.ru ?? ''));
    return { id: `${kind}:${goal.id}`, goalIds: [goal.id], title: `${title}: ${nameOf(goal)}`,
      amount: null, month: null, status: unpublished, detail: `${mentioned ? 'В условиях есть этот способ оформления или отправки. ' : 'Нужна ли эта трата, не подтверждено. '}${action}`,
      source: officialLink(page?.source) };
  });
}

function registrationRows(items, tracks, today) {
  return items.flatMap(({ id, goalIds, labels, track, choice, conditional, booked }) => {
    const descriptor = tracks[track];
    // Нельзя назначать месяц оплаты по дате теста. На уже забронированное
    // место новой платы не планируем, а неизвестную цену не считаем нулём.
    const rate = !booked && (choice && labels.includes('SAT') ? tracks.sat?.internationalPrice : descriptor?.internationalPrice);
    const source = rate && today <= rate.checkBy ? moneySource(rate.source) : null;
    const hasAmount = !!source && amount(rate);
    const prep = descriptor?.freePrep?.find(resource => safeHttpUrl(resource.url));
    const row = { id: `exam:${id}`, goalIds, title: `${choice ? 'Сначала выбери принимаемый экзамен' : 'Экзамен'}: ${labels.join(', ')}`,
      amount: hasAmount && !choice ? rate.amount : null, currency: hasAmount && !choice ? rate.currency : null, month: null,
      status: booked ? 'Есть запись; плату за новую попытку не считаем' : hasAmount && !choice ? null : unpublished,
      detail: booked ? 'Проверь, подтверждена ли оплата. Пересдачу и отправку результатов посчитай отдельно при необходимости.'
        : choice ? 'Не складывай цены экзаменов на выбор. Сначала проверь сертификат, который уже есть, и разрешённые замены.'
          : `${conditional ? 'Нужность сертификата пока не подтверждена. ' : ''}${hasAmount ? rate.note + ' ' : ''}Уточни цену в своём центре и может ли программа принять уже имеющийся результат.`,
      source: !choice && source || officialLink({ url: descriptor?.register }),
      prep: prep ? { title: prep.label, url: prep.url } : null };
    return choice && hasAmount ? [row, { id: `exam-option:${id}`, title: 'Возможная стоимость SAT за пределами США',
      goalIds, month: null, amount: rate.amount, currency: rate.currency, status: 'Только если выберешь SAT',
      detail: rate.note, source }] : [row];
  });
}

function totalsByMonth(rows) {
  const buckets = new Map();
  for (const row of rows) {
    const month = row.month ?? '';
    const bucket = buckets.get(month) ?? { month: row.month, rows: [], totals: [] };
    bucket.rows.push(row);
    buckets.set(month, bucket);
  }
  // UCAS/University Admissions — одна плата за общую заявку. Не
  // угадываем, в какую из дат стоит одна оплата, если месяцы расходятся.
  const shared = new Map();
  for (const row of rows.filter(row => row.shared && row.amount > 0)) {
    const group = shared.get(row.shared) ?? [];
    group.push(row);
    shared.set(row.shared, group);
  }
  const bundled = new Set();
  for (const list of shared.values()) {
    const [first] = list;
    if (list.length === 1) continue;
    const benefits = first.shared === 'UCAS' && list.length > 5;
    const similar = list.every(row => row.month === first.month && row.amount === first.amount && row.currency === first.currency);
    for (const row of list) {
      if (row !== first || !similar || benefits) bundled.add(row.id);
      row.bundleNote = similar && !benefits ? 'Одна общая заявка: в итог входит один сбор.'
        : 'Сверь число заявок и месяц оплаты общей формы. В месячный итог не входит.';
    }
  }
  return [...buckets].sort(([a], [b]) => (a || '9999').localeCompare(b || '9999')).map(([, bucket]) => {
    const totals = new Map();
    for (const row of bucket.rows) {
      if (!bucket.month || !row.amount || bundled.has(row.id)) continue;
      totals.set(row.currency, (totals.get(row.currency) ?? 0) + Math.round(row.amount * 100));
    }
    bucket.totals = [...totals].sort(([a], [b]) => a.localeCompare(b)).map(([currency, minor]) => ({ currency, amount: minor / 100 }));
    return bucket;
  });
}

export function applicationMoneyCourse({ goals, conditions, pages, exams, examTracks, today, budgetUsd, backup }) {
  if (!goals.length) return null;
  const rows = registrationRows(exams, examTracks, today);
  for (const goal of goals) {
    if (!Array.isArray(conditions[goal.id])) {
      rows.push({ id: `costs:${goal.id}`, title: `Сверь расходы: ${nameOf(goal)}`, goalIds: [goal.id], month: null,
        detail: 'Условия пока не загрузились. Не считай расходы нулевыми.', source: officialLink(pages[goal.id]?.source) });
      continue;
    }
    const entries = conditions[goal.id];
    rows.push(...applicationRows(goal, pages[goal.id], entries, today), ...documentRows(goal, pages[goal.id], entries));
    const terms = entries.filter(row => row.examExpense && amount(row.examExpense) && moneySource(row.examExpense.source));
    for (const { ru, examExpense: fee } of terms) rows.push({ id: `exam-expense:${goal.id}:${fee.kind}`, goalIds: [goal.id],
      title: `${fee.kind === 'proctoring' ? 'Онлайн-прокторинг' : 'Внутренний экзамен'}: ${nameOf(goal)}`,
      amount: fee.amount, currency: fee.currency, status: fee.amount === 0 ? 'Участие бесплатное' : 'Если выберешь этот вариант',
      month: null, detail: ru, source: moneySource(fee.source) });
    const alternatives = entries.filter(row => moneySource(row.examAlternative));
    for (const [index, { ru, examAlternative }] of alternatives.entries()) rows.push({ id: `exam-alternative:${goal.id}:${index}`,
      goalIds: [goal.id], title: `Замена экзамена: ${nameOf(goal)}`, month: null, amount: null,
      detail: `${ru} Зачёт уже имеющегося результата может избавить от новой сдачи, но проверь, какую часть он заменяет.`,
      source: moneySource(examAlternative) });
    if (!terms.length && !exams.some(exam => exam.goalIds.includes(goal.id))) rows.push({ id: `exams:${goal.id}`, goalIds: [goal.id],
      title: `Экзамены: ${nameOf(goal)}`, amount: null, month: null, status: unpublished,
      detail: 'Проверь, нужна ли новая сдача. Уже принятый результат не нужно покупать снова.',
      source: officialLink(pages[goal.id]?.source) });
  }
  const free = rows.filter(row => row.free).map(row => nameOf(goals.find(goal => row.goalIds.includes(goal.id))));
  const reserve = budgetUsd === 0 && backup?.status === 'suggested' && backup.name ? backup : null;
  return { id: 'course:application-money', kind: 'application-money', modules: [], title: 'Деньги на подачу', goalIds: goals.map(goal => goal.id),
    months: totalsByMonth(rows), zero: budgetUsd === 0,
    zeroPlan: [
      free.length ? `Начни с целей без взноса: ${free.join(', ')}. Это не значит, что экзамены, документы и почта бесплатны.`
        : 'В выбранных целях нет подтверждённого безусловного освобождения от взноса. Найди цель с пометкой «Без взноса» или уточни снятие сбора у приёмной.',
      'Запроси официальное снятие взноса до оплаты. Если решение ещё не пришло, не считай взнос нулевым.',
      'Сверь, можно ли применить действующий результат экзамена, справку о языке обучения или бесплатный внутренний отбор. Бесплатные пробники помогают готовиться, но не заменяют сертификат.',
      'Возьми в школе бумаги на принимаемом языке и уточни, разрешены ли электронные копии. Не трать деньги на перевод, заверение или пересылку, пока формат не подтверждён.',
      ...(reserve ? [`Проверь запасную цель без взноса: ${reserve.name}.`] : []),
    ] };
}

export const moneyVerifiedOn = source => source?.date ? `Проверено ${formatDate(source.date)}` : null;
