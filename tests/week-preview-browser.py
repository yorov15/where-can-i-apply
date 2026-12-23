"""NERIO_CHROMIUM=/path/to/chromium python tests/week-preview-browser.py."""
from functools import partial
from http.server import SimpleHTTPRequestHandler
from pathlib import Path
from threading import Event, Thread
from urllib.parse import urlsplit
import os

from playwright.sync_api import expect, sync_playwright

from local_server import LocalServer


root = Path(os.environ.get('NERIO_SITE', Path(__file__).resolve().parents[1]))
started, release = Event(), Event()


class Site(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == '/data/details.json':
            started.set()
            release.wait(20)
        if path == '/api/account':
            body = b'{"enabled":false,"user":null}'
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif path == '/_vercel/insights/script.js':
            self.send_response(204)
            self.end_headers()
        else:
            super().do_GET()


with LocalServer(('127.0.0.1', 0), partial(Site, directory=root)) as server, sync_playwright() as p:
    Thread(target=server.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{server.server_address[1]}'
    browser = p.chromium.launch(executable_path=os.getenv('NERIO_CHROMIUM'), headless=True,
        args=['--no-sandbox', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
    ctx = browser.new_context(viewport={'width': 375, 'height': 812}, timezone_id='Asia/Dushanbe', service_workers='block')
    ctx.add_init_script("""if (!localStorage.getItem('preview-fixture')) {
        localStorage.setItem('eligibility-route', JSON.stringify({version:2,
            goals:['tohoku-gateway-college','auca'], done:{}, hoursPerWeek:4}));
        localStorage.setItem('eligibility-profile', JSON.stringify({citizenship:'TJ',
            schoolCountry:'TJ', schoolYears:11, grade:11, graduationYear:2027}));
        localStorage.setItem('preview-fixture','1');
    }""")
    page = ctx.new_page()
    try:
        page.clock.set_fixed_time('2026-12-18T06:00:00Z')
        page.goto(origin + '/#week')
        assert started.wait(3), 'Подробности ещё не были запрошены'
        expect(page.locator('#today [data-current-week]')).to_be_visible()
        parent = page.locator('#upcoming-weeks')
        first = parent.locator('details').first
        heading = first.locator('summary')
        parent.locator(':scope > summary').click()
        heading.click()
        expect(first).to_have_js_property('open', True)
        expect(heading).to_be_focused()
        previous = heading.inner_text().split(' · ')[0]
        parent.evaluate("el => el.dataset.beforeRefresh = '1'")
        with page.expect_response(lambda response: urlsplit(response.url).path == '/data/details.json') as response:
            release.set()
        assert response.value.ok
        expect(page.locator('#upcoming-weeks[data-before-refresh]')).to_have_count(0)
        expect(parent).to_have_js_property('open', True)
        expect(first).to_have_js_property('open', True)
        expect(heading).to_contain_text(previous)
        expect(heading).to_be_focused()
        page.clock.set_fixed_time('2026-12-21T06:00:00Z')
        page.evaluate("dispatchEvent(new Event('focus'))")
        expect(page.locator('#today [data-current-week]')).to_have_attribute('data-current-week', '2026-W52')
        expect(parent).to_have_js_property('open', False)
        expect(first).to_have_count(0)  # Закрытая новая неделя ещё не строит строки.
        print('PASS: поздние подробности сохраняют раскрытие и фокус, новая неделя их сбрасывает')
    finally:
        release.set()
        ctx.close()
        browser.close()
