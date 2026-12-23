"""Формулировки условий для публичных страниц. Смысл полей тот же, что в js/catalog/rules.js.

«Не указано» остаётся «не указано»: страница не делает из молчания источника ни разрешение, ни запрет.
"""
import re

# Именительный для списков, родительный для «граждане …».
CENTRAL_ASIA = {
    "TJ": ("Таджикистан", "Таджикистана"),
    "UZ": ("Узбекистан", "Узбекистана"),
    "KZ": ("Казахстан", "Казахстана"),
    "KG": ("Кыргызстан", "Кыргызстана"),
    "TM": ("Туркменистан", "Туркменистана"),
}
TEST_LABEL = {
    "IELTS": "IELTS", "TOEFL_IBT": "TOEFL iBT", "TOEFL_IBT_2026": "TOEFL iBT по новой шкале 1–6",
    "DUOLINGO": "Duolingo", "PTE": "PTE", "HSK": "HSK", "TOPIK": "TOPIK", "JLPT": "JLPT",
    "SAT": "SAT", "ACT": "ACT",
}
GPA_SCALE = {"PERCENT": "%", "GPA_4": " из 4", "FIVE": " из 5", "TJ_5": " из 5", "GPA_4_5": " из 4,5"}


def rule(program, field):
    value = (program.get("eligibility") or {}).get(field)
    return value if isinstance(value, dict) else {}


def number(value):
    return str(value).removesuffix(".0").replace(".", ",")


def join(items, last="и"):
    items = list(items)
    return items[0] if len(items) == 1 else ", ".join(items[:-1]) + f" {last} " + items[-1]


def citizen_status(program, code):
    """open — по гражданству препятствий нет, closed — есть, None — источник не сказал."""
    data = rule(program, "citizenship")
    if code in (data.get("deny") or []):
        return "closed"
    if data.get("noLimit") is True or data.get("allow") == "*":
        return "open"
    if isinstance(data.get("allow"), list):
        return "open" if code in data["allow"] else "closed"
    return None


def names_citizenship(program, code):
    allow = rule(program, "citizenship").get("allow")
    return isinstance(allow, list) and code in allow


def citizenship_text(program):
    data = rule(program, "citizenship")
    if not data:
        return None
    # Свою страну в списке не называем: для её граждан это не зарубеж. Но если источник
    # пускает именно их, молчать нельзя: иначе видно только, кому подать нельзя.
    host = program.get("hostCountry")
    codes = [code for code in CENTRAL_ASIA if code != host or names_citizenship(program, code)]
    opened = [CENTRAL_ASIA[code][1] for code in codes if citizen_status(program, code) == "open"]
    closed = [CENTRAL_ASIA[code][1] for code in codes if citizen_status(program, code) == "closed"]
    if isinstance(data.get("allow"), list):
        text = f"Подать могут граждане {join(opened)}." if opened else ""
        return (text + f" В списке стран нет {join(closed)}." if closed else text).strip()
    if opened:
        text = f"Принимают иностранцев, в том числе граждан {join(opened)}."
        if data.get("noLimit") is True:
            text = f"Ограничений по гражданству источник не называет, граждане {join(opened)} могут подать."
        return text + (f" Не принимают граждан {join(closed)}." if closed else "")
    if data.get("definedBy") == "institution":
        return "Гражданство вуз проверяет по своим правилам, уточни в приёмной."
    return "Требование к гражданству источник не называет, уточни в приёмной."


def scores(options, last="или"):
    parts = []
    for option in options:
        label = TEST_LABEL.get(option.get("test"), option.get("test"))
        low = option.get("min")
        parts.append(f"{label} от {number(low)}" if low is not None else label)
    return join(dict.fromkeys(parts), last)


def language_text(program):
    data = rule(program, "language")
    if data.get("noLimit") is True:
        return "Обязательного языкового сертификата в условиях нет."
    options = data.get("anyOf") or []
    if options:
        text = f"Язык: {scores(options)}."
        if data.get("advisory") is True:
            text = f"Ориентир по языку: {scores(options)}, это не жёсткий порог."
        return text + (" Есть минимум по частям теста." if any(o.get("parts") for o in options) else "")
    if data.get("definedBy") == "institution":
        return "Уровень языка вуз определяет сам."
    return None


def exam_text(program):
    data = rule(program, "exam")
    options = data.get("anyOf") or []
    if data.get("noLimit") is True:
        return "Обязательного вступительного теста в условиях нет."
    if not options:
        return "Результат SAT или ACT прикладывать необязательно." if data.get("optional") is True else None
    if data.get("optional") is True:
        return f"{scores(options)}: можно приложить, но необязательно."
    if data.get("alternative") is True:
        return f"{scores(options)}: один из возможных путей, не единственный."
    if data.get("advisory") is True:
        if all(option.get("min") is None for option in options):
            return f"{scores(options)}: результат советуют приложить, но не требуют."
        return f"Ориентир: {scores(options)}, это не жёсткий порог."
    return f"Нужен результат {scores(options)}."


def age_text(program):
    data = rule(program, "age")
    parts = []
    if data.get("min") is not None:
        parts.append(f"от {data['min']}")
    if data.get("max") is not None:
        parts.append(f"до {data['max']} включительно")
    if data.get("maxExclusive") is not None:
        parts.append(f"меньше {data['maxExclusive']}")
    if not parts:
        return None
    return "Полных лет: " + ", ".join(parts) + "." + (" На какую дату считают возраст, смотри в источнике." if data.get("asOf") else "")


def school_text(program):
    data = rule(program, "schoolYears")
    if data.get("askBelow") is not None:
        need = data["askBelow"]
        return f"Источник ждёт {need} лет школы. Если у тебя {need - 1}, спроси приёмную до подачи."
    if data.get("min") is not None:
        return f"Нужно не меньше {data['min']} лет школы."
    return None


def gpa_text(program):
    data = rule(program, "gpa")
    if data.get("min") is None or data.get("scale") not in GPA_SCALE:
        return None
    value = number(data["min"]) + GPA_SCALE[data["scale"]]
    if data.get("advisory") is True:
        return f"Ориентир: {value}, это не жёсткий порог."
    return f"Средний балл от {value} или равный ему."


def graduation_text(program):
    data = rule(program, "graduationYear")
    if data.get("min") is not None:
        return f"Школу нужно окончить не раньше {data['min']} года."
    if data.get("max") is not None:
        return f"Школу нужно окончить не позже {data['max']} года."
    return None


def who_can_apply(program):
    """Тройки «поле — что проверяют — условие». Молчание источника здесь видно только у гражданства."""
    rows = (
        ("citizenship", "Гражданство", citizenship_text(program)), ("schoolYears", "Школа", school_text(program)),
        ("graduationYear", "Год выпуска", graduation_text(program)), ("age", "Возраст", age_text(program)),
        ("gpa", "Оценки", gpa_text(program)), ("language", "Язык", language_text(program)), ("exam", "Экзамен", exam_text(program)),
    )
    return [(field, name, re.sub(r"^Язык: ", "", text)) for field, name, text in rows if text]
