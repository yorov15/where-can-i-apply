"""Утверждение записи человеком.

Единственный файл, которому разрешено писать в data/programs/. У шага
извлечения такого права нет — поэтому непроверенное значение не может
попасть в выдачу, даже если кто-то забудет посмотреть.
"""

import copy
import json
import sys
from datetime import date
from pathlib import Path

from tools.fetch import latest_snapshot
from tools.changelog import record, summarize
from tools.schema import FIELDS, SIGNERS, absence_rule
from tools.snapshot import source_fingerprint
from tools.validate import side_snapshot_proof, validate_program


def field_changes(current, proposed) -> list[dict]:
    current_rules = (current or {}).get("eligibility", {})
    proposed_rules = proposed.get("eligibility", {})

    changes = []
    for field in FIELDS:
        before = current_rules.get(field)
        after = proposed_rules.get(field)
        if before == after:
            continue
        if before is None and after is None:
            continue
        changes.append({"field": field, "before": before, "after": after})
    return changes


# Эти поля review проставляет сам при утверждении, показывать их как
# изменения незачем.
SET_BY_REVIEW = frozenset({"eligibility", "source", "status", "leftEmpty"})


def other_changes(current, proposed: dict) -> list[dict]:
    """Что меняется помимо семи правил допуска.

    Раньше review показывал только правила, а название, покрытие, сроки и
    текстовые условия записывались молча. Человек утверждал «запись
    целиком», а видел треть — и подписывался под тем, чего не читал.
    """
    before = current or {}
    changes = []
    for key in sorted(set(before) | set(proposed)):
        if key in SET_BY_REVIEW:
            continue
        if before.get(key) == proposed.get(key):
            continue
        changes.append({"field": key, "before": before.get(key), "after": proposed.get(key)})
    return changes


def changed_pages(current, pages) -> list[str]:
    """Адреса страниц, чей текст разошёлся с записанным.

    Нужно, потому что источник может измениться, не меняя ни одного
    правила: у MIT перетасовалась карусель блога, у HKUST добавили абзац
    с определением. Цитаты при этом сходятся, предлагать человеку нечего,
    и review молча говорил «изменений нет» — а хеши в записи оставались
    прежними. Слежение после этого кричало бы об изменении вечно, и на
    него перестали бы смотреть.
    """
    stored = {
        page["url"]: page.get("contentHash")
        for page in ((current or {}).get("source") or {}).get("pages") or []
    }
    if not stored:
        return []
    return [
        page["url"]
        for page in pages
        if stored.get(page["url"]) != page["contentHash"]
    ]


def merge_proposed(current, proposed: dict) -> dict:
    """Накладывает предложение модели на утверждённую запись.

    null в предложении означает «модель ничего не нашла», а не «здесь
    ничего не должно быть»: extract.py прямо велит возвращать null, когда
    поля нет в тексте явно. Трактовать это как «убрать» — значит молча
    предлагать откат чужой работы, в том числе подписей человека, которых
    модель поставить не может в принципе.

    Убрать правило можно, отредактировав запись руками. Побочным эффектом
    того, что модель промолчала, — нельзя.
    """
    merged = copy.deepcopy(proposed)
    current_rules = (current or {}).get("eligibility") or {}
    merged.setdefault("eligibility", {})

    for field in FIELDS:
        if merged["eligibility"].get(field) is None and current_rules.get(field) is not None:
            merged["eligibility"][field] = copy.deepcopy(current_rules[field])

    # Отказы человека переносятся по той же причине, что и правила: их
    # ставит review, а предложение модели про них не знает. Без переноса
    # память об отказах стиралась бы при первой же следующей записи, и
    # вопросы возвращались бы все разом.
    # Пометки, которых модель не извлекает: женский вуз и «спроси, засчитают ли
    # школу». Повторное извлечение не должно их молча снимать.
    if (current or {}).get("womenOnly") and "womenOnly" not in merged:
        merged["womenOnly"] = copy.deepcopy(current["womenOnly"])
    years = merged["eligibility"].get("schoolYears")
    kept = current_rules.get("schoolYears") or {}
    if kept.get("askBelow") and years and years.get("notMeasured") and "askBelow" not in years:
        years["askBelow"] = kept["askBelow"]

    if kept.get("verifyShortSchool") and years and years.get("notMeasured") and "askBelow" not in years:
        years.setdefault("verifyShortSchool", True)

    declined = (current or {}).get("leftEmpty")
    if declined:
        merged["leftEmpty"] = copy.deepcopy(declined)

    # Тип программы ставит человек, а модель про него не знает и ставить
    # не должна. Без переноса первый же повторный review стёр бы его, и
    # сборка перестала бы работать.
    kind = (current or {}).get("kind")
    if kind:
        merged["kind"] = kind

    return merged


def unasked_fields(program: dict, current, content_hash: str) -> list[str]:
    """Пустые поля, о которых человека ещё не спрашивали на этом снимке.

    Отказ «нет, требование может быть, просто не на этой странице» —
    такое же решение, как подпись, и переспрашивать его каждый прогон
    вредно: на шестой раз человек начинает жать вслепую, а тогда он
    подпишет и то, чего не проверял.

    Отказ запоминается вместе с хешем снимка. Изменился текст источника —
    спрашиваем снова: на новом тексте ответ может быть другим.
    """
    declined = (current or {}).get("leftEmpty") or {}
    return [
        field
        for field in empty_fields(program)
        if declined.get(field) != content_hash
    ]


def remember_declined(program: dict, fields, content_hash: str) -> dict:
    """Записывает, что человек осознанно оставил поля пустыми."""
    remembered = copy.deepcopy(program)
    declined = dict(remembered.get("leftEmpty") or {})
    for field in fields:
        declined[field] = content_hash
    if declined:
        remembered["leftEmpty"] = declined
    return remembered


def prune_declined(program: dict) -> dict:
    """Убирает отметки об отказе с полей, у которых правило уже появилось.

    Отметка живёт только затем, чтобы не переспрашивать про пустое поле.
    Как только поле заполнено — подписью или новым правилом из источника —
    она ничего не значит и только вводит в заблуждение того, кто откроет
    запись руками.
    """
    pruned = copy.deepcopy(program)
    declined = pruned.get("leftEmpty")
    if not declined:
        pruned.pop("leftEmpty", None)
        return pruned

    empty = set(empty_fields(pruned))
    kept = {field: value for field, value in declined.items() if field in empty}
    if kept:
        pruned["leftEmpty"] = kept
    else:
        pruned.pop("leftEmpty", None)
    return pruned


def forget_declined(program: dict, fields) -> dict:
    """Снимает отметку «не спрашивать» с названных полей.

    Нужно, когда про поле узнали что-то новое уже после отказа. Отказ
    ставился по тогдашнему знанию, и держать его дальше — значит молча
    хоронить находку: источник не менялся, поэтому сам по себе вопрос
    больше не всплывёт никогда.

    Снимает только память о вопросе. Подписи и правила не трогает.
    """
    remembered = copy.deepcopy(program)
    declined = dict(remembered.get("leftEmpty") or {})
    for field in fields:
        declined.pop(field, None)
    if declined:
        remembered["leftEmpty"] = declined
    else:
        remembered.pop("leftEmpty", None)
    return remembered


def forget_signatures(program: dict, fields) -> dict:
    """Снимает подпись «ограничения нет» с названных полей.

    Подпись теперь уходит на сайт вместе с заметкой, и заметка читается
    людьми. Обрезанная — «минимального балла не» — видна всем, а
    исправить её было нечем: подписанное поле review больше не спрашивал.

    Снимает только подписи. Правила с цитатами не трогает: их меняет
    источник, а не человек.
    """
    cleared = copy.deepcopy(program)
    rules = cleared.get("eligibility") or {}
    for field in fields:
        if (rules.get(field) or {}).get("noLimit") is True:
            rules[field] = None
    return cleared


def forget_rules(program: dict, fields) -> dict:
    """Снимает с названных полей любое правило — и с цитатой тоже.

    Нужно, когда правило оказалось не от того пути поступления. У
    Назарбаева порог 4.0 стоял в таблице платного приёма, а карточка вела
    в конкурс на финпомощь, где балла аттестата нет вовсе, — и человеку
    с 3.9 карточка отказывала зря. Убрать такое правило было нечем:
    merge_proposed переносит утверждённое правило, когда предложение о
    поле молчит.
    """
    cleared = copy.deepcopy(program)
    rules = cleared.get("eligibility") or {}
    for field in fields:
        if field in rules:
            rules[field] = None
    return cleared


def _listed(args, flag: str) -> list[str]:
    """Поля из флага вида --resign=gpa,age."""
    return [
        field
        for arg in args
        if arg.startswith(flag + "=")
        for field in arg.split("=", 1)[1].split(",")
        if field
    ]


def empty_fields(program: dict) -> list[str]:
    """Поля, про которые в записи ничего нет.

    Каждое такое поле красит карточку в жёлтый с текстом «программа не
    указывает». Иногда это правда — мы не смотрели. А иногда человек
    страницу читал и требования там действительно нет. Второе надо уметь
    сказать, иначе жёлтыми становятся почти все записи и цвет перестаёт
    что-либо значить.
    """
    rules = program.get("eligibility", {})
    # Экзамен (SAT/ACT) — исключение: пустое поле «exam» значит «программа
    # его не просит» и карточку не жёлтит, подписи под отсутствием не нужно.
    return [field for field in FIELDS if field != "exam" and rules.get(field) is None]


def sign_absence(program: dict, field: str, today: str, note: str, by: str = "human") -> dict:
    """Ставит подпись под отсутствием требования. Вход не меняет."""
    signed = copy.deepcopy(program)
    signed.setdefault("eligibility", {})[field] = absence_rule(today, note, by)
    return signed


def sign_from_notes(program: dict, fields, notes: dict, today: str, by: str):
    """Подписывает пустые поля заметками из файла, без диалога.

    Так работает ассистент: заметки он пишет заранее, в
    proposed/<id>.signatures.json, прочитав страницы через tools.look.
    Поле без заметки не подписывается — возвращается в списке отказов, и
    на карточке остаётся честным «не указано», а не выдуманным «нет».
    """
    signed = program
    declined = []
    for field in fields:
        note = (notes.get(field) or "").strip()
        if not note:
            declined.append(field)
            continue
        signed = sign_absence(signed, field, today, note, by)
    return signed, declined


def say_yes(question: str) -> bool:
    """Ответ ассистента на вопрос review — вслух, чтобы было видно в выводе."""
    print(question + "да (ассистент)")
    return True


YES = ("да", "д", "y", "yes")
NO = ("нет", "н", "n", "no")


def ask(question: str, reader=input) -> bool:
    """Спрашивает, пока не получит внятный ответ.

    Раньше распознавалось только «да», а всё остальное молча считалось
    отказом — включая пустой Enter. Подсказка [да/нет] выглядит так,
    будто Enter соглашается, и человек, нажавший его, терял всю работу
    без единого слова об этом. Молчаливый отказ на согласие — худший вид
    ошибки: выглядит как успех.
    """
    while True:
        try:
            answer = reader(question).strip().lower()
        except EOFError:
            print("ввод закончился, считаю за отказ")
            return False
        if answer in YES:
            return True
        if answer in NO:
            return False
        print("   не понял. Напиши «да» или «нет»")


def verified_on(current, meta: dict, today: str) -> str:
    """Когда источник в последний раз видели таким, каким он записан.

    По этой дате tools.check назначает следующий заход к источнику.
    Утверждение по тому же снимку, что уже записан, — это правка текста,
    а не проверка: дата остаётся прежней. Иначе переформулировка сдвигала
    слежение, и лежащий сайт замечали позже.

    Но если тот же текст скачали заново уже после записанной даты — это
    проверка, и берётся более поздняя из двух дат.
    """
    source = (current or {}).get("source") or {}
    recorded = [(p.get("url"), p.get("contentHash")) for p in source.get("pages") or []]
    snapshot = [(p["url"], p["contentHash"]) for p in meta["pages"]]
    fetched = meta.get("fetchedAt")
    if recorded == snapshot and source.get("lastVerified"):
        # Даты в ISO, строки сравниваются как даты.
        return max(source["lastVerified"], fetched or "")
    return fetched or today


def approve(program: dict, today: str, pages: list[dict], by: str = "human") -> dict:
    """Утверждает запись и записывает все страницы источника с хешами.

    Страницы записываются целиком, а не одной первой: у половины программ
    правила допуска лежат не на ней. Пока запись помнила только первую,
    слежение молча пропускало изменения во всех остальных.

    Кто утвердил, записывается как есть: humanChecked ставится только
    человеку, у ассистента — approvedBy = assistant.
    """
    if by not in SIGNERS:
        raise ValueError(f"неизвестный подписант: {by}")
    approved = prune_declined(program)
    approved["source"] = dict(approved.get("source") or {})
    approved["source"]["approvedBy"] = by
    approved["status"] = "published"
    approved.setdefault("source", {})
    approved["source"]["url"] = pages[0]["url"]
    approved["source"]["pages"] = [
        {"url": page["url"], "contentHash": page["contentHash"]} for page in pages
    ]
    approved["source"]["lastVerified"] = today
    approved["source"].pop("contentHash", None)
    approved["source"]["humanChecked"] = by == "human"
    return approved


BRIEF_LIMIT = 400


def _brief(value) -> str:
    text = json.dumps(value, ensure_ascii=False)
    return text if len(text) <= BRIEF_LIMIT else text[:BRIEF_LIMIT] + " …"


def _show_list(before, after) -> None:
    """Показывает, что в списке добавилось и что убыло.

    Печатать список целиком «было» и «станет» бесполезно: шесть текстовых
    условий против пяти — две стены текста, отличающиеся одним элементом.
    Человек подтверждает, не имея возможности прочитать, а это то же
    самое, что не показывать вовсе.
    """
    removed = [item for item in before if item not in after]
    added = [item for item in after if item not in before]

    if not removed and not added:
        print("  изменился только порядок")
        return
    for item in removed:
        print("  убрать:   ", _brief(item))
    for item in added:
        print("  добавить: ", _brief(item))


def _one_line(value) -> str:
    """Значение в одну строку, без цитат и заметок — они и есть вся масса."""
    if value is None:
        return "пусто"
    if isinstance(value, dict):
        short = {k: v for k, v in value.items() if k not in ("evidence", "note")}
        return _brief(short)
    return _brief(value)


def show_new(program: dict) -> list[str]:
    """Как показать запись, которой ещё нет.

    Диффом новую запись показывать бессмысленно: «было null, станет ...»
    повторяется двенадцать раз и хоронит вопрос об утверждении под стеной
    JSON. Человек перестаёт читать — а чтение здесь и есть вся работа,
    ради которой шаг существует.
    """
    lines = []
    name = (program.get("name") or {}).get("ru") or program.get("id")
    lines.append(f"  {name}")
    lines.append(f"  {program.get('hostCountry')}, {program.get('level')}")

    coverage = program.get("coverage") or {}
    words = {True: "да", False: "нет", None: "не сказано"}
    lines.append(
        "  покрытие: обучение "
        f"{words.get(coverage.get('tuition'), '?')}"
        f", проживание {words.get(coverage.get('living'), '?')}"
        f", дорога {words.get(coverage.get('travel'), '?')}"
    )
    note = (coverage.get("note") or {}).get("ru")
    if note:
        lines.append(f"    {note}")

    deadline = program.get("deadline") or {}
    lines.append(
        f"  приём: {deadline.get('opens')} — {deadline.get('closes')}"
        f" ({deadline.get('confidence')})"
    )
    lines.append(f"  подача: {program.get('applyUrl')}")

    lines.append("  правила допуска:")
    rules = program.get("eligibility") or {}
    for field in FIELDS:
        lines.append(f"    {field:<15} {_one_line(rules.get(field))}")

    conditions = program.get("textConditions") or []
    lines.append(f"  условия текстом ({len(conditions)}):")
    for number, condition in enumerate(conditions, 1):
        lines.append(f"    {number}. {(condition.get('ru') or '')}")

    lines.append(f"  запись целиком, с цитатами: proposed/{program.get('id')}.json")
    return lines


def _show(change: dict) -> None:
    print(f"\n=== {change['field']} ===")
    before, after = change["before"], change["after"]

    if isinstance(before, list) or isinstance(after, list):
        _show_list(before or [], after or [])
        return

    print("было:  ", _brief(before))
    print("станет:", _brief(after))


def main(argv=None) -> int:
    # --ask-again снимает отметки «не спрашивать» и задаёт вопросы
    # заново. Без него находка, сделанная после отказа, не имеет
    # способа дойти до человека.
    args = list(argv if argv is not None else sys.argv[1:])
    ask_again = "--ask-again" in args
    # --resign=gpa,age — переподписать поля заново, например когда
    # заметка обрезалась на полуслове.
    resign = _listed(args, "--resign")
    # --drop=gpa — снять правило целиком, даже с цитатой. Для случая,
    # когда цитата верная, но относится к другому пути поступления.
    drop = _listed(args, "--drop")
    only = [a for a in args if not a.startswith("-")]
    # --by-assistant — утверждает ассистент: вопросов не задаёт, подписи
    # берёт из proposed/<id>.signatures.json и записывает их своими.
    by = "assistant" if "--by-assistant" in args else "human"
    confirm = say_yes if by == "assistant" else ask

    root = Path(__file__).resolve().parent.parent
    # Изолированная очередь агента: не перезаписываем чужие предложения
    # в общей proposed/. Формат: --proposed-dir=<путь>.
    queue = next((a.split("=", 1)[1] for a in args if a.startswith("--proposed-dir=")), None)
    proposed_dir = Path(queue) if queue else root / "proposed"
    programs_dir = root / "data" / "programs"
    programs_dir.mkdir(parents=True, exist_ok=True)

    # Точка в имени — служебный файл при записи (nazarbayev.signatures.json),
    # а не запись.
    candidates = (
        sorted(p for p in proposed_dir.glob("*.json") if "." not in p.stem)
        if proposed_dir.exists()
        else []
    )
    if not candidates:
        print("В proposed/ нет ни одной записи. Сначала tools.fetch и tools.extract.")
        return 1

    if only:
        candidates = [p for p in candidates if p.stem in only]
        if not candidates:
            print("Нет таких записей в proposed/: " + ", ".join(only))
            return 1

    for path in candidates:
        program_id = path.stem
        proposed = json.loads(path.read_text(encoding="utf-8"))

        snapshot_dir = latest_snapshot(root, program_id)
        if snapshot_dir is None:
            print(f"{program_id}: законченного снимка нет, сначала python -m tools.fetch")
            continue
        meta = json.loads((snapshot_dir / "meta.json").read_text(encoding="utf-8"))
        text = "\n\n".join(
            p.read_text(encoding="utf-8") for p in sorted(snapshot_dir.glob("*.txt"))
        )

        # Обязательные поля здесь не требуем: их ещё можно заполнить
        # подписью ниже, а отвергнуть запись до этого — значит не дать
        # её заполнить вообще.
        problems = validate_program(
            proposed, text, check_required=False, side_proof=side_snapshot_proof(root, proposed)
        )
        if problems:
            print(f"\n{program_id}: запись не прошла проверку, утверждать нечего:")
            for problem in problems:
                print("  -", problem)
            continue

        target = programs_dir / f"{program_id}.json"
        current = json.loads(target.read_text(encoding="utf-8")) if target.exists() else None
        # Журнал сравнивает с тем, что лежало на диске и что видели
        # читатели, а не с записью, у которой --resign или --drop уже
        # что-то стёрли: иначе снятое правило в ленту не попало бы.
        on_disk = current
        if ask_again and current is not None:
            current = forget_declined(current, FIELDS)
        if resign and current is not None:
            current = forget_signatures(current, resign)
        if drop and current is not None:
            for field in drop:
                before = (current.get("eligibility") or {}).get(field)
                if before is not None:
                    print(f"{program_id}: {field} — правило снято: {_brief(before)}")
            current = forget_rules(current, drop)

        # Отказы привязываются к отпечатку всего источника: человек
        # отвечает, глядя на объединённый текст всех страниц, значит и
        # переспрашивать надо при изменении любой из них.
        content_hash = source_fingerprint(meta["pages"])
        proposed = merge_proposed(current, proposed)
        changes = field_changes(current, proposed) + other_changes(current, proposed)
        empty = unasked_fields(proposed, current, content_hash)

        # Пустые поля — повод зайти, даже когда правила не менялись:
        # запись могла быть утверждена раньше, а подписи под отсутствием
        # требований ещё не поставлены.
        drifted = changed_pages(current, meta["pages"])
        if not changes and not empty:
            if not drifted:
                print(f"{program_id}: изменений нет")
                continue
            # Правила прежние, цитаты сходятся — иначе проверка выше
            # не пропустила бы запись. Меняется только текст вокруг.
            print(f"\n{program_id}: источник изменился, но правила и цитаты прежние")
            for url in drifted:
                print("  ", url)
            if not confirm("\nОбновить отметку о проверке? [да/нет] "):
                print("пропущено")
                continue

        if changes:
            if current is None:
                print(f"\n{program_id}: новая запись, такой ещё нет")
                for line in show_new(proposed):
                    print(line)
            else:
                print(f"\n{program_id}: изменений {len(changes)}")
                for change in changes:
                    _show(change)

            if not confirm("\nУтвердить эту запись целиком? [да/нет] "):
                print("пропущено")
                continue
        else:
            print(f"\n{program_id}: правила не менялись, но есть пустые поля")

        if empty and by == "assistant":
            notes_path = proposed_dir / f"{program_id}.signatures.json"
            notes = (
                json.loads(notes_path.read_text(encoding="utf-8"))
                if notes_path.exists()
                else {}
            )
            proposed, declined = sign_from_notes(
                proposed, empty, notes, date.today().isoformat(), by
            )
            for field in empty:
                if field in declined:
                    print(f"  {field}: заметки нет, оставлено пустым")
                else:
                    print(f"  {field}: подписано ассистентом — {notes[field].strip()}")
            if declined:
                proposed = remember_declined(proposed, declined, content_hash)
            if not changes and not field_changes(current, proposed) and not declined:
                print(f"{program_id}: ничего не подписано, запись не тронута")
                continue
        elif empty:
            print(f"\nОсталось {len(empty)} пустых полей.")
            print("Пустое поле красит карточку в жёлтый: «программа не указывает».")
            print("Если ты открывал страницу и требования там правда нет — скажи да,")
            print("и поле перестанет желтить выдачу. Подпись будет твоя, не модели.")
            today = date.today().isoformat()
            declined = []
            print(f"Проверить самому: python -m tools.look {program_id} <слово>")
            for field in empty:
                if not ask(f"  {field}: требования на странице нет? [да/нет] "):
                    declined.append(field)
                    continue
                note = input("     чем именно ручаешься (одной строкой): ").strip()
                if not note:
                    print("     без пояснения подпись не ставится, пропускаю")
                    continue
                proposed = sign_absence(proposed, field, today, note)

            # Отказ запоминается вместе с хешем снимка: пока источник не
            # изменился, второй раз не спросим.
            if declined:
                proposed = remember_declined(proposed, declined, content_hash)

            if not changes and not field_changes(current, proposed) and not declined:
                print(f"{program_id}: ничего не подписано, запись не тронута")
                continue

        # Проверяем то, что действительно запишется: после слияния с
        # утверждённой записью и после подписей. Перенесённое правило могло
        # опираться на цитату, которой в новом снимке уже нет.
        problems = validate_program(proposed, text, side_proof=side_snapshot_proof(root, proposed))
        if problems:
            print(f"\n{program_id}: итоговая запись не проходит проверку:")
            for problem in problems:
                print("  -", problem)
            print("Ничего не записано.")
            continue

        checked = verified_on(current, meta, date.today().isoformat())
        approved = approve(proposed, checked, meta["pages"], by)
        target.write_text(
            json.dumps(approved, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        print(f"{program_id}: записано в {target}")
        # Что изменилось, уходит в журнал, из которого собирается лента
        # feed.xml. Дата проверки и повторная подпись сюда не попадают.
        record(
            target.parent.parent / "changelog.json",
            date.today().isoformat(),
            program_id,
            summarize(on_disk, approved),
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
