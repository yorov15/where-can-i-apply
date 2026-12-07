import unittest
import contextlib
import io
import json
import tempfile
from pathlib import Path
from unittest.mock import patch
from tools.review import main

from tools.review import (
    _brief,
    ask,
    forget_signatures,
    forget_rules,
    changed_pages,
    forget_declined,
    show_new,
    approve,
    empty_fields,
    field_changes,
    merge_proposed,
    other_changes,
    prune_declined,
    remember_declined,
    sign_absence,
    sign_from_notes,
    unasked_fields,
    verified_on,
)


class TestDeclinedMemory(unittest.TestCase):
    def program(self, **rules):
        base = {f: None for f in (
            "citizenship", "schoolCountry", "schoolYears",
            "graduationYear", "age", "gpa", "language")}
        base.update(rules)
        return {"eligibility": base}

    def test_first_time_asks_about_everything(self):
        got = unasked_fields(self.program(), None, "sha256:1")
        self.assertIn("schoolYears", got)

    def test_declined_field_is_not_asked_again(self):
        # Переспрашивать отказ каждый прогон вредно: на шестой раз человек
        # начинает жать вслепую, и тогда подпишет непроверенное.
        current = {"leftEmpty": {"schoolYears": "sha256:1"}}
        got = unasked_fields(self.program(), current, "sha256:1")
        self.assertNotIn("schoolYears", got)

    def test_new_snapshot_asks_again(self):
        # На изменившемся тексте ответ может быть другим.
        current = {"leftEmpty": {"schoolYears": "sha256:1"}}
        got = unasked_fields(self.program(), current, "sha256:2")
        self.assertIn("schoolYears", got)

    def test_other_empty_fields_are_still_asked(self):
        current = {"leftEmpty": {"schoolYears": "sha256:1"}}
        got = unasked_fields(self.program(), current, "sha256:1")
        self.assertIn("gpa", got)

    def test_filled_field_is_never_asked(self):
        program = self.program(schoolYears={"min": 12, "evidence": "x"})
        self.assertNotIn("schoolYears", unasked_fields(program, None, "sha256:1"))

    def test_remembering_keeps_the_snapshot_hash(self):
        got = remember_declined({"eligibility": {}}, ["schoolYears"], "sha256:9")
        self.assertEqual(got["leftEmpty"], {"schoolYears": "sha256:9"})

    def test_remembering_does_not_mutate_input(self):
        program = {"eligibility": {}}
        remember_declined(program, ["gpa"], "sha256:9")
        self.assertNotIn("leftEmpty", program)

    def test_remembering_adds_to_what_was_there(self):
        program = {"eligibility": {}, "leftEmpty": {"gpa": "sha256:1"}}
        got = remember_declined(program, ["schoolYears"], "sha256:2")
        self.assertEqual(got["leftEmpty"], {"gpa": "sha256:1", "schoolYears": "sha256:2"})

    def test_memory_is_not_shown_as_a_change(self):
        # Его ставит сам review — показывать как изменение незачем.
        before = {"leftEmpty": {}}
        after = {"leftEmpty": {"schoolYears": "sha256:1"}}
        self.assertEqual(other_changes(before, after), [])


class TestShowList(unittest.TestCase):
    def diff(self, before, after):
        removed = [item for item in before if item not in after]
        added = [item for item in after if item not in before]
        return removed, added

    def test_only_the_new_item_is_singled_out(self):
        # Настоящий случай: пять текстовых условий стало шесть. Печатать
        # оба списка целиком — значит не показать ничего.
        before = [{"ru": f"условие {n}"} for n in range(5)]
        after = before + [{"ru": "новое условие"}]
        removed, added = self.diff(before, after)
        self.assertEqual(removed, [])
        self.assertEqual(added, [{"ru": "новое условие"}])

    def test_removal_is_visible_too(self):
        before = [{"ru": "первое"}, {"ru": "второе"}]
        after = [{"ru": "первое"}]
        removed, added = self.diff(before, after)
        self.assertEqual(removed, [{"ru": "второе"}])
        self.assertEqual(added, [])

    def test_replacement_shows_both_sides(self):
        removed, added = self.diff([{"ru": "старое"}], [{"ru": "новое"}])
        self.assertEqual(removed, [{"ru": "старое"}])
        self.assertEqual(added, [{"ru": "новое"}])


class TestBrief(unittest.TestCase):
    def test_short_value_is_untouched(self):
        self.assertEqual(_brief({"ru": "коротко"}), '{"ru": "коротко"}')

    def test_long_value_is_cut_with_a_mark(self):
        long = {"ru": "я" * 1000}
        got = _brief(long)
        self.assertTrue(got.endswith("…"))
        self.assertLess(len(got), 500)


class TestOtherChanges(unittest.TestCase):
    def test_text_conditions_are_shown(self):
        # Раньше они записывались молча: человек утверждал «запись
        # целиком», а видел только семь правил допуска.
        current = {"textConditions": []}
        proposed = {"textConditions": [{"ru": "новое условие", "evidence": "x"}]}
        changes = other_changes(current, proposed)
        self.assertEqual([c["field"] for c in changes], ["textConditions"])

    def test_deadline_change_is_shown(self):
        current = {"deadline": {"closes": "2026-01-15"}}
        proposed = {"deadline": {"closes": "2027-01-15"}}
        self.assertEqual([c["field"] for c in other_changes(current, proposed)], ["deadline"])

    def test_eligibility_is_left_to_the_other_function(self):
        current = {"eligibility": {"age": None}}
        proposed = {"eligibility": {"age": {"max": 21}}}
        self.assertEqual(other_changes(current, proposed), [])

    def test_fields_review_sets_itself_are_not_noise(self):
        current = {"status": "published", "source": {"humanChecked": True}}
        proposed = {"status": "draft", "source": {"humanChecked": False}}
        self.assertEqual(other_changes(current, proposed), [])

    def test_nothing_changed_means_nothing_shown(self):
        record = {"name": {"ru": "Пример"}, "deadline": {"closes": None}}
        self.assertEqual(other_changes(record, dict(record)), [])

    def test_first_time_record_lists_its_fields(self):
        proposed = {"name": {"ru": "Пример"}, "hostCountry": "TR"}
        self.assertEqual(
            sorted(c["field"] for c in other_changes(None, proposed)),
            ["hostCountry", "name"],
        )

SIGNED = {
    "noLimit": True,
    "evidence": None,
    "checkedBy": "human",
    "checkedAt": "2026-09-03",
    "note": "смотрел страницу",
}


class TestMergeProposed(unittest.TestCase):
    def test_model_silence_does_not_erase_a_human_signature(self):
        # Ровно тот случай, который review предложил сделать 3 сентября:
        # стереть три подписи, потому что модель вернула null.
        current = {"eligibility": {"age": SIGNED}}
        proposed = {"eligibility": {"age": None}}
        merged = merge_proposed(current, proposed)
        self.assertEqual(merged["eligibility"]["age"], SIGNED)

    def test_model_silence_does_not_erase_a_quoted_rule(self):
        rule = {"min": 11, "evidence": "x"}
        current = {"eligibility": {"schoolYears": rule}}
        merged = merge_proposed(current, {"eligibility": {"schoolYears": None}})
        self.assertEqual(merged["eligibility"]["schoolYears"], rule)

    def test_new_rule_still_replaces_the_old_one(self):
        current = {"eligibility": {"age": {"max": 21, "evidence": "старая"}}}
        proposed = {"eligibility": {"age": {"max": 22, "evidence": "новая"}}}
        merged = merge_proposed(current, proposed)
        self.assertEqual(merged["eligibility"]["age"]["max"], 22)

    def test_first_time_record_survives_the_merge(self):
        proposed = {"eligibility": {"age": {"max": 21, "evidence": "x"}}}
        merged = merge_proposed(None, proposed)
        self.assertEqual(merged["eligibility"]["age"]["max"], 21)

    def test_nothing_is_invented_where_both_are_empty(self):
        merged = merge_proposed({"eligibility": {}}, {"eligibility": {"age": None}})
        self.assertIsNone(merged["eligibility"]["age"])

    def test_human_set_kind_survives_a_rerun(self):
        # Тип ставит человек, а предложение модели про него не знает: без
        # переноса первый же повторный review стёр бы его у всех программ,
        # и сборка отказалась бы работать.
        merged = merge_proposed({"kind": "need-aid", "eligibility": {}}, {"eligibility": {}})
        self.assertEqual(merged["kind"], "need-aid")

    def test_model_cannot_overrule_the_kind(self):
        merged = merge_proposed({"kind": "need-aid", "eligibility": {}}, {"kind": "university", "eligibility": {}})
        self.assertEqual(merged["kind"], "need-aid")

    def test_kind_of_a_first_time_record_is_left_alone(self):
        self.assertNotIn("kind", merge_proposed(None, {"eligibility": {}}))

    def test_inputs_are_not_mutated(self):
        current = {"eligibility": {"age": SIGNED}}
        proposed = {"eligibility": {"age": None}}
        merge_proposed(current, proposed)
        self.assertIsNone(proposed["eligibility"]["age"])
        self.assertEqual(current["eligibility"]["age"], SIGNED)

    def test_merged_record_reports_no_changes(self):
        # Следствие, ради которого всё делалось: повторный прогон на той же
        # записи больше ничего не предлагает.
        current = {"eligibility": {f: None for f in (
            "citizenship", "schoolCountry", "schoolYears",
            "graduationYear", "age", "gpa", "language")}}
        current["eligibility"]["age"] = SIGNED
        proposed = {"eligibility": {"age": None}}
        self.assertEqual(field_changes(current, merge_proposed(current, proposed)), [])


class TestMergeKeepsHandFlags(unittest.TestCase):
    def test_flags_survive_new_extraction(self):
        current = {"womenOnly": {"evidence": "women only"},
                   "eligibility": {"schoolYears": {"notMeasured": True, "evidence": "twelve", "askBelow": 12}}}
        proposed = {"eligibility": {"schoolYears": {"notMeasured": True, "evidence": "new text"}}}
        merged = merge_proposed(current, proposed)
        self.assertEqual(merged["womenOnly"], {"evidence": "women only"})
        self.assertEqual(merged["eligibility"]["schoolYears"]["askBelow"], 12)

    def test_real_threshold_replaces_the_flag(self):
        current = {"eligibility": {"schoolYears": {"notMeasured": True, "evidence": "twelve", "askBelow": 12}}}
        proposed = {"eligibility": {"schoolYears": {"min": 12, "evidence": "at least 12"}}}
        self.assertNotIn("askBelow", merge_proposed(current, proposed)["eligibility"]["schoolYears"])


class TestEmptyFields(unittest.TestCase):
    def test_lists_only_null_rules(self):
        program = {
            "eligibility": {
                "citizenship": {"allow": "*", "evidence": "x"},
                "age": None,
                "gpa": None,
            }
        }
        self.assertEqual(empty_fields(program), ["schoolCountry", "schoolYears",
                                                 "graduationYear", "age", "gpa", "language"])

    def test_nothing_empty_when_all_filled(self):
        rules = {f: {"evidence": "x"} for f in (
            "citizenship", "schoolCountry", "schoolYears",
            "graduationYear", "age", "gpa", "language")}
        self.assertEqual(empty_fields({"eligibility": rules}), [])


class TestSignAbsence(unittest.TestCase):
    def test_writes_the_signature(self):
        got = sign_absence({"eligibility": {"age": None}}, "age", "2026-09-03", "смотрел")
        rule = got["eligibility"]["age"]
        self.assertIs(rule["noLimit"], True)
        self.assertEqual(rule["checkedBy"], "human")
        self.assertEqual(rule["checkedAt"], "2026-09-03")
        self.assertEqual(rule["note"], "смотрел")
        self.assertIsNone(rule["evidence"])

    def test_carries_no_values(self):
        # Ручаться можно за отсутствие ограничения, но никогда за число.
        rule = sign_absence({"eligibility": {}}, "age", "2026-09-03", "x")["eligibility"]["age"]
        for key in ("min", "max", "allow", "deny", "anyOf", "scale", "asOf"):
            self.assertNotIn(key, rule)

    def test_does_not_mutate_input(self):
        program = {"eligibility": {"age": None}}
        sign_absence(program, "age", "2026-09-03", "x")
        self.assertIsNone(program["eligibility"]["age"])


class TestFieldChanges(unittest.TestCase):
    def test_new_program_lists_every_filled_field(self):
        proposed = {"eligibility": {"citizenship": {"allow": "*"}, "age": None}}
        changes = field_changes(None, proposed)
        self.assertEqual([c["field"] for c in changes], ["citizenship"])
        self.assertIsNone(changes[0]["before"])

    def test_unchanged_field_is_not_listed(self):
        rule = {"allow": "*", "evidence": "x"}
        current = {"eligibility": {"citizenship": rule}}
        proposed = {"eligibility": {"citizenship": dict(rule)}}
        self.assertEqual(field_changes(current, proposed), [])

    def test_changed_field_shows_before_and_after(self):
        current = {"eligibility": {"age": {"max": 21, "evidence": "x"}}}
        proposed = {"eligibility": {"age": {"max": 22, "evidence": "y"}}}
        changes = field_changes(current, proposed)
        self.assertEqual(changes[0]["before"]["max"], 21)
        self.assertEqual(changes[0]["after"]["max"], 22)

    def test_field_becoming_null_is_reported(self):
        current = {"eligibility": {"age": {"max": 21, "evidence": "x"}}}
        proposed = {"eligibility": {"age": None}}
        changes = field_changes(current, proposed)
        self.assertEqual(changes[0]["field"], "age")
        self.assertIsNone(changes[0]["after"])


PAGES = [
    {"url": "https://a.gov/x", "contentHash": "sha256:1", "file": "00.txt"},
    {"url": "https://a.gov/rules.pdf", "contentHash": "sha256:2", "file": "01.txt"},
]


class TestApprove(unittest.TestCase):
    def test_marks_human_checked_and_published(self):
        program = {"status": "draft", "source": {"humanChecked": False}}
        got = approve(program, "2026-09-03", PAGES)
        self.assertTrue(got["source"]["humanChecked"])
        self.assertEqual(got["status"], "published")

    def test_records_source_and_date(self):
        program = {"status": "draft", "source": {"humanChecked": False}}
        got = approve(program, "2026-09-03", PAGES)
        self.assertEqual(got["source"]["url"], "https://a.gov/x")
        self.assertEqual(got["source"]["lastVerified"], "2026-09-03")

    def test_records_every_page_not_just_the_first(self):
        # Пока запись помнила одну первую страницу, изменение правил в
        # PDF Венгрии проходило незаметно.
        got = approve({"status": "draft", "source": {}}, "2026-09-03", PAGES)
        self.assertEqual(
            got["source"]["pages"],
            [
                {"url": "https://a.gov/x", "contentHash": "sha256:1"},
                {"url": "https://a.gov/rules.pdf", "contentHash": "sha256:2"},
            ],
        )

    def test_page_list_carries_nothing_but_url_and_hash(self):
        got = approve({"status": "draft", "source": {}}, "2026-09-03", PAGES)
        self.assertNotIn("file", got["source"]["pages"][0])

    def test_old_single_hash_field_is_dropped(self):
        program = {"status": "draft", "source": {"contentHash": "sha256:старое"}}
        got = approve(program, "2026-09-03", PAGES)
        self.assertNotIn("contentHash", got["source"])

    def test_does_not_mutate_input(self):
        program = {"status": "draft", "source": {"humanChecked": False}}
        approve(program, "2026-09-03", PAGES)
        self.assertEqual(program["status"], "draft")
        self.assertNotIn("pages", program["source"])

    def test_human_approval_is_recorded_as_human(self):
        got = approve({"status": "draft", "source": {}}, "2026-09-03", PAGES)
        self.assertEqual(got["source"]["approvedBy"], "human")

    def test_assistant_approval_is_not_passed_off_as_human(self):
        # Запись, утверждённая ассистентом, не должна нести humanChecked:
        # иначе любая будущая проверка «смотрел ли человек» соврёт.
        got = approve({"status": "draft", "source": {}}, "2026-09-03", PAGES, "assistant")
        self.assertEqual(got["source"]["approvedBy"], "assistant")
        self.assertFalse(got["source"]["humanChecked"])
        self.assertEqual(got["status"], "published")

    def test_unknown_approver_is_refused(self):
        with self.assertRaises(ValueError):
            approve({"status": "draft", "source": {}}, "2026-09-03", PAGES, "model")


class TestVerifiedOn(unittest.TestCase):
    """Дата проверки говорит, когда источник видели, а не когда правили текст.

    По ней tools.check решает, когда идти к источнику снова. Правка
    формулировок по старому снимку сдвигала её на сегодня и откладывала
    проверку, в том числе у лежащих сайтов.
    """

    def meta(self, fetched="2026-09-08"):
        return {"fetchedAt": fetched, "pages": PAGES}

    def recorded(self, last="2026-09-11"):
        pages = [{"url": p["url"], "contentHash": p["contentHash"]} for p in PAGES]
        return {"source": {"pages": pages, "lastVerified": last}}

    def test_same_snapshot_keeps_the_date(self):
        self.assertEqual(verified_on(self.recorded(), self.meta(), "2026-09-13"), "2026-09-11")

    def test_new_snapshot_takes_its_fetch_date(self):
        current = self.recorded()
        current["source"]["pages"][1]["contentHash"] = "sha256:старый"
        self.assertEqual(verified_on(current, self.meta(), "2026-09-13"), "2026-09-08")

    def test_new_record_takes_the_fetch_date(self):
        self.assertEqual(verified_on(None, self.meta(), "2026-09-13"), "2026-09-08")

    def test_snapshot_without_fetch_date_falls_back_to_today(self):
        self.assertEqual(verified_on(None, {"pages": PAGES}, "2026-09-13"), "2026-09-13")

    def test_same_pages_but_no_recorded_date_takes_the_fetch_date(self):
        self.assertEqual(verified_on(self.recorded(None), self.meta(), "2026-09-13"), "2026-09-08")

    def test_same_snapshot_fetched_later_takes_the_fetch_date(self):
        # Источник скачали заново и нашли тем же — это настоящая проверка,
        # и её дата не должна теряться за прежней.
        got = verified_on(self.recorded("2026-09-08"), self.meta("2026-09-12"), "2026-09-13")
        self.assertEqual(got, "2026-09-12")

    def test_same_snapshot_without_fetch_date_keeps_the_date(self):
        # Сегодняшняя дата здесь была бы той самой ошибкой: снимок не
        # новый, а без даты скачивания доказать проверку нечем.
        got = verified_on(self.recorded(), {"pages": PAGES}, "2026-09-13")
        self.assertEqual(got, "2026-09-11")


class TestForgetRules(unittest.TestCase):
    def test_drops_a_quoted_rule(self):
        program = {"eligibility": {"gpa": {"min": 4.0, "scale": "TJ_5", "evidence": "4.0 out of 5.0"}}}
        self.assertIsNone(forget_rules(program, ["gpa"])["eligibility"]["gpa"])

    def test_leaves_other_fields_alone(self):
        program = {"eligibility": {"gpa": {"min": 4.0}, "age": {"max": 25}}}
        self.assertEqual(forget_rules(program, ["gpa"])["eligibility"]["age"], {"max": 25})

    def test_does_not_mutate_input(self):
        program = {"eligibility": {"gpa": {"min": 4.0}}}
        forget_rules(program, ["gpa"])
        self.assertEqual(program["eligibility"]["gpa"], {"min": 4.0})


class TestSignFromNotes(unittest.TestCase):
    def test_signs_fields_that_have_a_note(self):
        program = {"eligibility": {"age": None}}
        signed, declined = sign_from_notes(
            program, ["age"], {"age": "возраст не упоминается"}, "2026-09-11", "assistant"
        )
        self.assertEqual(signed["eligibility"]["age"]["checkedBy"], "assistant")
        self.assertEqual(signed["eligibility"]["age"]["note"], "возраст не упоминается")
        self.assertEqual(declined, [])

    def test_field_without_a_note_stays_empty(self):
        # Нет заметки — нет подписи. Иначе пустое поле молча превращалось
        # бы в «ограничения нет», которого никто не проверял.
        program = {"eligibility": {"age": None, "gpa": None}}
        signed, declined = sign_from_notes(
            program, ["age", "gpa"], {"age": "не упоминается", "gpa": "  "}, "2026-09-11", "assistant"
        )
        self.assertIsNone(signed["eligibility"]["gpa"])
        self.assertEqual(declined, ["gpa"])

    def test_does_not_mutate_input(self):
        program = {"eligibility": {"age": None}}
        sign_from_notes(program, ["age"], {"age": "не упоминается"}, "2026-09-11", "assistant")
        self.assertIsNone(program["eligibility"]["age"])



class TestDeclinedSurvives(unittest.TestCase):
    """Отказ должен пережить следующую запись, иначе память бесполезна."""

    def blank(self):
        return {f: None for f in (
            "citizenship", "schoolCountry", "schoolYears",
            "graduationYear", "age", "gpa", "language")}

    def test_merge_carries_declined_forward(self):
        current = {"eligibility": self.blank(), "leftEmpty": {"schoolYears": "sha256:1"}}
        proposed = {"eligibility": self.blank()}
        merged = merge_proposed(current, proposed)
        self.assertEqual(merged["leftEmpty"], {"schoolYears": "sha256:1"})

    def test_carried_declined_still_silences_the_question(self):
        current = {"eligibility": self.blank(), "leftEmpty": {"schoolYears": "sha256:1"}}
        merged = merge_proposed(current, {"eligibility": self.blank()})
        self.assertNotIn("schoolYears", unasked_fields(merged, current, "sha256:1"))

    def test_second_refusal_does_not_erase_the_first(self):
        current = {"eligibility": self.blank(), "leftEmpty": {"schoolYears": "sha256:1"}}
        merged = merge_proposed(current, {"eligibility": self.blank()})
        remembered = remember_declined(merged, ["gpa"], "sha256:1")
        self.assertEqual(
            remembered["leftEmpty"], {"schoolYears": "sha256:1", "gpa": "sha256:1"}
        )

    def test_approve_keeps_the_refusal(self):
        program = {"id": "x", "eligibility": self.blank(), "leftEmpty": {"gpa": "sha256:1"}}
        approved = approve(
            program,
            "2026-09-04",
            [{"url": "https://example.org", "contentHash": "sha256:1"}],
        )
        self.assertEqual(approved["leftEmpty"], {"gpa": "sha256:1"})

    def test_merge_does_not_invent_the_field(self):
        merged = merge_proposed({"eligibility": self.blank()}, {"eligibility": self.blank()})
        self.assertNotIn("leftEmpty", merged)

    def test_merge_does_not_mutate_current(self):
        current = {"eligibility": self.blank(), "leftEmpty": {"gpa": "sha256:1"}}
        merged = merge_proposed(current, {"eligibility": self.blank()})
        merged["leftEmpty"]["gpa"] = "sha256:2"
        self.assertEqual(current["leftEmpty"]["gpa"], "sha256:1")


class TestPruneDeclined(unittest.TestCase):
    def blank(self):
        return {f: None for f in (
            "citizenship", "schoolCountry", "schoolYears",
            "graduationYear", "age", "gpa", "language")}

    def test_filled_field_loses_its_mark(self):
        rules = self.blank()
        rules["gpa"] = {"min": 70, "scale": "percent", "evidence": "70%"}
        program = {"eligibility": rules, "leftEmpty": {"gpa": "sha256:1"}}
        self.assertNotIn("leftEmpty", prune_declined(program))

    def test_still_empty_field_keeps_its_mark(self):
        program = {"eligibility": self.blank(), "leftEmpty": {"gpa": "sha256:1"}}
        self.assertEqual(prune_declined(program)["leftEmpty"], {"gpa": "sha256:1"})

    def test_signed_absence_counts_as_filled(self):
        program = {"eligibility": self.blank(), "leftEmpty": {"gpa": "sha256:1"}}
        signed = sign_absence(program, "gpa", "2026-09-04", "смотрел раздел требований")
        self.assertNotIn("leftEmpty", prune_declined(signed))

    def test_empty_dict_is_removed(self):
        program = {"eligibility": self.blank(), "leftEmpty": {}}
        self.assertNotIn("leftEmpty", prune_declined(program))

    def test_does_not_mutate_input(self):
        program = {"eligibility": self.blank(), "leftEmpty": {"gpa": "sha256:1"}}
        prune_declined(program)
        self.assertEqual(program["leftEmpty"], {"gpa": "sha256:1"})


def replies(*answers):
    """Поддельный ввод: отдаёт заготовленные ответы по одному."""
    queue = list(answers)
    def reader(_question):
        if not queue:
            raise EOFError
        return queue.pop(0)
    return reader


class TestAsk(unittest.TestCase):
    def test_yes_is_yes(self):
        self.assertTrue(ask("?", replies("да")))

    def test_no_is_no(self):
        self.assertFalse(ask("?", replies("нет")))

    def test_case_and_spaces_do_not_matter(self):
        self.assertTrue(ask("?", replies("  ДА  ")))

    def test_latin_answers_work_too(self):
        self.assertTrue(ask("?", replies("y")))
        self.assertFalse(ask("?", replies("n")))

    def test_empty_enter_asks_again_instead_of_refusing(self):
        # Из-за молчаливого отказа на Enter пропала уже утверждённая
        # запись: человек согласился, а инструмент понял наоборот и
        # ничего не сказал.
        self.assertTrue(ask("?", replies("", "да")))

    def test_gibberish_asks_again(self):
        self.assertFalse(ask("?", replies("ага", "нет")))

    def test_end_of_input_is_a_refusal_not_a_hang(self):
        self.assertFalse(ask("?", replies()))


class TestShowNew(unittest.TestCase):
    """Новую запись показывают карточкой, а не диффом против пустоты."""

    def record(self):
        return {
            "id": "primer",
            "name": {"ru": "Пример"},
            "hostCountry": "KR",
            "level": "bachelor",
            "coverage": {"tuition": True, "living": False, "travel": None,
                         "note": {"ru": "пояснение"}},
            "deadline": {"opens": "2026-11-10", "closes": "2027-01-14",
                         "confidence": "confirmed"},
            "applyUrl": "https://a.gov/apply",
            "eligibility": {
                "citizenship": {"allow": "*", "deny": ["KR"], "evidence": "длинная цитата"},
                "schoolCountry": None, "schoolYears": None,
                "graduationYear": None, "age": None, "gpa": None, "language": None,
            },
            "textConditions": [{"ru": "первое", "evidence": "x"}],
        }

    def lines(self):
        return "\n".join(show_new(self.record()))

    def test_names_every_rule_including_empty_ones(self):
        text = self.lines()
        for field in ("citizenship", "schoolCountry", "age", "gpa", "language"):
            self.assertIn(field, text)

    def test_empty_rule_says_so_in_words(self):
        self.assertIn("пусто", self.lines())

    def test_evidence_is_not_printed(self):
        # Цитаты — основная масса букв, и они не то, что человек решает.
        self.assertNotIn("длинная цитата", self.lines())

    def test_text_conditions_are_shown_in_russian(self):
        self.assertIn("первое", self.lines())

    def test_coverage_is_words_not_json(self):
        text = self.lines()
        self.assertIn("обучение да", text)
        self.assertIn("проживание нет", text)
        self.assertIn("дорога не сказано", text)

    def test_points_at_the_full_record(self):
        self.assertIn("proposed/primer.json", self.lines())

    def test_deadline_is_shown(self):
        self.assertIn("2027-01-14", self.lines())


class TestForgetDeclined(unittest.TestCase):
    """Отказ можно снять, когда про поле узнали новое."""

    def test_named_field_is_asked_again(self):
        # Источник не менялся, значит сам по себе вопрос не всплывёт
        # никогда — и находка, сделанная после отказа, умрёт молча.
        program = {"leftEmpty": {"schoolYears": "sha256:1", "gpa": "sha256:1"}}
        got = forget_declined(program, ["schoolYears"])
        self.assertEqual(got["leftEmpty"], {"gpa": "sha256:1"})

    def test_last_mark_removes_the_field_itself(self):
        got = forget_declined({"leftEmpty": {"gpa": "sha256:1"}}, ["gpa"])
        self.assertNotIn("leftEmpty", got)

    def test_signatures_are_not_touched(self):
        program = {
            "leftEmpty": {"gpa": "sha256:1"},
            "eligibility": {"age": {"noLimit": True, "checkedBy": "human"}},
        }
        got = forget_declined(program, ["gpa", "age"])
        self.assertEqual(got["eligibility"]["age"]["noLimit"], True)

    def test_does_not_mutate_input(self):
        program = {"leftEmpty": {"gpa": "sha256:1"}}
        forget_declined(program, ["gpa"])
        self.assertEqual(program["leftEmpty"], {"gpa": "sha256:1"})

    def test_record_without_marks_survives(self):
        self.assertEqual(forget_declined({"id": "x"}, ["gpa"]), {"id": "x"})


class TestChangedPages(unittest.TestCase):
    """Источник может измениться, не тронув ни одного правила."""

    def record(self, *pairs):
        return {"source": {"pages": [{"url": u, "contentHash": h} for u, h in pairs]}}

    def pages(self, *pairs):
        return [{"url": u, "contentHash": h} for u, h in pairs]

    def test_same_text_means_nothing_to_do(self):
        got = changed_pages(self.record(("a", "sha256:1")), self.pages(("a", "sha256:1")))
        self.assertEqual(got, [])

    def test_names_the_page_that_drifted(self):
        got = changed_pages(
            self.record(("a", "sha256:1"), ("b", "sha256:2")),
            self.pages(("a", "sha256:1"), ("b", "sha256:9")),
        )
        self.assertEqual(got, ["b"])

    def test_new_record_has_nothing_to_compare(self):
        self.assertEqual(changed_pages(None, self.pages(("a", "sha256:1"))), [])

    def test_added_page_counts_as_drift(self):
        got = changed_pages(self.record(("a", "sha256:1")), self.pages(("a", "sha256:1"), ("b", "sha256:2")))
        self.assertEqual(got, ["b"])

    def test_record_of_old_shape_is_not_a_crash(self):
        self.assertEqual(changed_pages({"source": {"url": "a"}}, self.pages(("a", "sha256:1"))), [])


class TestForgetSignatures(unittest.TestCase):
    """Подпись можно переписать, когда заметка обрезалась."""

    def record(self):
        return {"eligibility": {
            "gpa": {"noLimit": True, "checkedBy": "human", "note": "минимального балла не"},
            "language": {"anyOf": [{"test": "IELTS", "min": 6.5}], "evidence": "IELTS 6.5"},
        }}

    def test_named_signature_is_cleared(self):
        # Обрезанная заметка теперь видна на сайте, а подписанное поле
        # review больше не спрашивал — исправить было нечем.
        self.assertIsNone(forget_signatures(self.record(), ["gpa"])["eligibility"]["gpa"])

    def test_quoted_rule_is_never_touched(self):
        # Правило с цитатой меняет источник, а не человек.
        got = forget_signatures(self.record(), ["language"])
        self.assertEqual(got["eligibility"]["language"]["anyOf"][0]["min"], 6.5)

    def test_does_not_mutate_input(self):
        record = self.record()
        forget_signatures(record, ["gpa"])
        self.assertTrue(record["eligibility"]["gpa"]["noLimit"])

    def test_unknown_field_is_ignored(self):
        self.assertEqual(forget_signatures(self.record(), ["nope"]), self.record())


class TestIsolatedReviewQueue(unittest.TestCase):
    def test_custom_queue_does_not_review_or_overwrite_shared_proposals(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            shared = root / "proposed"
            custom = root / "agent-queue"
            shared.mkdir()
            custom.mkdir()
            original = '{"id":"shared"}'
            (shared / "shared.json").write_text(original, encoding="utf-8")
            (custom / "own.json").write_text(json.dumps({"id": "own"}), encoding="utf-8")
            output = io.StringIO()
            with patch("tools.review.__file__", str(root / "tools" / "review.py")), contextlib.redirect_stdout(output):
                self.assertEqual(main(["--by-assistant", f"--proposed-dir={custom}"]), 0)
            self.assertIn("own:", output.getvalue())
            self.assertNotIn("shared:", output.getvalue())
            self.assertEqual((shared / "shared.json").read_text(encoding="utf-8"), original)


if __name__ == "__main__":
    unittest.main()
