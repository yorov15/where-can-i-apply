import { formatDate } from '../lib/format.js';
import { DIAGNOSTIC_KEY } from '../lib/config.js';
import { DIAGNOSTIC_TESTS, DIAGNOSTIC_FORMATS, READINESS, diagnosticLabel, diagnosticScore,
  diagnosticFocuses, diagnosticSource, normalizeDiagnostic, planExamCourse, DIAGNOSTIC_LEVELS, courseScale } from './exam-diagnostic.js';
import { weeklyExamCourse, comparisonOf, nextCourseStep } from './exam-course-v2.js';
import { localStorage } from '../lib/storage.js';

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};
const link = (text, href) => {
  const a = el('a', null, text);
  a.href = href;
  return a;
};
const names = { ...Object.fromEntries(DIAGNOSTIC_TESTS.map(test => [test, courseScale(test).name])),
  IELTS: 'IELTS Academic', TOEFL_IBT_2026: 'TOEFL iBT (формат с 21.01.2026)', DUOLINGO: 'Duolingo English Test', SAT: 'SAT Bluebook' };
const lower = input => input.value === '' ? null : Number(input.value);
const duration = (day, today) => day == null ? null : Math.round((Date.parse(day) - Date.parse(today)) / 86400000);
const ru = value => Number(value).toLocaleString('ru');
const time = minutes => minutes <= 60 ? `${minutes} мин` : `${Math.floor(minutes / 60)} ч${minutes % 60 ? ` ${minutes % 60} мин` : ''}`;

function readAnswers() {
  try {
    const raw = JSON.parse(localStorage.getItem(DIAGNOSTIC_KEY) ?? '{}');
    return Object.fromEntries(DIAGNOSTIC_TESTS.flatMap(test => {
      const entry = raw?.[test];
      const saved = normalizeDiagnostic(test, entry);
      return saved ? [[test, { ...saved, goalId: typeof entry?.goalId === 'string' ? entry.goalId : '',
        checkpoint: entry?.checkpoint ?? null }]] : [];
    }));
  } catch { return {}; }
}

function saveAnswer(test, inputs) {
  try {
    const all = readAnswers();
    localStorage.setItem(DIAGNOSTIC_KEY, JSON.stringify({ ...all, [test]: inputs }));
    return true;
  } catch { return false; }
}

function sourceLine(source) {
  const p = el('p', 'route-detail');
  const a = link(source.title, source.url);
  a.target = '_blank';
  // Пробные задания открываются отдельно. Не посылаем адрес страницы с ответами.
  a.rel = 'noopener noreferrer';
  a.dataset.examPracticeSource = source.state;
  p.append(a, ` · ${source.note}`);
  return p;
}

function practice(material) {
  const a = link(material.title, material.url);
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}

function showPlan(output, plan, { persisted, practiceLink, targetInfo, limit, savedCheckpoint, onSaveCheckpoint, withoutExam }) {
  output.replaceChildren();
  delete output.dataset.examCoursePlan;
  if (!plan) return;
  output.dataset.examCoursePlan = plan.test;
  output.dataset.weeks = plan.weeks;
  output.dataset.hours = plan.hours;
  const heading = el('h4', 'route-phase-title', 'Твой курс по неделям');
  heading.tabIndex = -1;
  output.append(heading, el('p', null, plan.aim), el('p', 'route-detail', plan.start));
  if (plan.weeks) {
    output.append(el('p', 'route-detail', `План: ${ru(plan.weeks)} нед. по ${ru(plan.hours)} ч в неделю. Оценка работы: ${time(plan.allocatedMinutes)}.`));
  } else {
    output.append(el('p', 'route-detail', 'До расчётной даты занятия не помещаются.'));
  }
  if (plan.trimmed) output.append(el('p', 'route-warn', `Полный цикл: примерно ${plan.recommendedWeeks} нед. ${plan.accessNote} Балл не гарантируется.`));
  else output.append(el('p', 'route-detail', plan.accessNote));
  if (targetInfo?.date) output.append(el('p', 'route-detail', targetInfo.dateKind === 'exam'
    ? `Расчётная дата последней тренировки: ${formatDate(targetInfo.date)}. Подтверди дату экзамена и срок результата отдельно.`
    : `Внешняя граница: подача ${formatDate(targetInfo.date)}. Результат может понадобиться раньше; последняя дата экзамена неизвестна.`));

  const weeks = weeklyExamCourse(plan);
  for (const week of weeks) {
    const card = el('details', 'route-more');
    card.dataset.examCourseWeek = week.index;
    card.open = week.index === 1;
    card.append(el('summary', null, `Неделя ${week.index} · ${time(week.minutes)}`));
    const rows = el('ul', 'route-gaps');
    for (const step of week.tasks) {
      const row = el('li', null, `${step.continuing ? 'Продолжи: ' : ''}${step.title} · ${time(step.minutes)}`);
      if (step.checkpoint) row.dataset.examCourseCheckpoint = '';
      row.append(el('br'), practice(step.source));
      if (step.source.access && step.id === week.tasks[0].id) row.append(el('small', 'route-detail', ` · ${step.source.access}`));
      if (step.backup && step.id === week.tasks[0].id) {
        row.append(el('br'), 'Если материал не открылся: ', practice(step.backup));
      }
      if (step.note) row.append(el('p', 'route-detail', step.note));
      rows.append(row);
    }
    card.append(rows);
    output.append(card);
  }
  const resourceButton = el('button', 'link-button', 'К материалам для пробы');
  resourceButton.type = 'button';
  resourceButton.addEventListener('click', () => practiceLink()?.focus());
  output.append(resourceButton, el('p', 'route-detail', persisted ? 'Самопроверка сохранена в этом браузере.'
    : 'Браузер не сохранил ответы. Расчёт останется только на этой странице.'));
  if (weeks.length || plan.target != null) output.append(checkpointForm(plan, targetInfo, limit, savedCheckpoint, onSaveCheckpoint, withoutExam));
}

const selectOf = (name, entries, value) => {
  const node = Object.assign(el('select'), { name });
  node.append(...entries.map(([k, label]) => Object.assign(el('option', null, label), { value: k })));
  node.value = value ?? '';
  return node;
};

function scoreField(test, name, value, blank) {
  const limit = courseScale(test);
  if (DIAGNOSTIC_LEVELS.includes(test)) {
    const levels = Array.from({ length: limit.max - limit.min + 1 }, (_, i) => limit.min + i);
    return selectOf(name, [['', blank], ...levels.map(n => [n, diagnosticLabel(test, n)])], value);
  }
  return Object.assign(el('input'), { name, type: 'number', min: limit.min, max: limit.max, step: limit.step,
    value: value ?? '', placeholder: blank });
}

function checkpointForm(plan, targetInfo, limit, saved, onSave, withoutExam) {
  const section = el('section', 'route-phase');
  section.append(el('h4', null, 'Записать результат контрольной'));
  const form = el('form');
  const choose = selectOf('checkpointState', [
    ['', 'Выбери результат'], ['needs-work', 'Пока трудно'], ['done', 'Сделал, сравнимого балла нет'],
    ['scored', 'Есть балл полного проверенного пробника'],
  ], saved?.mark);
  const mainLabel = el('label', 'route-detail', 'Чем закончилась контрольная? ');
  mainLabel.append(choose);
  const scoped = el('div');
  const result = scoreField(plan.test, 'checkpointScore', saved?.score, 'Нет результата');
  const resultLabel = el('label', 'route-detail', plan.test === 'DUOLINGO' ? 'Нижняя граница диапазона '
    : plan.test === 'TESTDAF' ? 'Самый низкий TDN из четырёх частей ' : 'Проверенный результат ');
  resultLabel.append(result);
  scoped.append(resultLabel);
  const upper = plan.test === 'DUOLINGO' ? scoreField(plan.test, 'checkpointUpper', saved?.upper, 'Нет результата') : null;
  if (upper) {
    const label = el('label', 'route-detail', 'Верхняя граница диапазона ');
    label.append(upper);
    scoped.append(label);
  }
  scoped.append(el('p', 'route-detail', 'Укажи только готовую оценку полного проверенного варианта того же формата. Не пересчитывай несколько заданий в балл.'));
  const save = el('button', 'button button-quiet', 'Сохранить контрольную');
  save.type = 'submit';
  const note = el('p', 'route-status');
  note.setAttribute('role', 'status');
  const summary = el('div');
  summary.dataset.examCourseNext = '';
  form.append(mainLabel, scoped, save, note);
  section.append(form, summary);
  const refresh = () => {
    scoped.hidden = choose.value !== 'scored';
    result.disabled = scoped.hidden;
    if (upper) upper.disabled = scoped.hidden;
  };
  choose.addEventListener('change', refresh);
  refresh();
  function renderSummary(compare) {
    summary.replaceChildren();
    if (!compare) return;
    summary.append(el('p', 'route-detail', compare.message));
    const decision = nextCourseStep(plan, compare, { daysAvailable: limit, dateKind: targetInfo?.dateKind });
    if (!decision) return;
    const routes = el('ul', 'route-gaps');
    routes.append(el('li', null, decision.extension));
    const alternatives = targetInfo?.alternatives ?? [];
    if (alternatives.length) {
      const row = el('li', null, 'Замена для этой цели: ');
      alternatives.forEach((item, i) => {
        if (i) row.append(', ');
        row.append(practice({ title: item.name, url: item.url }));
      });
      row.append('. Проверь факультет, нужный балл, формат, цену и сроки результата до оплаты.');
      routes.append(row);
    } else {
      routes.append(el('li', null, 'Пока нет подтверждённой замены для этой цели. Не считай другой тест равнозначным.'));
    }
    const other = el('li', null, 'Поищи программу без этого обязательного теста. Язык, деньги и сроки проверяй отдельно. ');
    const more = el('button', 'link-button', 'Показать варианты из каталога');
    more.type = 'button';
    const list = el('ul', 'route-gaps');
    more.addEventListener('click', () => {
      list.replaceChildren();
      const options = withoutExam();
      for (const p of options) {
        const row = el('li');
        row.append(link(p.name, `#program/${p.id}`), ' · ', practice({ title: 'Условия вуза', url: p.official }));
        list.append(row);
      }
      if (!options.length) list.append(el('li', null, 'Нет подтверждённых вариантов по сохранённым ответам. Заполни анкету или сверь больше программ.'));
      list.tabIndex = -1;
      list.focus();
    });
    other.append(more, list, link('В каталог', '#answer'));
    routes.append(other);
    summary.append(routes);
  }
  form.addEventListener('submit', event => {
    event.preventDefault();
    const input = { mark: choose.value, score: lower(result), upper: upper && lower(upper) };
    const compare = comparisonOf(plan, input);
    if (!compare) {
      note.textContent = 'Выбери результат. Для балла проверь шкалу, формат и обе границы диапазона, если они есть.';
      return;
    }
    const savedOk = onSave(compare);
    note.textContent = savedOk ? 'Контрольная сохранена в этом браузере.' : 'Контрольная показана, но браузер не сохранил результат.';
    renderSummary(compare);
  });
  renderSummary(saved);
  return section;
}

export function renderExamDiagnostic({ selected = '', study, routeState, today, goals = [], findWithoutExam = () => [] }) {
  const box = el('section', 'route-phase');
  box.dataset.examDiagnostic = selected;
  const intro = el('header', 'section-heading');
  intro.append(el('h3', null, 'Стартовый уровень и курс к экзамену'),
    el('p', null, 'За 10–15 минут проверь, с чего начать. Пара заданий не выдаёт балл или сертификат.'),
    link('К подготовке', '#route/preparation'));
  const flow = el('ol', 'route-gaps');
  for (const action of ['Выбери экзамен, цель и, где нужно, формат (2 мин).',
    'Открой бесплатный материал организатора. Реши несколько заданий без подсказок и сверь ответы (8–10 мин). Не нужно успеть закончить весь тест.',
    'Отметь, что получилось и сколько времени можешь выделять на этот экзамен (2–3 мин).']) flow.append(el('li', null, action));
  box.append(intro, flow, el('p', 'route-detail', 'Ответы остаются на этом устройстве. Если материал не открылся, так и отметь: план начнётся с ознакомления.'));
  const form = el('form');
  const select = (name) => Object.assign(el('select'), { name });
  const number = (name, props = {}) => Object.assign(el('input'), { type: 'number', name, ...props });
  const options = (field, values, current) => {
    field.replaceChildren();
    for (const [value, text] of values) field.append(Object.assign(el('option', null, text), { value }));
    if (values.some(([value]) => String(value) === String(current))) field.value = current;
  };
  const fieldRow = (caption, field, text = null) => {
    const p = el('p');
    const label = el('label', 'route-detail', `${caption} `);
    label.append(field);
    p.append(label);
    if (text) p.append(el('small', 'route-detail', text));
    return p;
  };
  const exam = select('exam');
  const saved = readAnswers();
  const defaultExam = DIAGNOSTIC_TESTS.includes(selected) ? selected
    : study?.active.find(({ plan }) => DIAGNOSTIC_TESTS.includes(plan.test))?.plan.test ?? 'IELTS';
  options(exam, DIAGNOSTIC_TESTS.map(test => [test, names[test]]), defaultExam);
  form.append(fieldRow('Какой экзамен?', exam));
  const setup = el('div');
  const resources = el('div');
  const questions = el('div');
  const output = el('section', 'route-week');
  output.hidden = true;
  const status = el('p', 'route-status');
  status.setAttribute('role', 'status');
  const submit = el('button', 'button button-quiet', 'Подобрать курс');
  submit.type = 'submit';
  form.append(setup, resources, questions, submit, status);
  box.append(form, output);

  function updateFields(goalChoice = null) {
    status.textContent = '';
    output.hidden = true;
    setup.replaceChildren();
    resources.replaceChildren();
    questions.replaceChildren();
    const test = exam.value;
    const record = saved[test];
    const context = study?.active.find(({ plan }) => plan.test === test);
    const targetGoals = goals.filter(goal => goal.exams[test]);
    const goalId = goalChoice ?? (targetGoals.some(goal => goal.id === record?.goalId) ? record.goalId
      : targetGoals.length === 1 ? targetGoals[0].id : '');
    const targetInfo = targetGoals.find(goal => goal.id === goalId)?.exams[test] ?? null;
    if (targetGoals.length) {
      const goal = selectOf('courseGoal', [['', 'Без привязки к программе'], ...targetGoals.map(item => [item.id, item.label])], goalId);
      goal.addEventListener('change', () => {
        updateFields(goal.value);
        setup.querySelector('[name="courseGoal"]')?.focus();
      });
      setup.append(fieldRow('Для какой программы?', goal));
    } else {
      setup.append(el('p', 'route-detail', 'Для этого экзамена нет подтверждённой связи с выбранной целью. Можно потренироваться; требования программы проверь отдельно.'));
    }
    const level = DIAGNOSTIC_LEVELS.includes(test);
    const field = (name, placeholder, value) => scoreField(test, name, value, placeholder);
    const maybeTarget = targetInfo?.target ?? (!targetGoals.length && diagnosticScore(test, context?.plan.target) ? context.plan.target : null);
    const prefill = record && goalChoice == null && (record.goalId || '') === goalId ? record.target : maybeTarget;
    const target = field('target', 'Не знаю', prefill);
    const format = select('format');
    const formats = DIAGNOSTIC_FORMATS[test];
    options(format, [['', 'Не знаю'], ...Object.entries(formats ?? {})], record?.format ?? '');
    setup.append(fieldRow(level ? 'Какой уровень нужен?' : 'Какой общий балл нужен?', target,
      test === 'TESTDAF' ? 'Укажи минимальный TDN для каждой части, не среднее. Можно оставить пустым.'
        : 'Если цель неизвестна, оставь пустым.'));
    if (targetInfo) {
      const proof = el('p', 'route-detail');
      proof.append(targetInfo.text ?? (targetInfo.suggested ? `${targetInfo.advisory ? 'Ориентир, не обязательный порог' : 'Записанный порог'}: ${targetInfo.suggested}. ` : 'Сверь порог и обязательные части. '),
        ' ', practice({ title: 'Правила программы', url: targetInfo.official }));
      setup.append(proof);
    }
    if (formats) setup.append(fieldRow('В каком формате сдаёшь?', format));
    const confidence = select('confidence');
    options(confidence, Object.entries(READINESS), record?.confidence ?? 'new');
    const focus = select('focus');
    const refreshSource = () => {
      const selectedTarget = diagnosticScore(test, lower(target)) ? lower(target) : null;
      const source = diagnosticSource(test, selectedTarget, format.value);
      resources.replaceChildren(sourceLine(source));
      if (source.alternate) resources.append(sourceLine(source.alternate));
      options(focus, [['', 'Пока не знаю'], ...diagnosticFocuses(test, selectedTarget).map(({ part, label }) => [part, label])],
        focus.value || record?.focus);
    };
    target.addEventListener('input', refreshSource);
    format.addEventListener('change', refreshSource);
    refreshSource();
    const maxHours = goalId && routeState?.hoursPerWeek || 15;
    const hours = number('hours', { min: 0.5, max: maxHours, step: 0.5, required: true,
      value: Math.min(maxHours, record?.hours ?? Math.max(0.5, Math.min(15, Math.floor((routeState?.hoursPerWeek || 3) / (study?.active.length || 1) * 2) / 2))) });
    const knownCurrent = !formats && test !== 'DUOLINGO' && diagnosticScore(test, context?.plan.current) ? context.plan.current : null;
    const starting = field('starting', level ? 'Нет сравнимого уровня' : 'Нет результата', record ? record.current : knownCurrent);
    const previous = el('details', 'route-more');
    previous.open = starting.value !== '';
    previous.append(el('summary', null, 'Есть прежний результат? (необязательно)'),
      el('p', 'route-detail', 'Впиши только известный результат полного пробника или сертификата того же формата и шкалы. Не выводи балл или уровень из нескольких заданий.'));
    if (test === 'DUOLINGO') previous.append(fieldRow('Нижняя граница диапазона', starting),
      fieldRow('Верхняя граница диапазона', field('upper', 'Нет результата', record?.upper)));
    else previous.append(fieldRow(level ? 'Известный уровень' : 'Известный общий балл', starting));
    questions.append(fieldRow('Как прошла короткая проба?', confidence), fieldRow('Что было труднее?', focus),
      fieldRow('Сколько часов в неделю на этот экзамен?', hours, ' Учитывай другие экзамены и школьные дела.'), previous);
    const inputOf = () => normalizeDiagnostic(test, { target: lower(target), current: lower(starting),
      upper: test === 'DUOLINGO' ? lower(form.elements.upper) : null, confidence: confidence.value, hours: Number(hours.value),
      focus: focus.value, format: format.value });
    const dateInfo = targetInfo ?? (context?.end && !context.plan.expectedDeadline ? { date: context.end, dateKind: 'exam' } : null);
    const available = duration(dateInfo?.date, today);
    const show = (inputs, persisted) => {
      const plan = planExamCourse({ test, ...inputs, daysAvailable: available });
      const existing = comparisonOf(plan, inputs.checkpoint ?? {});
      output.hidden = false;
      showPlan(output, plan, { persisted, practiceLink: () => resources.querySelector('a'), targetInfo: dateInfo, limit: available,
        savedCheckpoint: existing, onSaveCheckpoint(checkpoint) {
          saved[test] = { ...inputs, checkpoint };
          return saveAnswer(test, saved[test]);
        }, withoutExam: () => findWithoutExam(test, goalId) });
    };
    form.onsubmit = (event) => {
      event.preventDefault();
      const inputs = inputOf();
      if (!inputs || inputs.hours > maxHours) {
        status.textContent = test === 'DUOLINGO' ? 'Укажи обе границы диапазона от меньшей к большей или оставь обе пустыми.' : 'Проверь цель, результат и часы.';
        return;
      }
      const old = saved[test];
      const checkpoint = old?.goalId === goalId && old.format === inputs.format ? old.checkpoint : null;
      saved[test] = { ...inputs, goalId, checkpoint };
      const persisted = saveAnswer(test, saved[test]);
      show(saved[test], persisted);
      status.textContent = 'Курс подобран.';
      output.querySelector('h4')?.focus();
    };
    if (record && goalChoice == null && (record.goalId === goalId || !record.goalId && goalId)) {
      show({ ...record, goalId, target: lower(target), hours: Math.min(record.hours, maxHours),
        checkpoint: record.goalId === goalId ? record.checkpoint : null }, true);
    }
  }
  exam.addEventListener('change', () => updateFields());
  updateFields();
  return box;
}
