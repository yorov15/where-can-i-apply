import unittest

from tools.announcements import find_new, report, scan
from tools.sources import check_sources

SECTION = "https://tj.example.cn/sgzc/"
OLD = "https://tj.example.cn/sgzc/202511/t20251124_11759137.htm"


def page(*links):
    body = "".join(f'<a href="{href}" class="news-content_item">{title}</a>\n' for href, title in links)
    return f"<html><body><a href='/'>首页</a>{body}</body></html>".encode("utf-8")


KNOWN_LINK = ("./202511/t20251124_11759137.htm", "2026年中国政府奖学金考试招生工作通知（2025-11-21）")
NEW_LINK = ("./202611/t20261130_12070000.htm", "2027年中国政府奖学金考试招生工作通知（2026-11-30）")


def sources(**extra):
    entry = {
        "urls": [OLD],
        "newAnnouncement": {"section": SECTION, "title": "中国政府奖学金"},
    }
    entry.update(extra)
    return {"csc": entry}


class TestFindNew(unittest.TestCase):
    def find(self, *links):
        return find_new(page(*links), SECTION, "中国政府奖学金", [OLD])

    def test_finds_newer_announcement_with_full_url(self):
        self.assertEqual(
            self.find(NEW_LINK, KNOWN_LINK),
            [("https://tj.example.cn/sgzc/202611/t20261130_12070000.htm", NEW_LINK[1])],
        )

    def test_known_announcement_is_not_new(self):
        self.assertEqual(self.find(KNOWN_LINK), [])

    def test_ignores_other_scholarship(self):
        ambassador = ("./202612/t20261201_1.htm", "“2027年度中国大使奖学金”选拔方案")
        self.assertEqual(self.find(ambassador, KNOWN_LINK), [])

    def test_ignores_announcement_older_than_known(self):
        older = ("./202411/t20241120_11500000.htm", "2025年中国政府奖学金考试招生工作通知")
        self.assertEqual(self.find(KNOWN_LINK, older), [])

    def test_title_split_by_markup_is_found(self):
        split = (NEW_LINK[0], "<span>2027年中国政府</span><span>奖学金通知</span>")
        self.assertEqual(self.find(split)[0][1], "2027年中国政府奖学金通知")

    def test_same_link_listed_twice_reported_once(self):
        self.assertEqual(len(self.find(NEW_LINK, NEW_LINK)), 1)


class TestScan(unittest.TestCase):
    def test_reports_hit_for_configured_source(self):
        hits, problems = scan(sources(), lambda url: page(NEW_LINK, KNOWN_LINK))
        self.assertEqual([h[0] for h in hits], ["csc"])
        self.assertEqual(problems, [])

    def test_source_without_setting_is_not_fetched(self):
        def forbidden(url):
            raise AssertionError(url)

        self.assertEqual(scan({"p": {"urls": [OLD]}}, forbidden), ([], []))

    def test_unreachable_section_is_a_problem_not_silence(self):
        def broken(url):
            raise OSError("down")

        hits, problems = scan(sources(), broken)
        self.assertEqual(hits, [])
        self.assertIn(SECTION, problems[0])

    def test_page_without_article_links_is_a_problem(self):
        hits, problems = scan(sources(), lambda url: b"<html><body>Access denied</body></html>")
        self.assertEqual(hits, [])
        self.assertIn(SECTION, problems[0])


class TestReport(unittest.TestCase):
    def test_empty_without_hits(self):
        self.assertEqual(report([], "2026-11-29"), "")

    def test_names_program_title_and_url(self):
        text = report([("csc", [("https://x/new.htm", "2027年通知")])], "2026-11-29")
        for part in ("csc", "2027年通知", "https://x/new.htm", "tools/sources.toml"):
            self.assertIn(part, text)


class TestSourcesCheck(unittest.TestCase):
    def problems(self, setting):
        raw = sources(newAnnouncement=setting)
        raw["csc"].update(name="n", approvedBy="human", approvedAt="2026-09-11")
        return check_sources(raw)

    def test_valid_setting_passes(self):
        self.assertEqual(self.problems({"section": SECTION, "title": "x"}), [])

    def test_section_must_be_https(self):
        self.assertEqual(len(self.problems({"section": "http://a/", "title": "x"})), 1)

    def test_title_is_required(self):
        self.assertEqual(len(self.problems({"section": SECTION})), 1)


if __name__ == "__main__":
    unittest.main()
