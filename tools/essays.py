"""Validate essay requirements against excerpts of approved programme pages."""
import hashlib
import json
import re
from pathlib import Path
from tools.snapshot import normalize


def signed_excerpt(source, program, root: Path):
    """Подпись привязана к программе, URL, странице и конкретной выдержке."""
    try:
        manifest = json.loads((root / 'tools/essay-sources.json').read_text(encoding='utf-8'))
        pages = manifest.get(program.get('id'), {})
        entry = pages.get(source.get('url'), {})
        return (
            entry.get('approvedBy') in ('human', 'assistant')
            and source.get('url', '').startswith('https://')
            and entry.get('checked') == source.get('lastVerified')
            and re.fullmatch(r'sha256:[0-9a-f]{64}', str(source.get('pageHash')))
            and entry.get('pageHash') == source.get('pageHash')
            and entry.get('excerpts', {}).get(source.get('snapshot')) == source.get('contentHash')
            and re.fullmatch(r'sha256:[0-9a-f]{64}', str(source.get('contentHash')))
        )
    except (OSError, ValueError, TypeError, AttributeError):
        return False


def source_problems(source, program, root: Path):
    from tools.route import _is_http, _is_iso_day
    if not isinstance(source, dict):
        return ['essay source required']
    errors = []
    if not _is_http(source.get('url')) or not _is_iso_day(source.get('lastVerified')):
        errors.append('essay source URL/date required')
    if (not any(page.get('url') == source.get('url') and page.get('contentHash') == source.get('pageHash')
                for page in program.get('source', {}).get('pages', []))
            and not signed_excerpt(source, program, root)):
        errors.append('essay source must match an approved programme page or signed excerpt')
    try:
        path = (root / source['snapshot']).resolve()
        if not path.is_relative_to((root / 'raw/essays').resolve()) or path.stat().st_size > 32768:
            raise ValueError('snapshot path/size')
        body = path.read_bytes().replace(b'\r\n', b'\n')
        if 'sha256:' + hashlib.sha256(body).hexdigest() != source.get('contentHash'):
            errors.append('essay snapshot hash mismatch')
        quotes = source.get('quotes')
        if not isinstance(quotes, list) or not quotes or any(not isinstance(q, str) or not q.strip()
                or normalize(q) not in normalize(body.decode('utf-8')) for q in quotes):
            errors.append('essay quote absent from snapshot')
    except (OSError, ValueError, KeyError, TypeError):
        errors.append('invalid essay source snapshot')
    return errors


def validate_essays(prep, program, root):
    cycle = prep.get('essayCycle')
    essays, policy = prep.get('essays'), prep.get('essayPolicy')
    if not isinstance(essays, list) or len(essays) > 12:
        return ['essays must be a list of at most 12 fields']
    errors, ids = [], set()
    if not essays and not (isinstance(policy, dict) and policy.get('review') == 'blocked'):
        errors.append('an empty essay list is allowed only to display a signed AI restriction')
    if 'essayOnly' in prep and (prep.get('essayOnly') is not True or prep.get('tests') or prep.get('perPart')):
        errors.append('essayOnly must be true and may not advertise a prepared route or tests')
    if 'essayCycle' in prep:
        if (not isinstance(cycle, dict) or not {'year', 'label', 'source'} <= set(cycle)
            or set(cycle) - {'year', 'label', 'source', 'count', 'writing', 'countScope', 'alternativeRoute'}
            or type(cycle['year']) is not int or not 2025 <= cycle['year'] <= 2100
            or not isinstance(cycle['label'], str) or str(cycle['year']) not in cycle['label']):
            errors.append('essayCycle requires a labelled published intake year and source')
        else:
            errors += source_problems(cycle['source'], program, root)
            quoted = cycle['source'].get('quotes', []) if isinstance(cycle['source'], dict) else []
            year = cycle['year']
            # На американских формах учебный год бывает записан «2026-27».
            intake = rf'\b(?:{year}|{year - 1}\s*[-–/]\s*{year % 100:02d})\b'
            if not any(re.search(intake, str(quote)) for quote in quoted):
                errors.append('essayCycle intake year absent from source')
            if 'count' in cycle and (type(cycle['count']) is not int or not 1 <= cycle['count'] <= len(essays)):
                errors.append('essayCycle invalid required text count')
            if 'countScope' in cycle and ('count' not in cycle or not isinstance(cycle['countScope'], str)
                    or not 1 <= len(cycle['countScope']) <= 120 or 'alternativeRoute' not in cycle):
                errors.append('essayCycle countScope needs an explicit count and evidence for the other route')
            if 'alternativeRoute' in cycle:
                alternative = cycle['alternativeRoute']
                if (not isinstance(alternative, dict) or set(alternative) != {'note', 'source'}
                        or not isinstance(alternative['note'], str) or not 1 <= len(alternative['note']) <= 240):
                    errors.append('invalid essayCycle alternativeRoute')
                else:
                    errors += source_problems(alternative['source'], program, root)
            if 'writing' in cycle and type(cycle['writing']) is not bool:
                errors.append('essayCycle.writing must be boolean')
    if not isinstance(policy, dict) or policy.get('review') not in ('unknown', 'blocked'):
        errors.append('essay policy required; silence does not mean AI permission')
    elif policy['review'] == 'blocked':
        errors += source_problems(policy.get('source'), program, root)
        if not isinstance(policy.get('note'), str) or not policy['note'].strip():
            errors.append('blocked essay review needs an explanation')
    for item in essays:
        if not isinstance(item, dict):
            errors.append('invalid essay'); continue
        ident = item.get('id')
        if not isinstance(ident, str) or not re.fullmatch('[a-z0-9-]{1,60}', ident) or ident in ids:
            errors.append('invalid or duplicate essay id')
        else:
            ids.add(ident)
        if not isinstance(item.get('title'), str) or not 1 <= len(item['title']) <= 80:
            errors.append('essay title required, at most 80 characters')
        prompt = item.get('prompt')
        excerpt = item.get('excerpt')
        source = item.get('source')
        errors += source_problems(source, program, root)
        quotes = source.get('quotes', []) if isinstance(source, dict) else []
        text = ' '.join(q for q in quotes if isinstance(q, str))
        if prompt is not None and (not isinstance(prompt, str) or not 1 <= len(prompt) <= 4000
                or normalize(prompt) not in normalize(text)):
            errors.append('essay prompt must be quoted from the source, or null')
        if excerpt is not None and (prompt is not None or not isinstance(excerpt, str)
                or not 1 <= len(excerpt) <= 240 or normalize(excerpt) not in normalize(text)):
            errors.append('essay excerpt must be short, quoted from source and separate from a full prompt')
        for field in ('language', 'scope'):
            if field in item and (not isinstance(item[field], str) or not 1 <= len(item[field]) <= 140 or not cycle):
                errors.append(f'essay {field} requires a current-cycle source')
        for flag in ('worksheet', 'guidanceOnly'):
            if flag in item and type(item[flag]) is not bool:
                errors.append(f'essay {flag} must be boolean')
        requirements = item.get('requirements')
        if not isinstance(requirements, list) or not requirements or any(not isinstance(r, str) or not 1 <= len(r) <= 1500 for r in requirements):
            errors.append('essay requirements required')
        for unit in ('characters', 'bytes'):
            value = item.get(unit)
            if value is not None:
                if isinstance(value, bool) or not isinstance(value, int) or not 1 <= value <= 10000:
                    errors.append(f'invalid essay {unit}')
                elif not re.search(rf'\b{value}\s+{unit}\b', text.replace(',', '')):
                    errors.append(f'essay {unit} bound absent from source')
        words = item.get('words')
        if words is not None:
            if not isinstance(words, dict) or not words or set(words) - {'min', 'max'} or any(isinstance(v, bool) or not isinstance(v, int) or not 1 <= v <= 10000 for v in words.values()):
                errors.append('invalid essay word range')
            elif words.get('min', 0) > words.get('max', 10000):
                errors.append('inverted essay word range')
            elif not re.search(r'\bwords?\b', text) or any(not re.search(rf'\b{v}\b', text) for v in words.values()):
                errors.append('essay word range absent from source')
    return errors
