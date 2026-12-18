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
