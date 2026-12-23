"""Локально: NERIO_CHROMIUM=/path/to/chromium python tests/learner-flow-browser.py.

NERIO_SCREENSHOTS задаёт папку снимков, NERIO_SITE — другое рабочее дерево.
NERIO_STRICT=0 записывает трение на старой версии, не останавливая проход.
"""
from functools import partial
from http.server import SimpleHTTPRequestHandler
from pathlib import Path
from tempfile import mkdtemp
from threading import Event, Thread
from urllib.parse import urlsplit
import json
import os
import traceback

from playwright.sync_api import expect, sync_playwright

from local_server import LocalServer

root = Path(os.environ.get('NERIO_SITE', Path(__file__).resolve().parents[1]))
output = Path(os.environ['NERIO_SCREENSHOTS']) if 'NERIO_SCREENSHOTS' in os.environ else Path(mkdtemp(prefix='nerio-learners-'))
output.mkdir(exist_ok=True, parents=True)
strict = os.getenv('NERIO_STRICT', '1') == '1'

# Режим «без сети» Playwright доходит до service worker не сразу: в это окно
# воркер успевал взять живую страницу. Поэтому молчит и сам сервер.
offline = Event()

class Site(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        if offline.is_set():
            self.close_connection = True
            return
        path = urlsplit(self.path).path
        if path in {'/api/account', '/_vercel/insights/script.js'}:
            payload = b'{"enabled":false,"user":null}' if path == '/api/account' else b''
            self.send_response(200)
            self.send_header('Content-Type', 'application/json' if payload else 'text/javascript')
            self.send_header('Content-Length', str(len(payload)))
            self.end_headers()
            try:
                self.wfile.write(payload)
            except (BrokenPipeError, ConnectionResetError):
                pass  # Переход отменил ответ локального заглушечного сервера.
        else:
            super().do_GET()

    def do_POST(self):
        self.send_error(405)

profiles = [
    dict(key='P01', citizenship='TJ', width=375, theme='light', country='BN', target='brunei-bdgs', query='Брунея', start='2026-12-14', back='2026-12-17'),
    dict(key='P02', citizenship='KZ', width=375, theme='dark', country='KR', target='kaist', query='KAIST', ielts=6, start='2026-12-14', back='2026-12-17'),
    dict(key='P03', citizenship='TJ', width=375, theme='light', country='US', target='smith-college', query='Smith', ielts=7, budget=0, start='2026-12-14', back='2026-12-17'),
    dict(key='P04', citizenship='UZ', width=1280, theme='light', country='DE', target='germany-public', query='В государственных вузах Германии', goethe=2, start='2026-12-14', back='2026-12-17'),
    dict(key='P05', citizenship='KG', width=1280, theme='dark', country='BN', target='brunei-bdgs', query='Брунея', ielts=5.5, start='2027-01-04', back='2027-01-07'),
]

def flow(page, site, config):
    page.set_default_timeout(8500)
    errors, console, blocked, observed, snapshots = [], [], [], {}, []
    page.on('pageerror', lambda problem: errors.append(str(problem)))
    page.on('console', lambda msg: console.append((msg.text, msg.location)) if msg.type == 'error' else None)
    page.on('request', lambda req: blocked.append(req.url) if not req.url.startswith((site + '/', 'data:', 'blob:')) or '/api/explain' in req.url else None)
    loc = page.locator
    role = page.get_by_role

    def shot(name, target=None):
        if target is not None:
            target.evaluate("el => el.scrollIntoView({block: 'center'})")
        file = f"{config['key']}-{name}.png"
        page.screenshot(path=output / file, animations='disabled')
        snapshots.append(file)

    def mark(name, ok, target=None):
        observed[name] = bool(ok)
        if not ok:
            shot('friction-' + name, target)
        else:
            shot('fixed-' + name, target)
        if strict:
            assert ok, name

    def date(day):
        page.clock.set_fixed_time(day + 'T08:00:00Z')

    date(config['start'])
    page.goto(site + '/')
    assert page.evaluate('getComputedStyle(document.documentElement).colorScheme') == config['theme']
    loc('.land-hero [data-landing-cta]').click()
    expect(loc('.step.is-current legend')).to_have_text('Кто ты')
    for field in ('citizenship', 'schoolCountry', 'schoolYears'):
        loc(f'[name="{field}"]').select_option(config['citizenship'] if field != 'schoolYears' else '11')
    loc('#wizard-next').click()
    loc('[name="graduationYear"]').fill('2027')
    loc('#wizard-next').click()
    loc('#wizard-next').click()
    expect(loc('.step.is-current legend')).to_have_text('Экзамены')
    if config.get('ielts'):
        score = loc('[name="score-IELTS"]')
        if not score.is_visible():
            loc('[name="has-IELTS"]').check()
        score.fill(str(config['ielts']))
        if not loc('[name="has-IELTS"]').is_checked():
            loc('[name="has-IELTS"]').check()
    if config.get('goethe'):
        loc('.more-exams > summary').click()
        loc('[name="has-GOETHE"]').check()
        loc('[name="score-GOETHE"]').fill(str(config['goethe']))
    if not config.get('ielts') and not config.get('goethe'):
        skip = role('button', name='Пропустить экзамены')
        mark('skip-exams', skip.is_visible(), loc('#wizard-next') if skip.is_visible() else loc('.step.is-current legend'))
        if skip.is_visible():
            skip.click()
        else:
            loc('#wizard-next').click()
    else:
        loc('#wizard-next').click()
    country = loc(f'#priority-countries [data-value="{config["country"]}"]')
    # Сначала видно двенадцать стран, остальные под «Показать все».
    if not country.is_visible(): loc('#priority-countries .link-button').click()
    country.click()
    loc('#show-results').click()
    expect(loc('body')).to_have_attribute('data-screen', 'answer')
    expect(loc('#results article').first).to_be_attached()
    observed['programs-heading'] = loc('#answer .page-heading h2').inner_text()
    if config['key'] in {'P02', 'P03', 'P04'}:
        mark('country-filter-visible', loc('#catalog-country').is_visible(), loc('#catalog-country') if loc('#catalog-country').is_visible() else loc('.catalog-more > summary'))
        if not loc('#catalog-country').is_visible():
            loc('.catalog-more > summary').click()
        loc('#catalog-country').select_option(config['country'])
        assert loc(f'#results .card[data-match="1"]:not([data-country="{config["country"]}"])').count() == 0
    if config['key'] == 'P03':
        full = loc('#catalog-study-living-aid')
        if full.count() and not full.is_visible():
            loc('.catalog-more > summary').click()
        mark('study-living-aid-filter', full.is_visible(), full if full.is_visible() else loc('.catalog-more > summary'))
        if full.is_visible():
            full.check()
            assert loc('#results .card[data-match="1"]:not([data-study-living-aid="1"])').count() == 0
        if not loc('#catalog-no-fee').is_visible():
            loc('.catalog-more > summary').click()
        loc('#catalog-no-fee').check()
    loc('#catalog-search').fill(config['query'])
    card = loc(f'.card[data-id="{config["target"]}"]')
    expect(card).to_be_visible()
    card.locator('.card-title a').click()
    expect(loc('.program-title')).to_be_visible()
    if config['key'] == 'P04':
        expect(loc('#program-body')).to_contain_text('Studienkolleg')
    observed['program'] = loc('.program-title').inner_text()
    loc('#program .plan-toggle').click()
    expect(loc('#route-title')).to_have_text('План')
    expect(loc('#route-body .route-phases')).to_be_visible()
    mark('saved-goal-confirmation', loc('#first-path [role="status"]').is_visible(), loc('#first-path'))
    if loc('#first-week-link').is_visible():
        loc('#first-week-link').click()
    else:
        loc('#tabbar [data-tab="home"]').click()
    expect(loc('[data-current-week]')).to_be_visible()
    observed['initial-week'] = loc('[data-current-week]').get_attribute('data-current-week')
    if 'budget' in config:
        loc('[data-fold=settings] > summary').click()
        loc('[data-plan-budget] summary').click()
        loc('[data-plan-budget] [type=number]').fill(str(config['budget']))
        role('button', name='Сохранить бюджет').click()
        assert page.evaluate("JSON.parse(localStorage.getItem('eligibility-route')).planBudgetUsd") == 0
    task = loc('[data-week-task] input[type=checkbox]').first
    task_id = task.locator('..').locator('..').get_attribute('data-week-task')
    task.check()
    expect(task).to_be_checked()
    storage = page.evaluate("JSON.parse(localStorage.getItem('eligibility-route'))")
    assert any(x['done'] for tasks in storage['weekPlan'].values() for x in tasks if x['taskId'] == task_id)
    shot('marked', task)
    page.evaluate("scrollTo(0,0)")
    future = loc('#upcoming-weeks > summary')
    mark('next-week-link', future.count() == 1, loc('#today-body .home-head'))
    if future.count():
        # Следующие недели лежат в общей складке под делами: сначала она, потом они.
        tail = future.locator('xpath=ancestor::details[2]/summary')
        if tail.count() and not future.is_visible():
            tail.click()
        future.click()
        next_week = future.locator('..').locator('details > summary').first
        if not next_week.locator('..').evaluate('(el) => el.open'):
            next_week.click()
        expect(next_week.locator('..').locator('ul, p').first).to_be_visible()
        observed['next-week'] = next_week.inner_text()
        shot('next-week', next_week)
    else:
        observed['next-week'] = 'нет предпросмотра'
        shot('friction-no-future-week', loc('[data-school-week] summary'))
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    # Вернулись через три дня, но в рамках той же календарной недели.
    date(config['back'])
    page.goto(site + '/')
    expect(loc('[data-current-week]')).to_have_attribute('data-current-week', observed['initial-week'])
    expect(loc(f'[data-week-task="{task_id}"] input[type=checkbox]')).to_be_checked()
    page.evaluate('scrollTo(0,0)')
    shot('return')
    page.wait_for_function('navigator.serviceWorker.controller !== null')
    page.wait_for_load_state('networkidle')  # фоновые данные догрузились, иначе обрыв попадёт в консоль
    offline.set()
    page.context.set_offline(True)
    response = page.reload()
    assert response.from_service_worker
    expect(role('heading', name='Неделя без сети')).to_be_visible()
    expect(loc('#saved-week input:checked').first).to_be_visible()
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    shot('offline')
    page.context.set_offline(False)
    offline.clear()
    assert not errors, errors
    assert not blocked, blocked
    assert not console, console
    observed['screenshots'] = snapshots
    return observed

fails = []
report = {}
with LocalServer(('127.0.0.1', 0), partial(Site, directory=root)) as server, sync_playwright() as p:
    Thread(target=server.serve_forever, daemon=True).start()
    site = f'http://127.0.0.1:{server.server_address[1]}'
    browser = p.chromium.launch(executable_path=os.getenv('NERIO_CHROMIUM'),
        headless=True, args=['--no-sandbox', '--disable-gpu', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
    for config in profiles:
        if os.getenv('NERIO_PROFILE') and os.getenv('NERIO_PROFILE') != config['key']:
            continue
        context = browser.new_context(viewport={'width': config['width'], 'height': 812},
            timezone_id='Asia/Dushanbe', color_scheme=config['theme'], reduced_motion='reduce')
        context.add_init_script(f"localStorage.setItem('theme', {json.dumps(config['theme'])})")
        page = context.new_page()
        try:
            report[config['key']] = flow(page, site, config)
            print('PASS', config['key'], report[config['key']], flush=True)
        except Exception as exc:
            fails.append((config['key'], str(exc)))
            try:
                page.screenshot(path=output / f"{config['key']}-failure.png")
                (output / f"{config['key']}-failure.txt").write_text(page.url + '\n' + page.locator('body').inner_text(), encoding='utf-8')
            except Exception:
                pass
            traceback.print_exc()
        finally:
            offline.clear()
            context.close()
    browser.close()
(output / 'observed.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
if fails:
    raise SystemExit(str(fails))
