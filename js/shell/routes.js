// Новые адреса сайта (#plan, #me, #check) пока живут поверх нынешних экранов:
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

// Новый адрес → нынешний внутренний; всё остальное возвращается как есть.
export function toInternal(hash) {
  if (hash === '#check') return '#profile';
  if (hash === '#me' || hash.startsWith('#me/')) return '#route/files';
  if (hash === '#plan') return '#today';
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
  return '#today';
}

// Куда вести с пустого адреса: с целями остаётся «Сегодня» (пустой адрес),
// с ответами без целей — каталог, с работами без целей — «Мой план», вошедшего
// без единого ответа — на объяснение «С чего начать». Остальным пустой адрес показывает лендинг.
export function homeHash({ hasAnswers, hasGoals, hasWorks = false, signedIn = false }) {
  if (hasGoals) return '';
  if (hasAnswers) return '#programs';
  if (hasWorks) return '#today';
  return signedIn ? '#welcome' : '';
}
