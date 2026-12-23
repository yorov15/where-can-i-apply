"""Словарь и конкурсы в самой разметке: поисковые и ИИ-роботы часто читают страницу без JavaScript.

Источник прежний: js/guide/glossary.js и data/opportunities.json. Словарь повторяет разметку
js/glossary-page.js, скрипт потом рисует тот же список поверх. Конкурсы стоят в <noscript>:
со скриптом список другой, он зависит от сегодняшней даты и фильтров.
"""
import html
import json
import re
from pathlib import Path

START = "<!-- static:start -->"
END = "<!-- static:end -->"
STRING = r"'((?:[^'\\]|\\.)*)'"


def esc(value):
    return html.escape(str(value or ""), quote=False)


def unquote(value):
    return re.sub(r"\\(.)", r"\1", value)


def glossary_terms(source):
    groups = re.findall(rf"\[{STRING}, {STRING}\]", source.split("export const GROUPS = [", 1)[1].split("\n];", 1)[0])
    terms = []
    for item in re.split(r"\n  \{", source.split("export const TERMS = [", 1)[1].split("\n];", 1)[0])[1:]:
        fields = {key: unquote(value) for key, value in re.findall(rf"\b(id|group|en|ru|text): {STRING}", item)}
        if set(fields) != {"id", "group", "en", "ru", "text"}:
            raise ValueError(f"glossary.js: не разобран термин {fields.get('id')}")
        terms.append(fields)
    return groups, terms


def glossary_list(source):
    groups, terms = glossary_terms(source)
    result = ""
    for key, title in groups:
        result += f"<h2>{esc(title)}</h2>"
        for term in terms:
            if term["group"] == key:
                result += f'\n<details class="faq" id="{esc(term["id"])}"><summary>{esc(term["en"])} — {esc(term["ru"])}</summary><p>{esc(term["text"])}</p></details>'
        result += "\n"
    return result


def contest_list(items):
    result = "<noscript>"
    for item in items:
        deadline = ".".join(reversed(item["deadline"].split("-"))) if item.get("deadline") and item.get("state") == "confirmed" else None
        url = item["source"]["url"]
        result += f'\n<article><h2>{esc(item["name"])}</h2><p>{esc(item["organizer"])}. {esc(item["action"])}</p><p>Кому: {esc(item["eligibility"])}</p>'
        result += f"<p>Срок: {deadline}.</p>" if deadline else "<p>Срок следующего набора не подтверждён.</p>"
        result += f'<p><a href="{html.escape(url)}" target="_blank" rel="noopener">Условия организатора</a></p></article>'
    return result + "\n</noscript>"


def fill(page, content):
    if page.count(START) != 1 or page.count(END) != 1:
        raise ValueError("Нет пары меток static:start и static:end")
    return page.split(START, 1)[0] + START + content + END + page.split(END, 1)[1]


def write_static_lists(root: Path):
    glossary = root / "glossary.html"
    if glossary.exists():
        source = (root / "js/guide/glossary.js").read_text(encoding="utf-8")
        glossary.write_text(fill(glossary.read_text(encoding="utf-8"), glossary_list(source)), encoding="utf-8", newline="\n")
    contests = root / "opportunities.html"
    if contests.exists():
        items = json.loads((root / "data/opportunities.json").read_text(encoding="utf-8"))
        contests.write_text(fill(contests.read_text(encoding="utf-8"), contest_list(items)), encoding="utf-8", newline="\n")


if __name__ == "__main__":
    write_static_lists(Path(__file__).resolve().parents[1])
