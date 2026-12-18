import { plural } from '../lib/format.js';
export const ESSAY_USAGE_KEY='nerio-essay-usage';
export const ESSAY_DEVICE_KEY='nerio-essay-device';
export const ESSAY_ERRORS={rate:'Лимит проверок исчерпан. Попробуй завтра.',off:'Проверка у Nero сейчас недоступна. Пользуйся чек-листом.',
  model:'Nero не дал отзыва, который прошёл проверку. Черновик остался в поле.',network:'Не получилось связаться. Черновик остался в поле.',
  storage:'В этом браузере проверка у Nero недоступна. Чек-лист работает.',restricted:'У этой программы есть ограничения на такую проверку.',invalid:'Вставь черновик длиной от 40 до 10 000 знаков.'};
const localDay=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
export async function essayAvailable(url,fetchImpl=fetch){
  if(!url)return false;
  try{const response=await fetchImpl(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode:'essay-status'}),signal:AbortSignal.timeout(10000)});
    return response.ok&&(await response.json()).available===true;}catch{return false;}
}
export function essayUsage(storage=localStorage,today=localDay()) {
  try{const raw=JSON.parse(storage.getItem(ESSAY_USAGE_KEY)??'null');return raw?.day===today&&Number.isInteger(raw.count)&&raw.count>=0?Math.min(3,raw.count):0;}catch{return 0;}
}
// Дешёвая проверка перед отправкой: почта, телефон, ссылка или ник в тексте.
// Имена так не найти, поэтому о них просто напоминаем.
export function draftContacts(text) {
  const mail=/[^\s@]+@[^\s@]+\.[^\s@]{2,}/g,found=[];
  let value=String(text??'');
  if(mail.test(value))found.push('почта');
  value=value.replace(mail,' ');
  if((value.match(/\+?\d[\d\s().-]{7,}\d/g)??[]).some(match=>(match.match(/\d/g)??[]).length>=9))found.push('телефон');
  if(/https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|ru|org|net|edu|tj|io|me|uz|kz|kg|info)\b/i.test(value))found.push('ссылка');
  if(/(?:^|\s)@[a-z0-9_]{4,}/i.test(value))found.push('ник');
  return found;
}
export function draftSize(text) {return {words:text.trim()?text.trim().split(/\s+/u).length:0,characters:Array.from(text).length,bytes:new TextEncoder().encode(text).length};}
// Границы берём только из данных программы: words/characters/bytes проверены
// сборкой по цитате снимка (tools/essays.py). Нет поля — счётчик без границы.
export function essayCount(text,item={}) {
  const n=draftSize(text),words=item.words??{},limits=[];
  // «из N» — всегда родительный падеж множественного числа: «из 300 знаков».
  const part=(value,max,forms)=>max?`${value} из ${max} ${forms[2]}`:`${value} ${plural(value,...forms)}`;
  const parts=[part(n.words,words.max,['слово','слова','слов']),part(n.characters,item.characters,['знак','знака','знаков'])];
  if(item.bytes)parts.push(part(n.bytes,item.bytes,['байт','байта','байт']));
  if(words.min)limits.push(`от ${words.min} слов`);if(words.max)limits.push(`до ${words.max} слов`);
  if(item.characters)limits.push(`до ${item.characters} знаков`);if(item.bytes)limits.push(`до ${item.bytes} байт`);
  const over=n.words>(words.max??Infinity)||n.characters>(item.characters??Infinity)||n.bytes>(item.bytes??Infinity);
  const under=!over&&n.words>0&&n.words<(words.min??0);
  const line=parts.join(' · ')+(limits.length?`. По источнику: ${limits.join(', ')}.`:'')
    +(over?' Объём превышает лимит.':under?' Пока меньше минимума.':'');
  return {text:line,over,under};
}
export async function askEssay({programId,essayId,draft},{url,storage=localStorage,locks=navigator.locks,fetchImpl=fetch,today=localDay(),randomId=()=>crypto.randomUUID()}={}) {
  const fail=kind=>{const error=new Error(kind);error.kind=kind;throw error;};
  if(typeof draft!=='string'||draft.trim().length<40||draft.length>10000)fail('invalid');
  if(!url)fail('off');
  if(!locks?.request)fail('storage');
  return locks.request('nerio-essay-check',async()=>{
    let deviceId;
    try{
      const count=essayUsage(storage,today);if(count>=3)fail('rate');
      deviceId=storage.getItem(ESSAY_DEVICE_KEY)||randomId();storage.setItem(ESSAY_DEVICE_KEY,deviceId);
      // Reserve before sending, so reloads and simultaneous tabs cannot issue
      // a fourth request. Failed requests also consume one daily attempt.
      const value=JSON.stringify({day:today,count:count+1});storage.setItem(ESSAY_USAGE_KEY,value);
      if(storage.getItem(ESSAY_USAGE_KEY)!==value)fail('storage');
    }catch(error){if(error.kind)throw error;fail('storage');}
    // Функция ждёт модель до 42 с и живёт до 50 (vercel.json): браузер ждёт столько же.
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),50000);
    try{
      const response=await fetchImpl(url,{method:'POST',headers:{'Content-Type':'application/json'},signal:controller.signal,
        body:JSON.stringify({mode:'essay',programId,essayId,draft,deviceId})});
      if(!response.ok){let error;try{error=(await response.json()).error;}catch{}
        fail(response.status===429?'rate':response.status===403?'restricted':error==='off'?'off':response.status===400?'invalid':'model');}
      const value=await response.json(),keys=['response','structure','questions'];
      if(!value?.feedback||!keys.every(key=>Array.isArray(value.feedback[key])&&value.feedback[key].length>=1&&value.feedback[key].length<=3
        &&value.feedback[key].every(line=>typeof line==='string'&&line.length<=350)))fail('model');
      return value.feedback;
    }catch(error){if(error.kind)throw error;fail('network');}finally{clearTimeout(timer);}
  });
}

// Год на форме — это набор, а не дата проверки страницы. Старую форму не
// выдаём за задание текущего цикла, даже если ссылка ещё открывается.
export function essayRequirement(text) {
  return /эссе|essay|мотивационно[её] письм|personal statement|statement of purpose|личное заявлени|личное письмо/iu.test(text ?? '');
}

// A conditional scholarship or course must not be promoted to one required
// essay for all applicants. Mixed required/optional fields remain a checklist.
export function essayScope(text) {
  if (!essayRequirement(text)) return 'mention';
  if (/прошл(?:ый|ого|ом) (?:цикл|год)|конкурс 2026\/27|следующий набор не объявлен|прошлогодн/iu.test(text)) return 'historical';
  if (/одно обязательно|обязательн\p{L}*[^.]{0,55}(?:необязательн|по желанию)|учащиеся.*должны[^.]{0,50}(?:необязательн|по желанию)/iu.test(text)) return 'required';
  if (/необязательн|по желанию|не требу[ею]тся|не нужен|нет дополнительного|дополнительного эссе[^.]{0,35}нет|not required|optional/iu.test(text)) return 'optional-or-none';
  if (/если|только|некоторы|в зависимости|зависит от|для медицин|отдельн(?:ых|ые) программ|по отдельным программам|подающ\p{L}* на|поступающ\p{L}* на|при наличии|if invited|depending on|only for/iu.test(text)) return 'conditional';
  return 'required';
}

export function essayOutline(spec, today) {
  const cycle = spec?.essayCycle;
  const year = Number(today?.slice(0, 4));
  const verified = Boolean(cycle?.year && year <= cycle.year);
  return { verified, cycle, count: verified ? cycle.count : null,
    items: verified ? spec.essays ?? [] : [], policy: spec?.essayPolicy ?? null };
}

export function essayCourseStages(spec, today) {
  const outline = essayOutline(spec, today);
  const verified = outline.items.some(item => !item.guidanceOnly && item.prompt || item.excerpt);
  return [
    { id: 'choose', title: 'Выбери тему и свой пример', minutes: 15,
      hint: verified ? 'Выбери задание своего направления и один реальный пример из своего опыта.'
        : 'Сначала сверь действующую форму. Пока задание не подтверждено, не угадывай тему и объём.' },
    { id: 'draft', title: 'Напиши черновик своим голосом', minutes: 25,
      hint: 'Пиши сам по действующему заданию. Если формы ещё нет, отложи черновик до её появления.' },
    { id: 'revise', title: 'Поправь ответ по заданию', minutes: 15,
      hint: 'Сверь каждый абзац с вопросом, язык и объём. Исправь то, что отвлекает от ответа.' },
    { id: 'final', title: 'Сверь финальную версию в форме', minutes: 10,
      hint: 'Проверь комплект, формат и объём и сохрани окончательный текст. Эта отметка не отправляет заявку.' },
  ];
}

// Черновики живут только в памяти вкладки. main очищает их при выходе или
// сбросе без загрузки модуля экрана и без записи в хранилище.
const drafts = new Map();
export function essayDraft(goalId, itemId) {
  const key = `${goalId}:${itemId}`;
  if (!drafts.has(key)) drafts.set(key, { text: '', checks: [] });
  return drafts.get(key);
}
export function clearEssayDrafts() { drafts.clear(); }
