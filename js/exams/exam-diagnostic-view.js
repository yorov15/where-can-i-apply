import { SCORE_LIMITS } from '../lib/limits.js';
import { DIAGNOSTIC_KEY } from '../lib/config.js';
import { DIAGNOSTIC_TESTS, DIAGNOSTIC_FORMATS, READINESS, diagnosticLabel, diagnosticScore,
  diagnosticFocuses, diagnosticSource, normalizeDiagnostic, planExamCourse } from './exam-diagnostic.js';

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
const names = { ...Object.fromEntries(DIAGNOSTIC_TESTS.map(test => [test, SCORE_LIMITS[test].name])),
  IELTS: 'IELTS Academic', TOEFL_IBT_2026: 'TOEFL iBT (формат с 21.01.2026)', DUOLINGO: 'Duolingo English Test', SAT: 'SAT Bluebook' };
const lower = input => input.value === '' ? null : Number(input.value);
const duration = (day, today) => day == null ? null : Math.round((Date.parse(day) - Date.parse(today)) / 86400000);
const ru = value => Number(value).toLocaleString('ru');

function readAnswers() {
  try {
    const raw = JSON.parse(localStorage.getItem(DIAGNOSTIC_KEY) ?? '{}');
    return Object.fromEntries(DIAGNOSTIC_TESTS.flatMap(test => {
      const saved = normalizeDiagnostic(test, raw?.[test]);
      return saved ? [[test, saved]] : [];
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

function showPlan(output, plan, persisted, practiceLink) {
  output.replaceChildren();
  delete output.dataset.examCoursePlan;
  if (!plan) return;
  output.dataset.examCoursePlan = plan.test;
  output.dataset.weeks = plan.weeks;
  output.dataset.hours = plan.hours;
  const heading = el('h4', 'route-phase-title', 'Твой курс');
  heading.tabIndex = -1;
  output.append(heading, el('p', null, plan.aim), el('p', 'route-detail', plan.start));
  if (plan.weeks) {
    output.append(el('p', 'route-detail', `План: ${ru(plan.weeks)} нед. по ${ru(plan.hours)} ч в неделю. Оценка работы: ${ru(plan.allocatedMinutes / 60)} ч.`));
  } else {
    output.append(el('p', 'route-detail', 'До расчётной даты занятия не помещаются.'));
  }
  if (plan.trimmed) output.append(el('p', 'route-warn', `Полный цикл: примерно ${plan.recommendedWeeks} нед. ${plan.accessNote} Балл не гарантируется.`));
  else output.append(el('p', 'route-detail', plan.accessNote));
  const stages = el('ol', 'route-gaps');
  for (const stage of plan.stages) {
    const weeks = stage.firstWeek === stage.lastWeek ? `Неделя ${stage.firstWeek}` : `Недели ${stage.firstWeek}–${stage.lastWeek}`;
    const row = el('li', null, `${weeks}: ${stage.title} · ${ru(stage.minutes / 60)} ч`);
    row.append(el('p', 'route-detail', stage.detail));
    if (stage.skills?.length) {
      const work = el('details', 'route-more');
      work.append(el('summary', null, 'Упражнения по порядку'));
      const skills = el('ul', 'route-gaps');
      for (const skill of stage.skills) skills.append(el('li', null, skill.title));
      work.append(skills);
      row.append(work);
    }
    stages.append(row);
  }
  if (stages.childElementCount) output.append(stages);
  const practice = el('button', 'link-button', 'К материалам для пробы');
  practice.type = 'button';
  practice.addEventListener('click', () => practiceLink()?.focus());
  output.append(practice);
  output.append(el('p', 'route-detail', persisted ? 'Самопроверка сохранена в этом браузере.' : 'Браузер не сохранил ответы. Расчёт останется только на этой странице.'));
}

export function renderExamDiagnostic({ selected = '', study, routeState, today }) {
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

  function updateFields() {
    status.textContent = '';
    output.hidden = true;
    setup.replaceChildren();
    resources.replaceChildren();
    questions.replaceChildren();
    const test = exam.value;
    const record = saved[test];
    const context = study?.active.find(({ plan }) => plan.test === test);
    const limit = SCORE_LIMITS[test];
    const numberProps = { min: limit.min, max: limit.max, step: limit.step };
    const level = ['JLPT', 'HSK', 'TOPIK'].includes(test);
    const field = (name, placeholder, value) => {
      if (level) {
        const levels = Array.from({ length: limit.max }, (_, i) => i + 1);
        const node = select(name);
        options(node, [['', placeholder], ...levels.map(n => [n, diagnosticLabel(test, n)])], value ?? '');
        return node;
      }
      return number(name, { ...numberProps, value: value ?? '', placeholder });
    };
    const maybeTarget = diagnosticScore(test, context?.plan.target) ? context.plan.target : null;
    const prefill = record ? record.target : maybeTarget;
    const target = field('target', 'Не знаю', prefill);
    const format = select('format');
    const formats = DIAGNOSTIC_FORMATS[test];
    options(format, [['', 'Не знаю'], ...Object.entries(formats ?? {})], record?.format ?? '');
    setup.append(fieldRow(level ? 'Какой уровень нужен?' : 'Какой общий балл нужен?', target,
      prefill != null && prefill === maybeTarget && !record
        ? ' Взято из выбранной программы. Если целей несколько, сверь требования каждой.' : ' Если цель неизвестна, можно оставить пустым.'));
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
    const hours = number('hours', { min: 0.5, max: 15, step: 0.5, required: true,
      value: record?.hours ?? Math.max(0.5, Math.min(15, Math.floor((routeState?.hoursPerWeek || 3) / (study?.active.length || 1) * 2) / 2)) });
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
    const available = duration(context?.end, today);
    form.onsubmit = (event) => {
      event.preventDefault();
      const inputs = inputOf();
      if (!inputs) {
        status.textContent = test === 'DUOLINGO' ? 'Укажи обе границы диапазона от меньшей к большей или оставь обе пустыми.' : 'Проверь цель, результат и часы.';
        return;
      }
      const persisted = saveAnswer(test, inputs);
      saved[test] = inputs;
      output.hidden = false;
      showPlan(output, planExamCourse({ test, ...inputs, daysAvailable: available }), persisted, () => resources.querySelector('a'));
      status.textContent = 'Курс подобран.';
      output.querySelector('h4')?.focus();
    };
    if (record) {
      output.hidden = false;
      showPlan(output, planExamCourse({ test, ...record, daysAvailable: available }), true, () => resources.querySelector('a'));
    }
  }
  exam.addEventListener('change', updateFields);
  updateFields();
  return box;
}
