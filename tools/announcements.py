"""Новое объявление: вышло ли оно в разделе по новому адресу?

Часть источников — объявление на один цикл. На новый набор выходит
отдельная страница, а старая не меняется: check.py этого не увидит, а
rollover.py ходит только по старым адресам. Здесь робот смотрит список
объявлений раздела и ищет ссылку с нужными словами, которая новее той,
что записана в sources.toml. Это подсказка: карточку обновляет человек,
с цитатой, и тогда же меняет адрес в sources.toml.

Включается в sources.toml таблицей [<id>.newAnnouncement]: section —
адрес раздела, title — слова из заголовка.
"""

import re
import sys
from datetime import date
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin

from tools.fetch import http_fetch, with_retries
from tools.rollover import page_urls
from tools.sources import load_sources

# Адрес статьи несёт дату и номер: .../t20251124_11759137.htm
ARTICLE = re.compile(r"/t(\d{8})_(\d+)\.html?$")


def article_key(url: str):
    """Чем статья новее, тем ключ больше. None — это не статья."""
    match = ARTICLE.search(url)
    return (match.group(1), int(match.group(2))) if match else None


class _Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []
        self._href = None
        self._text = []

    def handle_starttag(self, tag, attrs):
        if tag == "a":
            self._href = dict(attrs).get("href")
            self._text = []

    def handle_data(self, data):
        if self._href:
            self._text.append(data)

    def handle_endtag(self, tag):
        if tag == "a" and self._href:
            self.links.append((self._href, "".join(self._text).strip()))
            self._href = None


def article_links(raw: bytes, section: str) -> list[tuple[str, str]]:
    parser = _Links()
    parser.feed(raw.decode("utf-8", errors="replace"))
    links = ((urljoin(section, href), text) for href, text in parser.links)
    return [(url, text) for url, text in links if article_key(url)]


def find_new(raw: bytes, section: str, title: str, known: list[str]) -> list[tuple[str, str]]:
    newest = max(filter(None, map(article_key, known)), default=("", 0))
    wanted = "".join(title.split())
    found = {}
    for url, text in article_links(raw, section):
        # Пробелы и переносы внутри китайского заголовка — след вёрстки.
        if wanted in "".join(text.split()) and url not in known and article_key(url) > newest:
            found[url] = text
    return list(found.items())


def scan(sources: dict, fetcher):
    """Возвращает находки и отдельно — разделы, которые проверить не вышло."""
    hits, problems = [], []
    for program_id, entry in sources.items():
        setting = entry.get("newAnnouncement")
        if not setting:
            continue
        section = setting["section"]
        try:
            raw = fetcher(section)
        except Exception as error:
            problems.append(f"{program_id}: раздел не открылся ({type(error).__name__}) — {section}")
            continue
        # Пустой список статей — это заглушка или новая вёрстка, а не «новостей нет».
        if not article_links(raw, section):
            problems.append(f"{program_id}: в разделе нет ссылок на объявления — {section}")
            continue
        found = find_new(raw, section, setting["title"], page_urls(entry, limit=None))
        if found:
            hits.append((program_id, found))
    return hits, problems


def report(hits: list, today: str) -> str:
    if not hits:
        return ""
    lines = [
        f"Проверка на {today}. В разделе вышло объявление новее того, что записано "
        "в источниках. Открой страницу, внеси даты и условия в карточку с цитатой "
        "и замени адрес в `tools/sources.toml` — после этого робот закроет Issue сам.",
        "",
    ]
    for program_id, found in hits:
        lines.append(f"### `{program_id}`")
        lines.extend(f"- [{title}]({url})" for url, title in found)
        lines.append("")
    return "\n".join(lines)


def main(argv=None) -> int:
    args = argv if argv is not None else sys.argv[1:]
    out = Path(args[args.index("--out") + 1]) if "--out" in args else None
    root = Path(__file__).resolve().parent.parent
    sources = load_sources(root / "tools" / "sources.toml")
    watched = sum(1 for entry in sources.values() if entry.get("newAnnouncement"))
    hits, problems = scan(sources, with_retries(http_fetch))
    text = report(hits, date.today().isoformat())
    print(f"Разделов под наблюдением: {watched}, с новым объявлением: {len(hits)}")
    print(text)
    for problem in problems:
        print(f"::error::{problem}")
    if out:
        out.write_text(text, encoding="utf-8")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
