"""Проверка гостевого превью: NERIO_CHROMIUM=/path/to/chromium python tests/week-cache-browser.py."""
from functools import partial
from http.server import SimpleHTTPRequestHandler
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit
import json
import os

from playwright.sync_api import expect, sync_playwright

from local_server import LocalServer

root = Path(__file__).resolve().parents[1]
client = {'user': None}
held_statuses = []
clock = '2026-12-18T06:00:00Z'

class Site(SimpleHTTPRequestHandler):
    def log_message(self, *_): pass

    def do_GET(self):
        path = urlsplit(self.path).path
        if path in ('/api/account', '/_vercel/insights/script.js'):
            body = json.dumps({'enabled': True, 'user': client['user']}).encode() if path == '/api/account' else b''
            self.send_response(200)
            self.send_header('Content-Type', 'application/json' if body else 'text/javascript')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            try: self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError): pass
        else: super().do_GET()

fixture = {
    'eligibility-route': json.dumps(dict(version=2, goals=['tohoku-gateway-college', 'auca'], done={}, hoursPerWeek=4)),
    'eligibility-profile': json.dumps(dict(citizenship='TJ', schoolCountry='TJ', schoolYears=11, grade=11, graduationYear=2027)),
}

with LocalServer(('127.0.0.1', 0), partial(Site, directory=root)) as server, sync_playwright() as p:
    Thread(target=server.serve_forever, daemon=True).start()
    browser = p.chromium.launch(executable_path=os.environ.get('NERIO_CHROMIUM'), headless=True,
        args=['--no-sandbox', '--disable-dev-shm-usage', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
    site = f'http://127.0.0.1:{server.server_address[1]}'

    def open_week(storage, *, width=375, theme='light', freeze=clock, held=False, user=None, suffix='/#week', status_failure=None):
        client['user'] = user
        ctx = browser.new_context(viewport={'width': width, 'height': 812}, color_scheme=theme, timezone_id='Asia/Dushanbe')
        ctx.add_init_script("if (!localStorage.getItem('week-preview-test')) {"
            + f"for (const [k,v] of Object.entries({json.dumps(storage)})) localStorage.setItem(k,v);"
            + "localStorage.setItem('week-preview-test','1');}")
        page = ctx.new_page()
        page.clock.set_fixed_time(freeze)
        if held:
            page.route('**/js/main.js', lambda route: route.abort())
            # Здесь проверяется запасная копия, а не свежий независимый вход.
            page.route('**/data/week/v1/**', lambda route: route.abort())
        if status_failure == 'pending':
            page.route('**/api/account?do=status', lambda route: held_statuses.append(route))
        elif status_failure == 'failed':
            page.route('**/api/account?do=status', lambda route: route.fulfill(status=503, json={'enabled': True, 'user': None}))
        elif status_failure == 'malformed':
            page.route('**/api/account?do=status', lambda route: route.fulfill(status=200, json={'enabled': True}))
        errors = []
        page.on('pageerror', lambda problem: errors.append(str(problem)))
        page.goto(site + suffix, wait_until='load')
        return ctx, page, errors

    for width, theme in ((375, 'light'), (375, 'dark'), (1280, 'light'), (1280, 'dark')):
        ctx, page, errors = open_week(fixture, width=width, theme=theme)
        expect(page.locator('#today [data-current-week]')).to_be_visible()
        expect(page.locator('#today .today-now-title')).to_be_visible()
        original = page.locator('#today .today-now-title').inner_text()
        snapshot = page.evaluate('Object.fromEntries(Object.entries(localStorage))')
        assert json.loads(snapshot['nerio-home'])['v'] == 2
        assert not errors, errors
        ctx.close()
        ctx, page, errors = open_week(snapshot, width=width, theme=theme, held=True)
        item = page.locator('[data-week-preview] .today-now-title')
        expect(item).to_have_text(original)
        expect(item).to_be_visible()
        expect(page.locator('#today #today-body')).not_to_have_attribute('data-stage', 'plan')
        assert page.locator('[data-week-preview]').get_by_role('button').count() == 0
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert not errors, errors
        ctx.close()
        print(width, theme, 'PASS гостевое дело из кеша без main.js', flush=True)

    for saved, freeze, user, suffix in [
        ({**snapshot, 'nerio-sync': '{"on":true,"owner":"other"}'}, clock, None, '/#week'),
        ({**snapshot, 'nerio-sync': '{"out":true}'}, clock, None, '/#week'),
        ({**snapshot, 'nerio-sync': 'broken'}, clock, None, '/#week'),
        (snapshot, clock, {'id': 'other'}, '/#week'),
        (snapshot, clock, None, '/?login=ok#week'),
        (snapshot, '2026-12-19T06:00:00Z', None, '/#week'),
        (snapshot, '2026-12-18T13:00:00Z', None, '/#week'),
        ({**snapshot, 'eligibility-profile': '{}'}, clock, None, '/#week'),
        ({**snapshot, 'eligibility-route': fixture['eligibility-route']}, clock, None, '/#week'),
        (fixture, clock, None, '/#week'),
    ]:
        ctx, page, errors = open_week(saved, freeze=freeze, held=True, user=user, suffix=suffix)
        page.wait_for_timeout(150)
        expect(page.locator('[data-week-preview]')).to_have_count(0)
        assert not errors, errors
        ctx.close()
    for status_failure in ('pending', 'failed', 'malformed'):
        ctx, page, errors = open_week(snapshot, held=True, status_failure=status_failure)
        page.wait_for_timeout(150)
        expect(page.locator('[data-week-preview]')).to_have_count(0)
        assert not errors, errors
        if status_failure == 'pending':
            assert len(held_statuses) == 1
            held_statuses.pop().abort()
        ctx.close()

    # Главное окно держит те же видимые текстовые узлы, когда расчёт
    # подтвердил снимок; настоящая кнопка появляется только после загрузки.
    client['user'] = None
    ctx = browser.new_context(viewport={'width': 375, 'height': 812}, timezone_id='Asia/Dushanbe')
    ctx.add_init_script(f"for (const [k,v] of Object.entries({json.dumps(snapshot)})) localStorage.setItem(k,v);")
    page = ctx.new_page()
    page.clock.set_fixed_time(clock)
    waiting = []
    page.route('**/js/main.js', lambda route: waiting.append(route))
    page.route('**/data/week/v1/**', lambda route: route.abort())
    page.goto(site + '/#week', wait_until='commit')
    title = page.locator('[data-week-preview] .today-now-title')
    expect(title).to_have_text(original)
    title.evaluate("el => { el.dataset.samePreview = 'yes'; }")
    assert waiting
    for route in waiting: route.continue_()
    expect(page.locator('#today [data-current-week]')).to_be_visible()
    expect(page.locator('#today .today-now-title')).to_have_attribute('data-same-preview', 'yes')
    expect(page.locator('#today [data-week-preview]')).to_have_count(0)
    expect(page.locator('#today .today-now').get_by_role('button', name='Готово')).to_be_enabled()
    ctx.close()
    print('PASS аккаунт, ошибки/ожидание сервера, смена состояния, свежесть и перенос DOM', flush=True)
    browser.close()
