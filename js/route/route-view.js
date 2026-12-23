// Экран «Маршрут до оффера»: цель, прогресс, неделя и шаги по разделам.
// Движок и все правила — в js/route/route.js; здесь только DOM. Ничего не
// считается второй раз и не выдумывается: тексты шагов приходят готовыми,
// причины — из wording.js, треки — из data/prep/exams.
//
// Порядок на экране выбран по пользе: сверху то, что человек делает сейчас
// (цель, неделя, прогресс), ниже — справочник (документы, деньги, подача).
// Разделы справочника — раскрывающиеся: иначе экран превращается в стену
// текста, и «что делать» теряется среди «что вообще бывает».
import { reasonText } from '../catalog/wording.js';
import { formatDate, formatDue, plural, splitTitle } from '../lib/format.js';
import { safeHttpUrl } from '../lib/url.js';
import { renderStudyPlan } from '../exams/study-view.js';
import { renderExamDiagnostic } from '../exams/exam-diagnostic-view.js';
import { examCourseTargets, optionsWithoutExam } from './exam-course-targets.js';
import { essayCourseGuide, renderEssays } from '../application/essay-view.js';
import { essayRequirement } from '../application/essay.js';
import { renderSpotlight, forgetSpotlightView, spotlightHash } from '../portfolio/spotlight-view.js';
import { GOAL_STATUSES, statusOf, isSent, isTaskForGoal, goalProgress, progressLine, hasPreparationGoals, planTaskLabel } from '../lib/goal-status.js';
import { renderPortfolioSteps } from '../materials/portfolio-steps-view.js';
import { renderRecommenders } from '../application/recommenders-view.js';
import { renderBragSheet, forgetBragSheetView } from '../application/brag-sheet-view.js';
import { renderApplications } from '../application/application-view.js';
import { renderInterview, interviewEntry } from '../application/interview-view.js';
import { balancePlan } from './balance.js';
import { countryName } from '../lib/countries.js';
import { howBlock, stepHelp } from './step-help-view.js';
import { renderApplicationNotes } from '../application/application-notes-view.js';
import { renderNero } from '../nero/mentor-view.js';

const PHASES = [
  ['tests', 'Экзамены'],
  ['inquiry', 'Уточнить у вуза'],
  ['docs', 'Документы'],
  ['money', 'Деньги'],
  ['apply', 'Подача'],
  ['after', 'После подачи'],
];

const PHASE_HINT = {
  tests: 'что сдать и когда',
  inquiry: 'что спросить у приёмной комиссии',
  docs: 'что собрать в папку',
  money: 'сколько заплатить',
  apply: 'куда и когда отправить',
  after: 'что будет после заявки',
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const shortName = (program) => (program?.name?.ru ?? program?.id ?? '').split(' — ')[0];

function link(text, url, className) {
  const safe = safeHttpUrl(url);
  if (!safe) return null;
  const node = el('a', className, text);
  node.href = safe;
  node.target = '_blank';
  node.rel = 'noopener';
  return node;
}

function coverageLine(coverage) {
  const covered = [];
  if (coverage?.tuition === true) covered.push('обучение');
  if (coverage?.living === true) covered.push('проживание');
  if (coverage?.travel === true) covered.push('дорогу');
  if (!covered.length) return 'Что покрывает программа — в карточке.';
  return `Покрывает: ${covered.join(', ')}. Полные условия — в карточке.`;
}

function deadlineLine(goal) {
  const deadline = goal.deadline ?? {};
  if (!deadline.closes) return 'Срок подачи не объявлен — следи за страницей приёма.';
  if (deadline.state === 'closed') {
    return deadline.next ? `Приём закрыт. ${deadline.next}.` : `Приём закрыт ${formatDue(deadline.closes, deadline.clock)}.`;
  }
  const expected = deadline.confidence === 'confirmed' ? '' : ' (дата ожидаемая)';
  const soon = deadline.state === 'upcoming' ? 'Приём ещё не открыт. ' : '';
  const left = typeof deadline.daysLeft === 'number' && deadline.daysLeft >= 0
    ? ` · осталось ${deadline.daysLeft} ${plural(deadline.daysLeft, 'день', 'дня', 'дней')}`
    : '';
  return `${soon}Срок подачи — ${formatDue(deadline.closes, deadline.clock)}${expected}${left}.`;
}

const clip = (text, max) => {
  const value = String(text ?? '').trim();
  return value.length <= max ? value : `${value.slice(0, max - 1).trimEnd()}…`;
};

function conditionsWarn(route, onRetry) {
  if (route.conditionsLoaded !== false && route.instructionsLoaded !== false && route.tracksLoaded !== false) return null;
  const box = el('div', 'route-warn');
  box.append(el('p', null, route.conditionsLoaded === false
    ? 'Часть условий не загрузилась. Документы и деньги по этим программам могут быть неполными.'
    : route.instructionsLoaded === false ? 'Инструкции к части документов не загрузились. Требования программ сохранены; повтори загрузку.'
      : 'Часть подготовки к экзаменам не загрузилась. Даты и недельный план могут быть неполными; повтори загрузку.'));
  const retry = el('button', 'button button-quiet', 'Повторить');
  retry.type = 'button';
  retry.addEventListener('click', () => onRetry?.());
  box.append(retry);
  return box;
}

function gapBlock(route) {
  if (!route.gaps.length) return null;
  const box = el('details', 'route-gaps-box');
  // Одна-две причины — это ответ на «почему я ещё не готов»; прятать его за
  // тапом незачем. Длинный список — уже справочник, его лучше свернуть.
  if (route.gaps.length <= 2) box.open = true;
  box.append(el('summary', 'route-phase-title', `Чего не хватает (${route.gaps.length})`));
  const list = el('ul', 'route-gaps');
  for (const reason of route.gaps) {
    const text = reasonText(reason);
    const item = el('li', 'route-gap', `${reason.programName ? `${shortName({ name: { ru: reason.programName } })}. ` : ''}${text.title}. ${text.detail ?? ''}`.trim());
    item.dataset.status = reason.status;
    list.append(item);
  }
  box.append(list);
  for (const note of route.gapNotes ?? []) box.append(el('p', 'route-detail', note));
  return box;
}

// «Проверка пути» под списком целей: перекос в наборе целей, а не в одной
// программе, поэтому блок стоит там, где цели добавляют и убирают.
function balanceBlock(props, handlers) {
  const goals = (props.routeState?.goals ?? []).map(id => props.programs.find(program => program.id === id)).filter(Boolean);
  const planned = props.weekly?.personalPlan;
  const { warnings, options } = balancePlan({ goals, programs: props.programs, profile: props.profile,
    state: props.routeState, today: props.today, planGoals: planned?.goals ?? null, backup: planned?.backup });
  if (!warnings.length) return null;
  const box = el('section', 'route-warn');
  box.setAttribute('aria-labelledby', 'balance-title');
  const title = el('h3', 'route-phase-title', 'Проверка пути');
  title.id = 'balance-title';
  const list = el('ul', 'route-gaps');
  for (const item of warnings) {
    const row = el('li', 'route-gap');
    row.dataset.balance = item.id;
    // Список названий нужен, только когда касается не всех целей: восемь длинных имён в каждой строке — шум.
    const who = item.programIds.length === goals.length ? ' всех целей' : `: ${item.programNames.join(', ')}`;
    row.append(el('p', null, item.text), el('p', 'route-detail', item.action),
      el('p', 'route-detail', `${item.basis} Касается${who}.`));
    const actions = el('div', 'plan-actions');
    // Дату экзамена можно указать только там, где у шага экзамена загружен трек подготовки.
    const datable = item.rule === 'exam' && (props.route?.steps ?? []).some(step => step.phase === 'tests' && props.tracks?.[step.track]
      && step.programIds?.some(id => item.programIds.includes(id)));
    if (item.link && datable) { const go = el('a', 'link-button', item.link.text); go.href = item.link.href; actions.append(go); }
    const hide = el('button', 'link-button', 'Понятно, скрыть');
    hide.type = 'button';
    hide.dataset.balanceHide = '';
    hide.setAttribute('aria-label', `Понятно, скрыть: ${item.text}`);
    hide.addEventListener('click', () => handlers.onHideBalance(item.id));
    actions.append(hide);
    row.append(actions);
    list.append(row);
  }
  box.append(title, list);
  const reasons = { risk: 'совпали проверенные пункты анкеты', country: 'другая страна',
    deadlines: 'другой месяц или неделя подачи', coverage: 'покрывает обучение', exam: 'нет общего неподтверждённого экзамена' };
  if (options.length) {
    box.append(el('p', 'route-detail', 'Варианты для замены. Проверь условия в карточке: план сам не меняется.'));
    const alternatives = el('ul', 'route-gaps');
    const verifiedBackup = planned?.backup?.status === 'suggested' && planned.backup.id;
    for (const option of options) {
      const row = el('li', null);
      row.dataset.balanceOption = option.id;
      const link = el('a', null, option.name);
      link.href = `#program/${encodeURIComponent(option.id)}`;
      row.append(link, el('p', 'route-detail', `${countryName(option.country)} · ${formatDate(option.closes)} · ${option.diversifies.map(rule => rule === 'risk' && option.id === verifiedBackup ? 'независимый запас' : reasons[rule]).join(', ')}.`));
      if (option.broadMajor) row.append(el('p', 'route-detail', 'Карточка описывает вуз в целом. Сверь своё направление.'));
      alternatives.append(row);
    }
    box.append(alternatives);
  } else if (warnings.some(item => ['risk', 'country', 'deadlines'].includes(item.rule))) {
    box.append(el('p', 'route-detail', 'В каталоге пока нет проверенной замены под эту анкету и сроки. Можно оставить цели как есть.'));
  }
  return box;
}

function replacementPicker(goal, props) {
  const box = el('details', 'route-more');
  box.dataset.replaceGoal = goal.id;
  const summary = el('summary', 'link-button', 'Заменить цель');
  box.append(summary);
  const form = el('form');
  const label = el('label', null, 'Название программы или страна');
  const query = el('input');
  query.type = 'search';
  query.autocomplete = 'off';
  label.append(query);
  const selectLabel = el('label', null, 'Новая цель');
  const select = el('select');
  select.required = true;
  selectLabel.append(select);
  const submit = el('button', 'button button-quiet', 'Подтвердить замену');
  submit.type = 'submit';
  const status = el('p', 'route-detail');
  status.setAttribute('role', 'status');
  const draw = () => {
    const find = query.value.trim().toLocaleLowerCase('ru');
    const matches = find.length < 2 ? [] : props.programs.filter(program =>
      !props.planIds.includes(program.id) && !isSent(statusOf(props.routeState, program.id).status)
      && `${program.name?.ru ?? ''} ${program.name?.orig ?? ''} ${countryName(program.hostCountry) ?? ''}`.toLocaleLowerCase('ru').includes(find));
    const empty = el('option', null, 'Выбрать программу');
    empty.value = '';
    select.replaceChildren(empty);
    for (const program of matches.slice(0, 15)) {
      const item = el('option', null, `${program.name?.ru ?? program.id} · ${countryName(program.hostCountry) ?? ''}`);
      item.value = program.id;
      select.append(item);
    }
    select.disabled = !matches.length;
    submit.disabled = true;
    status.textContent = find.length < 2 ? 'Введи хотя бы два символа.' : !matches.length ? 'Ничего не найдено.' :
      matches.length > 15 ? 'Показаны первые 15. Уточни название, если нужной программы нет.' : '';
  };
  draw();
  query.addEventListener('input', draw);
  select.addEventListener('change', () => { submit.disabled = !select.value; });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (select.value && !props.handlers.onReplaceGoal(goal.id, select.value)) status.textContent = 'Цель не заменена. Выбери другую программу.';
  });
  form.append(el('p', 'route-detail', 'Мы пересоберём очередь. Отметки и старые материалы останутся у тебя.'), label,
    selectLabel, status, submit);
  box.append(form);
  return box;
}

// Статус заявки по цели и одна строка «что осталось». Статус выбирает человек:
// ничего не отмечается само, потому что подачу на сайте вуза мы не видим.
function statusRow(goal, route, routeState, handlers) {
  const entry = statusOf(routeState, goal.id);
  const box = el('div', 'route-goal-status');
  const select = el('select');
  select.setAttribute('aria-label', `Статус заявки: ${goal.name}`);
  for (const [code, text] of GOAL_STATUSES) {
    const option = el('option', null, text);
    option.value = code;
    select.append(option);
  }
  select.value = entry.status;
  select.addEventListener('change', () => handlers.onGoalStatus(goal.id, select.value));
  box.append(el('span', 'route-detail', 'Статус заявки'), select);
  box.append(el('p', 'route-goal-meta', progressLine(goalProgress(route, goal.id), entry)));
  return box;
}

function trackBlock(step, tracks, zeroBudget) {
  const track = tracks[step.track];
  if (!track) return null;
  const details = el('details', 'route-track');
  details.append(el('summary', null, `Как подготовиться: ${track.name}`));
  if (track.format) details.append(el('p', null, track.format));
  if (track.scoring) details.append(el('p', null, track.scoring));
  if (track.register && zeroBudget) {
    details.append(el('p', 'route-warn', 'Бюджет 0: прежде чем записываться, проверь цену и освобождение от платы. Для начала используй бесплатные материалы ниже.'));
  } else if (track.register) {
    const node = link('Записаться на экзамен', track.register);
    if (node) {
      const p = el('p');
      p.append(node);
      details.append(p);
    }
  }
  for (const item of track.freePrep ?? []) {
    const node = link(item.label, item.url);
    if (node) {
      const p = el('p');
      p.append(node);
      details.append(p);
    }
  }
  if (track.note) details.append(el('p', 'route-detail', track.note));
  const source = link('Источник', track.source?.url);
  if (source) {
    const p = el('p', 'route-detail', 'Сверено: ');
    p.append(source);
    p.append(document.createTextNode(track.source?.lastVerified ? ` · ${formatDate(track.source.lastVerified)}` : ''));
    details.append(p);
  }
  return details;
}

function examPlanningBlock(step, track, plan, onChange) {
  const box = el('div', 'route-more');
  box.dataset.exam = plan.code;
  const current = plan.current == null ? 'балл ещё не указан' : plan.current;
  const target = plan.target == null ? 'числовой порог не подтверждён'
    : `${plan.recommended ? 'рекомендуют' : 'нужно'} ${plan.target}`;
  box.append(el('p', null, `Сейчас: ${current} → ${target}.`));
  if (plan.historicalScale) box.append(el('p', 'route-warn', 'Здесь указан TOEFL по прежней шкале 0–120. Для новой сдачи уточни у вуза порог по текущей шкале; напрямую эти баллы не сравниваем.'));
  if (plan.current == null) box.append(el('p', 'route-detail', 'Начни с пробного теста из официальных материалов ниже. Балл сертификата можно указать в анкете.'));
  if (track.parts?.length) box.append(el('p', 'route-detail', `Части: ${track.parts.map(part => part.name).join(', ')}.`));
  if (Object.keys(step.target?.perPart ?? {}).length) box.append(el('p', 'route-detail', `Минимумы по частям: ${Object.entries(step.target.perPart).map(([part,value]) => `${track.parts.find(item => item.code === part)?.name ?? part} — ${value}`).join(', ')}.`));
  const field = (name, label, input, patch) => {
    const wrap = el('label', 'route-detail', `${label} `);
    input.dataset.field = name;
    input.setAttribute('aria-label', label);
    input.addEventListener('change', () => {
      if (input.checkValidity()) onChange?.(plan.code, patch(input.value), name);
    });
    wrap.append(input);
    const p = el('p'); p.append(wrap); box.append(p);
  };
  if (track.resultDays?.computer && track.resultDays?.paper) {
    const select = el('select');
    for (const [value, text] of [['computer','На компьютере'],['paper','На бумаге']]) {
      const option = el('option', null, text); option.value = value; select.append(option);
    }
    select.value = plan.format;
    field('format', 'Формат экзамена', select, format => ({ format }));
  }
  const reserve = el('input'); reserve.type = 'number'; reserve.min = '0'; reserve.max = '180'; reserve.step = '1'; reserve.value = plan.buffer;
  field('buffer', 'Твой запас в днях', reserve, value => ({ bufferDays: Number(value) }));
  const booked = el('input'); booked.type = 'date'; booked.value = plan.booked ?? '';
  field('date', 'Дата, на которую записался', booked, date => ({ date }));
  if (plan.expired) box.append(el('p', 'route-warn', 'Срок подачи уже прошёл. Дату экзамена для этого набора не рассчитываем.'));
  else if (plan.lastDate) {
    box.append(el('p', null, `Ориентир для сдачи: до ${formatDate(plan.lastDate)}${plan.expectedDeadline ? ' (срок подачи ожидаемый)' : ''}.`));
    if (!plan.hasTime) box.append(el('p', 'route-warn', 'Эта дата уже прошла. Уточни у вуза возможность дослать результат или выбери следующий набор.'));
    else box.append(el('p', 'route-detail', plan.canReserveRetake
      ? 'По расчёту есть запас на ожидание результата и повторную попытку. Проверь доступные даты в центре.'
      : plan.buffer === 0 ? 'План без запаса на пересдачу. Дополнительная попытка не заложена.'
      : 'Выбранный запас учтён. Возможность пересдачи не подтверждена — сверь её правила и даты.'));
  } else box.append(el('p', 'route-detail', 'Дату для сдачи пока не рассчитать: не подтверждён срок подачи, время результата или подходящая сессия.'));
  if (plan.booked) box.append(el('p', plan.tooLate || plan.pastBooking ? 'route-warn' : 'route-detail',
    plan.pastBooking ? 'Выбранная дата экзамена уже прошла. Проверь результат и обнови план.'
      : plan.resultDate ? `Результат по опубликованному сроку: ${formatDate(plan.resultDate)}.${plan.tooLate ? ' Это позже срока подачи — уточни, примет ли вуз результат позже.' : ''}`
        : 'Дата сохранена. Выдачу результата для неё здесь пока не удалось рассчитать.'));
  if (track.timingNote) box.append(el('p', 'route-detail', track.timingNote));
  if (track.retakeRule) box.append(el('p', 'route-detail', track.retakeRule.text));
  box.append(el('p', 'route-detail', 'Это ориентир для плана. Срок проверки, доставку баллов вузу и доступные места уточни до регистрации.'));
  const proofs = [['Срок результата', track.resultSource], ['Календарь экзамена', track.sessionsSource], ['Правила пересдачи', track.retakeRule?.source], ['Части экзамена', track.partsSource]];
  for (const [label, proof] of proofs) {
    const source = link(label, proof?.url);
    if (source) { const p = el('p', 'route-detail'); p.append(source, ` · проверено ${formatDate(proof.lastVerified)}`); box.append(p); }
  }
  return box;
}

// Наставник у шага (М2): тихая кнопка, ответ под шагом, ошибка — одной строкой.
// Шаг и условия выше остаются как есть: наставник их только объясняет.
function stepMentorBlock(step, mentor) {
  const box = el('div');
  box.dataset.stepMentor = step.id;
  const status = el('p', 'route-detail');
  status.setAttribute('role', 'status');
  const answer = mentor.answerFor(step);
  if (answer) {
    const text = el('p');
    text.tabIndex = -1;
    text.append(el('b', null, 'Nero: '), answer.explain);
    box.append(text);
    if (answer.question) box.append(el('p', 'route-detail', `Подумай: ${answer.question}`));
  } else {
    const busy = mentor.busyId === step.id;
    const ask = el('button', 'button button-quiet', busy ? 'Nero думает, до минуты…' : 'Спросить Nero');
    ask.type = 'button';
    ask.disabled = Boolean(mentor.busyId) || mentor.left <= 0;
    ask.addEventListener('click', () => mentor.onAsk(step));
    box.append(ask);
    if (mentor.errors[step.id]) status.textContent = mentor.errors[step.id];
    else if (mentor.left <= 0) status.textContent = 'На сегодня вопросы к Nero закончились.';
  }
  box.append(status);
  return box;
}

export function stepRow(step, index, { tracks, onToggle, getExamPlan, onExamPlan, stepMentor = null, compact = false, zeroBudget = false }) {
  const row = el('div', step.done ? 'route-step is-done' : 'route-step');
  const check = el('input', 'route-check');
  check.type = 'checkbox';
  check.id = `route-step-${index}`;
  check.dataset.step = step.id;
  check.checked = Boolean(step.done);
  check.addEventListener('change', () => onToggle(step.id));
  const body = el('div', 'route-step-body');
  // В неделе нужен короткий заголовок: там строка одна на дело, а не абзац.
  const labelText = planTaskLabel(step);
  const parts = compact ? { short: labelText, rest: '' } : splitTitle(labelText);
  const label = el('label', 'route-step-title', parts.short);
  label.htmlFor = check.id;
  body.append(label);
  if (step.members?.length) body.append(el('p', 'route-detail',
    // Один шаг может собрать несколько документов одной программы — имя показываем один раз.
    `Для: ${[...new Set(step.members.map(member => shortName({ name: { ru: member.name } })))].join(', ')}`));
  if (step.due) body.append(el('span', 'route-due', `${step.dueKind==='planning'?'План: к ':step.dueKind==='booked'?'Записан на ':step.dueKind==='exam-plan'?'Расчёт: до ':'до '}${formatDate(step.due)}${step.dueExpected?' · срок подачи ожидаемый':''}`));
  if (!compact) {
    body.append(...stepHelp({ ...step, links: [] }));
    if(step.dueKind==='planning') body.append(el('p','route-detail','Дата для твоего плана взята по сроку подачи. Отдельный срок документа или платежа уточни у вуза.'));
    if(step.startBy) body.append(el('p','route-detail',`Начни до ${formatDate(step.startBy)} — расчёт по оценке времени изготовления.`));
    if (step.docSource && !step.docSourceIsExample) {
      const source = link(step.docServiceSource ? 'Официальное ведомство' : 'Источник инструкции', step.docSource.url);
      if (source) {
        const citation = el('p', 'route-detail');
        citation.append(source, ` · проверено ${formatDate(step.docSource.lastVerified)}`);
        body.append(citation);
      }
    }
    body.append(...stepHelp({ links: step.links }));
    if (step.target?.parts) body.append(el('p', 'route-detail', 'У целей есть минимумы по частям экзамена. Сверь их в карточках программ.'));
    if (step.track && tracks?.[step.track] && getExamPlan) body.append(examPlanningBlock(step, tracks[step.track], getExamPlan(step), onExamPlan));
    if (parts.rest) {
      const more = el('details', 'route-more');
      more.append(el('summary', null, 'Читать полностью'));
      more.append(el('p', 'route-detail', parts.rest));
      body.append(more);
    }
    const track = step.track ? trackBlock(step, tracks, zeroBudget) : null;
    if (track) body.append(track);
    if (stepMentor && !step.done) body.append(stepMentorBlock(step, stepMentor));
  } else {
    const how = howBlock(step);
    if (how) body.append(how);
  }
  row.append(check, body);
  return row;
}

// «Эта неделя» — не второй маршрут, а первые дела: первое выделено, как
// «сейчас», остальные просто список. Полный текст и подготовка — ниже, в
// разделах.
function weekBlock(route, handlers) {
  const box = el('section', 'route-week');
  box.append(el('h3', 'route-phase-title', 'Эта неделя'));
  if (!route.week.length) {
    box.append(el('p', 'route-detail', route.stats.done === route.stats.total
      ? 'Все шаги отмечены. Проверь срок подачи ниже.'
      : 'Недельные дела пока не составлены. Проверь экзамены, документы и сроки в полном маршруте ниже.'));
    return box;
  }
  const list = el('ol', 'route-week-list');
  route.week.forEach((step, index) => {
    const item = el('li', index === 0 ? 'route-week-item route-week-now' : 'route-week-item');
    item.append(stepRow(step, `week-${index}`, { tracks: null, onToggle: handlers.onToggle, compact: true }));
    list.append(item);
  });
  box.append(list);
  return box;
}

// Разделы-справочники: по умолчанию открыт только тот, где есть ближайшее
// несделанное дело. Так экран не заставляет прокручивать документы, чтобы
// увидеть экзамены.
// Группы подготовки — плитки со счётом, как темы в банке задач: под сеткой
// открыта одна группа. Пока ничего не выбрано — первая с несделанным.
let chosenPhase = null;
function phaseBlock(route, handlers) {
  const box = el('div', 'route-phases');
  const groups = PHASES.map(([code, title]) => ({ code, title, steps: route.steps.filter((step) => step.phase === code) }))
    .filter((group) => group.steps.length);
  const current = groups.find((group) => group.code === chosenPhase)
    ?? groups.find((group) => group.steps.some((step) => !step.done)) ?? groups[0];
  const grid = el('div', 'record-grid');
  box.append(grid);
  for (const group of groups) {
    const done = group.steps.filter((step) => step.done).length;
    const finished = done === group.steps.length;
    const tile = el('button', finished ? 'record-tile is-done' : 'record-tile');
    tile.type = 'button';
    tile.dataset.phaseTile = group.code;
    tile.setAttribute('aria-expanded', String(group === current));
    tile.append(el('span', 'journey-title', group.title), el('b', null, `${done} из ${group.steps.length}`),
      el('small', 'journey-meta', finished ? 'Готово' : PHASE_HINT[group.code] ?? ''));
    grid.append(tile);
    const details = el('details', 'route-phase');
    details.dataset.phase = group.code;
    details.open = true;
    details.hidden = group !== current;
    const summary = el('summary', 'route-phase-title', `${group.title} · ${done} из ${group.steps.length}`);
    summary.append(el('span', 'route-phase-hint', PHASE_HINT[group.code] ?? ''));
    details.append(summary);
    for (const step of group.steps) details.append(stepRow(step, step.id, handlers));
    box.append(details);
    tile.addEventListener('click', () => {
      chosenPhase = group.code;
      for (const node of grid.children) node.setAttribute('aria-expanded', String(node === tile));
      for (const node of box.querySelectorAll('[data-phase]')) node.hidden = node !== details;
      details.open = true;
    });
  }
  return box;
}

function applyNotesBlock(route) {
  if (!route.applyNotes.length) return null;
  const details = el('details', 'route-more');
  details.append(el('summary', null, 'Как проходит подача'));
  for (const note of route.applyNotes) details.append(el('p', 'route-detail', note));
  return details;
}

function actionsBlock(route, handlers, statusText) {
  const box = el('div', 'route-actions');
  const status = el('p', 'route-status', statusText ?? '');
  status.setAttribute('role', 'status');
  const say = (message) => handlers.onStatus(message ?? '');

  // Две карточки вместо россыпи кнопок: что отдать наружу и как сохранить своё.
  if (route) {
  const share = el('div', 'file-card');
  share.append(el('h3', null, 'Лист и календарь'), el('p', 'journey-meta', 'Скачай сроки и дела недели в .ics или подготовь лист для разговора о поступлении.'));
  box.append(share);
  const calendar = el('button', 'button button-quiet', 'Скачать календарь (.ics)');
  calendar.type = 'button';
  calendar.addEventListener('click', async () => {
    calendar.disabled = true;
    try { say(await handlers.onCalendar()); } finally { calendar.disabled = false; }
  });
  share.append(calendar);

  const preview = el('details', 'route-more');
  preview.dataset.parentReport = '';
  preview.append(el('summary', null, 'Лист для родителей и учителя'));
  preview.append(el('p', 'route-detail', 'Лист создаётся на устройстве. Проверь текст перед печатью, сохранением PDF или отправкой. Анкета, личные имена, контакты и тексты заявок в него не входят.'));
  const sheet = el('div');
  preview.append(sheet);
  let loaded = false;
  preview.addEventListener('toggle', async () => {
    if (!preview.open || loaded) return;
    loaded = true;
    sheet.textContent = 'Готовлю лист…';
    try { await handlers.onParentReport(sheet); }
    catch {
      loaded = false;
      sheet.textContent = 'Лист не открылся. Закрой и открой этот раздел ещё раз.';
    }
  });
  share.append(preview);

  const print = el('button', 'button button-quiet', 'Распечатать маршрут');
  print.type = 'button';
  print.addEventListener('click', () => handlers.onPrint());
  share.append(print);
  }

  const more = el('div', 'file-card');
  more.append(el('h3', null, 'Резервная копия'), el('p', 'journey-meta', 'Скачай файл перед сменой устройства и загрузи его на новом.'));
  const save = el('button', 'button button-quiet', 'Скачать маршрут');
  save.type = 'button';
  save.addEventListener('click', () => say(handlers.onExport()));
  more.append(save);

  const load = el('button', 'button button-quiet', 'Загрузить маршрут');
  load.type = 'button';
  const file = document.createElement('input');
  file.type = 'file';
  file.accept = 'application/json,.json';
  file.hidden = true;
  file.addEventListener('change', async () => {
    const picked = file.files?.[0];
    if (!picked) return;
    try { say(await handlers.onImport(picked)); } catch { say('Не получилось прочитать файл.'); }
    // Иначе повторный выбор того же файла браузер не заметит, и кнопка промолчит.
    file.value = '';
  });
  more.append(file, load);
  load.addEventListener('click', () => file.click());

  const clear = el('button', 'link-button', 'Сбросить учебные отметки');
  clear.type = 'button';
  clear.addEventListener('click', () => say(handlers.onClear()));
  more.append(clear);
  box.append(more);
  box.append(status);
  return box;
}

function emptyNotice({ prepared, failed, onRetry }) {
  const box = el('div', failed ? 'route-warn' : 'route-empty');
  if (failed) {
    box.append(el('p', null, 'Маршрут не загрузился. Проверь интернет и попробуй ещё раз.'));
    const retry = el('button', 'button button-quiet', 'Попробовать ещё раз');
    retry.type = 'button';
    retry.addEventListener('click', () => onRetry?.());
    box.append(retry);
    return box;
  }
  const message = el('p', null, 'Добавь программы в «Мой план» из ');
  const catalog = el('a', null, 'каталога');
  catalog.href = '#programs';
  message.append(catalog, '. Здесь будут общие экзамены, документы и сроки.');
  box.append(message);
  return box;
}

// Разделы вкладки «План». Неделя, Nero и «Я» стоят отдельно.
const PATH_SECTIONS = [['preparation', 'Подготовка', '#route/preparation'],
  ['applications', 'Заявки', '#route/applications'], ['works', 'Портфолио', '#route'],
  ['interview', 'Собеседование', '#route/interview']];
export function pathNav(current) {
  const navigation = el('nav', 'path-nav');
  navigation.setAttribute('aria-label', 'Разделы плана');
  for (const [id, title, href] of PATH_SECTIONS) {
    const link = el('a', null, title);
    link.href = href;
    if (id === current) link.setAttribute('aria-current', 'page');
    navigation.append(link);
  }
  // Ряд шире телефона: без прокрутки текущий раздел остался бы за краем.
  // Меряем после вставки в страницу — её делает тот, кто позвал.
  queueMicrotask(() => {
    const here = navigation.querySelector('[aria-current]');
    if (here) navigation.scrollLeft = here.offsetLeft - navigation.offsetLeft - (navigation.clientWidth - here.offsetWidth) / 2;
  });
  return navigation;
}

// Ответы, цели и данные: короткие пути к тому, что человек вводил сам.
function mineBlock() {
  const box = el('div', 'file-card');
  box.append(el('h3', null, 'Ответы и данные'));
  for (const [title, href] of [['Ответы анкеты', '#me/profile'], ['Цели и заявки', '#route/applications'], ['Конфиденциальность', 'privacy.html']]) {
    const item = el('a', 'button button-quiet', title);
    item.href = href;
    box.append(item);
  }
  const erase = el('button', 'link-button danger', 'Удалить данные с этого устройства');
  erase.type = 'button';
  // Само удаление одно на весь сайт: раскрытие в подвале с кнопкой и подтверждением.
  erase.addEventListener('click', () => {
    const cleanup = document.querySelector('.data-cleanup');
    if (!cleanup) return;
    cleanup.open = true;
    cleanup.scrollIntoView({ block: 'center' });
    cleanup.querySelector('button')?.focus({ preventScroll: true });
  });
  box.append(erase);
  return box;
}

// Тема и справка. Нажатие на кнопку темы слушает js/theme.js, он же меняет подпись.
function settingsBlock() {
  const box = el('div', 'file-card');
  box.append(el('h3', null, 'Вид и справка'));
  const theme = el('button', 'button button-quiet', document.documentElement.dataset.theme === 'dark' ? 'Светлая тема' : 'Тёмная тема');
  theme.type = 'button';
  theme.dataset.themeToggle = '';
  box.append(theme);
  for (const [title, href] of [['Вопросы и ответы', 'faq.html'], ['Словарь приёма', 'glossary.html']]) {
    const item = el('a', 'button button-quiet', title);
    item.href = href;
    box.append(item);
  }
  return box;
}

const openedGoals = new Set();
export function routeSection(hash) {
  const section = hash.split('/')[1];
  return ['nero', 'preparation', 'applications', 'interview', 'files', 'recommenders', 'essays', 'exam-course'].includes(section) ? section : 'works';
}

function essayLane(route, props) {
  const { handlers } = props;
  const fallback = Object.fromEntries(route.goals.flatMap(goal => route.steps.some(step =>
    isTaskForGoal(step, goal.id) && essayRequirement(`${step.title} ${step.conditionText ?? ''}`))
    ? [[goal.id, props.details?.programs?.[goal.id]?.source ?? {}]] : []));
  return renderEssays(route.goals,props.essays??{},handlers.onRetry,{ today: props.today, fallback,
    onSaveVersion: handlers.onSaveEssayVersion, onVersionSaved: handlers.onEssayVersionSaved });
}

export function renderRoute(root, props) {
  const { programs, route, planIds, tracks, status, loading, handlers } = props;
  if (renderApplicationNotes(root, props)) return;
  if (renderBragSheet(root, props)) return;
  forgetBragSheetView(root);
  if (renderSpotlight(root, props)) return;
  forgetSpotlightView(root);
  const section = routeSection(location.hash);
  const selectedExam = section === 'exam-course' ? location.hash.split('/')[2] ?? '' : '';
  const currentCourse = section === 'exam-course' && root.querySelector('[data-exam-diagnostic]');
  // Догрузка данных не должна закрыть форму, пока человек решает пробные задания.
  const examGoals = section === 'exam-course' ? examCourseTargets(props) : null;
  const courseContext = JSON.stringify(examGoals);
  if (currentCourse?.dataset?.examDiagnostic === selectedExam
      && (currentCourse.matches(':focus-within') || currentCourse.dataset.courseContext === courseContext)) return;
  root.textContent = '';
  root.dataset.layer = section;
  // «Я» и Nero — отдельные разделы сайта, разделов плана над ними нет.
  if (!['files', 'nero'].includes(section)) root.append(pathNav(section));
  // Вкладка Nero: наставник недели, чат и куда ещё зовут Nero (js/nero/mentor-view.js).
  if (section === 'exam-course') {
    const panel = renderExamDiagnostic({ selected: selectedExam, study: props.study, routeState: props.routeState,
      today: props.today, goals: examGoals, findWithoutExam: (test, id) => optionsWithoutExam(test, props, id) });
    panel.dataset.courseContext = courseContext;
    root.append(panel);
    return;
  }
  if (section === 'nero') {
    renderNero(root, props);
    return;
  }
  // «Собери факты» — справочник: в «Подготовке» он стоит после дел, чтобы первый шаг был на первом экране.
  let materials=null;
  if(section==='preparation') {
    materials=el('section','route-phase');materials.append(el('h3',null,'Собери факты для заявки'));
    const course = el('a', null, 'Пройти самопроверку к экзамену');
    course.href = '#route/exam-course';
    const courseRow = el('p', 'route-detail');
    courseRow.append(course, ' · Короткая проба и курс под свои часы.');
    materials.append(courseRow);
    const essays = el('a', null, 'Открыть курсы эссе');
    essays.href = '#route/essays';
    const essayRow = el('p', 'route-detail');
    essayRow.append(essays, ' · Разбери свой тип текста.');
    materials.append(essayRow);
    for(const [id,title,description] of [['stories','Банк историй','Случаи для эссе, рекомендаций и интервью.'],['school','Сведения о школе','Шкала оценок, выпуск и другие факты для форм.'],['recommenders','Рекомендации','Кого попросить написать письмо.']]) {
      const line=el('p','route-detail'),link=el('a',null,title);link.href=`#route/${id}`;line.append(link,` · ${description}`);materials.append(line);
    }
  }
  if (section === 'works') {
    root.append(renderPortfolioSteps(props));
    return;
  }
  if (section === 'recommenders') {
    const panel = renderRecommenders(props);
    root.append(panel ?? emptyNotice({ prepared: [], failed: !loading && planIds.length > 0, onRetry: handlers.onRetry }));
    return;
  }
  if (section === 'interview') {
    let programId = '';
    try { programId = decodeURIComponent(location.hash.split('/')[2] ?? ''); } catch { /* битая ссылка — репетиция без программы */ }
    const goals = (props.routeState?.goals ?? []).map(id => programs.find(item => item.id === id)).filter(Boolean)
      .map(item => ({ id: item.id, name: item.name?.ru ?? item.id }));
    const program = programs.find(item => item.id === programId);
    const box = el('div');
    root.append(box);
    renderInterview(box, { programId: program ? programId : null, programName: program?.name?.ru ?? '', goals, today: props.today,
      getRouteState: handlers.getRouteState, onSave: handlers.onSaveInterview });
    return;
  }
  if (section === 'files') {
    if (handlers.renderAccount) root.append(handlers.renderAccount());
    const actions = actionsBlock(route, handlers, status);
    actions.prepend(mineBlock(), settingsBlock());
    root.append(actions);
    return;
  }

  if (loading) {
    const box = el('div', 'route-empty');
    box.append(el('p', null, 'Собираю маршрут…'));
    root.append(box);
    return;
  }

  if (section === 'essays') {
    const back = el('a', 'link-button', 'К подготовке');
    back.href = '#route/preparation';
    const lessons = el('section', 'route-phase');
    lessons.dataset.essayCourses = '';
    lessons.append(el('h3', null, 'Курсы эссе'), essayCourseGuide());
    root.append(back, lessons);
    const goals = route && essayLane(route, props);
    root.append(goals ?? el('p', 'route-detail', 'Тренироваться можно и без цели. Задание конкретного вуза здесь пока не показано.'));
    return;
  }

  if (!route) {
    if(section === 'applications') { const applications=renderApplications(props);if(applications)root.append(applications); }
    root.append(emptyNotice({ prepared: [], failed: planIds.length > 0, onRetry: handlers.onRetry }));
    if (materials) root.append(materials);
    const choose = el('button', 'button', 'Выбрать программы');
    choose.type = 'button';
    choose.addEventListener('click', handlers.onChooseGoals);
    for (const id of planIds.filter(id => !programs.some(program => program.id === id))) {
      const remove = el('button', 'button button-quiet', `Убрать недоступную цель: ${id}`);
      remove.type = 'button';
      remove.addEventListener('click', () => handlers.onRemoveGoal(id));
      root.append(remove);
    }
    root.append(choose);
    return;
  }

  // ——— цель и прогресс (левая колонка на широком экране) ———
  const main = el('div', 'route-main');
  const head = el('header', 'route-head');
  head.append(el('h3', 'route-goal-name', `Цели (${route.goals.length})`));
  for (const goal of route.goals) {
    // Строка цели — имя, срок и «Убрать». Покрытие, заметки и предупреждения
    // под раскрытием: восемь целей иначе занимают весь первый экран.
    const item = el('details', 'route-goal-actions');
    item.dataset.goal = goal.id;
    item.open = openedGoals.has(goal.id);
    item.addEventListener('toggle',()=>{if(item.isConnected){if(item.open)openedGoals.add(goal.id);else openedGoals.delete(goal.id);}});
    item.append(el('summary', null, goal.name));
    const open = el('button', 'link-button', goal.name);
    open.type = 'button';
    open.addEventListener('click', () => handlers.onOpen(goal.id));
    const remove = el('button', 'button button-small button-quiet', 'Убрать');
    remove.type = 'button';
    remove.setAttribute('aria-label', `Убрать ${goal.name} из целей`);
    remove.addEventListener('click', () => handlers.onRemoveGoal(goal.id));
    const sent = isSent(statusOf(props.routeState, goal.id).status);
    item.append(open, remove);
    if (!sent) {
      item.append(el('p', 'route-goal-meta', deadlineLine(goal)));
      if (section === 'applications') item.append(replacementPicker(goal, props));
    }
    item.append(statusRow(goal, route, props.routeState, handlers));
    const application=el('button','button button-small button-quiet','Материалы и ответ');application.type='button';application.addEventListener('click',()=>handlers.onOpenApplication(goal.id));item.append(application);
    item.append(interviewEntry(goal.id, { compact: true }));
    const spotlight = el('a', 'button button-small button-quiet', 'Собрать подборку');
    spotlight.href = `#${spotlightHash(goal.id)}`;
    item.append(spotlight);
    const more = el('details', 'route-more');
    more.append(el('summary', null, 'Что покрывает и что учесть'));
    more.append(el('p', 'route-goal-meta', coverageLine(goal.coverage)));
    if (!goal.prepared) more.append(el('p', 'route-detail', 'План подготовки для этой программы пока не готов. Сверь требования на её сайте.'));
    if (goal.note) more.append(el('p', 'route-goal-note', goal.note));
    item.append(more);
    if (!goal.conditionsLoaded) item.append(el('p', 'route-warn', 'Условия этой программы не загрузились. Нажми «Повторить» ниже.'));
    head.append(item);
  }
  if (planIds.length > route.goals.length) head.append(el('p', 'route-warn', 'Часть целей больше не найдена в каталоге. Их id сохранены в файле маршрута.'));
  for (const id of planIds.filter(id => !programs.some(program => program.id === id))) {
    const remove = el('button', 'button button-quiet', `Убрать недоступную цель: ${id}`);
    remove.type = 'button';
    remove.addEventListener('click', () => handlers.onRemoveGoal(id));
    head.append(remove);
  }
  if (section === 'applications') { const balance = balanceBlock(props, handlers); if (balance) head.append(balance); }
  const choose = el('button', 'link-button', 'Выбрать ещё программы →');
  choose.type = 'button';
  choose.addEventListener('click', handlers.onChooseGoals);
  head.append(choose);
  if (section === 'applications') {
    main.append(head);
    const applications = renderApplications(props);
    if(applications) main.append(applications);
    root.append(main);
    return;
  }
  const intro = el('header', 'section-heading');
  intro.append(el('h3', null, 'Что нужно для твоих целей'), el('p', null, 'Экзамены, документы и общий ход подготовки.'));
  if (props.weekly) {
    const week = el('a', 'link-button', 'К делам недели');
    week.href = '#week';
    intro.append(week);
  }
  main.append(intro);
  // Сначала сами программы и их сроки: ради чего все дела ниже.
  if (route.goals.length) {
    const targets = el('ul', 'plan-goals');
    for (const goal of route.goals) {
      const item = el('li');
      const open = el('a', null, shortName({ name: { ru: goal.name } }));
      open.href = `#program/${encodeURIComponent(goal.id)}`;
      const sent = isSent(statusOf(props.routeState, goal.id).status);
      item.append(open, el('span', 'route-goal-meta', sent ? 'Заявка отправлена' : deadlineLine(goal)));
      targets.append(item);
    }
    main.append(targets);
  }
  const preparing=hasPreparationGoals(route,props.routeState);

  if(preparing){
  const progress = el('progress', 'route-bar');
  progress.max = route.stats.total || 1;
  progress.value = route.stats.done;
  progress.setAttribute('aria-label', `Сделано ${route.stats.done} из ${route.stats.total}`);
  // Пустая полоска читается как поломка: показываем, когда что-то уже сделано.
  if (route.stats.done) main.append(progress);
  main.append(el('p', 'route-progress', `Сделано ${route.stats.done} из ${route.stats.total} · ${route.stats.percent}%`));

  const warn = conditionsWarn(route, handlers.onRetry);
  if (warn) main.append(warn);
  main.append(phaseBlock(route,{...handlers,tracks,zeroBudget:props.routeState?.planBudgetUsd===0}));
  const gaps = gapBlock(route);
  if (gaps) main.append(gaps);
  }

  // При готовой очереди недели не ведём второй список на экране подготовки.
  if (!props.weekly) main.append(weekBlock(route, handlers));
  const study = renderStudyPlan(props.study, props.routeState, props.today, handlers, Boolean(props.weekly));
  if (study) {
    const wrap = el('details', 'route-phase');
    wrap.append(el('summary', 'route-phase-title', 'Подготовка по неделям'));
    wrap.append(study);
    main.append(wrap);
  }
  root.append(main);

  // ——— разделы-справочники (правая колонка на широком экране) ———
  const side = el('div', 'route-side');
  if(!preparing){const archive=el('details','route-phase');archive.append(el('summary',null,'Подготовка до подачи · справка'),phaseBlock(route,{...handlers,tracks,zeroBudget:props.routeState?.planBudgetUsd===0}));side.append(archive);}
  const applyNotes = applyNotesBlock(route);
  if (applyNotes) side.append(applyNotes);
  const essays = essayLane(route, props);
  if (essays) side.append(essays);
  const recommenders=renderRecommenders(props);if(recommenders)side.append(recommenders);
  if (materials) side.append(materials);
  root.append(side);

}
