# Кандидаты в базу Nerio — 29.11.2026, поиск D

Ветка `deepseek/search-d`, worktree `C:\Users\ORYX\dev\nerio-search-d`.
Записи — `docs/candidates-2026-11-29-d.jsonl`, снимки — `raw/candidates/2026-11-29-d/`.

## Прогресс

```
статусы {'ok': 41, 'blocked': 62, 'rejected': 111, 'empty': 45}
fit {'B': 40, 'A': 1} страны {'MY': 4, 'PH': 2, 'IN': 7, 'BD': 2, 'KR': 4, 'ID': 1, 'TW': 8, 'TH': 8, 'LK': 3, 'JP': 1, 'VN': 1}
```

Подходящие (41): umpsa-malaysia, usim, utem-malaysia, unimas-malaysia, feu-philippines,
silliman-philippines, jmi-india, jnu-india, panjab-india, uohyd-india, galgotias, symbiosis,
vit, buet-bangladesh, north-south-bangladesh, kongju, pukyong, kyungsung, tongmyong,
ui-indonesia, nchu-taiwan, nsysu-taiwan, ishou-university, ming-chuan-university,
tamkang-university, tunghai-university, niu-taiwan, ntou-taiwan, ku-thailand, cmu-thailand,
bangkok-bu, naresuan-nuic, sripatum-spuic, stamford-th, assumption-au, payap-thailand,
colombo-srilanka, jayewardenepura-srilanka, south-eastern-srilanka, aizu-japan, tdtu-vietnam.

По странам без подходящих: BN, SG, PK, MN — причины в jsonl (цены выше потолка,
только местный язык, 403/Incapsula, нет страниц с ценой).

## Где искал

Сайты самих вузов: разделы international/undergraduate admissions, tuition/fees,
scholarships. Дополнительно официальные документы: UGC Sri Lanka
`Foreign_HB_2025-2026.pdf` (плата для иностранцев во всех госуниверситетах),
PDF-проспект BUET для иностранцев, JASSO-список англоязычных программ (для отсева
японских вузов), страницы HEC Pakistan (PTAP не найдена). Агрегаторы, рейтинги,
Википедия и блоги не использовались.

## Команды

- Сохранение страниц: `python -c "...http_fetch,page_to_text..." <url> raw/candidates/2026-11-29-d/<id>-N.txt`
  (первая страница `<id>-1.txt`, вторая `<id>-2.txt`).
- Поиск строк и чтение диапазонов: `python -c "...re.compile..." <файл> "<шаблон>"`.
- Проверка цитат: `normalize(quote) in normalize(снимки)` — перед каждой записью.
- Запись: команда «записать» (та же, что в задании), `docs/candidates-2026-11-29-d.jsonl`.
- Сборка `tools.build`, `node --test` и Python-тесты не запускались.

Записи собирали 21 подагент по странам; главная сессия проверяла цитаты и писала jsonl.

## Git

Последний коммит этой ветки — см. `git log -1` (отчёт коммитится вместе с ним).
Пуш: `git push --ipv4 -u origin deepseek/search-d`, затем `git push --ipv4`.
