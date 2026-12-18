import hashlib
import json
import tempfile
import unittest
from unittest.mock import patch
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path

from tools.reverify import (
    deadline_seen,
    page_diff,
    prune_identical,
    refreshed,
    report_for,
)
from tools.snapshot import sha256_of_text
from tools.review import main as review_main
from tools.validate import side_snapshot_proof, validate_program

URL = "https://a.gov/apply"


def write_snapshot(root: Path, program_id: str, day: str, text: str) -> str:
    folder = root / "raw" / program_id / day
    folder.mkdir(parents=True)
    (folder / "00.txt").write_text(text, encoding="utf-8")
    digest = sha256_of_text(text)
    meta = {
        "programId": program_id,
        "fetchedAt": day,
        "pages": [{"url": URL, "file": "00.txt", "kind": "html", "origin": "web", "contentHash": digest}],
    }
    (folder / "meta.json").write_text(json.dumps(meta), encoding="utf-8")
    return digest


def program_with(quote: str, digest: str, closes="2027-01-04") -> dict:
    return {
        "id": "primer",
        "eligibility": {
            "citizenship": {"allow": "*", "evidence": quote},
            "graduationYear": {
                "noLimit": True,
                "evidence": None,
                "checkedBy": "assistant",
                "checkedAt": "2026-09-01",
                "note": "года выпуска нет",
            },
        },
        "textConditions": [],
        "deadline": {"opens": None, "closes": closes, "recurring": "annual", "confidence": "confirmed"},
        "source": {
            "url": URL,
            "lastVerified": "2026-09-01",
            "pages": [{"url": URL, "contentHash": digest}],
            "approvedBy": "assistant",
            "humanChecked": False,
        },
    }


class TestDeadlineSeen(unittest.TestCase):
    def test_none_when_record_has_no_date(self):
        self.assertIsNone(deadline_seen(None, "January 4"))

    def test_finds_month_day(self):
        self.assertTrue(deadline_seen("2027-01-04", "Regular Action: January 4, 2027"))

    def test_finds_day_month(self):
        self.assertTrue(deadline_seen("2027-01-04", "Deadline 4 January 2027"))

    def test_finds_ordinal_and_short_month(self):
        self.assertTrue(deadline_seen("2027-01-04", "due Jan. 4th"))

    def test_finds_iso_date(self):
        self.assertTrue(deadline_seen("2027-01-04", "closes 2027-01-04"))

    def test_other_day_is_not_a_match(self):
        self.assertFalse(deadline_seen("2027-01-04", "Regular Action: January 5, 2027"))

    def test_day_inside_bigger_number_is_not_a_match(self):
        self.assertFalse(deadline_seen("2027-01-04", "January 14, 2027"))


class TestPageDiff(unittest.TestCase):
    def test_reports_removed_and_added(self):
        removed, added, n_removed, n_added = page_diff(
            "Apply by January 4. Fee is 75 dollars.",
            "Apply by January 5. Fee is 75 dollars.",
        )
        self.assertEqual(removed, ["Apply by January 4."])
        self.assertEqual(added, ["Apply by January 5."])
        self.assertEqual((n_removed, n_added), (1, 1))

    def test_identical_text_has_no_diff(self):
        self.assertEqual(page_diff("One. Two.", "One. Two.")[2:], (0, 0))


class TestReportFor(unittest.TestCase):
    def test_ok_when_quote_and_hash_match(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            digest = write_snapshot(root, "primer", "2026-09-24", "Citizenship does not matter. Jan 4.")
            result = report_for(root, program_with("Citizenship does not matter", digest))
        self.assertEqual(result["state"], "OK")
        self.assertEqual(result["problems"], [])

    def test_broken_when_quote_is_gone(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            digest = write_snapshot(root, "primer", "2026-09-24", "Page was rewritten. Jan 4.")
            result = report_for(root, program_with("Citizenship does not matter", digest))
        self.assertEqual(result["state"], "BROKEN")
        self.assertEqual(len(result["problems"]), 1)

    def test_changed_when_hash_differs_but_quotes_hold(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_snapshot(root, "primer", "2026-09-19", "Citizenship does not matter. Deadline Jan 4.")
            write_snapshot(root, "primer", "2026-09-24", "Citizenship does not matter. Deadline Jan 5.")
            old_digest = sha256_of_text("Citizenship does not matter. Deadline Jan 4.")
            result = report_for(root, program_with("Citizenship does not matter", old_digest))
        self.assertEqual(result["state"], "CHANGED")
        self.assertEqual(result["changed"][0]["added"], ["Deadline Jan 5."])
        self.assertFalse(result["deadlineSeen"])

    def test_no_snapshot_is_reported_not_crashed(self):
        with tempfile.TemporaryDirectory() as tmp:
            result = report_for(Path(tmp), program_with("x", "sha256:x"))
        self.assertEqual(result["state"], "NO_SNAPSHOT")


class TestRefreshed(unittest.TestCase):
    def test_hash_and_date_move_and_nothing_else(self):
        program = program_with("q", "sha256:old")
        meta = {"fetchedAt": "2026-09-24", "pages": [{"url": URL, "file": "00.txt", "contentHash": "sha256:new"}]}
        updated = refreshed(program, meta)
        self.assertEqual(updated["source"]["pages"], [{"url": URL, "contentHash": "sha256:new"}])
        self.assertEqual(updated["source"]["lastVerified"], "2026-09-24")
        self.assertEqual(updated["source"]["approvedBy"], "assistant")
        self.assertEqual(updated["eligibility"], program["eligibility"])
        self.assertEqual(program["source"]["lastVerified"], "2026-09-01")

    def test_date_never_moves_backwards(self):
        program = program_with("q", "sha256:old")
        program["source"]["lastVerified"] = "2026-09-30"
        meta = {"fetchedAt": "2026-09-24", "pages": [{"url": URL, "file": "00.txt", "contentHash": "sha256:n"}]}
        self.assertEqual(refreshed(program, meta)["source"]["lastVerified"], "2026-09-30")


class TestPruneIdentical(unittest.TestCase):
    def test_identical_new_snapshot_is_removed(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_snapshot(root, "primer", "2026-09-19", "Same text.")
            write_snapshot(root, "primer", "2026-09-24", "Same text.")
            self.assertTrue(prune_identical(root, "primer"))
            self.assertFalse((root / "raw" / "primer" / "2026-09-24").exists())
            self.assertTrue((root / "raw" / "primer" / "2026-09-19").exists())

    def test_different_new_snapshot_is_kept(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_snapshot(root, "primer", "2026-09-19", "Old text.")
            write_snapshot(root, "primer", "2026-09-24", "New text.")
            self.assertFalse(prune_identical(root, "primer"))
            self.assertTrue((root / "raw" / "primer" / "2026-09-24").exists())


class TestSideSnapshots(unittest.TestCase):
    """Цитата канала подачи стоит в своём снимке raw/apply-channels/, не в снимке программы."""

    PAGE = "Apply through the Common App: https://apply.example.edu/start\n"

    def program(self, root: Path, content_hash: str) -> dict:
        quote = "Applicants must hold a secondary school certificate."
        program = program_with(quote, write_snapshot(root, "primer", "2026-09-19", quote))
        program["applyChannel"] = {"routes": [{
            "type": "university", "name": "Портал", "url": "https://apply.example.edu/start", "note": "",
            "evidence": "Apply through the Common App",
            "source": {"url": "https://example.edu/apply", "lastVerified": "2026-11-25", "contentHash": content_hash},
        }]}
        return program

    def write_side(self, root: Path, data: bytes) -> None:
        folder = root / "raw" / "apply-channels" / "2026-11-25"
        folder.mkdir(parents=True)
        (folder / "primer-1.txt").write_bytes(data)

    def test_channel_quote_found_in_its_own_snapshot(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.write_side(root, self.PAGE.encode())
            result = report_for(root, self.program(root, sha256_of_text(self.PAGE)))
            self.assertEqual(result["problems"], [])

    def test_crlf_copy_after_checkout_still_matches(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.write_side(root, self.PAGE.replace("\n", "\r\n").encode())
            result = report_for(root, self.program(root, sha256_of_text(self.PAGE)))
            self.assertEqual(result["problems"], [])

    def test_other_hash_does_not_lend_its_text(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.write_side(root, self.PAGE.encode())
            result = report_for(root, self.program(root, sha256_of_text("другая страница")))
            self.assertTrue(any("applyChannel" in p for p in result["problems"]))


    def test_side_channel_does_not_prove_stale_academic_requirement(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            side = self.PAGE + "Old diploma policy.\n"
            self.write_side(root, side.encode())
            program = self.program(root, sha256_of_text(side))
            program["eligibility"]["citizenship"]["evidence"] = "Old diploma policy."
            queue = root / "isolated"
            queue.mkdir()
            (queue / "primer.json").write_text(json.dumps(program))
            output = StringIO()
            with patch("tools.review.__file__", str(root / "tools" / "review.py")), redirect_stdout(output):
                review_main(["--by-assistant", f"--proposed-dir={queue}"])
            self.assertIn("citizenship:", output.getvalue())
            self.assertNotIn("applyChannel", output.getvalue())
            self.assertFalse((root / "data/programs/primer.json").exists())

    def test_review_accepts_matching_side_channel_without_primary_link(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            self.write_side(root, self.PAGE.encode())
            proposed = self.program(root, sha256_of_text(self.PAGE))
            proposed["name"] = {"ru": "Пример"}
            proposed["coverage"] = {}
            queue = root / "isolated"
            queue.mkdir()
            (queue / "primer.json").write_text(json.dumps(proposed))
            with patch("tools.review.__file__", str(root / "tools" / "review.py")), redirect_stdout(StringIO()):
                review_main(["--by-assistant", f"--proposed-dir={queue}"])
            self.assertTrue((root / "data/programs/primer.json").is_file())

    def test_review_reports_bad_side_shapes_without_traceback(self):
        for case, expected in (
            ("channel-object", "applyChannel: нужен объект"),
            ("routes-list", "applyChannel.routes: нужен список"),
            ("channel-hash", "applyChannel.routes[1].source.contentHash: нужен SHA-256"),
            ("fee-hash", "условие 1: fee.source.contentHash: нужен SHA-256"),
        ):
            with self.subTest(case=case), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                program = self.program(root, sha256_of_text(self.PAGE))
                if case == "channel-object":
                    program["applyChannel"] = [{}]
                elif case == "routes-list":
                    program["applyChannel"]["routes"] = 7
                elif case == "channel-hash":
                    program["applyChannel"]["routes"][0]["source"]["contentHash"] = []
                else:
                    del program["applyChannel"]
                    program["textConditions"] = [{
                        "ru": "Взнос 20 долларов", "field": None, "kind": "money",
                        "evidence": "Application fee: $20.",
                        "fee": {
                            "amount": 20, "currency": "USD", "evidence": "Application fee: $20.",
                            "source": {"url": URL, "lastVerified": "2026-09-19", "contentHash": []},
                        },
                    }]
                queue = root / "isolated"
                queue.mkdir()
                (queue / "primer.json").write_text(json.dumps(program), encoding="utf-8")
                output = StringIO()
                with patch("tools.review.__file__", str(root / "tools" / "review.py")), redirect_stdout(output):
                    review_main(["--by-assistant", f"--proposed-dir={queue}"])
                self.assertIn(expected, output.getvalue())
                self.assertFalse((root / "data/programs/primer.json").exists())

    def test_side_proof_requires_readable_utf8_even_with_exact_hash(self):
        for unreadable in (False, True):
            with self.subTest(unreadable=unreadable), tempfile.TemporaryDirectory() as tmp:
                root = Path(tmp)
                body = self.PAGE.encode() if unreadable else self.PAGE.encode() + b"\xff"
                self.write_side(root, body)
                digest = "sha256:" + hashlib.sha256(body).hexdigest()
                program = self.program(root, digest)
                if unreadable:
                    with patch.object(Path, "read_bytes", side_effect=PermissionError("unreadable")):
                        self.assertEqual(side_snapshot_proof(root, program), {})
                else:
                    self.assertEqual(side_snapshot_proof(root, program), {})
                quote = program["eligibility"]["citizenship"]["evidence"]
                problems = validate_program(program, quote, side_proof={})
                self.assertTrue(any("applyChannel.routes[1].evidence" in p for p in problems))

    def test_fee_side_proves_fee_only_and_does_not_supply_other_notes(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            original = self.PAGE.encode()
            self.write_side(root, original)
            program = self.program(root, sha256_of_text(self.PAGE))
            raw = "Application fee: £34.50. Old deadline January 4."
            folder = root / "raw/application-fees/2026-11-25"
            folder.mkdir(parents=True)
            (folder / "primer.txt").write_text(raw, encoding="utf-8")
            fee = {"amount": 34.5, "currency": "GBP", "evidence": "Application fee: £34.50.",
                   "source": {"url": "https://example.edu/fees", "lastVerified": "2026-11-25",
                              "contentHash": sha256_of_text(raw)}}
            program["textConditions"] = [
                {"ru": "Взнос 34,50 фунта", "evidence": fee["evidence"], "field": None, "kind": "money", "fee": fee},
                {"ru": "Срок 4 января", "evidence": "Old deadline January 4.", "field": None, "kind": "note"},
            ]
            quote = program["eligibility"]["citizenship"]["evidence"]
            problems = validate_program(program, quote, side_proof=side_snapshot_proof(root, program))
            self.assertTrue(any(p.startswith("условие 2:") for p in problems))
            self.assertFalse(any(p.startswith("условие 1:") for p in problems))


if __name__ == "__main__":
    unittest.main()
