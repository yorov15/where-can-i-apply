"""Сборка данных, которые читает сайт.

Три файла, по возрастанию того, кому они нужны. `index.json` — то, без чего
нет ответа и свёрнутого списка. `details.json` — то, без чего нет плана:
ссылка на подачу, источник, заметка о деньгах. И `conditions/<id>.json` —
тексты условий одной программы и заметки под её правилами: их читает только
тот, кто раскрыл карточку, поэтому они едут по одному файлу и только по
требованию. Для курсов в файле цели остаются короткие основания о
рекомендациях и собеседовании. Публикуется лишь
то, что утвердил человек, — это последний рубеж перед выдачей.
"""

import gzip
import json
import re
import sys
from datetime import date
from pathlib import Path

from tools.application_money import fee_scope, published_exam_term, signed_fee_sources
from tools.changelog import feed_xml
from tools.fee_waivers import load_fee_waivers, attach_fee_waivers
from tools.interview import interview_track, is_interview_condition
from tools.route import write_route
from tools.schema import FIELDS, KINDS, MAJORS, SIGNERS, approved_by
from tools.snapshot import normalize

# Предел ставится на то, за что человек платит, — на сжатый размер.
#
# Раньше он стоял на размере файла, и это была неверная величина: Pages
# отдаёт индекс сжатым, и при 13 программах человек получал 11 КБ вместо
# 50. Считая по файлу, сборка отказалась бы работать на 26-й программе,
# то есть до цели в 25-30, — и отказалась бы ради экономии, которой на
# самом деле нет.
#
# 40 КБ кончились на 37-й программе, а не на 45-й: текстовые условия
# росли быстрее, чем число карточек. 13 сентября 2026 человек поднял
# предел до 64 КБ — это примерно 60 программ, меньше одной фотографии за
# заход. Предел не снят: аудитория сидит на дорогом мобильном интернете,
# и следить за ростом всё равно надо.
# 30 сентября 2026: партия 2 (верхние вузы мира) добрала каталог до 255
# программ, и старый предел 64 КБ кончился на 67,5 КБ. Предел поднят до
# 80 КБ — запас на пару десятков карточек, дальше снова упираться и разбирать.
# 1 октября 2026: партия 5 добрала каталог до 290 программ, и 80 КБ кончились
# на 81 970 байт (добавление MATE). Предел поднят до 96 КБ — запас примерно
# на 40 карточек. Дальше поднимать без разбора нельзя: индекс скачивает каждый.
# 28 ноября 2026: 323 программы дали 97 450 байт, а впереди 31 новый вуз
# (DS-13). Разбор: 67 КБ из 97 — заметки людей под «ограничения нет»
# (eligibility.*.note), остальное — имена, сроки и правила. Тогда из индекса
# убрали дату подписи, а предел подняли до 112 КБ.
# 1 декабря 2026: 363 программы дали 108 866 байт, и заметки уехали в
# data/conditions/<id>.json (задача 0005). Предел оставлен прежним: это запас,
# а не цель.
MAX_INDEX_WIRE_BYTES = 112 * 1024

# Часть деталей, которая нужна ответу и плану и потому едет сразу после
# индекса: заметка о покрытии, ссылка на подачу, источник и дата проверки.
# Это порядка 20 КБ на 114 программ — их не жаль.
#
# Что сюда не входит: тексты условий. 27 сентября 2026 на 107 программах они
# давали 108 из 132 КБ, то есть 85 % — а читает их только тот, кто раскрыл
# карточку. К 114 программам детали выросли до 142,7 КБ, сборка упёрлась в
# предел 192 КБ, и предел пришлось бы поднимать ещё раз примерно через сорок
# программ. Вместо этого 27 сентября 2026 условия уехали в отдельный файл на
# программу — `data/conditions/<id>.json`, — и приезжают при раскрытии
# карточки. Теперь рост каталога не растит то, что скачивает каждый: предел
# ниже стережёт только лёгкую часть, а она почти не растёт.
MAX_DETAILS_WIRE_BYTES = 192 * 1024

# Предел на файл условий одной программы. Одна карточка в 6 КБ по проводу уже
# подозрительна: столько даёт программа, у которой условий втрое больше, чем у
# остальных. Предел не про экономию, а про то, чтобы разросшаяся карточка
# остановила сборку и её разобрали, а не тащили молча.
MAX_CONDITIONS_WIRE_BYTES = 8 * 1024

# Уровень сжатия берём средний, а не максимальный: сервер жмёт примерно
# так же, и лучше ошибиться в сторону большего числа, чем меньшего.
GZIP_LEVEL = 6


def wire_size(text: str) -> int:
    """Сколько байт уедет к человеку, а не сколько лежит на диске."""
    return len(gzip.compress(text.encode("utf-8"), GZIP_LEVEL))


# Что не едет в индекс из правил. Цитата не едет никуда: она английская,
# длинная и нужна тому, кто проверяет запись, а не тому, кто её читает.
#
# Заметка человека под правилом (note) нужна читателю: «таджикский аттестат
# назван в таблице по странам», «японский заранее не нужен». Без неё
# карточка говорила «не ограничивает: возраст», и человек читал это как
# «данных нет». Но видит её только раскрывший карточку, поэтому она едет в
# файле условий (rule_notes). 1 декабря 2026 года на 363 программах заметки
# занимали около 77 из 106 КБ индекса по проводу.
#
# Дата подписи (checkedAt) в индексе не нужна: её не читает ни сайт, ни
# чат — карточке хватает того, кто подписал (checkedBy). 28 ноября 2026 она
# давала 3,2 КБ из 97 КБ индекса по проводу. В каноне data/programs она
# остаётся.
STRIPPED_FROM_INDEX = ("evidence", "checkedAt")


def _rule_without_evidence(rule):
    if rule is None:
        return None
    clean = {key: value for key, value in rule.items()
             if key not in STRIPPED_FROM_INDEX and key != "note"}
    # У порогов экзаменов бывают свои цитаты — они тоже для проверяющего.
    if isinstance(clean.get("anyOf"), list):
        clean["anyOf"] = [
            {key: value for key, value in item.items() if key not in STRIPPED_FROM_INDEX}
            for item in clean["anyOf"]
        ]
    return clean


def workaround_fields(program: dict) -> list[str]:
    """Поля, у которых есть обходной путь. По ним свёрнутая карточка
    пишет «есть обходной путь», не загружая тексты условий."""
    found = {
        condition.get("field")
        for condition in program.get("textConditions") or []
        if condition.get("kind") == "workaround"
    }
    return [field for field in FIELDS if field in found]


LETTER_PROOF = re.compile(
    r"letters?\s+of\s+(?:recommendation|reference)|(?:recommendation|reference)\s+letters?"
    r"|teacher\s+evaluations?|\breferees?\b|\brecommenders?\b|references?\s+from"
    r"|link your application to your school/college so that they can provide support, including adding your reference"
    r"|推荐信|推薦状|추천서|рекомендательн\w*\s+письм", re.I,
)


def _condition_for_site(condition: dict, fee_sources: dict | None = None) -> dict:
    entry = {"ru": condition.get("ru") or ""}
    for key in ("field", "kind", "test", "doc", "docVariant", "docTitle", "docExtras"):
        if key in condition:
            entry[key] = condition[key]
    evidence = condition.get("evidence")
    # Приезжает только вместе с условиями выбранной цели, без нового запроса.
    # Обрезанная посреди оговорки цитата не должна становиться основанием.
    if isinstance(evidence, str) and 0 < len(evidence) <= 600:
        if condition.get("kind") in {"documents", "must", "steps"} and LETTER_PROOF.search(evidence):
            entry["recommendationEvidence"] = evidence
        if is_interview_condition(condition):
            entry["interviewEvidence"] = evidence
            if track := interview_track(evidence):
                entry["interviewTrack"] = track
    fee = condition.get("fee")
    if fee:
        # Цитата — для проверяющего, сайту хватает суммы и признака.
        entry["fee"] = {key: fee[key] for key in ("amount", "currency", "waivedForAid", "unconditional") if key in fee}
        proof = fee.get("source") or (fee_sources or {}).get(normalize(fee.get("evidence", "")))
        if proof:
            entry["fee"]["source"] = {key: proof[key] for key in ("url", "lastVerified")}
        if scope := fee_scope(fee, entry["ru"]):
            entry["fee"]["budgetKind"] = scope
    entry.update(published_exam_term(condition, fee_sources or {}))
    return entry


def index_entry(program: dict) -> dict:
    coverage = program.get("coverage") or {}
    deadline = program.get("deadline")
    if deadline is not None:
        deadline = {key: value for key, value in deadline.items()
                    if key not in {"closesEvidence", "closesSource", "supporting"}}
        supporting = (program.get("deadline") or {}).get("supporting")
        if supporting:
            deadline["supporting"] = {key: supporting[key] for key in ("confidence", "closes", "closesAt")}
    fee = next((c["fee"] for c in program.get("textConditions") or [] if c.get("fee")), None)
    free = bool(fee and type(fee.get("amount")) in (int, float) and fee["amount"] == 0
                and fee.get("evidence") and fee.get("unconditional") is True and not fee.get("waivedForAid"))
    return {
        "id": program["id"],
        **({"feeFree": True} if free else {}),
        "name": program.get("name"),
        "hostCountry": program.get("hostCountry"),
        "kind": program.get("kind"),
        "level": program.get("level"),
        # Направление едет в индекс, а не в детали: по нему анкета
        # расставляет приоритеты сразу, не дожидаясь раскрытия карточек.
        "majors": program.get("majors") or [],
        "coverage": {
            "tuition": coverage.get("tuition"),
            "living": coverage.get("living"),
            "travel": coverage.get("travel"),
        },
        "eligibility": {
            field: _rule_without_evidence((program.get("eligibility") or {}).get(field))
            for field in FIELDS
        },
        "deadline": deadline,
        # Тексты условий уехали в details.json. Здесь остаётся только то,
        # что нужно свёрнутой карточке и сводке.
        "workaroundFields": workaround_fields(program),
        # Женский вуз: без этого правила программа вышла бы «Подходишь» кому угодно.
        **({"womenOnly": True} if program.get("womenOnly") else {}),
        # Метка «Документы» на свёрнутой карточке: сами документы лежат в
        # условиях, а метке нужен только факт, что они есть.
        "hasDocuments": any(
            c.get("kind") == "documents" for c in program.get("textConditions") or []
        ),
    }


def details_entry(program: dict) -> dict:
    coverage = program.get("coverage") or {}
    source = program.get("source") or {}
    deadline = program.get("deadline") or {}
    deadline_sources = {
        key: {"url": stage["closesSource"]}
        for key, stage in (("primary", deadline), ("supporting", deadline.get("supporting") or {}))
        if stage.get("closesSource")
    }
    return {
        **({"deadlineSources": deadline_sources} if deadline_sources else {}),
        "coverageNote": (coverage.get("note") or {}).get("ru") or None,
        "applyUrl": program.get("applyUrl"),
        **({"applyChannel": {"routes": [
            {**{key: route[key] for key in ("type", "name", "url", "note")},
             "source": {key: route["source"][key] for key in ("url", "lastVerified")}}
            for route in program["applyChannel"]["routes"]
        ]}} if program.get("applyChannel") else {}),
        "source": {
            "url": source.get("url"),
            "lastVerified": source.get("lastVerified"),
            "approvedBy": approved_by(program),
        },
    }


def rule_notes(program: dict) -> dict:
    """Заметки подписавшего под правилами, по полям."""
    rules = program.get("eligibility") or {}
    return {field: rules[field]["note"] for field in FIELDS if (rules.get(field) or {}).get("note")}


def conditions_entry(program: dict, root: Path | None = None) -> dict:
    notes = rule_notes(program)
    fee_sources = signed_fee_sources(root, program) if root else {}
    return {
        "textConditions": [
            _condition_for_site(condition, fee_sources)
            for condition in program.get("textConditions") or []
        ],
        **({"ruleNotes": notes} if notes else {}),
    }


def conditions_text(entry: dict) -> str:
    """Файл условий одной программы. Без отступов, но по условию и по заметке
    на строку: так diff в git показывает, что изменилось, а не что изменилось всё."""
    compact = {"separators": (",", ":"), "ensure_ascii": False}
    conditions = ",\n".join(json.dumps(condition, **compact) for condition in entry["textConditions"])
    notes = ",\n".join(
        f"{json.dumps(field, **compact)}:{json.dumps(note, **compact)}"
        for field, note in entry.get("ruleNotes", {}).items()
    )
    tail = f',\n"ruleNotes":{{\n{notes}\n}}' if notes else ""
    return f'{{"textConditions":[\n{conditions}\n]{tail}}}\n'


def stale_deadlines(programs, today: str) -> list[str]:
    """Программы, у которых срок уже прошёл, а дата помечена подтверждённой.

    Так гниёт запись: цикл сменился, страница осталась прежней, слежение
    молчит — оно следит за текстом, а не за календарём. Карточка при этом
    говорит «приём закрыт», и человек решает, что программа для него
    кончилась, хотя приём просто идёт в следующем году.

    Дату следующего цикла берут по прошлому и помечают expected. Тогда
    карточка честно скажет «дата пока не подтверждена».
    """
    late = []
    for program in programs:
        deadline = program.get("deadline") or {}
        closes = deadline.get("closes")
        if not closes or closes >= today:
            continue
        if deadline.get("confidence") == "confirmed":
            late.append(f"{program['id']}: срок {closes} прошёл, а помечен подтверждённым")
    return late


def publishable(programs: list[dict]) -> list[dict]:
    # Запись без списка страниц публиковать нельзя: за таким источником
    # слежение не работает, и устаревшие требования выдавались бы
    # уверенно и бессрочно.
    chosen = [
        program
        for program in programs
        if program.get("status") == "published"
        and approved_by(program) in SIGNERS
        and (program.get("source") or {}).get("pages")
    ]
    return sorted(chosen, key=lambda program: program["id"])


def missing_kind(programs: list[dict]) -> list[str]:
    """Публикуемые программы без типа или с неизвестным типом.

    Тип ставит человек (см. KINDS в schema.py), поэтому сборка не выдумывает
    его сама, а отказывается собирать: карточка без типа не знает, в какую
    колонку встать, и молча выпала бы из фильтра по типу.
    """
    allowed = ", ".join(KINDS)
    problems = []
    for program in publishable(programs):
        kind = program.get("kind")
        if kind not in KINDS:
            problems.append(
                f"{program['id']}: тип {kind!r} не из списка ({allowed}) — "
                f"впиши \"kind\" в data/programs/{program['id']}.json"
            )
    return problems


def missing_majors(programs: list[dict]) -> list[str]:
    """Публикуемые программы без направления или с неизвестным.

    Направление, как и тип, ставит человек: сборка не выдумывает его сама.
    Без него запись молча выпала бы из выдачи по приоритету — человек
    расставил бы приоритеты и не увидел бы, что часть программ их не
    учитывает.
    """
    allowed = ", ".join(MAJORS)
    problems = []
    for program in publishable(programs):
        majors = program.get("majors")
        if not majors:
            problems.append(
                f"{program['id']}: нет направления — "
                f"впиши \"majors\" в data/programs/{program['id']}.json"
            )
            continue
        unknown = [m for m in majors if m not in MAJORS]
        if unknown:
            problems.append(
                f"{program['id']}: направление {unknown} не из списка ({allowed})"
            )
        if "any" in majors and len(majors) > 1:
            problems.append(
                f"{program['id']}: \"any\" стоит вместе с другими направлениями "
                f"({majors}) — это противоречие"
            )
    return problems


def build_index(programs: list[dict], generated_at: str) -> dict:
    return {
        "generatedAt": generated_at,
        "programs": [index_entry(program) for program in publishable(programs)],
    }


def build_details(programs: list[dict], generated_at: str) -> dict:
    return {
        "generatedAt": generated_at,
        "programs": {program["id"]: details_entry(program) for program in publishable(programs)},
    }


def index_text(index: dict) -> str:
    """Индекс без отступов, но по программе на строку.

    Отступы съедали пять процентов сжатого размера. Совсем в одну строку
    нельзя: индекс лежит в git, и тогда любой diff показывал бы, что
    изменилось всё.
    """
    compact = {"separators": (",", ":"), "ensure_ascii": False}
    programs = ",\n".join(json.dumps(program, **compact) for program in index["programs"])
    head = json.dumps(index["generatedAt"], **compact)
    return f'{{"generatedAt":{head},"programs":[\n{programs}\n]}}\n'


def details_text(details: dict) -> str:
    """Как index_text: без отступов, по программе на строку."""
    compact = {"separators": (",", ":"), "ensure_ascii": False}
    programs = ",\n".join(
        f"{json.dumps(program_id, **compact)}:{json.dumps(entry, **compact)}"
        for program_id, entry in details["programs"].items()
    )
    head = json.dumps(details["generatedAt"], **compact)
    return f'{{"generatedAt":{head},"programs":{{\n{programs}\n}}}}\n'


def main() -> int:
    root = Path(__file__).resolve().parent.parent
    programs_dir = root / "data" / "programs"
    programs = (
        [
            json.loads(path.read_text(encoding="utf-8"))
            for path in sorted(programs_dir.glob("*.json"))
        ]
        if programs_dir.exists()
        else []
    )

    kind_problems = missing_kind(programs)
    if kind_problems:
        for problem in kind_problems:
            print("ТИП:", problem)
        return 1

    major_problems = missing_majors(programs)
    if major_problems:
        for problem in major_problems:
            print("НАПРАВЛЕНИЕ:", problem)
        return 1

    index = build_index(programs, date.today().isoformat())
    details = build_details(programs, date.today().isoformat())
    try:
        attach_fee_waivers(details, load_fee_waivers(root))
    except (ValueError, KeyError, TypeError, OSError) as error:
        print(f"СНЯТИЕ ВЗНОСА: {error}")
        return 1

    # Молча выкинуть утверждённую программу из выдачи хуже, чем не собрать
    # индекс вовсе: человек считает, что она на сайте.
    for warning in stale_deadlines(programs, date.today().isoformat()):
        print("ВНИМАНИЕ:", warning)
        print("   Дату следующего цикла берут по прошлому и помечают expected.")

    published = {program["id"] for program in index["programs"]}
    for program in programs:
        if program.get("status") == "published" and program["id"] not in published:
            print(f"{program['id']}: утверждена, но в индекс не пошла — проверь source")

    text = index_text(index)
    extra = details_text(details)

    wire = wire_size(text)
    extra_wire = wire_size(extra)
    if wire > MAX_INDEX_WIRE_BYTES:
        print(f"Индекс вырос до {wire} байт по проводу при пределе {MAX_INDEX_WIRE_BYTES}.")
        print("Это не мелочь: аудитория сидит на дорогом мобильном интернете.")
        return 1
    if extra_wire > MAX_DETAILS_WIRE_BYTES:
        print(f"Детали выросли до {extra_wire} байт по проводу при пределе {MAX_DETAILS_WIRE_BYTES}.")
        return 1

    conditions_dir = root / "data" / "conditions"
    conditions_dir.mkdir(exist_ok=True)
    written = set()
    week_conditions = {}
    for program in publishable(programs):
        entry = conditions_entry(program, root)
        week_conditions[program["id"]] = entry
        chunk = conditions_text(entry)
        size = wire_size(chunk)
        if size > MAX_CONDITIONS_WIRE_BYTES:
            print(f"Условия {program['id']} выросли до {size} байт по проводу "
                  f"при пределе {MAX_CONDITIONS_WIRE_BYTES} — разбери карточку.")
            return 1
        written.add(f"{program['id']}.json")
        (conditions_dir / f"{program['id']}.json").write_text(chunk, encoding="utf-8", newline="\n")

    # Снятая программа не должна оставлять свой файл: он бы остался в git и
    # мог быть отдан по прямой ссылке уже после того, как карточку убрали.
    for path in conditions_dir.glob("*.json"):
        if path.name not in written:
            path.unlink()

    # Маршрут до оффера: проверяем подготовку программ и треки экзаменов.
    # Выдуманная дата в маршруте останавливает сборку так же, как пустая
    # цитата в условии: человек пойдёт по ней к дедлайну.
    if write_route(root, programs, date.today().isoformat()):
        return 1
    from tools.week_packets import write_week_packets
    try:
        route = json.loads((root / "data" / "route.json").read_text(encoding="utf-8"))
        write_week_packets(root, index, details, week_conditions, route)
    except (ValueError, KeyError, TypeError, OSError) as error:
        print(f"НЕДЕЛЯ: {error}")
        return 1
    # Собеседование: у каких программ оно есть и какой цитатой подтверждено.
    from tools.interview import write_interview
    if write_interview(root, publishable(programs)):
        return 1

    (root / "data" / "index.json").write_text(text, encoding="utf-8", newline="\n")
    (root / "data" / "details.json").write_text(extra, encoding="utf-8", newline="\n")
    materials_dir = root / "data" / "materials"
    material_ids = sorted(path.stem for path in materials_dir.glob("*.json")) if materials_dir.exists() else []
    (root / "data" / "materials-index.json").write_text(
        json.dumps(material_ids, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8", newline="\n",
    )

    # Лента изменений собирается из журнала, который пишет review.
    log_path = root / "data" / "changelog.json"
    log = json.loads(log_path.read_text(encoding="utf-8")) if log_path.exists() else []
    names = {p["id"]: (p.get("name") or {}).get("ru") or p["id"] for p in programs}
    (root / "feed.xml").write_text(feed_xml(log, names), encoding="utf-8", newline="\n")
    # Those same approved records also have ordinary URLs visible without JS.
    from tools.seo import write_public_pages
    write_public_pages(root, publishable(programs))
    print(
        f"Записано программ: {len(index['programs'])}; "
        f"индекс {wire} байт по проводу, детали {extra_wire}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
