import gzip
import json
import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path

from tools.week_packets import packet_data, write_week_packets


class WeekPacketTests(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        self.root = Path(self.folder.name)
        self.prep = self.root / "data" / "prep"
        for group in ("exams", "docs"):
            (self.prep / group).mkdir(parents=True)
        self.exam = {"code": "ielts", "name": "IELTS", "format": "длинная справка", "resultDays": {"default": [1, 5]}}
        self.doc = {"code": "passport", "source": {"url": "https://example.edu/document"}}
        self.essay = {"id": "demo", "essayPolicy": "separate"}
        self.write(self.prep / "exams" / "ielts.json", self.exam)
        self.write(self.prep / "docs" / "passport.json", self.doc)
        self.write(self.prep / "demo.json", self.essay)
        self.index = {"generatedAt": "2026-12-18", "programs": [{"id": "demo", "deadline": {"closes": None}}]}
        self.details = {"programs": {"demo": {"applyUrl": "https://example.edu/apply",
                                                "deadlineSources": {"primary": {"url": "https://example.edu/calendar"}}}}}
        self.conditions = {"demo": {"textConditions": [{"kind": "documents", "doc": "passport", "ru": "Паспорт"}],
                                     "ruleNotes": {"age": "Подробная заметка"}}}
        self.route = {"prepared": [{"id": "demo", "tests": ["ielts"], "hasEssays": True}],
                      "tracks": ["ielts"], "documents": ["passport"]}

    def write(self, path, value):
        path.write_text(json.dumps(value), encoding="utf-8")

    def packets(self):
        return packet_data(self.index, self.details, self.conditions, self.route, self.prep)

    def test_uses_published_site_fields_without_adding_facts(self):
        files = self.packets()
        goal = files["demo.json"]
        self.assertEqual(goal["program"], self.index["programs"][0])
        self.assertEqual(goal["details"], self.details["programs"]["demo"])
        self.assertEqual(goal["conditions"], self.conditions["demo"]["textConditions"])
        self.assertEqual(goal["essaySpec"], self.essay)
        self.assertEqual(goal["documentCodes"], ["passport"])
        self.assertEqual(goal["examCodes"], ["ielts"])
        self.assertNotIn("ruleNotes", goal)
        exam = files["shared/exam/ielts.json"]
        self.assertEqual(exam["generation"], goal["generation"])
        self.assertEqual(exam["value"]["resultDays"], self.exam["resultDays"])
        self.assertNotIn("format", exam["value"])
        self.assertEqual(files["shared/doc/passport.json"]["value"], self.doc)

    def test_generation_changes_with_shared_facts_not_calendar_day(self):
        before = self.packets()
        self.index["generatedAt"] = "2026-12-19"
        self.assertEqual(before, self.packets())
        self.doc["source"]["url"] += "-updated"
        self.write(self.prep / "docs" / "passport.json", self.doc)
        self.assertNotEqual(before["demo.json"]["generation"], self.packets()["demo.json"]["generation"])

    def test_rejects_budget_overrun_before_writing_packets(self):
        with patch("tools.week_packets.MAX_GOAL_WIRE_BYTES", 350), self.assertRaisesRegex(ValueError, "с подготовкой"):
            write_week_packets(self.root, self.index, self.details, self.conditions, self.route)
        self.assertFalse((self.root / "data" / "week").exists())

    def test_output_deterministic_and_unpublished_packet_removed(self):
        target = self.root / "data" / "week" / "v1"
        write_week_packets(self.root, self.index, self.details, self.conditions, self.route)
        old = target / "removed.json"
        old.write_text("{}", encoding="utf-8")
        first = (target / "demo.json").read_bytes()
        write_week_packets(self.root, self.index, self.details, self.conditions, self.route)
        self.assertFalse(old.exists())
        self.assertEqual(first, (target / "demo.json").read_bytes())
        self.assertNotIn(b"\r", first)
        self.assertLess(len(gzip.compress(first, mtime=0)), 20_000)
