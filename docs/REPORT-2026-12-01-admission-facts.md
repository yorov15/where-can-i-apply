# Пробный сбор фактов о приёме из Common Data Set

Дата: 2026-12-01. Ветка `deepseek/pilot-cds`. Файл фактов: `docs/pilot-admission-facts.jsonl` — по одной строке на колледж.
Текст отчётов: `raw/candidates/cds/<id>/full.txt` и `sections.txt` (созданы только скриптом DS-18-cds.py; PDF не сохранялись).

## Таблица

| Колледж | Год отчёта | Статус | Какие разделы нашлись | Что null и почему |
|---|---|---|---|---|
| Yale | 2025-2026 | ok | C1 (по полу), C7, C9, H6 | c1international: таблица по месту жительства есть, но пустая. C21: поля early decision пустые. C1 по полу: строки Total в таблице нет. |
| Dartmouth | 2025-2026 | ok | C1 (Total), c1international, C7, C9, C21, H6 | C7 testScores: в таблице Not Considered, а в C8A — Yes, поэтому null. c1international.admitted: колонка International пуста. |
| Harvard | 2025-2026 | ok | C1 (по полу), C7, C9 (ACT и доли), H6 | c1international: таблица пустая. SAT Composite в C9 не заполнен. C7 testScores: отметка стоит вне четырёх колонок, при C8A Yes. C21: числа early decision пустые (есть REA). H6 — за 2024-2025 final, не за год отчёта. |
| Princeton | 2025-2026 | ok | C1 (Total), c1international, C7, C9, H6 | C21: early decision нет, вместо него restrictive early action. |
| Brown | — | blocked | — | CDS только в Tableau-панели; хоть Tableau и на поддомене brown.edu, снаружи не открывается. PDF 2025-2026 и 2024-2025 отдают 404. |
| Bowdoin | 2025-2026 | ok | C1, C7, C9, C21, H6 — только подписи строк | PDF — форма AcroForm: числа и галочки лежат в полях формы и в текстовый слой (full.txt) не попадают. Все значения null: подтвердить их цитатой из full.txt нельзя. |
| Williams | — | blocked | — | Весь williams.edu закрыт Cloudflare: 403 для curl, urllib и headless-браузера. Обходить не стал. |
| Pomona | — | blocked | — | CDS 2025-2026 и 2024-2025 только как Tableau-дашборды, прямого PDF нет; PDF есть за 2023-2024 и старше. |
| Middlebury | 2025-2026 | ok | C1 (Total), C7, C9, C21, H6 | c1international: заполнена только колонка Total, International пуста. H6 needBased/nonNeedBased/notAvailable: все три галочки пусты, хотя число получателей и суммы заполнены. Отдельной страницы про эссе нет. |
| Grinnell | 2024-2025 | ok | C1 (по полу и other), C7, C9, C21, H6 | Отчёта 2025-2026 на сайте нет. c1international: таблица по месту жительства пустая. |

## Сколько дали разделы

- C7 — 6 из 10: Yale, Dartmouth, Harvard, Princeton, Middlebury, Grinnell. У Dartmouth и Harvard поле testScores пустое (см. ниже).
- C9 — 6 из 10: те же колледжи. У Harvard заполнен только ACT Composite и доли сдававших, SAT Composite пуст.
- H6 — 6 из 10: те же.
- c1international с числами — 2 из 10: Princeton (заявки/приняты/зачислены) и Dartmouth (заявки и зачислены, принятые — пусто). У Middlebury объект есть, но чисел нет; у Yale, Harvard и Grinnell таблица по месту жительства пустая; у Bowdoin значения не в тексте.

## Подсказка C7 и таблица

Прямых расхождений «подсказка против таблицы» не было. Особые случаи:

- Harvard: у Standardized test scores отметка X стоит далеко правее всех четырёх колонок, скрипт написал «не определено». Поставил null, хотя C8A отвечает Yes.
- Dartmouth: подсказка верно показала Not Considered, но C8A отмечает Yes (SAT/ACT используются). По правилу testScores = null, оба места пересказаны в notes.
- Grinnell: таблица C7 перевёрнута — уровень (Very Important / Important / Considered / Not Considered) вписан текстом в строку критерия, а не крестиком в колонку. Подсказка совпала, все 12 полей прочитаны.
- Williams: скрипт C7 вообще не нашёл (растянутые буквы в PDF); колледж всё равно blocked по 403.

## Другие домены

Факты с других доменов не брались. Пригодились бы:

- `web.archive.org` (CDX) — только чтобы узнать имя PDF на домене колледжа, когда сайт закрыт Cloudflare (Princeton, Williams). Сами факты оттуда не брались.
- `pomona.box.com` — там лежит CDS Pomona за 2023-2024, но он старше разрешённого.

## Время и помехи

Около часа на десять колледжей: восемь агентов параллельно, Yale и Dartmouth сделаны отдельно. Помешали:

- Cloudflare 403: williams.edu целиком, princeton.edu — кроме статических PDF; у Harvard `oir.harvard.edu` отдаёт 403, рабочий адрес — `oira.harvard.edu`.
- Tableau вместо PDF: Pomona и Brown.
- PDF-формы AcroForm: Bowdoin — числа видны глазами и через pdftotext, но не в тексте, который даёт скрипт.
- Лишние пробелы и растянутые буквы в тексте PDF: Grinnell, Williams, Dartmouth.
- Пустые таблицы по месту жительства: Yale, Harvard, Grinnell; у Middlebury и Dartmouth заполнена только часть колонок.
- Старые шаблоны: у Middlebury колонтитул «Common Data Set 2024-2025» при файле Fall 2025; у Bowdoin в C21 числа за Fall 2024, а сам пункт помечен N/A; у Harvard H6 за 2024-2025 final.
