// Раскладываем оценку работы по неделям, но не моделируем рост балла.
import { diagnosticCourse, diagnosticLabel, diagnosticScore, diagnosticSource, DIAGNOSTIC_FORMATS } from './exam-diagnostic.js';

const chooseByVersion = new Set(['DUOLINGO', 'HSK', 'TOPIK', 'JLPT', 'TESTDAF', 'TRYOS', 'GOETHE', 'TOEFL_IBT_2026']);
const genericRepeat = 'Выпиши ошибки. Возьми другие задания того же формата, не повторяй выученные ответы.';
const sampleNote = 'Это учебная проверка. Из доли верных ответов не выводи балл или уровень.';
const byPart = {
  G: 'Выпиши правило, которое поможет исправиться, и составь новое предложение.',
  L: 'Реши без пауз. По ключу и расшифровке найди пропущенные слова или неверные выводы.',
  M: 'Реши без подсказок. Для каждого промаха выпиши пропущенный шаг и проверь его на новой задаче.',
  Q: 'Запиши правило, связывающее фигуры или числа. Проверь, почему другие варианты не подходят.',
  R: 'Отметь строку, на которую опирается ответ. Найди её и для пропущенного вопроса.',
  RW: 'Выпиши, какой сигнал в тексте или правило объясняет правильный вариант.',
  S: 'Запиши ответ. Прослушай его и отметь, выполнил ли условия задания и был ли ответ понятен.',
  V: 'Выпиши незнакомые слова или кандзи вместе с примером. Вспомни их без подсказки.',
  W: 'Напиши ответ без образца. Затем проверь, выполнил ли все пункты задания, и исправь один недочёт.',
};

function sourcesFor(plan) {
  const course = diagnosticCourse(plan.test, plan.target);
  const source = diagnosticSource(plan.test, plan.target, plan.format);
  const guide = source.state === 'unavailable' ? source.alternate : source;
  const primary = { title: guide.title, url: guide.url, access: guide.note };
  return { course, primary, backup: source.state === 'unavailable' ? null : source.alternate };
}

function distribute(modules, minutes) {
  if (!minutes) return [];
  const units = minutes / 15;
  const weight = modules.reduce((sum, module) => sum + module.weight, 0);
  const shares = modules.map(module => {
    const exact = units * module.weight / weight;
    return { ...module, units: Math.floor(exact), fraction: exact % 1 };
  });
  const remaining = Math.round(units - shares.reduce((sum, module) => sum + module.units, 0));
  [...shares].sort((a, b) => b.fraction - a.fraction).slice(0, remaining).forEach(module => { module.units++; });
  // Даже в коротком плане первым должен попасть выбранный навык.
  if (!shares[0].units && shares.some(module => module.units > 0)) {
    shares.findLast(module => module.units > 0).units--;
    shares[0].units++;
  }
  return shares.filter(module => module.units).map(({ id, title, part, source, backup, units }) => ({ id, title, part, source, backup, note: byPart[part], minutes: units * 15 }));
}

export function weeklyExamCourse(plan) {
  if (!plan || !plan.weeks) return [];
  const { course, primary, backup } = sourcesFor(plan);
  const parts = plan.stages.find(stage => stage.id === 'practice')?.skills ?? [];
  const modules = parts.map(({ part, title }) => {
    const entry = course.modules.find(item => item.part === part);
    return { id: entry.id, title, part, source: chooseByVersion.has(plan.test) ? primary : entry.source,
      backup, weight: entry.minutes * (part === plan.focus ? 1.6 : 1) };
  });
  const exercise = plan.stages.find(stage => stage.id === 'practice')?.minutes ?? 0;
  const review = plan.stages.find(stage => stage.id === 'check')?.minutes ?? 0;
  const tasks = distribute(modules, exercise);
  // Одна контрольная, первые части можно выполнить раздельно. В выданном
  // пробнике разбивка не равна условиям настоящего теста.
  if (review) {
    const useWhole = ['SAT', 'DUOLINGO'].includes(plan.test) && review >= course.checkpoint.minutes
      && plan.weeklyMinutes >= review;
    const title = plan.test === 'JLPT' ? 'Контрольная по навыку, не пробник JLPT'
      : useWhole ? course.checkpoint.title : 'Контрольная: проверь себя на новых заданиях';
    tasks.push({ id: 'checkpoint', title, minutes: review, checkpoint: true, source: chooseByVersion.has(plan.test) ? primary : course.checkpoint.source,
      backup, note: useWhole ? course.checkpoint.check : `${sampleNote} ${genericRepeat}`,
      continuous: useWhole });
  }
  const weeks = [];
  let budget = plan.weeklyMinutes;
  for (const task of tasks) {
    let left = task.minutes;
    while (left) {
      if (!weeks.length || budget === 0) {
        weeks.push({ index: weeks.length + 1, minutes: 0, tasks: [] });
        budget = plan.weeklyMinutes;
      }
      const week = weeks.at(-1);
      const minutes = Math.min(budget, left);
      const divided = task.continuous && minutes < task.minutes;
      const full = task.continuous && !divided && left === task.minutes;
      week.tasks.push({ ...task, minutes, continuing: left < task.minutes,
        ...(left < task.minutes && !task.checkpoint ? { note: `Начни с задания, где ошибся. Затем возьми новое. ${task.note ?? ''}` } : {}),
        ...(task.checkpoint && !full && task.continuous ? {
          title: 'Контрольная: проверь себя на новых заданиях',
          note: `${sampleNote} Полный пробник пройди отдельно, если найдёшь достаточно времени.`,
        } : {}) });
      budget -= minutes;
      left -= minutes;
      week.minutes += minutes;
    }
  }
  return weeks;
}

export function comparisonOf(plan, value = {}) {
  if (!plan) return null;
  if (value.mark === 'needs-work') return { mark: 'needs-work', state: 'below', message: 'Задания пока даются трудно. Балл не измерен.' };
  if (value.mark === 'done') return { mark: 'done', state: 'unknown', message: 'Проверка отмечена. Достаточный балл пока не подтверждён.' };
  if (value.mark !== 'scored' || !diagnosticScore(plan.test, value.score) || DIAGNOSTIC_FORMATS[plan.test] && !plan.format) return null;
  const { score } = value;
  const upper = plan.test === 'DUOLINGO' ? value.upper : null;
  if (plan.test === 'DUOLINGO' && (!diagnosticScore(plan.test, upper) || upper < score)) return null;
  const target = plan.target;
  const state = target == null ? 'unknown'
    : score >= target ? 'meets' : upper == null || upper < target ? 'below' : 'uncertain';
  const observation = upper != null ? `Диапазон пробника: ${score}–${upper}.` : `Результат пробы: ${diagnosticLabel(plan.test, score)}.`;
  return { mark: 'scored', score, upper, state, message: [
    observation, { unknown: 'Нет установленной цели для сравнения.',
      meets: 'Проба достигла цели. Это не сертификат; сверь отдельные требования программы.',
      below: 'Проба ниже цели. Не отмечай требование вуза выполненным.',
      uncertain: 'Цель внутри диапазона. Не считай, что результат уже достаточен.' }[state],
  ].join(' ') };
}

export function nextCourseStep(plan, comparison, { daysAvailable, dateKind } = {}) {
  if (!comparison || !['below', 'uncertain'].includes(comparison.state)) return null;
  if (daysAvailable == null || dateKind === 'filing') return {
    extension: 'Сначала сверь дату экзамена, когда придёт результат и успеет ли он в вуз. Если есть запас, добавь неделю и повтори проверку.',
  };
  if (daysAvailable >= plan.weeks * 7 + 7) return {
    extension: 'Добавь неделю в том же темпе: повтори трудную часть и проверь её на новом варианте. Не рассчитывай на гарантированный рост балла.',
    minutes: plan.weeklyMinutes,
  };
  return { extension: 'Лишней недели до расчётной даты нет. Не оплачивай пересдачу, пока не проверишь даты и варианты подачи.' };
}
