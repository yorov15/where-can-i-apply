# Кандидаты в базу Nerio — 29.11.2026, чат A (Россия, Беларусь)

Работа шла в worktree `C:\Users\ORYX\dev\nerio-search-a`, ветка `deepseek/search-a` от `origin/main`.
Собрано 121 запись: 45 «ok», 76 не подошли (blocked / empty / rejected). Ничего не вливал в `main`,
PR не открывал, Vercel не трогал. Домены в `tools/sources.toml` не вносил.

Вывод команды «прогресс» (после последней записи):

```
статусы {'ok': 45, 'blocked': 35, 'rejected': 34, 'empty': 7}
fit {'A': 33, 'B': 12} страны {'RU': 27, 'BY': 18}
unn bashkir nspu petrsu ryazan amgu buryatia khsu tksu kgeu udsu chuvsu pskgu smolgu brsu vstu
ggau polessu mgup mslu togu bsac mspu zabgu fa miet mirea novsu mgsu brgu kursksu magtu mgimo msu
rea rggu svfu tuvsu vlsu samgtu oreluniver mrsu barsu belstu grsu gsu baa marsu msu-kuleshov psu
vsu pnzgu tltsu altstu altspu kemgu narfu omgtu omsu sibsau tusur ulsu bntu bru bsatu bseu bsmu
bstu bsu bsuir tversu kbsu tyuiu syktsu volsu tsutmb nosu astrakhan adygnet dgu kalmsu brstu kgsu
bteu gasu kamgu bsut mitso buk uniyar gsmu vgmu bdam grsmu tsabsu lspu esstu bgu-baikal kubstu
sfedu ivanovo mstu sgau surgu vyatsu tspu ugrasu isu chesu chsu inggu kostroma npi-tu pgu ugntu
vologda nvsu sakhgu kchgu sibadi sstu
```

## Где искал

Только официальные сайты вузов и их поддомены: приёмные комиссии (`pk.`, `priem.`, `abiturient.`,
`abit.`), международные отделы (`inter.`, `international.`, `int.`), страницы «Сведения об
образовательной организации» и «Платные образовательные услуги», PDF приказов о стоимости и правила
приёма. Веб-поиск использовался только чтобы найти официальный домен или нужную страницу вуза.
Агрегаторы, блоги, рейтинги, Википедия как источник цитат не использовались.

Схема: 84 вуза в первой волне (11 агентов, 8 групп по России и 3 по Беларуси) и 39 вузов во второй
(10 агентов). Основные находки — региональные государственные вузы, где граждане Таджикистана названы
в перечне стран Соглашения 1996/1998 гг. и могут поступать на бюджет наравне с россиянами, и
белорусские вузы с отдельными ценами для иностранцев 2 260–4 500 USD в год.

## Прогнанные команды

- Снимок страницы — только командой из задания:
  `PYTHONUTF8=1 python -c "...http_fetch,page_to_text..." <URL> raw/candidates/2026-11-29-a/<id>-N.txt`.
- Поиск по снимку — `finditer` с окном ±250/+500 символов (снимок HTML после `page_to_text` — одна строка).
- Проверка цитат — `checkq.py` (та же `normalize`, что в команде «записать»): `quoteForeigners` и
  `quoteMoney` должны быть дословными подстроками сохранённого текста.
- Запись — штатной командой «записать» из задания (она же проверяет поля, страну, повтор id/домена и
  наличие обеих цитат в снимке).
- Git: `git add` только `docs/candidates-2026-11-29-a.jsonl` и `raw/candidates/2026-11-29-a/`,
  коммиты и `git push --ipv4 origin deepseek/search-a`.

## Ветка и коммиты

- Ветка: `deepseek/search-a`, запушена в `origin`.
- Последний коммит с данными: см. `git log -1` в ветке; отчёт — отдельный коммит поверх него.

## Что осталось

Список из 121 вуза пройден полностью, у каждого есть запись со статусом. Дальше по этим двум странам
искать не нужно: почти все оставшиеся государственные вузы публикуют цены только в PDF-сканах без
текстового слоя либо в общих таблицах без пометки «для иностранных граждан», а бюджетный путь для
граждан Таджикистана на их сайтах не заявлен.
