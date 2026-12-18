import json
from pathlib import Path

from tools.application_money import fee_scope, validate_exam_price
from tools.build import conditions_entry

ROOT = Path(__file__).resolve().parents[2]


def projected(id):
    program = json.loads((ROOT / 'data/programs' / f'{id}.json').read_text(encoding='utf-8'))
    return conditions_entry(program, ROOT)['textConditions']


def test_known_fee_exact_signed_page_and_terms_with_two_rates():
    [mit] = [row['fee'] for row in projected('mit') if 'fee' in row]
    assert mit['amount'] == 75
    assert mit['source']['url'] == 'https://mitadmissions.org/apply/firstyear/deadlines-requirements/'
    [postech] = [row['fee'] for row in projected('postech') if 'fee' in row]
    assert postech['budgetKind'] == 'variant'
    [kcl] = [row['fee'] for row in projected('kcl') if 'fee' in row]
    assert kcl['budgetKind'] == 'ucas'
    assert fee_scope({'amount': 35, 'evidence': 'To register for the test, you must pay a €35.00 fee .'}, '') == 'test'


def test_program_exams_are_not_application_fees():
    rows = projected('uca')
    app_fees = [row['fee'] for row in rows if 'fee' in row]
    assert len(app_fees) == 1 and app_fees[0]['amount'] == 0 and app_fees[0]['unconditional']
    expenses = [row['examExpense'] for row in rows if 'examExpense' in row]
    assert {(e['kind'], e['amount'], e['currency']) for e in expenses} == {('test', 15, 'USD'), ('proctoring', 38, 'USD')}
    assert all(e['source']['url'] == 'https://ucentralasia.org/undergraduate-admissions' for e in expenses)
    assert len([row for row in rows if 'examAlternative' in row]) == 2
    assert any(row.get('examExpense', {}).get('amount') == 0 for row in projected('stipendium-hungaricum'))


def test_sat_price_must_add_up_and_cite_operator_snapshot():
    sat = json.loads((ROOT / 'data/prep/exams/sat.json').read_text(encoding='utf-8'))
    assert not validate_exam_price(sat, ROOT)
    sat['internationalPrice']['amount'] = 110
    assert any('сумма' in e for e in validate_exam_price(sat, ROOT))
    sat['internationalPrice']['source']['url'] = 'https://example.org/sat/price'
    assert any('официальном' in e for e in validate_exam_price(sat, ROOT))
