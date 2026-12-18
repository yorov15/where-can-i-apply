import contextlib
import io
import json
from urllib.error import HTTPError

from tools import check
from tools.snapshot import sha256_of_text

URL = "https://example.edu/admissions"
QUOTE = "Deadline: December 15"
PREVIOUS = f"Rules. {QUOTE}. All applicants must submit a transcript."
TODAY = "2026-12-18"


def fixture(tmp_path, *, manual=False, archive=False):
    programs = tmp_path / "data" / "programs"
    programs.mkdir(parents=True)
    (tmp_path / "tools").mkdir()
    (tmp_path / "tools" / "sources.toml").write_text(
        f'[demo]\nurls = ["{URL}"]\n' +
        (f'files = [{{path = "manual/demo.txt", url = "{URL}"}}]\n' if manual else ""),
        encoding="utf-8",
    )
    snapshot = tmp_path / "raw" / "demo" / "2026-12-01"
    snapshot.mkdir(parents=True)
    pages = [{"url": URL, "contentHash": sha256_of_text(PREVIOUS)}]
    (snapshot / "meta.json").write_text(json.dumps({
        "pages": [dict(pages[0], file="00.txt", kind="html")]
    }), encoding="utf-8")
    (snapshot / "00.txt").write_text(PREVIOUS, encoding="utf-8")
    record = {"id": "demo", "deadline": {"closes": "2026-12-30"},
              "textConditions": [{"evidence": QUOTE}],
              "source": {"lastVerified": "2026-12-01", "pages": pages}}
    if archive:
        record["source"]["recheck"] = {"urls": [URL]}
    path = programs / "demo.json"
    path.write_text(json.dumps(record), encoding="utf-8")
    return path


def run(tmp_path, fetcher, today=TODAY):
    output = io.StringIO()
    with contextlib.redirect_stdout(output):
        code = check.main([], root=tmp_path, today=today, fetcher=fetcher)
    return code, output.getvalue()


def http(code):
    def fetch(url):
        raise HTTPError(url, code, "test", {}, None)
    return fetch


def test_403_429_503_and_timeout_are_not_missing_and_never_verify(tmp_path):
    path = fixture(tmp_path)
    for fetcher in (http(403), http(429), http(503),
                    lambda url: (_ for _ in ()).throw(TimeoutError("test"))):
        rc, output = run(tmp_path, fetcher)
        assert rc == 0 and "НЕ ПРОВЕРЕНО" in output and "ПРОБЛЕМА:" not in output
        assert json.loads(path.read_text())["source"]["lastVerified"] == "2026-12-01"


def test_two_404_or_410_are_actionable_but_archived_url_is_not_new(tmp_path):
    fixture(tmp_path)
    rc, output = run(tmp_path, http(404))
    assert rc == 1 and output.count("ПРОБЛЕМА:") == 1 and URL in output
    record = tmp_path / "data" / "programs" / "demo.json"
    value = json.loads(record.read_text())
    value["source"]["recheck"] = {"urls": [URL]}
    record.write_text(json.dumps(value))
    rc, output = run(tmp_path, http(410))
    assert rc == 0 and "АРХИВНЫЙ АДРЕС" in output


def test_one_404_followed_by_200_does_not_alert(tmp_path):
    path = fixture(tmp_path)
    responses = iter([HTTPError(URL, 404, "test", {}, None), PREVIOUS.encode()])

    def fetch(url):
        result = next(responses)
        if isinstance(result, Exception):
            raise result
        return result

    rc, output = run(tmp_path, fetch)
    assert rc == 0 and "ПРОБЛЕМА:" not in output
    assert json.loads(path.read_text())["source"]["lastVerified"] == TODAY


def test_content_change_only_red_if_an_old_citation_is_lost(tmp_path):
    path = fixture(tmp_path)
    rc, output = run(tmp_path, lambda url: f"New menu. {PREVIOUS}".encode())
    assert rc == 0 and "ХЕШ ИЗМЕНИЛСЯ" in output
    assert json.loads(path.read_text())["source"]["lastVerified"] == "2026-12-01"
    rc, output = run(tmp_path, lambda url: PREVIOUS.replace("15", "19").encode())
    assert rc == 1 and "ПРОБЛЕМА:" in output and QUOTE in output


def test_manual_baseline_is_persisted_and_a_stable_change_is_reported(tmp_path):
    fixture(tmp_path, manual=True)
    rc, _ = run(tmp_path, lambda url: PREVIOUS.encode())
    assert rc == 0
    watch = tmp_path / "watch" / "live-hashes.json"
    assert json.loads(watch.read_text())["demo"]["pages"][URL] == sha256_of_text(PREVIOUS)
    rc, output = run(tmp_path, lambda url: PREVIOUS.replace("15", "19").encode(), "2026-12-19")
    assert rc == 1 and "ПРОБЛЕМА:" in output


def test_success_status_captcha_is_not_a_change(tmp_path):
    path = fixture(tmp_path)
    rc, output = run(tmp_path, lambda url: b"<h1>Just a moment...</h1>")
    assert rc == 0 and "НЕ ПРОВЕРЕНО" in output
    assert json.loads(path.read_text())["source"]["lastVerified"] == "2026-12-01"


def test_manual_failure_preserves_checked_date_and_retries_in_week(tmp_path):
    path = fixture(tmp_path, manual=True)
    program = json.loads(path.read_text())
    program["deadline"]["closes"] = "2027-06-30"
    path.write_text(json.dumps(program))
    assert run(tmp_path, lambda url: PREVIOUS.encode(), "2026-11-13")[0] == 0
    assert run(tmp_path, http(403), TODAY)[0] == 0
    watch = tmp_path / "watch" / "live-hashes.json"
    record = json.loads(watch.read_text())["demo"]
    assert record["checked"] == "2026-11-13" and record["attempted"] == TODAY
    assert "Проверять нечего" in run(tmp_path, http(403), "2026-12-19")[1]
    assert run(tmp_path, lambda url: PREVIOUS.encode(), "2026-12-25")[0] == 0
    assert json.loads(watch.read_text())["demo"]["checked"] == "2026-12-25"


def test_a_free_form_recheck_note_or_other_url_cannot_hide_a_new_404(tmp_path):
    path = fixture(tmp_path)
    value = json.loads(path.read_text())
    value["source"]["recheck"] = {"reason": URL, "urls": ["https://example.edu/other"]}
    path.write_text(json.dumps(value))
    assert run(tmp_path, http(404))[0] == 1


def test_manual_404_needs_a_real_exact_archive_exception(tmp_path):
    path = fixture(tmp_path, manual=True)
    assert run(tmp_path, http(404))[0] == 1
    value = json.loads(path.read_text())
    value["source"]["recheck"] = {"urls": [URL]}
    path.write_text(json.dumps(value))
    rc, output = run(tmp_path, http(404), "2026-12-19")
    assert rc == 0 and "АРХИВНЫЙ АДРЕС" in output



def test_manual_hash_only_change_is_alert_no_red_and_keeps_signed_date(tmp_path):
    path = fixture(tmp_path, manual=True)
    assert run(tmp_path, lambda url: PREVIOUS.encode())[0] == 0
    contents = f"Updated menu. {PREVIOUS}".encode()
    rc, output = run(tmp_path, lambda url: contents, "2026-12-19")
    assert rc == 0 and "ХЕШ ИЗМЕНИЛСЯ (ручной источник)" in output and "ПРОБЛЕМА:" not in output
    assert json.loads(path.read_text())["source"]["lastVerified"] == "2026-12-01"
    assert "ХЕШ ИЗМЕНИЛСЯ" not in run(tmp_path, lambda url: contents, "2026-12-20")[1]


def test_manual_loss_remains_red_until_signed_quote_returns(tmp_path):
    fixture(tmp_path, manual=True)
    assert run(tmp_path, lambda url: PREVIOUS.encode())[0] == 0
    contents = PREVIOUS.replace("15", "19").encode()
    for day in ["2026-12-19", "2026-12-20"]:
        rc, output = run(tmp_path, lambda url: contents, day)
        assert rc == 1 and "цитаты больше не найдены" in output and QUOTE in output


def test_manual_change_without_having_seen_the_quote_does_not_confirm_loss(tmp_path):
    fixture(tmp_path, manual=True)
    assert run(tmp_path, lambda url: b"Menu. Open requirements in the browser.")[0] == 0
    rc, output = run(tmp_path, lambda url: b"Menu updated. Open requirements in the browser.", "2026-12-19")
    assert rc == 0 and "ХЕШ ИЗМЕНИЛСЯ" in output and "ПРОБЛЕМА:" not in output
