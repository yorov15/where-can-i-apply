// Новые адреса сайта (#plan, #nero, #me, #check) пока живут поверх нынешних экранов:
// toInternal переводит новый адрес в тот внутренний, который уже умеет
// показывать приложение. Экраны не меняются. На этапах 3–5 строки таблицы
// переворачиваются: внутренними станут новые адреса, а старые будут вести на них.
//
// Чистые функции, покрыты тестом.

// Адрес материала плана → нынешний раздел «Моего пути».
const MATERIALS = {
  works: '#route/work',
  stories: '#route/stories',
  school: '#route/school',
  recommenders: '#route/recommenders',
};

// Первый раздел «Плана».
const PLAN = '#route/preparation';

// Новый адрес → нынешний внутренний; всё остальное возвращается как есть.
export function toInternal(hash) {
  if (hash === '#check') return '#profile';
  if (hash === '#me/profile') return hash;
  if (hash === '#me' || hash.startsWith('#me/')) return '#route/files';
  // «Неделя» сохраняет прежние адреса Главной.
  if (hash === '#week' || hash === '#welcome' || hash === '#start') return '#today';
  if (hash === '#nero') return '#route/nero';
  if (hash === '#plan') return PLAN;
  if (!hash.startsWith('#plan/')) return hash;

  const parts = hash.slice('#plan/'.length).split('/');
  if (parts[0] === 'goals') return '#route/applications';
  if (parts[0] === 'goal') {
    // id берём как есть, без перекодирования: его разбирает тот, кто им пользуется.
    if (parts[2] === 'interview' && parts[1]) return `#route/interview/${parts[1]}`;
    return '#route/applications';
  }
  if (parts[0] === 'materials') {
    if (parts.length === 1) return '#route';
    return Object.hasOwn(MATERIALS, parts[1]) ? MATERIALS[parts[1]] : '#route';
  }
  return PLAN;
}

const PLAN_HEADING = ['План', 'Мои цели и подготовка', 'Собери материалы, проверь сроки и следи за заявками.'];
const MATERIAL_HEADING = ['План', 'Материалы для заявок', 'Собери работы, сверь требования и подготовь материалы для выбранных программ.'];
const ROUTE_HEADINGS = {
  files: ['Я', 'Аккаунт и настройки', 'Ответы анкеты, резервная копия, тема и справка.'],
  nero: ['Помощник', 'Nero', 'ИИ-помощник объясняет программы, сроки и дела. Важное сверяй на сайте вуза.'],
  stories: ['План · Материалы', 'Материалы для заявок', 'Собери случаи из жизни для эссе, рекомендаций и интервью.'],
  school: ['План · Материалы', 'Материалы для заявок', 'Сохрани школьные данные, чтобы не вводить их в каждой заявке.'],
  recommenders: ['План · Материалы', 'Рекомендации', 'Запиши, кого попросить и о каких программах рассказать.'],
};

export function routeHeading(hash) {
  const section = hash.split('/')[1] ?? '';
  if (Object.hasOwn(ROUTE_HEADINGS, section)) return ROUTE_HEADINGS[section];
  return ['', 'needs', 'gaps', 'work', 'new', 'pack', 'spotlight'].includes(section) ? MATERIAL_HEADING : PLAN_HEADING;
}

// Номер показываем только на первом пути после явного открытия анкеты.
export function firstPathStep(screen, hash, { guiding, hasGoals }) {
  if (!guiding) return 0;
  if (screen === 'profile' && !hasGoals) return 1;
  if (screen === 'answer' || (screen === 'program' && hash.startsWith('#program/'))) return 2;
  if (hasGoals && screen === 'route' && hash === PLAN) return 3;
  if (hasGoals && screen === 'today' && (hash === '' || hash === '#today')) return 4;
  return 0;
}
