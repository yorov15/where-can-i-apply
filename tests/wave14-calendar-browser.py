"""Check the actual local calendar downloads with a synthetic guest planner."""
from functools import partial
from http.server import SimpleHTTPRequestHandler
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit
import os
import re

from playwright.sync_api import expect, sync_playwright

from local_server import LocalServer

ROOT = Path(os.environ.get("NERIO_SITE", Path(__file__).resolve().parents[1]))
FIXTURE = """
localStorage.setItem('eligibility-route', JSON.stringify({
  version: 2, goals: ['tohoku-gateway-college','auca'], done: {}, hoursPerWeek: 6,
  recommenders: {people: [{id: 'teacher', name: 'PRIVATE TEST', email: 'secret@invalid.test', goals: []}]}
}));
localStorage.setItem('eligibility-profile',JSON.stringify({
  citizenship:'TJ',schoolCountry:'TJ',schoolYears:11,graduationYear:2027
}));
"""


class Site(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        path = urlsplit(self.path).path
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


def download(page, button):
    with page.expect_download() as reply:
        button.click()
    artifact = reply.value
    assert artifact.suggested_filename == 'nerio-marshrut.ics'
    content = artifact.path().read_bytes().decode()
    assert all(len(line.encode()) <= 75 for line in content.split('\r\n'))
    assert content.startswith('BEGIN:VCALENDAR\r\n')
    assert content.endswith('END:VCALENDAR\r\n')
    assert 'secret@invalid.test' not in content and 'PRIVATE TEST' not in content
    total = content.count('BEGIN:VEVENT\r\n')
    assert total >= 2
    for days in (14, 7, 2):
        assert content.count(f'TRIGGER:-P{days}D\r\n') == total
    return re.sub(r'\r\n ', '', content)


expect.set_options(timeout=18000)
with LocalServer(('127.0.0.1', 0), partial(Site, directory=ROOT)) as server, sync_playwright() as pw:
    Thread(target=server.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{server.server_address[1]}'
    browser = pw.chromium.launch(executable_path=os.environ.get('NERIO_CHROMIUM'),
        args=['--no-sandbox','--disable-dev-shm-usage','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
    for width, theme in [(375,'light'),(375,'dark'),(1280,'light'),(1280,'dark')]:
        with browser.new_context(viewport={'width': width, 'height': 810}, color_scheme=theme,
                timezone_id='Asia/Dushanbe', service_workers='block', accept_downloads=True) as ctx:
            ctx.add_init_script(f"localStorage.setItem('theme','{theme}');\n" + FIXTURE)
            ctx.route('**/*', lambda r: r.continue_() if r.request.url.startswith(origin) or r.request.url.startswith('blob:') else r.abort())
            page = ctx.new_page()
            errors, requests = [], []
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.on('request', lambda r: requests.append((r.method,r.url)))
            page.clock.set_fixed_time('2026-12-19T08:00:00Z')
            page.goto(origin+'/#week')
            expect(page.locator('html')).to_have_attribute('data-theme', theme)
            current = page.locator('[data-current-week]')
            expect(current).to_be_visible()
            assert not any('/week-calendar' in url for _,url in requests)
            page.wait_for_load_state('networkidle')
            page.locator('[data-fold=settings] > summary').click()
            if page.locator('[data-week-more]').count():
                page.locator('[data-week-more]').click()
            current.evaluate("node => node.querySelectorAll('details').forEach(box => { box.open = true; })")
            expect(current.locator('select').first).to_be_attached()
            row = current.locator('[data-week-task]:has(select option[value="2026-12-20"])').first
            row.locator('select').first.select_option('2026-12-20')
            text = download(page, page.locator('#today').get_by_role('button', name='Скачать календарь (.ics)', exact=True))
            assert 'UID:study-' in text
            assert 'DTSTART;VALUE=DATE:20261220' in text
            assert 'Дела этой недели без выбранного дня' in text
            assert 'Tohoku' in text or 'AUCA' in text
            expect(page.locator('[data-fold=settings] [role=status]').last).to_contain_text('14, 7 и 2 дня')
            page.goto(origin+'/#me')
            page.locator('#route').get_by_text('Календарь и печать', exact=True).click()
            text2 = download(page, page.get_by_role('button', name='Скачать календарь (.ics)', exact=True))
            assert re.findall(r'UID:.+', text) == re.findall(r'UID:.+', text2)
            assert not any(m not in ('GET','HEAD') or not (url.startswith(origin) or url.startswith('blob:')) for m,url in requests), requests
            assert not errors, errors
            print(width, theme, 'PASS: actual downloads from Week and Me; three alarms, chosen day, no posts.')
    browser.close()
