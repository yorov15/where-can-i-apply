// Единственный файл, который знает про поля формы. Читает и пишет
// профиль в той же форме, что описана в js/profile/profile.js.
import { emptyProfile, profileSummary, profileReady, profileConflict, rememberProfileProblem } from './profile.js';
import { SCORE_LIMITS, GPA_LIMITS, scoreProblem, gpaProblem, graduationYearProblem, birthDateProblem } from '../lib/limits.js';

// TOEFL_IBT — старая шкала 0–120 (сдан до 21 января 2026), TOEFL_IBT_2026 —
// новая шкала 1–6. Сохранённые раньше профили знают только первый, и
// это верно: до этой правки анкета принимала лишь баллы 0–120.
export const LANG_TESTS = [
  'IELTS', 'TOEFL_IBT', 'TOEFL_IBT_2026', 'DUOLINGO', 'PTE',
  'HSK', 'JLPT', 'TOPIK', 'TESTDAF', 'DSH', 'GOETHE',
];
export const EXAM_TESTS = ['SAT', 'ACT'];

const num = (v) => (v === '' || v == null ? null : Number(v));

const today = () => new Date().toISOString().slice(0, 10);

// Примеры ответа стоят под полем, а не внутри: число в пустом поле люди
// принимают за уже введённое значение. Год выпуска зависит от того, какой
// сейчас учебный год, поэтому пример считается, а не вписан в разметку.
export function graduationExample(day) {
  const year = Number(day.slice(0, 4)) + (Number(day.slice(5, 7)) >= 7 ? 1 : 0);
  return `Год, когда получишь аттестат. Сейчас в 11 классе — пиши ${year}, в 10-м — ${year + 1}.`;
}

export function gpaExample(scale, example) {
  const how = 'Сложи оценки за последнюю четверть и раздели на число предметов.';
  return scale === 'TJ_5' ? `${how} Например, оценки 5, 5, 4, 5, 4 → впиши 4.6.` : `${how} Например: ${example}.`;
}

// Редкие экзамены свёрнуты. Если среди них что-то отмечено или с ошибкой,
// блок раскрыт: спрятанный ответ человек не проверит.
const openMoreExams = (root) => {
  const more = root.querySelector('.more-exams');
  if (more && more.querySelector('input:checked, [aria-invalid]')) more.open = true;
};

// Что не так в анкете: список {name, message}. name — имя поля формы.
// Пустое поле не ошибка, ошибка — значение вне границ (js/lib/limits.js).
export function formProblems(root) {
  const f = root.elements;
  const found = [];
  const add = (name, message) => { if (message) found.push({ name, message }); };
  add('graduationYear', graduationYearProblem(num(f.graduationYear.value)));
  add('birthDate', birthDateProblem(f.birthDate.value, today()));
  if (!found.length) {
    const conflict = profileConflict({ birthDate: f.birthDate.value, graduationYear: num(f.graduationYear.value),
      schoolYears: num(f.schoolYears.value) });
    if (conflict) found.push({ name: 'birthDate', message: conflict, relational: true });
  }
  add('gpaValue', gpaProblem(num(f.gpaValue.value), f.gpaScale.value));
  for (const t of [...LANG_TESTS, ...EXAM_TESTS]) add(`score-${t}`, scoreProblem(t, num(f[`score-${t}`].value)));
  return found;
}

// Значение с ошибкой в профиль не попадает: ответ считается так, будто
// поле пустое, а не по числу, которого не бывает.
// Приоритеты лежат скрытыми полями, по одному на выбор, в порядке нажатий
// (js/catalog/priority.js). Порядок и есть приоритет, поэтому читается не значение
// поля, а список.
const ordered = (root, name) =>
  [...root.querySelectorAll(`input[type="hidden"][name="${name}"]`)].map((input) => input.value);

export function readForm(root) {
  const f = root.elements;
  const profile = emptyProfile();
  // Для сводки сохраняем обе части противоречия: иначе они выглядят
  // как незаполненное поле и непонятно, что поправить.
  const problems = formProblems(root);
  rememberProfileProblem(profile, problems.find(({ name }) => name === 'birthDate' || name === 'graduationYear')?.message);
  const bad = new Set(problems.filter(p => !p.relational).map(p => p.name));
  const clean = (name, value) => (bad.has(name) ? null : value);

  profile.citizenship = f.citizenship.value || null;
  profile.schoolCountry = f.schoolCountry.value || null;
  profile.schoolYears = num(f.schoolYears.value);
  profile.graduationYear = clean('graduationYear', num(f.graduationYear.value));
  profile.birthDate = clean('birthDate', f.birthDate.value || null);
  profile.gpa = { value: clean('gpaValue', num(f.gpaValue.value)), scale: f.gpaScale.value };

  profile.languageTests = LANG_TESTS
    .filter((t) => f[`has-${t}`].checked)
    .map((t) => ({ test: t, score: clean(`score-${t}`, num(f[`score-${t}`].value)) }));
  profile.exams = EXAM_TESTS
    .filter((t) => f[`has-${t}`].checked)
    .map((t) => ({ test: t, score: clean(`score-${t}`, num(f[`score-${t}`].value)) }));

  // Приоритеты уже прочитаны выше — здесь только поля анкеты.
  profile.priorityCountries = ordered(root, 'priorityCountry');
  profile.priorityMajors = ordered(root, 'priorityMajor');

  return profile;
}

// Границы полей берутся из limits.js: и подсказка мобильной клавиатуре, и
// стрелки в поле идут по настоящим значениям.
export function applyLimits(root) {
  const f = root.elements;
  for (const [test, limit] of Object.entries(SCORE_LIMITS)) {
    const input = f[`score-${test}`];
    input.min = limit.min;
    input.max = limit.max;
    input.step = limit.step;
  }
  const gpa = GPA_LIMITS[f.gpaScale.value] ?? GPA_LIMITS.TJ_5;
  f.gpaValue.min = gpa.min;
  f.gpaValue.max = gpa.max;
  f.gpaValue.step = 'any';
  const gpaNote = root.querySelector('#gpa-example');
  if (gpaNote) gpaNote.textContent = gpaExample(f.gpaScale.value in GPA_LIMITS ? f.gpaScale.value : 'TJ_5', gpa.example);
  const gradNote = root.querySelector('#grad-example');
  if (gradNote) gradNote.textContent = graduationExample(today());
  const year = today().slice(0, 4);
  f.birthDate.max = `${Number(year) - 10}-12-31`;
  f.birthDate.min = '1985-01-01';
}

// Красная рамка у неверного поля и одна строка объяснения в своём шаге.
export function paintProblems(root) {
  const problems = formProblems(root);
  const badNames = new Set(problems.map((p) => p.name));
  for (const input of root.querySelectorAll('input, select')) {
    if (badNames.has(input.name)) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }
  for (const step of root.querySelectorAll('.step')) {
    const note = step.querySelector('.field-error');
    if (!note) continue;
    note.textContent = problems
      .filter((p) => step.querySelector(`[name="${p.name}"]`))
      .map((p) => p.message)
      .join('. ');
  }
  openMoreExams(root);
  return problems;
}


// Ответы о приоритетах нужны маршруту даже до загрузки кнопок анкеты.
function writePriority(root, field, name, values) {
  const target = root.querySelector(field);
  if (!target) return;
  for (const input of target.querySelectorAll(`input[type="hidden"][name="${name}"]`)) input.remove();
  for (const value of new Set(values ?? [])) {
    const input = root.ownerDocument.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = value;
    target.append(input);
  }
}

export function writeForm(root, profile) {
  const f = root.elements;

  f.citizenship.value = profile.citizenship ?? '';
  f.schoolCountry.value = profile.schoolCountry ?? '';
  f.schoolYears.value = profile.schoolYears ?? '';
  f.graduationYear.value = profile.graduationYear ?? '';
  f.birthDate.value = profile.birthDate ?? '';
  f.gpaValue.value = profile.gpa?.value ?? '';
  f.gpaScale.value = profile.gpa?.scale ?? 'TJ_5';
  writePriority(root, '#priority-countries', 'priorityCountry', profile.priorityCountries);
  writePriority(root, '#priority-majors', 'priorityMajor', profile.priorityMajors);

  for (const t of [...LANG_TESTS, ...EXAM_TESTS]) {
    const got = [...(profile.languageTests ?? []), ...(profile.exams ?? [])].find((x) => x.test === t);
    f[`has-${t}`].checked = Boolean(got);
    f[`score-${t}`].value = got?.score ?? '';
  }
  applyLimits(root);
  paintProblems(root);
}

export function onProfileChange(root, handler) {
  const fire = () => {
    applyLimits(root);
    paintProblems(root);
    handler(readForm(root));
  };
  root.addEventListener('input', fire);
  root.addEventListener('change', fire);
}

// Анкета сворачивается в строку, когда главное уже заполнено, — и не
// сворачивается сама, пока человек печатает.
export function setupProfileBox({ box, summary, button, target }, profile) {
  box.open = !profileReady(profile);
  summary.textContent = profileSummary(profile);
  button.addEventListener('click', () => {
    box.open = false;
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
  });
  return {
    update(next) {
      summary.textContent = profileSummary(next);
    },
  };
}
