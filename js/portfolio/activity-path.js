// Учебные ориентиры Nerio, не требования вуза и не данные об ученике.
import { ageAt, daysSince } from '../lib/dates.js';
import { deadlineSchedule } from '../lib/deadline.js';
import { isSent, statusOf } from '../lib/goal-status.js';

export const ACTIVITY_PATH_KEY = 'nerio-activity-path-v1';
export const ACTIVITY_DESTINATIONS = [['US','США'],['KR','Южная Корея'],['both','США и Южная Корея']];
export const ACTIVITY_TRACKS = [['project','Небольшой свой проект'],['school','Помощь с учебной темой'],['experience','Занятие, которое я уже делаю']];
export const ACTIVITY_WEEKS = [[12,'Около 3 месяцев (12 недель)'],[24,'Около 6 месяцев (24 недели)']];
export const ACTIVITY_MINUTES = [[30,'30 минут'],[60,'1 час'],[90,'1 час 30 минут'],[120,'2 часа']];
const ids = ['choose','try','check','wrap'];
const contains = (options, value) => options.some(([id]) => id === value);
const validDay = day => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)
  && Number.isFinite(Date.parse(`${day}T00:00:00Z`)) && new Date(`${day}T00:00:00Z`).toISOString().slice(0,10) === day;

export function normalizeActivity(input) {
  const { destination, track, weeks, minutes, access } = input ?? {};
  if (!contains(ACTIVITY_DESTINATIONS,destination) || !contains(ACTIVITY_TRACKS,track)
    || !contains(ACTIVITY_WEEKS,weeks) || !contains(ACTIVITY_MINUTES,minutes)
    || !['alone','school'].includes(access)) return null;
  return { destination, track, weeks, minutes, access };
}

export function activityConfigKey(input) {
  const cfg = normalizeActivity(input);
  return cfg ? Object.values(cfg).join(':') : null;
}

export function readActivityPath(storage) {
  try {
    const value = JSON.parse(storage.getItem(ACTIVITY_PATH_KEY) ?? 'null');
    const config = normalizeActivity(value?.config);
    if (value?.version !== 1 || !config || !Array.isArray(value.done) || !value.done.every(id => ids.includes(id))) return null;
    return { config, done: [...new Set(value.done)] };
  } catch { return null; }
}

export function writeActivityPath(storage, config, done) {
  config = normalizeActivity(config);
  if (!config || !Array.isArray(done) || !done.every(id => ids.includes(id))) return false;
  try {
    storage.setItem(ACTIVITY_PATH_KEY, JSON.stringify({version:1,config,done:[...new Set(done)]}));
    return true;
  } catch { return false; }
}

export function activityDestination(goals, profile) {
  const direct = goals.map(g => g?.hostCountry).filter(country => country === 'US' || country === 'KR');
  const chosen = direct.length ? direct : profile?.priorityCountries ?? [];
  return chosen.includes('US') && chosen.includes('KR') ? 'both' : chosen.includes('KR') ? 'KR' : 'US';
}

export const ACTIVITY_SOURCES = {
  commonApp: {
    label:'Common App: как описывать занятия',
    url:'https://www.commonapp.org/static/f45949473bb80a91c80aface729d83df/Approaching-Activities.pdf',
    text:'Common App предлагает вспомнить не только кружки: подходят реальная работа, обязанности дома и волонтёрство. Описывай свой вклад и фактическое время.',
  },
  gks: {
    label:'Study in Korea: руководство GKS-U 2027',
    url:'https://www.studyinkorea.go.kr/cmm/fms/FileDown.do?atchFileId=FILE_000000000673717&fileSn=1',
    text:'Для GKS-U 2027 копии наград и других подтверждений школьной деятельности необязательны, до пяти документов. У другого корейского вуза могут быть другие правила.',
  },
  technovation: {
    label:'Technovation: правила сезона 2026/27',
    url:'https://technovationchallenge.org/competition/',
  },
  submission: {
    label:'Technovation: команда и согласие',
    url:'https://technovationchallenge.org/submission-guidelines/',
  },
  daryn: {
    label:'Дарын: этапы олимпиады по лингвистике 2026/27',
    url:'https://daryn.kz/ru/resp-ol-lingvist/',
  },
};

const tracks = {
  project: {
    main:['Выбери один вопрос','Сделай первую версию','Проверь на примерах','Собери доказательства'],
    work:['Возьми знакомую проблему: например, как быстрее найти тему в своих конспектах или объяснить её одним листом. Опиши, что должно измениться.',
      'Собери один небольшой макет, таблицу или инструкцию из того, что есть. Сохрани первый вариант и запиши, что сделал сам.',
      'Пройди один и тот же сценарий несколько раз или сравни две версии. Запиши, где не сработало. Не выдавай несколько наблюдений за общий вывод.',
      'Исправь один слабый шаг. Сохрани две версии, свои наблюдения и объяснение, что тебе ещё не удалось проверить.'],
    small:'Возьми одну страницу или один сценарий. Кода, платных курсов и публикации не нужно.',
  },
  school: {
    main:['Выбери одну трудную тему','Сделай разбор','Проверь понятность','Собери короткий итог'],
    work:['Выбери школьную тему, которая у тебя самого когда-то вызывала вопросы. Сверь примеры с учебником.',
      'Сделай один лист: простое объяснение, свой пример и пару задач для самопроверки.',
      'Запиши, на каком шаге возникла путаница. Исправь объяснение и проверь новые примеры по источнику.',
      'Сохрани первый и исправленный листы. Опиши свой вклад и ограничения, не заявляя, что обучил людей, если этого не было.'],
    small:'Один пример и одна исправленная ошибка уже дают материал для разбора. Не нужно собирать группу.',
  },
  experience: {
    main:['Назови настоящее занятие','Веди короткие записи','Отдели вклад от догадок','Собери точное описание'],
    work:['Выбирай этот путь только если уже помогаешь дома, работаешь или занимаешься чем-то регулярно. Запиши одну настоящую обязанность.',
      'Раз в неделю отмечай, сколько времени ушло и что сделал именно ты. Ничего не меняй в жизни семьи ради красивой строки в анкете.',
      'Сверь записи с тем, что действительно происходило. Не ставь часы «на глаз» задним числом и не называй обычную помощь должностью.',
      'Подбери один точный пример своей ответственности. Если можешь подтвердить его, запиши чем. Не добавляй чужие имена, доходы или документы.'],
    small:'Источник — твои собственные события, не вымышленная новая активность. Если занятия нет, выбери свой проект.',
  },
};

function deadlineContext(goals, config, today, routeState) {
  if (!validDay(today)) return null;
  const targets = goals.filter(goal => goal && !isSent(statusOf(routeState,goal.id).status)
    && (config.destination==='both' ? ['US','KR'].includes(goal.hostCountry) : goal.hostCountry===config.destination));
  const dates = targets.map(goal => ({goal,schedule:goal.deadline?.confidence==='confirmed'
    ? deadlineSchedule(goal.deadline) : null}));
  const closed = schedule => schedule?.expired || (validDay(schedule?.day) && schedule.day < today);
  const upcoming = dates.filter(({schedule}) => validDay(schedule?.day) && !closed(schedule))
    .sort((a,b) => a.schedule.day.localeCompare(b.schedule.day))[0];
  if (!upcoming && targets.length && dates.every(({schedule}) => closed(schedule)))
    return { type:'after', text:'Подтверждённые сроки этих целей прошли. Не отправляй старую заявку. Работу можно начать для будущего набора; его даты проверяй отдельно.' };
  if (!upcoming && targets.length)
    return { type:'unknown', text:'Нет подтверждённого ближайшего срока для этих целей. Не считай, что успеешь к подаче: сверь даты у программ.' };
  if (upcoming && daysSince(today,upcoming.schedule.day) < config.weeks*7)
    return { type:'short', day:upcoming.schedule.day, clock:upcoming.schedule.clock, goal:upcoming.goal.id,
      text:'Весь курс до ближайшего срока не поместится. Сначала закрой обязательное для заявки. Для неё используй только уже сделанное; работу можешь продолжить позже.' };
  return null;
}

export function planActivity(input,{today=null,goals=[],hoursPerWeek,budgetUsd=null,routeState,currentWeek}={}) {
  const config = normalizeActivity(input);
  if (!config) return null;
  const total = Number.isFinite(hoursPerWeek) && hoursPerWeek>0 ? hoursPerWeek*60 : null;
  const available = total===null ? config.minutes : Math.min(config.minutes,Math.max(0,total-30));
  const ranges = config.weeks===12 ? [[1,2],[3,6],[7,9],[10,12]] : [[1,3],[4,10],[11,17],[18,24]];
  const chosen = tracks[config.track];
  const schedule = ids.map((id,i) => ({
    id, from:ranges[i][0], to:ranges[i][1], title:chosen.main[i], text:chosen.work[i],
  }));
  if (config.track!=='experience') {
    schedule[2].text += config.access==='school'
      ? ' Если учитель и школа согласны, покажи результат добровольцу; можешь проверить сам, если разрешения нет.'
      : ' Если работаешь один, пройди свою инструкцию с нуля; школа и чужие данные не нужны.';
  }
  return {
    config, available, reduced:available<config.minutes, schedule, small:chosen.small,
    focus:config.destination==='both' ? ['commonApp','gks'] : config.destination==='KR' ? ['gks'] : ['commonApp'],
    budget:budgetUsd===0 ? 'Бюджет нулевой: используй то, что есть дома или уже разрешено в школе.'
      : 'Выбери бесплатный вариант с тем, что уже есть. Не трать деньги на подписки, взносы и дипломы ради этой работы.',
    weekSpare:Number.isFinite(currentWeek?.budget)&&Number.isFinite(currentWeek?.minutes) ? Math.max(0,currentWeek.budget-currentWeek.minutes) : null,
    next:deadlineContext(goals,config,today,routeState),
  };
}

export function competitionNotes({profile={},today}={}) {
  const birth = profile.birthDate;
  const age = validDay(birth) ? ageAt(birth,'2027-08-01') : null;
  const blocked = age!==null && (age<8 || age>18);
  const finished = validDay(today) && today>'2027-03-12'; // точное время организатора ниже, не местный дедлайн
  const info = [{
    id:'technovation', title:'Technovation Challenge',
    timing: finished
      ? 'Регистрация сезона 2026/27 закончилась. Следующий набор здесь не подтверждён. Бесплатные учебные материалы можно использовать без конкурса.'
      : 'Сезон 2026/27: регистрация до 11 марта 2027, 23:59 UTC; проекты до 5 мая, 17:00 PDT (6 мая, 00:00 UTC). Проверь у организатора до участия.',
    eligibility: blocked ? 'По дате рождения в анкете ты вне опубликованного диапазона 8–18 лет. Учебные материалы открыты без участия.'
      : 'Возраст 8–18 лет по правилам сезона. Проверь возрастную группу и условия команды. Для подачи команда регистрируется и оформляет согласие родителя или опекуна по правилам.',
    sources:['technovation','submission'],
    note:'Участие бесплатное, но организатор не выдаёт технику. Учебная работа не обязана идти на конкурс.',
  }];
  if (profile.schoolCountry==='KZ') info.push({
    id:'daryn', title:'Дарын: школьная олимпиада по лингвистике',
    timing:'Опубликованные этапы 2026/27 прошли. Это ссылка для ориентира, не открытый набор. Даты следующего цикла уточни у школы.',
    eligibility:'Правила и отбор через школьные этапы смотри у организатора; школьный класс и участие не предполагаем по анкете.',
    sources:['daryn'], note:'Диплом не нужен, чтобы начать самостоятельную работу.',
  });
  return info;
}
