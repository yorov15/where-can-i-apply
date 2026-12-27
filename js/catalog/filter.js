// Поиск и фильтры каталога: норма текста, совпадение, порядок, счётчики.
// Чистые функции без DOM; экран — filter-view.js.

import { KIND_LABEL } from '../lib/kinds.js';
import { countryName } from '../lib/countries.js';
import { MAJOR_LABEL } from '../lib/majors.js';

// Регистр, «ё» и диакритика (Türkiye) не должны мешать поиску: разложение
// NFD отделяет значки от букв, и они отбрасываются с обеих сторон.
export const norm = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

// Страну набирают и по-английски (Korea), а несколько вузов — по-русски.
const countryEn = new Intl.DisplayNames(['en'], { type: 'region' });
const english = (code) => (/^[A-Z]{2}$/.test(code ?? '') ? countryEn.of(code) : '');
const ALIASES = [['KAIST', 'кайст'], ['POSTECH', 'постех'], ['Nazarbayev', 'назарбаев'], ['Harvard', 'гарвард'],
  ['Massachusetts Institute', 'мит'], ['Oxford', 'оксфорд'], ['Cambridge', 'кембридж'], ['Seoul National', 'сеульский'],
  ['Moscow Institute of Physics', 'физтех'], ['HSE University', 'вшэ'], ['ITMO', 'итмо'],
  ['Tokyo', 'токио'], ['Osaka', 'осака'], ['Toronto', 'торонто']];
const alias = (orig) => ALIASES.filter(([latin]) => orig.includes(latin)).map(([, ru]) => ru).join(' ');

// Слова, которыми школьники ищут специальности, помимо точных названий из MAJOR_LABEL.
// Только для явно размеченных направлений (не «any»), чтобы «медицина» не отдавала весь каталог.
const MAJOR_KEYWORDS = {
  cs: 'информатика it айти программирование компьютерные software data кибербезопасность',
  engineering: 'инженерия техника робототехника механика электроника строительство',
  natural: 'математика естественные биология химия физика биотехнологии экология',
  business: 'экономика бизнес финансы менеджмент маркетинг бухгалтерия управление',
  social: 'социальные право юриспруденция политика психология социология международные отношения',
  humanities: 'гуманитарные языки филология история журналистика лингвистика педагогика перевод',
  arts: 'искусство дизайн архитектура музыка кино театр графика анимация',
  medicine: 'медицина здоровье врач фармация стоматология биомедицина медсестра',
};

const majorList = (value) => (Array.isArray(value) ? value : typeof value === 'string' ? value.split(/\s+/).filter(Boolean) : []);

const majorSearchText = (majors) => majors
  .filter((key) => key !== 'any')
  .map((key) => `${MAJOR_LABEL[key] ?? ''} ${MAJOR_KEYWORDS[key] ?? ''}`)
  .join(' ');

const escapeRe = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Короткие латинские слова (it, cs, ai) не должны цепляться к «University» или «Italy».
function hasWord(haystack, word) {
  if (/^[a-z]{1,2}$/.test(word)) {
    return new RegExp(`(?:^|[^\\p{L}\\p{N}])${escapeRe(word)}(?:$|[^\\p{L}\\p{N}])`, 'u').test(haystack);
  }
  return haystack.includes(word);
}

// Только явный список принимаемых экзаменов: упоминание в тексте может быть запретом.
export const acceptsDuolingo = program => (program.eligibility?.language?.anyOf ?? []).some(option => option.test === 'DUOLINGO');

// У обеих статей отмечена помощь. Полное покрытие это не обещает.
export const hasStudyLivingAid = program => program.coverage?.tuition === true && program.coverage?.living === true;

export function matchesFilter(item, { query, bucket, country, major, kind, duolingo, noFee, studyLivingAid, deadline }) {
  if (bucket === 'plan' ? !item.plan : bucket !== 'all' && item.bucket !== bucket) return false;
  if (deadline === 'open' && !item.open) return false;
  if (deadline === 'soon' && !item.soon) return false;
  if (country && item.country !== country) return false;
  const majors = majorList(item.majors);
  if (major && !majors.includes(major)) return false;
  if (kind && item.kind !== kind) return false;
  if (duolingo && item.duolingo !== true) return false;
  if (noFee && item.feeFree !== true) return false;
  if (studyLivingAid && item.studyLivingAid !== true) return false;
  const words = norm(query ?? '').split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  // Тип, направление и базовые признаки карточки доступны через поиск.
  const names = `${item.title} ${item.orig ?? ''}`;
  const traits = [
    item.tuitionFree || item.studyLivingAid ? 'бесплатно грант стипендия' : '',
    item.langNoLimit ? 'без ielts без сертификата' : '',
  ].filter(Boolean).join(' ');
  const haystack = norm(`${names} ${alias(names)} ${countryName(item.country)} ${english(item.country)} ${KIND_LABEL[item.kind] ?? ''} ${majorSearchText(majors)} ${traits}`);
  if (words.length >= 2 && words.join(' ') === 'без ielts') return item.langNoLimit === true;
  return words.every((word) => hasWord(haystack, word));
}

// Порядок «сначала ближайший срок»: открытые сроки по дате, затем закрытые
// (по дате закрытия; оценка следующего набора порядок не меняет),
// в конце программы без срока. Внутри равных — прежний порядок (sort стабилен).
const deadlineRank = (item) => (!item.closes ? 2 : item.closed ? 1 : 0);

export function byDeadline(a, b) {
  const rank = deadlineRank(a) - deadlineRank(b);
  if (rank !== 0) return rank;
  return a.closes < b.closes ? -1 : a.closes > b.closes ? 1 : 0;
}

// Сколько карточек группы показывать сразу. Длинный список (94 и 99
// программы) превращал страницу в 50 000 пикселей прокрутки, а нужное человек
// находит поиском и фильтрами, которые сразу показывают всё найденное.
export const PAGE = 12;

export const pageLimit = (limit, filtered) => (filtered ? Infinity : limit);

export function bucketCounts(items, filters) {
  if (filters) items = items.filter(item => matchesFilter(item, { ...filters, bucket: 'all' }));
  const counts = { all: items.length, plan: 0, yes: 0, likely: 0, check: 0, no: 0 };
  for (const item of items) {
    // У гостевой карточки вердикта нет, её корзина — «all»: в «Все» она уже посчитана.
    if (item.bucket !== 'all') counts[item.bucket] += 1;
    if (item.plan) counts.plan += 1;
  }
  return counts;
}

export const DEADLINE_FILTER = { open: 'Приём идёт сейчас', soon: 'Закрывается за 30 дней' };
