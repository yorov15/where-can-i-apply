import { planStepTitle, splitTitle } from '../lib/format.js';

const docText = step => step.conditionText ?? step.sourceTitle ?? step.title ?? '';
const sameTitle = input => input.toLowerCase().replaceAll('ё','е').replace(/[^\p{L}\p{N}]+/gu,' ').trim();

// Не превращает список или условную бумагу в общий вид документа. Важные
// оговорки и адресаты остаются в исходном тексте условия и отдельном действии.
const objects = [
  [/^(?:копия )?(?:страниц\p{L}* )?(?:заграничного )?паспорт\p{L}*(?=[^\p{L}]|$)/iu, 'Проверь копию паспорта'],
  [/^(?:копия )?(?:вида на жительство|карты иностранного резидента|действующего вида на жительство)/iu, 'Проверь копию вида на жительство'],
  [/^(?:копия )?свидетельств\p{L}* о рождении/iu, 'Подготовь копию свидетельства о рождении'],
  [/^(?:фото(?=[^\p{L}]|$)|фотография(?=[^\p{L}]|$)|недавняя цветная фотография|одна недавняя фотография)/iu, 'Подготовь фотографию заявителя'],
  [/^(?:заявка на поступление|анкета \(Application form\)|оригинал заявки)/iu, 'Подготовь форму заявки'],
  [/^базовая информация в онлайн-форме/iu, 'Заполни личные данные в онлайн-форме'],
  [/^(?:аттестат об окончании|оригинал нотариально заверенного или легализованного аттестата)/iu, 'Подготовь аттестат или справку о выпуске'],
  [/^(?:официальный транскрипт \(табель оценок\) из средней школы|оригинал .* табель успеваемости за все годы школы|официальные табели за всю среднюю школу)/iu, 'Попроси в школе выписку оценок'],
  [/^справка об окончании \(или зачислении\) колледжа\/университета/iu, 'Сверь справку из колледжа или вуза, если поступаешь переводом'],
  [/^официальный транскрипт из колледжа\/университета/iu, 'Сверь табель из колледжа или вуза, если поступаешь переводом'],
  [/^справка о знании английского/iu, 'Сверь подтверждение знания английского'],
  [/^справка о знании японского/iu, 'Сверь подтверждение знания японского для освобождения от курса'],
  [/^(?:действующий отчёт CSCA|результат\p{L}* CSCA)/iu, 'Проверь отчёт с результатом CSCA'],
  [/^копии сертификата HSK/iu, 'Подготовь копии сертификата HSK и выписки'],
  [/^рекомендательное письмо от учителя/iu, 'Попроси у учителя рекомендацию'],
  [/^(?:копии |копия )?(?:медицинская справка|медицинская форма)/iu, 'Сверь медицинскую форму'],
  [/^форма об образовании/iu, 'Заполни форму об образовании'],
  [/^чек-лист/iu, 'Заполни чек-лист документов'],
  [/^подтверждение гражданства:/iu, 'Подготовь удостоверение личности для подтверждения гражданства'],
  [/^справка о том, что ты подходишь под право подавать/iu, 'Попроси в школе справку о праве подачи и табель'],
];

// Указание контактов в форме не означает запроса двух писем.
export const refereeContacts = step => /нужно указать двух поручителей/iu.test(docText(step));

export function documentTitle(step, kind, stage) {
  const source = docText(step);
  if (kind === 'recommendation') {
    if (refereeContacts(step)) return 'Согласуй два контакта для личного профиля';
    if (/^Нужна рекомендация консультанта/iu.test(source) || /^Нужна рекомендация консультанта(?=[: .]|$)/iu.test(source)) {
      return stage === 'check' ? 'Проверь, дошло ли письмо школьного консультанта или директора'
        : 'Попроси письмо у школьного консультанта или директора';
    }
    if (/^Нужны две рекомендации учителей(?=[\s:,.]|$)/iu.test(source)) {
      return stage === 'check' ? 'Проверь, дошли ли два письма учителей' : 'Попроси письма у двух учителей';
    }
  }
  const named = schoolTranscriptRequest(step) && stage === 'check' ? 'Проверь, как приложить школьную выписку'
    : objects.find(([match]) => match.test(source))?.[1];
  let title = named ?? planStepTitle(step);
  if (kind === 'documents' && stage === 'full' && !step.conditionText && !step.sourceTitle
      && /^(?:Запросить|Подготовить|Проверить)\s/u.test(step.title)) return step.title;
  if (/документ об образовании$/iu.test(title)) {
    if (/аттестат\/табель|табел\p{L}*.*либо/iu.test(source)) title = 'Подготовь школьный аттестат или табель';
    else if (/справка.*(?:окончании|выпуске)|справку.*(?:окончании|выпуске)/iu.test(source)) title = 'Подготовь аттестат или справку о выпуске';
    else if (/аттестат/iu.test(source)) title = 'Подготовь школьный аттестат';
  }
  if (/подтверждение личности и гражданства$/iu.test(title)) {
    if (/удостоверение личности \(identification card\)/iu.test(source)) title = 'Подготовь удостоверение личности';
    else if (/паспорт/iu.test(source)) title = /удостоверени/iu.test(source) ? 'Подготовь копию паспорта или удостоверения личности' : 'Подготовь копию паспорта';
  }
  title = title.replace(/ и написать /u, ' и напиши ');
  if (kind === 'essay') {
    if (/^(?:личное заявление|мотивационное письмо)/iu.test(source) && !/^Напиши|^Заполни/u.test(title)) {
      const form = source.match(/\bPersonal Statement\b/u)?.[0];
      const number = source.match(/\(форма (\d+)\)/iu)?.[1];
      title = number ? `Напиши личное заявление по форме ${number}` : form ? 'Напиши личное заявление' : 'Напиши мотивационное письмо';
    }
    if (stage === 'start') {
      if (/^Проверь в списке документов: /u.test(title)) return title.replace(/^Проверь в списке документов: /u, 'Выбери историю для: ');
      return /заявк/iu.test(title) ? title : title.replace(/^Напиши |^Заполни /u, 'Начни черновик: ');
    }
    if (stage === 'check') return title.replace(/^Напиши |^Заполни /u, 'Проверь черновик: ');
  }
  if (kind === 'recommendation' && stage === 'start') {
    const role = source.match(/(?:от |у )(поручителей|учителя|двух учителей|школьного консультанта|преподавателя)/iu)?.[1];
    if (role && !title.startsWith('Реши,')) return `Подготовь примеры для рекомендации от ${role}`;
  }
  if (kind === 'documents' && stage === 'check') return title.replace(/^(?:Запроси|Подготовь|Получи|Возьми)\s/u, 'Проверь ');
  return title;
}

// Только запрос общего школьного первоисточника, не галочка за подачу.
// Другой уровень образования, язык, заверение и формат не взаимозаменяемы.
export function schoolTranscriptRequest(step) {
  if (step.phase !== 'docs' || (step.documentCode && step.documentCode !== 'transcript')) return false;
  const text = docText(step).trim().replace(/\s+/gu, ' ');
  if (/заверен|перевод|на (?:английском|китайском|немецком|французском)|апостил|легализ|по форм[еа]|только.*портал|из колледжа|из университет[ао]|после зачисления|\b(?:certified|notari[sz]ed|translation|apostille)\b/iu.test(text)) return false;
  // Краткая однозначная запись называет тот же школьный первоисточник с
  // кодом документа или без него. Не приравниваем к нему любой транскрипт.
  if (/^(?:официальный )?(?:школьный (?:табель(?: успеваемости| оценок)?|транскрипт)|(?:табель|выписка) успеваемости из школы)(?:\s*\(\s*(?:Academic Transcript|School Transcript|Official Transcript)\s*\))?\s*[.!]?$/iu.test(text)) return true;
  return Boolean(step.documentCode === 'transcript' && step.conditionText && /официальн\p{L}*.*(?:выписк|табел|транскрипт)/iu.test(text));
}

export const shortGoal = (goal) => goal?.label ?? goal?.name?.split(/\s[—–]\s|\s\(|:/u)[0] ?? '';

export function distinguishWeekTitles(tasks, goals, routeSteps) {
  const open = tasks.filter(task => !task.done && !task.privateAction);
  const variants = new Map();
  for (const task of open) {
    const key = sameTitle(task.title);
    variants.set(key, [...(variants.get(key) ?? []), task]);
  }
  for (const group of variants.values()) {
    if (group.length < 2) continue;
    const suffixes = group.map(task => task.programIds.map(id => shortGoal(goals.get(id))).filter(Boolean).join(', '));
    for (const [index, task] of group.entries()) {
      let suffix = suffixes[index];
      if (suffix && suffixes.filter(value => value === suffix).length > 1) {
        const step = routeSteps.get(task.routeId ?? task.preparesRouteId);
        const source = step && docText(step);
        if (source) suffix = splitTitle(source).short;
      }
      if (suffix && !sameTitle(task.title).includes(sameTitle(suffix))) task.title = `${task.title}: ${suffix}`;
    }
  }
}
