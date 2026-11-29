# Кандидаты в базу Nerio — 29.11.2026, партия B

Собрано по правилам задания: официальные страницы вузов, две дословные цитаты на запись вырезаны
из сохранённых текстов в `raw/candidates/2026-11-29-b/`, ничего по памяти. В `data/programs` и
`tools/sources.toml` ничего не вносилось: домены не одобрены.

## Прогресс

```
статусы {'blocked': 74, 'rejected': 117, 'empty': 15, 'ok': 8}
fit {'A': 3, 'B': 5} страны {'AZ': 2, 'GE': 1, 'TR': 2, 'AM': 1, 'KZ': 2}
```

Всего 214 записей по 20 странам.

## Подходящие (ok)

| вуз | страна | fit | помощь | год на странице | домен |
|---|---|---|---|---|---|
| Azerbaijan Tourism and Management University | AZ | A | cheap | 2026 | atmu.edu.az |
| Ilia State University | GE | B | cheap | 2027 | iliauni.edu.ge |
| Işık University | TR | B | cheap | — | isikun.edu.tr |
| Mingachevir State University | AZ | A | cheap | — | mdu.edu.az |
| Nevşehir Hacı Bektaş Veli University | TR | B | cheap | 2026/2027 | nevsehir.edu.tr |
| Russian-Armenian University | AM | B | cheap | 2026/2027 | rau.am |
| Semey Medical University | KZ | B | cheap | — | smu.edu.kz |
| Shakarim University of Semey | KZ | A | cheap | 2026-2027 | shakarim.university |

У четырёх записей год набора на снятой странице не назван — это отмечено в `notes` каждой записи.

## Где искал

Страны по порядку задания: Центральная Азия (KZ, KG, UZ, TM), Турция, Кавказ (AZ, GE, AM),
Ближний Восток (IR, SA, AE, QA, OM, BH, KW, JO, LB), Северная Африка (EG, MA, TN).

Источники — только сайты вузов: разделы international/иностранным абитуриентам, tuition/fees,
scholarships, списки программ и языков обучения. Государственные порталы и списки вузов использовались
только чтобы найти названия; агентства, блоги, рейтинги и Википедия — нет.

Проверено по странам (всего / ok): KZ 16/2, KG 9/0, UZ 15/0, TM 4/0, TR 32/2, AZ 15/2, GE 13/1,
AM 6/1, IR 10/0, SA 11/0, AE 6/0, QA 3/0, OM 7/0, BH 4/0, KW 4/0, JO 14/0, LB 13/0, EG 19/0,
MA 7/0, TN 6/0.

Исключены заранее: 57 программ базы по этим странам, все вузы из `docs/CANDIDATES-2026-11-28.md`
(взятые и отклонённые), `kimep`, `alatoo`, `narxoz`, `al-azhar` и другие из «Не добавлены»
`docs/OPENCODE-PLAN.md` и `docs/OPENCODE-BATCH5.md`.

## Прогнанные команды

Снимок страницы (HTML или PDF), первая страница — `<id>-1.txt`, вторая — `<id>-2.txt`:

```
PYTHONUTF8=1 python -c 'import sys,pathlib;from tools.fetch import http_fetch,page_to_text;p=pathlib.Path(sys.argv[2]);p.parent.mkdir(parents=True,exist_ok=True);p.write_text(page_to_text(http_fetch(sys.argv[1])),encoding="utf-8",newline="\n")' "<URL>" raw/candidates/2026-11-29-b/<id>-1.txt
```

Поиск строк и контекст:

```
PYTHONUTF8=1 python -c 'import sys,re,pathlib;L=pathlib.Path(sys.argv[1]).read_text(encoding="utf-8").split("\n");r=re.compile(sys.argv[2],re.I);print(len(L),"строк");[print(i,"|",x[:400]) for i,x in [(i,x) for i,x in enumerate(L) if r.search(x)][:30]]' <файл> "tuition|fee|international|scholar|english"
PYTHONUTF8=1 python -c 'import sys,pathlib;L=pathlib.Path(sys.argv[1]).read_text(encoding="utf-8").split("\n");print("\n".join(L[int(sys.argv[2]):int(sys.argv[3])]))' <файл> A B
```

Проверка цитат перед записью:

```
PYTHONUTF8=1 python -c 'import json,sys,pathlib;from tools.snapshot import normalize;c=json.loads(pathlib.Path(sys.argv[1]).read_text(encoding="utf-8"));t=normalize("\n".join(pathlib.Path(f).read_text(encoding="utf-8") for f in c["snapshot"]));print("OK" if all(normalize(c[k]) in t for k in ("quoteForeigners","quoteMoney")) else "FAIL")' <черновик>
```

Запись — командой «записать» из задания (проверяет повтор id/домена и наличие обеих цитат в снимке).
Все 8 записей ok прошли проверку `normalize`; у остальных записаны причина или статус blocked/empty.

## Ветка и коммит

- Ветка: `deepseek/search-b`, запушена в `origin`.
- Последний коммит с данными: `419fcf86` «Поиск B: фондационные вузы Турции, 8 подходящих».
- Отчёт — следующим коммитом.

## Ограничения

- 74 записи blocked: сайты не отдавали текст (403, Cloudflare, ошибки TLS, таймауты, JS-каркасы).
  Не обходились по правилам задания.
- Не успели проверить: Acıbadem, Biruni, Lokman Hekim (частные вузы Турции); İnönü и Kırıkkale
  (Турция) — ошибка TLS.
- В Египте, Иордании, Ливане и Магрибе цена для иностранцев чаще всего не публикуется в тексте
  (только за кредит/семестр, PDF или арабские разделы) — такие вузы записаны rejected с причиной.
- Туркменистан: все 4 проверенных сайта недоступны (таймаут/TLS/DNS).
