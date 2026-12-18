import unittest

from pathlib import Path

from tools.schema import FEE_CURRENCIES, empty_program
from tools.validate import validate_program

SNAPSHOT = (
    "Applicants must be citizens of eligible countries. "
    "Applicants who graduated before 2025 are not eligible. "
    "Applicants must be under 21 years old at the time of application."
)


def good_program():
    program = empty_program("primer", "Пример")
    program["hostCountry"] = "TR"
    program["applyUrl"] = "https://example.gov/apply"
    program["eligibility"]["citizenship"] = {
        "allow": "*",
        "deny": [],
        "evidence": "citizens of eligible countries",
    }
    program["eligibility"]["graduationYear"] = {
        "min": 2025,
        "max": None,
        "evidence": "graduated before 2025 are not eligible",
    }
    program["deadline"] = {
        "opens": "2027-01-10",
        "closes": "2027-02-20",
        "recurring": "annual",
        "confidence": "expected",
    }
    program["source"] = {
        "url": "https://example.gov/rules",
        "lastVerified": "2026-09-03",
        "contentHash": "sha256:0",
        "humanChecked": False,
    }
    return program


LANGUAGE_SNAPSHOT = SNAPSHOT + (
    " IELTS - 6.5 overall, with a minimum of 5.5 on each section."
    " TOEFL iBT - 90 in total."
)


def with_language(rule):
    program = good_program()
    program["eligibility"]["language"] = rule
    return program


class TestLanguageTests(unittest.TestCase):
    def test_threshold_with_its_own_quote_passes(self):
        program = with_language({
            "anyOf": [
                {"test": "IELTS", "min": 6.5},
                {"test": "TOEFL_IBT", "min": 90, "evidence": "TOEFL iBT - 90 in total"},
            ],
            "evidence": "IELTS - 6.5 overall",
        })
        self.assertEqual(validate_program(program, LANGUAGE_SNAPSHOT), [])

    def test_invented_threshold_quote_is_caught(self):
        program = with_language({
            "anyOf": [
                {"test": "IELTS", "min": 6.5},
                {"test": "TOEFL_IBT", "min": 80, "evidence": "TOEFL iBT - 80 in total"},
            ],
            "evidence": "IELTS - 6.5 overall",
        })
        problems = validate_program(program, LANGUAGE_SNAPSHOT)
        self.assertTrue(any("цитата к TOEFL_IBT не найдена" in p for p in problems))

    def test_threshold_is_checked_against_its_own_quote(self):
        # Число из цитаты правила не должно подтверждать чужой порог.
        program = with_language({
            "anyOf": [
                {"test": "IELTS", "min": 6.5},
                {"test": "TOEFL_IBT", "min": 6.5, "evidence": "TOEFL iBT - 90 in total"},
            ],
            "evidence": "IELTS - 6.5 overall",
        })
        problems = validate_program(program, LANGUAGE_SNAPSHOT)
        self.assertTrue(any("TOEFL_IBT min = 6.5" in p for p in problems))

    def test_threshold_without_own_quote_uses_rule_quote(self):
        program = with_language({
            "anyOf": [{"test": "IELTS", "min": 6.5}, {"test": "TOEFL_IBT", "min": 90}],
            "evidence": "IELTS - 6.5 overall",
        })
        problems = validate_program(program, LANGUAGE_SNAPSHOT)
        self.assertTrue(any("TOEFL_IBT min = 90" in p for p in problems))

    def test_unknown_test_is_caught(self):
        program = with_language({
            "anyOf": [{"test": "TOEFL", "min": 90, "evidence": "TOEFL iBT - 90 in total"}],
            "evidence": "IELTS - 6.5 overall",
        })
        problems = validate_program(program, LANGUAGE_SNAPSHOT)
        self.assertTrue(any("анкета не знает" in p for p in problems))


class TestTextConditions(unittest.TestCase):
    def test_condition_with_real_quote_passes(self):
        program = good_program()
        program["textConditions"] = [
            {"ru": "Моложе 21 года на момент подачи.", "evidence": "under 21 years old"}
        ]
        self.assertEqual(validate_program(program, SNAPSHOT, require_tags=False), [])

    def test_condition_with_invented_quote_is_caught(self):
        program = good_program()
        program["textConditions"] = [
            {"ru": "Моложе 25 лет.", "evidence": "under 25 years old"}
        ]
        problems = validate_program(program, SNAPSHOT)
        self.assertTrue(any("условие 1: цитата не найдена" in p for p in problems))

    def test_condition_without_quote_is_caught(self):
        program = good_program()
        program["textConditions"] = [{"ru": "Что-то важное.", "evidence": ""}]
        problems = validate_program(program, SNAPSHOT)
        self.assertTrue(any("условие 1: нет цитаты" in p for p in problems))


class TestLanguageParts(unittest.TestCase):
    """Флаг «у экзамена есть минимумы по частям».

    Сами числа по частям анкета не спрашивает и движок не считает: флаг
    лишь запрещает сказать «можно» по одному общему баллу. Поэтому
    значение у него одно — True; число здесь означало бы проверку,
    которой нет.
    """

    SNAPSHOT_WITH_IELTS = SNAPSHOT + " IELTS - 6.0; writing - 6.0; reading - 5.5."

    def with_parts(self, value):
        program = good_program()
        program["eligibility"]["language"] = {
            "anyOf": [{"test": "IELTS", "min": 6.0, "parts": value}],
            "evidence": "IELTS - 6.0; writing - 6.0",
        }
        return program

    def test_true_is_accepted(self):
        self.assertEqual(validate_program(self.with_parts(True), self.SNAPSHOT_WITH_IELTS), [])

    def test_number_is_caught(self):
        problems = validate_program(self.with_parts(5.5), self.SNAPSHOT_WITH_IELTS)
        self.assertTrue(any("parts" in p for p in problems), problems)

    def test_false_is_caught(self):
        # «parts: false» ничего не значит: отсутствие флага и есть «нет».
        problems = validate_program(self.with_parts(False), self.SNAPSHOT_WITH_IELTS)
        self.assertTrue(any("parts" in p for p in problems), problems)


class TestEvidence(unittest.TestCase):
    def test_clean_program_passes(self):
        self.assertEqual(validate_program(good_program(), SNAPSHOT), [])

    def test_invented_quote_is_caught(self):
        program = good_program()
        program["eligibility"]["age"] = {
            "min": None,
            "max": 21,
            "asOf": "deadline",
            "evidence": "must be under 30 years old",
        }
        problems = validate_program(program, SNAPSHOT)
        self.assertTrue(any("цитата не найдена" in p for p in problems))

    def test_real_quote_with_typographic_characters_passes(self):
        program = good_program()
        program["eligibility"]["age"] = {
            "min": None,
            "max": 21,
            "asOf": "deadline",
            "evidence": "under\u00a021 years\u00a0old",
        }
        self.assertEqual(validate_program(program, SNAPSHOT), [])

    def test_rule_without_evidence_is_caught(self):
        program = good_program()
        program["eligibility"]["schoolYears"] = {"min": 12}
        problems = validate_program(program, SNAPSHOT)
        self.assertTrue(any("нет цитаты" in p for p in problems))


class TestNumbersIn(unittest.TestCase):
    def test_thousands_separator_matches_plain_number(self):
        from tools.validate import _numbers_in
        self.assertIn("1400", _numbers_in("Total score of 1,400 or higher"))
        self.assertIn("1000000", _numbers_in("JPY 1,000,000"))

    def test_decimal_comma_is_still_a_decimal(self):
        from tools.validate import _numbers_in
        self.assertIn("6.5", _numbers_in("IELTS 6,5"))


class TestRequired(unittest.TestCase):
    def test_null_in_required_field_is_caught(self):
        program = good_program()
        program["eligibility"]["citizenship"] = None
        problems = validate_program(program, SNAPSHOT)
        self.assertTrue(any("обязательное поле" in p for p in problems))

    def test_required_check_can_be_deferred(self):
        # До подписей обязательные поля не требуются: подпись — ровно то,
        # чем пустое поле заполняется, и отвергать запись раньше значит
        # не дать её заполнить вообще.
        program = good_program()
        program["eligibility"]["graduationYear"] = None
        self.assertEqual(validate_program(program, SNAPSHOT, check_required=False), [])

    def test_deferring_does_not_hide_other_problems(self):
        program = good_program()
        program["eligibility"]["graduationYear"] = None
        program["eligibility"]["age"] = {
            "max": 21,
            "asOf": "deadline",
            "evidence": "выдуманная цитата",
        }
        problems = validate_program(program, SNAPSHOT, check_required=False)
        self.assertTrue(any("цитата не найдена" in p for p in problems))

    def test_full_check_still_demands_required_fields(self):
        program = good_program()
        program["eligibility"]["graduationYear"] = None
        problems = validate_program(program, SNAPSHOT)
        self.assertTrue(any("обязательное поле" in p for p in problems))

    def test_explicit_no_limit_is_allowed(self):
        program = good_program()
        program["eligibility"]["graduationYear"] = {
            "min": None,
            "max": None,
            "evidence": "graduated before 2025 are not eligible",
        }
        self.assertEqual(validate_program(program, SNAPSHOT), [])


class TestAbsence(unittest.TestCase):
    def absence(self, **over):
        rule = {
            "noLimit": True,
            "evidence": None,
            "checkedBy": "human",
            "checkedAt": "2026-09-03",
            "note": "На утверждённых страницах требования нет",
        }
        rule.update(over)
        return rule

    def test_signed_absence_passes_without_a_quote(self):
        program = good_program()
        program["eligibility"]["age"] = self.absence()
        self.assertEqual(validate_program(program, SNAPSHOT), [])

    def test_assistant_signature_passes(self):
        program = good_program()
        program["eligibility"]["age"] = self.absence(checkedBy="assistant")
        self.assertEqual(validate_program(program, SNAPSHOT), [])

    def test_assistant_still_cannot_vouch_for_a_number(self):
        program = good_program()
        program["eligibility"]["age"] = self.absence(checkedBy="assistant", max=25)
        problems = validate_program(program, SNAPSHOT)
        self.assertTrue(any("не может стоять вместе со значениями" in p for p in problems))

    def test_absence_with_a_value_is_caught(self):
        # Главная защита: ручаться можно за отсутствие ограничения,
        # но никогда за число. «Возраст до 25, я проверил» не пройдёт.
        program = good_program()
        program["eligibility"]["age"] = self.absence(max=25)
        problems = validate_program(program, SNAPSHOT)
        self.assertTrue(any("не может стоять вместе со значениями" in p for p in problems))

    def test_absence_without_human_signature_is_caught(self):
        program = good_program()
        program["eligibility"]["age"] = self.absence(checkedBy="model")
        problems = validate_program(program, SNAPSHOT)
        self.assertTrue(any("checkedBy" in p for p in problems))

    def test_absence_without_date_is_caught(self):
        program = good_program()
        program["eligibility"]["age"] = self.absence(checkedAt=None)
        problems = validate_program(program, SNAPSHOT)
        self.assertTrue(any("checkedAt" in p for p in problems))

    def test_absence_without_note_is_caught(self):
        program = good_program()
        program["eligibility"]["age"] = self.absence(note="")
        problems = validate_program(program, SNAPSHOT)
        self.assertTrue(any("note" in p for p in problems))

    def test_absence_with_invented_quote_is_caught(self):
        program = good_program()
        program["eligibility"]["age"] = self.absence(evidence="must be under 30")
        problems = validate_program(program, SNAPSHOT)
        self.assertTrue(any("цитата должна быть null" in p for p in problems))

    def test_required_field_can_be_signed_absent(self):
        program = good_program()
        program["eligibility"]["graduationYear"] = self.absence()
        self.assertEqual(validate_program(program, SNAPSHOT), [])


class TestRelativeAndExclusive(unittest.TestCase):
    def test_max_exclusive_passes(self):
        program = good_program()
        program["eligibility"]["age"] = {
            "min": None,
            "maxExclusive": 21,
            "evidence": "under 21 years old",
        }
        self.assertEqual(validate_program(program, SNAPSHOT), [])

    def test_two_upper_bounds_at_once_is_caught(self):
        program = good_program()
        program["eligibility"]["age"] = {
            "max": 21,
            "maxExclusive": 21,
            "evidence": "under 21 years old",
        }
        problems = validate_program(program, SNAPSHOT)
        self.assertTrue(any("граница должна быть одна" in p for p in problems))

    def test_absurd_exclusive_age_is_caught(self):
        program = good_program()
        program["eligibility"]["age"] = {
            "maxExclusive": 200,
            "evidence": "under 21 years old",
        }
        problems = validate_program(program, SNAPSHOT)
        self.assertTrue(any("вне разумных границ" in p for p in problems))

    def test_missing_as_of_is_allowed(self):
        # Источник часто не говорит, на какой момент считается возраст.
        program = good_program()
        program["eligibility"]["age"] = {
            "maxExclusive": 21,
            "evidence": "under 21 years old",
        }
        self.assertEqual(validate_program(program, SNAPSHOT), [])

    def test_garbage_as_of_is_still_caught(self):
        program = good_program()
        program["eligibility"]["age"] = {
            "maxExclusive": 21,
            "asOf": "когда-нибудь",
            "evidence": "under 21 years old",
        }
        problems = validate_program(program, SNAPSHOT)
        self.assertTrue(any("asOf" in p for p in problems))

    def test_relative_graduation_year_passes(self):
        program = good_program()
        program["eligibility"]["graduationYear"] = {
            "min": None,
            "maxRelative": "applicationYear",
            "evidence": "graduated before 2025 are not eligible",
        }
        self.assertEqual(validate_program(program, SNAPSHOT), [])

    def test_unknown_relative_bound_is_caught(self):
        program = good_program()
        program["eligibility"]["graduationYear"] = {
            "maxRelative": "когда захочется",
            "evidence": "graduated before 2025 are not eligible",
        }
        problems = validate_program(program, SNAPSHOT)
        self.assertTrue(any("неизвестная относительная граница" in p for p in problems))

    def test_relative_together_with_number_is_caught(self):
        program = good_program()
        program["eligibility"]["graduationYear"] = {
            "max": 2027,
            "maxRelative": "applicationYear",
            "evidence": "graduated before 2025 are not eligible",
        }
        problems = validate_program(program, SNAPSHOT)
        self.assertTrue(any("граница должна быть одна" in p for p in problems))

    def test_new_keys_cannot_hide_under_a_signature(self):
        # Подпись человека остаётся только под отсутствием ограничения:
        # новые ключи со значениями не должны стать лазейкой.
        program = good_program()
        program["eligibility"]["age"] = {
            "noLimit": True,
            "maxExclusive": 21,
            "evidence": None,
            "checkedBy": "human",
            "checkedAt": "2026-09-03",
            "note": "смотрел",
        }
        problems = validate_program(program, SNAPSHOT)
        self.assertTrue(any("maxExclusive" in p for p in problems))


class TestDelegated(unittest.TestCase):
    def delegated(self, **over):
        rule = {"definedBy": "institution", "evidence": "citizens of eligible countries"}
        rule.update(over)
        return rule

    def test_reference_to_the_host_institution_passes(self):
        program = good_program()
        program["eligibility"]["language"] = self.delegated()
        self.assertEqual(validate_program(program, SNAPSHOT), [])

    def test_quote_is_still_required(self):
        # В отличие от подписи человека: это пересказ источника, а не
        # утверждение об отсутствии требования.
        program = good_program()
        program["eligibility"]["language"] = {"definedBy": "institution"}
        problems = validate_program(program, SNAPSHOT)
        self.assertTrue(any("нет цитаты" in p for p in problems))

    def test_invented_quote_is_caught(self):
        program = good_program()
        program["eligibility"]["language"] = self.delegated(evidence="как решит вуз")
        problems = validate_program(program, SNAPSHOT)
        self.assertTrue(any("цитата не найдена" in p for p in problems))

    def test_value_alongside_is_caught(self):
        program = good_program()
        program["eligibility"]["gpa"] = self.delegated(min=80, scale="PERCENT")
        problems = validate_program(program, SNAPSHOT)
        self.assertTrue(any("либо порог известен" in p for p in problems))

    def test_unknown_delegate_is_caught(self):
        program = good_program()
        program["eligibility"]["language"] = self.delegated(definedBy="somebody")
        problems = validate_program(program, SNAPSHOT)
        self.assertTrue(any("definedBy" in p for p in problems))

    def test_cannot_be_combined_with_a_signature(self):
        program = good_program()
        program["eligibility"]["language"] = self.delegated(noLimit=True)
        problems = validate_program(program, SNAPSHOT)
        self.assertTrue(any("разные утверждения" in p for p in problems))


EXAM_SNAPSHOT = SNAPSHOT + (
    " Applicants must submit an SAT or ACT score."
    " A middle SAT score of 1450 is typical."
)


def with_exam(rule):
    program = good_program()
    program["eligibility"]["exam"] = rule
    return program


class TestExam(unittest.TestCase):
    def test_required_exam_without_threshold_passes(self):
        program = with_exam({
            "anyOf": [{"test": "SAT", "min": None}, {"test": "ACT", "min": None}],
            "evidence": "must submit an SAT or ACT score",
        })
        self.assertEqual(validate_program(program, EXAM_SNAPSHOT), [])

    def test_optional_exam_needs_the_tests_named(self):
        program = with_exam({"optional": True, "evidence": "must submit an SAT or ACT score"})
        problems = validate_program(program, EXAM_SNAPSHOT)
        self.assertTrue(any("optional без anyOf" in p for p in problems))

    def test_unknown_exam_is_caught(self):
        program = with_exam({
            "anyOf": [{"test": "GRE", "min": None}],
            "evidence": "must submit an SAT or ACT score",
        })
        problems = validate_program(program, EXAM_SNAPSHOT)
        self.assertTrue(any("GRE" in p for p in problems))

    def test_threshold_out_of_bounds_is_caught(self):
        program = with_exam({
            "anyOf": [{"test": "SAT", "min": 2000}],
            "evidence": "must submit an SAT or ACT score",
        })
        problems = validate_program(program, EXAM_SNAPSHOT)
        self.assertTrue(any("вне границ" in p for p in problems))

    def test_invented_exam_quote_is_caught(self):
        program = with_exam({
            "anyOf": [{"test": "SAT", "min": None}],
            "evidence": "SAT is mandatory for everyone",
        })
        problems = validate_program(program, EXAM_SNAPSHOT)
        self.assertTrue(any("цитата не найдена" in p for p in problems))


class TestRelativeAsOf(unittest.TestCase):
    def with_as_of(self, as_of):
        program = good_program()
        # Порог и цитата должны сходиться: раньше здесь стояло min 18 под
        # цитатой про 21, и это годами никого не смущало.
        program["eligibility"]["age"] = {
            "max": 21,
            "asOf": as_of,
            "evidence": "under 21 years old",
        }
        return program

    def test_relative_date_passes(self):
        rule = {"relativeTo": "applicationYear", "monthDay": "08-31"}
        self.assertEqual(validate_program(self.with_as_of(rule), SNAPSHOT), [])

    def test_bad_month_day_is_caught(self):
        rule = {"relativeTo": "applicationYear", "monthDay": "31-08"}
        problems = validate_program(self.with_as_of(rule), SNAPSHOT)
        self.assertTrue(any("monthDay" in p for p in problems))

    def test_unknown_anchor_is_caught(self):
        rule = {"relativeTo": "moonPhase", "monthDay": "08-31"}
        problems = validate_program(self.with_as_of(rule), SNAPSHOT)
        self.assertTrue(any("relativeTo" in p for p in problems))

    def test_plain_date_still_works(self):
        self.assertEqual(validate_program(self.with_as_of("2026-08-31"), SNAPSHOT), [])

    def test_garbage_is_still_caught(self):
        problems = validate_program(self.with_as_of("когда-нибудь"), SNAPSHOT)
        self.assertTrue(any("asOf" in p for p in problems))


class TestCoherence(unittest.TestCase):
    def test_closes_before_opens_is_caught(self):
        program = good_program()
        program["deadline"]["closes"] = "2026-12-01"
        problems = validate_program(program, SNAPSHOT)
        self.assertTrue(any("раньше даты открытия" in p for p in problems))

    def test_absurd_age_is_caught(self):
        program = good_program()
        program["eligibility"]["age"] = {
            "min": None,
            "max": 200,
            "asOf": "deadline",
            "evidence": "under 21 years old",
        }
        problems = validate_program(program, SNAPSHOT)
        self.assertTrue(any("возраст" in p for p in problems))

    def test_unknown_scale_is_caught(self):
        program = good_program()
        program["eligibility"]["gpa"] = {
            "min": 70,
            "scale": "TJ_TEN",
            "evidence": "citizens of eligible countries",
        }
        problems = validate_program(program, SNAPSHOT)
        self.assertTrue(any("шкала" in p for p in problems))

    def test_bad_country_code_is_caught(self):
        program = good_program()
        program["eligibility"]["citizenship"]["deny"] = ["TJK"]
        problems = validate_program(program, SNAPSHOT)
        self.assertTrue(any("код страны" in p for p in problems))

    def test_unknown_field_in_eligibility_is_caught(self):
        program = good_program()
        program["eligibility"]["religion"] = {"evidence": "citizens of eligible countries"}
        problems = validate_program(program, SNAPSHOT)
        self.assertTrue(any("лишнее поле" in p for p in problems))


class TestNotMeasured(unittest.TestCase):
    """Требование есть, но инструмент его не считает."""

    TEXT = "Italian B2 certification issued by the CLIQ is required"

    def program(self, **rule):
        return {
            "eligibility": {"language": rule},
            "deadline": {"opens": None, "closes": None,
                         "recurring": "annual", "confidence": "expected"},
        }

    def test_quote_is_still_required(self):
        # Без цитаты пометка стала бы отговоркой: требованием можно было
        # бы объявить что угодно, не показав ни строчки источника.
        problems = validate_program(
            self.program(notMeasured=True), self.TEXT, check_required=False
        )
        self.assertTrue(any("цитаты" in p for p in problems), problems)

    def test_passes_with_a_real_quote(self):
        problems = validate_program(
            self.program(notMeasured=True, evidence="issued by the CLIQ"),
            self.TEXT,
            check_required=False,
        )
        self.assertEqual(problems, [])

    def test_explicit_citizenship_exclusion_does_not_require_a_complete_list(self):
        program = good_program()
        quote = "Citizens from Asian countries or regions (except Singapore)."
        program["eligibility"]["citizenship"] = {"notMeasured": True, "deny": ["SG"], "evidence": quote}
        self.assertEqual(validate_program(program, SNAPSHOT + quote), [])
        for invalid in ([], "SG", ["sg"], ["SG", None]):
            with self.subTest(deny=invalid):
                program["eligibility"]["citizenship"]["deny"] = invalid
                self.assertTrue(any("deny при notMeasured" in p for p in validate_program(program, SNAPSHOT + quote)))

    def test_not_measured_citizenship_cannot_assert_an_allow_list(self):
        program = good_program()
        quote = "Citizens from Asian countries or regions (except Singapore)."
        program["eligibility"]["citizenship"] = {"notMeasured": True, "deny": ["SG"], "allow": "*", "evidence": quote}
        self.assertTrue(any("не может стоять вместе" in p for p in validate_program(program, SNAPSHOT + quote)))

    def test_numbers_must_be_written_as_numbers(self):
        problems = validate_program(
            self.program(notMeasured=True, evidence="issued by the CLIQ",
                         anyOf=[{"test": "IELTS", "min": 6}]),
            self.TEXT,
            check_required=False,
        )
        self.assertTrue(any("число записывается числом" in p for p in problems), problems)

    def test_cannot_claim_absence_and_presence_at_once(self):
        problems = validate_program(
            self.program(notMeasured=True, noLimit=True, evidence="issued by the CLIQ"),
            self.TEXT,
            check_required=False,
        )
        self.assertTrue(any("противоположные" in p for p in problems), problems)

    def test_only_true_is_accepted(self):
        problems = validate_program(
            self.program(notMeasured="yes", evidence="issued by the CLIQ"),
            self.TEXT,
            check_required=False,
        )
        self.assertTrue(any("только значение true" in p for p in problems), problems)


class TestConditionTags(unittest.TestCase):
    def with_condition(self, **tags):
        program = good_program()
        program["textConditions"] = [
            {"ru": "Условие", "evidence": "citizens of eligible countries", **tags}
        ]
        return program

    def test_valid_tags_pass(self):
        program = self.with_condition(field="citizenship", kind="workaround")
        self.assertEqual(validate_program(program, SNAPSHOT), [])

    def test_documents_kind_without_field_passes(self):
        # Документы — не условие допуска и не привязаны к полю анкеты:
        # раздел «Документы» собирается из самого kind.
        program = self.with_condition(field=None, kind="documents")
        self.assertEqual(validate_program(program, SNAPSHOT), [])

    def test_exam_document_tag_preserves_a_checked_action(self):
        program = self.with_condition(kind="documents", test={"group": "english", "title": "Подготовить сертификат"})
        self.assertEqual(validate_program(program, SNAPSHOT), [])

    def test_invalid_exam_document_tags_are_rejected(self):
        for tag in ["IELTS", {"group": "invented", "title": "Подготовить"},
                    {"group": "english", "title": "x" * 81}, {"group": "english", "title": "", "extra": True}]:
            with self.subTest(tag=tag):
                self.assertTrue(validate_program(self.with_condition(kind="documents", test=tag), SNAPSHOT))
        self.assertTrue(validate_program(self.with_condition(kind="note", test={"group": "english", "title": "Подготовить"}), SNAPSHOT))

    def test_documents_condition_without_quote_is_caught(self):
        program = self.with_condition(field=None, kind="documents")
        program["textConditions"][0]["evidence"] = ""
        problems = validate_program(program, SNAPSHOT)
        self.assertTrue(any("условие 1: нет цитаты" in p for p in problems), problems)

    def test_general_condition_without_field_passes(self):
        program = self.with_condition(field=None, kind="steps")
        self.assertEqual(validate_program(program, SNAPSHOT), [])

    def test_unknown_kind_is_caught(self):
        problems = validate_program(self.with_condition(kind="maybe"), SNAPSHOT)
        self.assertTrue(any("неизвестный kind" in p for p in problems), problems)

    def test_unknown_field_is_caught(self):
        problems = validate_program(self.with_condition(field="height", kind="note"), SNAPSHOT)
        self.assertTrue(any("не поле анкеты" in p for p in problems), problems)

    def test_workaround_needs_a_field(self):
        # Обходной путь без поля показать негде: интерфейс ставит его под
        # причиной отказа, а причина всегда про конкретное поле.
        problems = validate_program(self.with_condition(kind="workaround"), SNAPSHOT)
        self.assertTrue(any("обходной путь без field" in p for p in problems), problems)

    def test_untagged_is_fine_until_tags_are_required(self):
        self.assertEqual(validate_program(self.with_condition(), SNAPSHOT, require_tags=False), [])

    def test_untagged_is_caught_when_tags_are_required(self):
        problems = validate_program(self.with_condition(), SNAPSHOT, require_tags=True)
        self.assertTrue(any("нет kind" in p for p in problems), problems)


class TestExamAlternative(unittest.TestCase):
    QUOTE = "AUCA Admission Exam or SAT Reasoning Test"

    def program(self, alternative=True, workaround=True, **extra):
        program = good_program()
        program["eligibility"]["exam"] = {
            "anyOf": [{"test": "SAT", "min": None}, {"test": "ACT", "min": None}],
            "evidence": self.QUOTE,
            **({"alternative": alternative} if alternative is not None else {}),
            **extra,
        }
        if workaround:
            program["textConditions"] = [
                {"ru": "Вместо SAT или ACT можно сдать вступительный экзамен вуза.", "evidence": self.QUOTE,
                 "kind": "workaround", "field": "exam"}
            ]
        return program

    def problems(self, **kw):
        return validate_program(self.program(**kw), SNAPSHOT + " " + self.QUOTE)

    def test_valid_alternative_passes(self):
        self.assertEqual(self.problems(), [])

    def test_alternative_needs_true(self):
        problems = self.problems(alternative="yes")
        self.assertTrue(any("alternative знает только" in p for p in problems), problems)

    def test_alternative_needs_workaround_text(self):
        problems = self.problems(workaround=False)
        self.assertTrue(any("не сказано, какой это путь" in p for p in problems), problems)

    def test_alternative_and_optional_conflict(self):
        problems = self.problems(optional=True)
        self.assertTrue(any("и необязательным, и заменяемым" in p for p in problems), problems)

    def test_workaround_for_another_field_does_not_count(self):
        program = self.program(workaround=False)
        program["textConditions"] = [
            {"ru": "Про язык.", "evidence": self.QUOTE, "kind": "workaround", "field": "language"}
        ]
        problems = validate_program(program, SNAPSHOT + " " + self.QUOTE)
        self.assertTrue(any("не сказано, какой это путь" in p for p in problems), problems)


class TestFee(unittest.TestCase):
    QUOTE = "Application fee: USD 20 (or UZS 200,000)"

    def program(self, fee):
        program = good_program()
        program["textConditions"] = [
            {"ru": "Плата за подачу", "evidence": "citizens of eligible countries", "kind": "money", "fee": fee}
        ]
        return program

    def problems(self, **fee):
        snapshot = SNAPSHOT + " " + self.QUOTE + " There is no application fee. Bowdoin automatically waives the $70 fee."
        return validate_program(self.program(fee), snapshot)

    def test_valid_fee_passes(self):
        self.assertEqual(self.problems(amount=20, currency="USD", evidence=self.QUOTE), [])

    def test_swedish_krona_is_a_known_currency(self):
        quote = "you must pay an application fee of SEK 900."
        fee = {"amount": 900, "currency": "SEK", "evidence": quote}
        self.assertEqual(validate_program(self.program(fee), SNAPSHOT + " " + quote), [])

    def test_every_fee_currency_has_a_russian_name_in_cost_js(self):
        cost_js = (Path(__file__).resolve().parents[2] / "js/catalog/cost.js").read_text(encoding="utf-8")
        for code in FEE_CURRENCIES:
            with self.subTest(currency=code):
                self.assertRegex(cost_js, rf"\b{code}: '")

    def test_zero_fee_does_not_need_an_invented_currency(self):
        self.assertEqual(self.problems(amount=0, currency=None, evidence="There is no application fee"), [])
        self.assertTrue(any("неизвестная валюта" in p for p in self.problems(amount=20, currency=None, evidence=self.QUOTE)))

    def test_replacement_character_in_fee_quote_is_rejected_even_if_in_snapshot(self):
        quote = 'Application fee: \ufffd20'
        errors = validate_program(self.program({'amount': 20, 'currency': 'EUR', 'evidence': quote}), SNAPSHOT + ' ' + quote)
        self.assertTrue(any('UTF-8' in error for error in errors), errors)

    def test_unconditional_flag_is_boolean_and_only_classifies_zero(self):
        self.assertEqual(self.problems(amount=0, currency=None, evidence='There is no application fee', unconditional=True), [])
        for flag in ['yes', 1, None]:
            self.assertTrue(any('unconditional' in p for p in self.problems(amount=0, currency=None, evidence='There is no application fee', unconditional=flag)))
        self.assertTrue(any('unconditional' in p for p in self.problems(amount=20, currency='USD', evidence=self.QUOTE, unconditional=True)))

    def test_optional_fee_source_requires_url_real_date_and_hash(self):
        source = {"url": "https://example.edu/apply", "lastVerified": "2026-10-28", "contentHash": "sha256:" + "a" * 64}
        self.assertEqual(self.problems(amount=20, currency="USD", evidence=self.QUOTE, source=source), [])
        for patch in [{"url": "http://example.edu"}, {"lastVerified": "2026-02-31"}, {"contentHash": "invented"}]:
            self.assertTrue(any("source" in p for p in self.problems(amount=20, currency="USD", evidence=self.QUOTE, source={**source, **patch})), patch)

    def test_amount_must_stand_in_its_own_quote(self):
        problems = self.problems(amount=25, currency="USD", evidence=self.QUOTE)
        self.assertTrue(any("нет в цитате" in p for p in problems), problems)

    def test_amount_is_not_matched_as_a_substring_of_a_longer_number(self):
        # 200 не должно находиться внутри 200,000 и внутри 20.
        problems = self.problems(amount=200, currency="UZS", evidence=self.QUOTE)
        self.assertTrue(any("нет в цитате" in p for p in problems), problems)

    def test_thousands_separator_is_read(self):
        self.assertEqual(self.problems(amount=200000, currency="UZS", evidence=self.QUOTE), [])

    def test_comma_padded_by_pdf_spacing_is_read(self):
        # PDF с растянутыми буквами (SKKU) даёт «150 , 000», а не «150,000».
        quote = "admission 150 , 000"
        problems = validate_program(
            self.program({"amount": 150000, "currency": "KRW", "evidence": quote}), SNAPSHOT + " " + quote
        )
        self.assertEqual(problems, [])

    def test_quote_must_be_in_the_source(self):
        problems = self.problems(amount=20, currency="USD", evidence="Application fee: USD 20 (or UZS 300)")
        self.assertTrue(any("цитата не найдена" in p for p in problems), problems)

    def test_own_quote_is_required(self):
        problems = self.problems(amount=20, currency="USD")
        self.assertTrue(any("нет собственной цитаты" in p for p in problems), problems)

    def test_unknown_currency_is_caught(self):
        problems = self.problems(amount=20, currency="XXX", evidence=self.QUOTE)
        self.assertTrue(any("неизвестная валюта" in p for p in problems), problems)

    def test_negative_or_text_amount_is_caught(self):
        for bad in (-5, "20", True, None):
            problems = self.problems(amount=bad, currency="USD", evidence=self.QUOTE)
            self.assertTrue(any("неотрицательное число" in p for p in problems), (bad, problems))

    def test_zero_needs_a_quote_that_says_there_is_no_fee(self):
        self.assertEqual(self.problems(amount=0, currency="USD", evidence="There is no application fee"), [])
        problems = self.problems(amount=0, currency="USD", evidence=self.QUOTE)
        self.assertTrue(any("ноль без слов" in p for p in problems), problems)

    def test_waived_for_aid_needs_the_word_in_the_quote(self):
        ok = "Bowdoin automatically waives the $70 fee"
        self.assertEqual(self.problems(amount=70, currency="USD", evidence=ok, waivedForAid=True), [])
        problems = self.problems(amount=20, currency="USD", evidence=self.QUOTE, waivedForAid=True)
        self.assertTrue(any("слова о снятии" in p for p in problems), problems)
        problems = self.problems(amount=20, currency="USD", evidence=self.QUOTE, waivedForAid=False)
        self.assertTrue(any("только значение true" in p for p in problems), problems)


if __name__ == "__main__":
    unittest.main()


def test_confirmed_exact_deadline_keeps_signed_source_and_offset():
    from tools.build import index_entry

    program = good_program()
    quote = "The application deadline is 20 February 2027 at 12:00 CET."
    source = "https://example.gov/rules"
    program["source"]["pages"] = [{"url": source, "contentHash": "sha256:" + "a" * 64}]
    deadline = program["deadline"]
    deadline.update(confidence="confirmed", closesAt="2027-02-20T12:00:00+01:00",
                    closesEvidence=quote, closesSource=source)
    assert validate_program(program, SNAPSHOT + " " + quote, check_required=False) == []
    wire = index_entry(program)["deadline"]
    assert wire["closesAt"] == deadline["closesAt"] and wire["closes"] == "2027-02-20"
    assert "closesEvidence" not in wire and "closesSource" not in wire
    for missing in ["2027-02-20T12:00:00", "2027-02-20T12:00:00-00:00", "2027-02-21T12:00:00+01:00",
                    "2027-02-20T12:00:00+1:00", "2027-02-20T24:00:00Z", "2027-02-20"]:
        assert any("closesAt" in item for item in validate_program(
            {**program, "deadline": {**deadline, "closesAt": missing}}, SNAPSHOT + " " + quote, check_required=False))
    assert any("closesEvidence" in item for item in validate_program(program, SNAPSHOT, check_required=False))
    assert any("closesSource" in item for item in validate_program(
        {**program, "deadline": {**deadline, "closesSource": "https://example.gov/unsigned"}},
        SNAPSHOT + " " + quote, check_required=False))


def test_supporting_recommendation_deadline_has_own_confirmed_cutoff_and_source():
    from tools.build import details_entry, index_entry

    program = good_program()
    url = "https://example.gov/rules"
    quote = "Recommendation Letter Submission: 27 February 2027, 18:00 CET."
    program["source"]["pages"] = [{"url": url, "contentHash": "sha256:" + "a" * 64}]
    program["deadline"]["confidence"] = "confirmed"
    supporting = dict(confidence="confirmed", closes="2027-02-27", closesAt="2027-02-27T18:00:00+01:00",
                      closesEvidence=quote, closesSource=url)
    program["deadline"]["supporting"] = supporting
    assert validate_program(program, SNAPSHOT + " " + quote, check_required=False) == []
    wire = index_entry(program)["deadline"]["supporting"]
    assert wire == dict(confidence="confirmed", closes="2027-02-27", closesAt="2027-02-27T18:00:00+01:00")
    assert details_entry(program)["deadlineSources"] == {"supporting": {"url": url}}
    for change in [dict(confidence="expected"), dict(closesAt=None), dict(closesSource="https://example.gov/unsigned"),
                   dict(closesEvidence="another"), dict(closes="2027-02-19"), dict(supporting={})]:
        program["deadline"]["supporting"] = supporting | change
        assert any("deadline.supporting" in item for item in validate_program(
            program, SNAPSHOT + " " + quote, check_required=False))
