// К лёгкой записи программы подмешиваются её условия. Пока файл не приехал,
// textConditions остаётся undefined, и карточка знает, что программу ещё не
// прочитали, — вместо «условий нет». Значение null значит «файл не приехал»:
// это тоже не «условий нет», и карточка их различает.
//
// Доступ один на всех: и карточка, и план, и сравнение читают условия отсюда,
// иначе после переезда условий в отдельный файл кто-нибудь из них молча
// показывал бы пустоту.
export function extraFor(details, id) {
  const entry = details?.programs?.[id];
  if (!entry) return null;
  const list = details.conditions?.[id];
  return { ...entry, textConditions: list, ruleNotes: details.ruleNotes?.[id], conditionsPending: list === undefined };
}
