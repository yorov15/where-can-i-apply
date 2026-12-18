"""Точные источники взносов и проверка цены экзамена для курса денег."""
import json
import re
from urllib.parse import urlsplit
from tools.snapshot import normalize, sha256_of_text


# Отдельные строки, которые не являются вступительным взносом и не
# должны попадать в прежний feeOf. Сверены с теми же подписанными гидами.
EXAM_EXPENSES = {
    "The Admissions Test fee is USD 15.": ("test", 15, "USD"),
    "Applicants taking the test online are additionally required to pay a USD 38 online proctoring fee. This fee is charged directly by the external proctoring service and is not a fee charged by UCA.": ("proctoring", 38, "USD"),
    "No, the online application (registration) and the participation in the admission examinations is free of charge.": ("test", 0, None),
}
EXAM_ALTERNATIVES = {
    "Applicants may submit SAT scores instead of the relevant UCA Admissions Test components.",
    "Applicants may submit valid IELTS, TOEFL, or Cambridge English results instead of taking UCA's English language admissions test.",
}


def published_exam_term(condition, sources):
    quote = condition.get("evidence")
    if quote not in EXAM_EXPENSES and quote not in EXAM_ALTERNATIVES:
        return {}
    source = sources.get(normalize(quote or "")) or (condition.get("fee") or {}).get("source")
    if not source:
        return {}
    official = {key: source[key] for key in ("url", "lastVerified")}
    if quote in EXAM_EXPENSES:
        kind, amount, currency = EXAM_EXPENSES[quote]
        return {"examExpense": {"kind": kind, "amount": amount, "currency": currency, "source": official}}
    if quote in EXAM_ALTERNATIVES:
        return {"examAlternative": official}
    return {}


def fee_scope(fee: dict, text: str) -> str | None:
    evidence = normalize(fee.get("evidence", ""))
    if re.search(r"for up to five choices|whether you apply to a single course or use all five choices", evidence, re.I):
        return "ucas"
    if fee.get("currency") == "SEK" and (re.search(r"regardless of how many programmes|all other programmes applied for", evidence, re.I)
                                              or "University Admissions" in text):
        return "sweden"
    if re.search(r"to register for the test|exam registration fee|test fee", evidence, re.I):
        return "test"
    if (re.search(r"either .{0,140} or |for fee-paying applicants|if you apply for more|per stage", evidence, re.I)
        or re.search(r"самофинансирующ|этап.{0,60}этап|\b(?:или|либо)\s+\d|\d[\d .\u00a0]*\s+(?:вон|доллар\w*|юан\w*|иен|евро|тенге)\s+(?:для|на)\b",
                     text.split(". ", 1)[0], re.I)):
        return "variant"
    return None


def signed_fee_sources(root, program):
    """Нет fee.source: найти ровно подписанную страницу с точной цитатой."""
    source = program.get("source") or {}
    checked = source.get("lastVerified")
    conditions = program.get("textConditions") or []
    quotes = {normalize(c["fee"].get("evidence") or "") for c in conditions if c.get("fee") and not c["fee"].get("source")}
    quotes.update(normalize(c["evidence"]) for c in conditions if c.get("evidence") in (EXAM_EXPENSES.keys() | EXAM_ALTERNATIVES)
                  and not (c.get("fee") or {}).get("source"))
    quotes.discard("")
    if not checked or not quotes:
        return {}
    signed = {(page["url"], page["contentHash"]) for page in source.get("pages") or []}
    folder = root / "raw" / program["id"]
    found = {}
    for meta_path in sorted(folder.glob("*/meta.json"), reverse=True):
        try:
            meta = json.loads(meta_path.read_text(encoding="utf-8"))
            for page in meta["pages"]:
                fingerprint = (page["url"], page["contentHash"])
                if fingerprint not in signed:
                    continue
                body = (meta_path.parent / page["file"]).read_text(encoding="utf-8")
                if sha256_of_text(body) != fingerprint[1]:
                    continue
                canonical = normalize(body)
                for proof in quotes:
                    if proof in canonical:
                        found.setdefault(proof, {"url": fingerprint[0], "lastVerified": min(checked, meta["fetchedAt"])})
        except (OSError, ValueError, KeyError, TypeError):
            continue
        if len(found) == len(quotes):
            break
    return found


def validate_exam_price(track, root):
    from tools.exam_timing import source_problems
    from tools.route import _is_iso_day
    rate = track.get("internationalPrice")
    if rate is None:
        return []
    if not isinstance(rate, dict) or not isinstance(rate.get("source"), dict):
        return ["internationalPrice: требуется источник"]
    source = rate["source"]
    errors = source_problems(source, root, "internationalPrice")
    if urlsplit(source.get("url") or "").hostname != urlsplit(track.get("site") or "").hostname:
        errors.append("internationalPrice: источник не на официальном сайте экзамена")
    if source.get("approvedBy") != "assistant" or not _is_iso_day(rate.get("checkBy")) or rate.get("currency") != "USD":
        errors.append("internationalPrice: дата новой сверки, подпись, валюта")
    proof = (source.get("quotes") or [""])[0]
    parts = re.findall(r"\$(\d+)", proof) if isinstance(proof, str) else []
    if len(parts) != 2 or type(rate.get("amount")) is not int or rate["amount"] != sum(map(int, parts)):
        errors.append("internationalPrice: сумма не равна двум тарифам в цитате")
    return errors
