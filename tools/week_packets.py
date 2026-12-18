"""Публичные данные до первого дела Недели. Только источники сборки, без анкет.

Пакет цели атомарен: запись, условия, ссылка, требования подготовки.
Копии инструкций и треков общие. Отпечаток общего набора проверяет,
что условия и общую подготовку не прочитали с разных версий выкладки.
"""
import gzip
import hashlib
import json
import re
from pathlib import Path

VERSION = 1
MAX_GOAL_WIRE_BYTES = 20_000
ID = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*\Z")
# Эти поля читает подробный экран экзамена, а не первую Неделю.
# Календарь, заявленные сроки, пробники и их источники остаются.
EXAM_DETAILS_ONLY = {"format", "scoring", "note", "scheduleNote", "timingNote"}
COMMON_EXAMS = ("act", "duolingo", "ielts", "sat", "toefl")
COMMON_DOCS = ("application", "diploma", "essay", "passport", "photo", "transcript")


def _bytes(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), sort_keys=True).encode("utf-8")


def _read(folder: Path, code):
    if not isinstance(code, str) or not ID.fullmatch(code):
        raise ValueError(f"Неверный идентификатор подготовки: {code!r}")
    return json.loads((folder / f"{code}.json").read_text(encoding="utf-8"))


def _doc_codes(conditions):
    return sorted({
        code for condition in conditions
        for code in (condition.get("doc"), *(item.get("code") for item in condition.get("docExtras", [])))
        if code
    })


def packet_data(index, details, conditions, route, prep_dir):
    """Ключи результата — относительные имена публикаций текущей схемы."""
    prepared = {entry["id"]: entry for entry in route.get("prepared", [])}
    has_essays = set(route.get("essayPrograms", [])) | {
        id for id, entry in prepared.items() if entry.get("hasEssays")
    }
    tracks = {
        code: {key: value for key, value in _read(prep_dir / "exams", code).items()
               if key not in EXAM_DETAILS_ONLY}
        for code in route.get("tracks", [])
    }
    docs = {code: _read(prep_dir / "docs", code) for code in route.get("documents", [])}
    generation = hashlib.sha256(_bytes({"exams": tracks, "documents": docs})).hexdigest()[:24]
    stamp = {"version": VERSION, "generation": generation}
    result = {}
    for program in index["programs"]:
        id = program["id"]
        if not ID.fullmatch(id):
            raise ValueError(f"Неверный id цели: {id!r}")
        entry = prepared.get(id)
        goal_conditions = conditions[id]["textConditions"]
        result[f"{id}.json"] = {
            **stamp, "program": program, "details": {key: value for key, value in details["programs"][id].items()
                            if key != "coverageNote"},
            "conditions": goal_conditions, "prepared": entry,
            "examCodes": entry["tests"] if entry else [],
            "documentCodes": _doc_codes(goal_conditions),
            "essaySpec": _read(prep_dir, id) if id in has_essays else None,
        }
    for prefix, group in (("exam", tracks), ("doc", docs)):
        for code, value in group.items():
            result[f"shared/{prefix}/{code}.json"] = {**stamp, "value": value}
    # Групповой пакет используем только когда план всё равно запросит каждый
    # из входов. Это убирает повтор заголовков/ключей без подмены данных.
    for prefix, group, common in (("exam", tracks, COMMON_EXAMS), ("doc", docs, COMMON_DOCS)):
        if all(code in group for code in common):
            result[f"shared/{prefix}/common.json"] = {
                **stamp, "values": {code: group[code] for code in common},
            }
    return result


def goal_packet_files(results, ids):
    """Имена всех файлов первого прохода для этого порядка целей."""
    selected = [f"{id}.json" for id in dict.fromkeys(ids)]
    required = list(selected)
    for kind, field, default in (("exam", "examCodes", COMMON_EXAMS), ("doc", "documentCodes", COMMON_DOCS)):
        codes = {code for name in selected for code in results[name][field]}
        if set(default) <= codes:
            codes.difference_update(default)
            codes.add("common")
        required.extend(f"shared/{kind}/{code}.json" for code in sorted(codes))
    return required


def write_week_packets(root, index, details, conditions, route):
    result = packet_data(index, details, conditions, route, root / "data" / "prep")
    target = root / "data" / "week" / f"v{VERSION}"
    payloads = {name: _bytes(value) + b"\n" for name, value in result.items()}
    wire = {name: len(gzip.compress(body, compresslevel=6, mtime=0)) for name, body in payloads.items()}
    maximum = (0, "")
    for program in index["programs"]:
        id = program["id"]
        # Учитываем общие инструкции вместе с записью цели, не только один
        # JSON. Суммарный набор нескольких целей может быть больше.
        size = sum(wire[name] for name in goal_packet_files(result, [id]))
        maximum = max(maximum, (size, id))
        if size > MAX_GOAL_WIRE_BYTES:
            raise ValueError(f"{id}: {size} Б gzip с подготовкой, предел одной цели {MAX_GOAL_WIRE_BYTES}")
    for name, body in payloads.items():
        path = target / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(body)
    for path in target.rglob("*.json"):
        if path.relative_to(target).as_posix() not in result:
            path.unlink()
    print(f"Неделя: {len(index['programs'])} пакетов целей, наибольший с подготовкой: {maximum[0]} Б gzip ({maximum[1]})")
