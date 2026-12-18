"""Слежение за источниками: не изменились ли требования.

Частота вычисляется из даты дедлайна самой программы. Ручной список
частот устаревает в тот же день, когда его написали.
"""

import json
import sys
from datetime import date, timedelta
from http.client import HTTPException
from pathlib import Path
from urllib.error import HTTPError

from tools.fetch import http_fetch, kind_of, latest_snapshot
from tools.livewatch import checked_text, load_state, save_state, watch_pages
from tools.rollover import page_urls
from tools.snapshot import normalize, sha256_of_text, strip_volatile
from tools.sources import load_sources

INTERVAL_DAYS = {"daily": 1, "weekly": 7, "monthly": 30}


def days_until(closes, today: str):
    if not closes:
        return None
    return (date.fromisoformat(closes) - date.fromisoformat(today)).days


def frequency_for(deadline: dict, today: str) -> str:
    left = days_until((deadline or {}).get("closes"), today)
    if left is None or left < 0:
        return "monthly"
    if left < 30:
        return "daily"
    if left <= 90:
        return "weekly"
    return "monthly"


def is_due_since(last, deadline: dict, today: str) -> bool:
    if not last:
        return True
    frequency = frequency_for(deadline or {}, today)
    due_on = date.fromisoformat(last) + timedelta(days=INTERVAL_DAYS[frequency])
    return date.fromisoformat(today) >= due_on


def is_due(program: dict, today: str) -> bool:
    last = (program.get("source") or {}).get("lastVerified")
    return is_due_since(last, program.get("deadline") or {}, today)



GONE = {404, 410}
ACCESS_ERRORS = (OSError, HTTPException, ValueError)


class MissingSource(OSError):
    """У проверки дважды зарегистрирован HTTP 404/410."""


def fetch_for_check(url, fetcher):
    try:
        return fetcher(url)
    except HTTPError as first:
        first.close()
        if first.code not in GONE:
            raise
        try:
            return fetcher(url)
        except HTTPError as second:
            second.close()
            if second.code in GONE:
                raise MissingSource(str(second)) from None
            raise


def live_text(url, fetcher, expected=None):
    """Два 404/410 подтверждают адрес; остальные сбои ничего не доказывают."""
    try:
        body = fetch_for_check(url, fetcher)
        if expected and kind_of(body) != expected:
            raise ValueError(f"ожидался {expected}, получен {kind_of(body)}")
        return "ok", checked_text(body)
    except MissingSource as error:
        return "gone", str(error)
    except ACCESS_ERRORS as error:
        return "unverified", str(error)


def archived_pages(root, program, volatile=()):
    """Только страницы, хеш которых относится к подписанной записи."""
    snapshot = latest_snapshot(root, program["id"])
    if snapshot is None:
        return {}
    meta = json.loads((snapshot / "meta.json").read_text(encoding="utf-8"))
    signed = {(page["url"], page["contentHash"]) for page in program["source"]["pages"]}
    verified = {}
    for page in meta["pages"]:
        if (page["url"], page["contentHash"]) not in signed:
            continue
        text = (snapshot / page["file"]).read_text(encoding="utf-8")
        if sha256_of_text(strip_volatile(text, volatile)) == page["contentHash"]:
            verified[page["url"]] = text, page.get("kind")
    return verified


def citations(value):
    if isinstance(value, dict):
        for key, item in value.items():
            if key in {"evidence", "closesEvidence"} and isinstance(item, str):
                if quote := normalize(item):
                    yield quote
            elif key != "source":
                yield from citations(item)
    elif isinstance(value, list):
        for item in value:
            yield from citations(item)


def verified_pages(program, archived, volatile, fetcher, *, observed_claims=None):
    """Различает потерянное доказательство и просто новый хеш/ошибку сети."""
    source = program["source"]
    results = {}
    changed = set()
    for page in source["pages"]:
        url = page["url"]
        state, text = live_text(url, fetcher, archived.get(url, ("", None))[1])
        results[url] = state, text
        if state == "ok" and sha256_of_text(strip_volatile(text, volatile)) != page["contentHash"]:
            changed.add(url)

    def missing_quotes():
        fresh = [text for state, text in results.values() if state == "ok"]
        unknown = [old for url, (old, _) in archived.items() if results[url][0] != "ok"]
        return {quote for quote in quotes if not any(quote in text for text in fresh + unknown)}

    quotes = set(citations(program))
    missing = missing_quotes()
    candidates = {
        url: sorted(q for q in missing if q in archived.get(url, ("", None))[0]
                    and (observed_claims is None or sha256_of_text(q) in observed_claims.get(url, ())))
        for url in changed
    }
    for url, original in sorted(candidates.items()):
        if original:
            state, text = live_text(url, fetcher, archived[url][1])
            results[url] = (state if state == "ok" else "unverified"), text

    confirmed = missing_quotes()
    lost = {url: [quote for quote in original if quote in confirmed]
            for url, original in candidates.items() if results[url][0] == "ok"}
    return results, changed, {url: entries for url, entries in lost.items() if entries}


def print_lost_quotes(key, lost):
    print(f"ПРОБЛЕМА: {key}: цитаты больше не найдены в официальном источнике")
    for url, quotes in lost.items():
        print(f"   {url} ({len(quotes)} цитат)")
        for quote in quotes:
            print(f"   {quote}")


def recheck_urls(source):
    recheck = source.get("recheck")
    history = recheck.get("urls") if isinstance(recheck, dict) else None
    return {url for url in history if isinstance(url, str)} if isinstance(history, list) else set()


def manual_due(record, deadline, today):
    attempted = record.get("attempted")
    checked = record.get("checked")
    if attempted and attempted > (checked or ""):
        # Сайт мог ограничить робота. Попробуем ещё раз быстрее месячного
        # интервала, но не будем дёргать его каждый день без близкого срока.
        delay = 1 if frequency_for(deadline, today) == "daily" else 7
        return date.fromisoformat(today) >= date.fromisoformat(attempted) + timedelta(days=delay)
    return is_due_since(checked, deadline, today)


def exit_code(stale, missing, manual) -> int:
    """Чем робот по расписанию должен считать тревогой.

    Ручной источник — постоянное состояние, а не событие: портал
    российской квоты рисуется скриптом и программе недоступен всегда.
    Роняя на нём прогон, робот краснел бы каждый день, и на его тревоги
    перестали бы смотреть — вместе с настоящими.

    Красный прогон означает подтверждённо потерянную цитату или
    недоступный действующий адрес (дважды 404/410). Изменение хеша
    само по себе не означает, что требования исчезли.
    """
    return 1 if stale or missing else 0


def main(argv=None, *, root=None, today=None, fetcher=None) -> int:
    force = "--now" in (argv if argv is not None else sys.argv[1:])
    root = root if root is not None else Path(__file__).resolve().parent.parent
    today = today if today is not None else date.today().isoformat()
    fetcher = fetcher if fetcher is not None else http_fetch
    paths = sorted((root / "data" / "programs").glob("*.json"))
    if not paths:
        print("Программ пока нет.")
        return 0

    sources = load_sources(root / "tools" / "sources.toml")
    watch_path = root / "watch" / "live-hashes.json"
    watch_state = load_state(watch_path)
    initial_state = dict(watch_state)
    stale, missing, manual = [], [], []
    checked = 0
    for path in paths:
        program = json.loads(path.read_text(encoding="utf-8"))
        key = program["id"]
        entry = sources.get(key, {})
        volatile = entry.get("volatile", [])
        source = program.get("source") or {}
        archived_urls = recheck_urls(source)
        if entry.get("files"):
            # У вручную сохранённой страницы свой хеш наблюдения: браузерный
            # снимок и текст прямого GET не всегда совпадают.
            record = watch_state.get(key, {})
            if not force and not manual_due(record, program.get("deadline") or {}, today):
                continue
            checked += 1
            urls = page_urls(entry, limit=None)
            failures, observations = {}, {}
            previous = record.get("pages", {})
            pages, manual_changes, unreachable = watch_pages(
                urls, volatile, previous, lambda url: fetch_for_check(url, fetcher),
                failures=failures, observations=observations,
            )
            claims = {url: ids for url, ids in (record.get("claims") or {}).items() if url in urls}
            archive = archived_pages(root, program, volatile) if source.get("pages") and observations else {}
            signed_hashes = {page["url"]: page["contentHash"] for page in source.get("pages", [])}
            quotes = {(sha256_of_text(quote), quote) for quote in citations(program)}
            lost = {}
            if manual_changes:
                # Обычный GET иногда не содержит фрагмента, который видит
                # человек. Утрата подтверждается лишь для цитаты, которая
                # уже была видна роботу на этом адресе.
                prior_claims = {
                    url: {key for key, quote in quotes
                          if quote in archive.get(url, ("", None))[0]
                          and (key in claims.get(url, ()) or previous.get(url) == signed_hashes.get(url))
                          and quote not in observations[url]}
                    for url in manual_changes
                }
                if any(prior_claims.values()):
                    _, _, lost = verified_pages(program, archive, volatile, fetcher, observed_claims=prior_claims)
                for url in manual_changes:
                    if url not in lost:
                        print(f"{key}: ХЕШ ИЗМЕНИЛСЯ (ручной источник) — {url}; проверь разницу, дата не обновлена")
                if lost:
                    stale.append(key)
                    print_lost_quotes(key, lost)
            for url, text in observations.items():
                if url in lost:
                    # Подтверждённое исчезновение не должно замолчать
                    # на следующем прогоне из-за принятого нового хеша.
                    pages[url] = previous[url]
                    continue
                ids = sorted(digest for digest, quote in quotes if quote in text and quote in archive.get(url, ("", None))[0])
                if ids:
                    claims[url] = ids
                else:
                    claims.pop(url, None)
            watch_state[key] = {"attempted": today, "pages": pages, **({"claims": claims} if claims else {})}
            if not unreachable and not lost:
                watch_state[key]["checked"] = today
            elif record.get("checked"):
                watch_state[key]["checked"] = record["checked"]
            permanent = []
            for url in unreachable:
                error = failures.get(url)
                if isinstance(error, MissingSource):
                    if url in archived_urls:
                        print(f"{key}: АРХИВНЫЙ АДРЕС — {url} — {error}")
                    else:
                        permanent.append(url)
                        print(f"   {url} — {error}")
                else:
                    manual.append(key)
                    detail = f" — {error}" if error else ""
                    print(f"{key}: НЕ ПРОВЕРЕНО (ручной источник) — {url}{detail}")
            if permanent:
                missing.append(key)
                print(f"ПРОБЛЕМА: {key}: подтверждён HTTP 404/410 ({len(permanent)} ручных адресов)")
            continue

        if not force and not is_due(program, today):
            continue

        checked += 1
        if not source.get("pages"):
            missing.append(key)
            print(f"ПРОБЛЕМА: {key}: в записи нет страниц источника")
            continue
        results, changed, lost = verified_pages(program, archived_pages(root, program, volatile), volatile, fetcher)
        permanent = []
        for url, (state, detail) in results.items():
            if state == "gone" and url not in archived_urls:
                permanent.append(url)
                print(f"   {url} — {detail}")
            elif state == "gone":
                print(f"{key}: АРХИВНЫЙ АДРЕС — {url} — {detail}")
            elif state != "ok":
                print(f"{key}: НЕ ПРОВЕРЕНО — {url} — {detail}")
        if permanent:
            missing.append(key)
            print(f"ПРОБЛЕМА: {key}: подтверждён HTTP 404/410 ({len(permanent)} адресов)")
        if lost:
            stale.append(key)
            print_lost_quotes(key, lost)

        for url in sorted(changed - lost.keys()):
            if results[url][0] == "ok":
                print(f"{key}: ХЕШ ИЗМЕНИЛСЯ — {url}; проверь разницу, дата не обновлена")

        if not changed and all(state == "ok" for state, _ in results.values()):
            if source.get("lastVerified") != today:
                source["lastVerified"] = today
                path.write_text(json.dumps(program, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            print(f"{key}: без изменений")

    if watch_state != initial_state:
        save_state(watch_path, watch_state)
    if not checked:
        print(f"Проверять нечего: у всех {len(paths)} программ срок проверки ещё не подошёл.")
        print("Проверить всё равно: python -m tools.check --now")
    return exit_code(stale, missing, manual)


if __name__ == "__main__":
    sys.exit(main())
