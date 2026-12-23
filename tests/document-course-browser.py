"""Local Chromium: NERIO_CHROMIUM=/path/to/chromium python tests/document-course-browser.py."""
import json
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

from local_server import LocalServer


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


root = Path(os.environ.get('NERIO_SITE', Path(__file__).resolve().parents[1]))
expected = {'TJ': 'consular.tj', 'UZ': 'my.gov.uz', 'KZ': 'www.gov.kz',
            'KG': 'gukyzmat.gov.kg', 'TM': 'migration.gov.tm'}

with LocalServer(('127.0.0.1', 0), partial(Site, directory=root)) as server, sync_playwright() as p:
    Thread(target=server.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{server.server_address[1]}'
    browser = p.chromium.launch(executable_path=os.getenv('NERIO_CHROMIUM'), headless=True,
        args=['--no-sandbox', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
    for index, (country, host) in enumerate(expected.items()):
        width = [375, 1280][index % 2]
        theme = ['light', 'dark'][index % 2]
        ctx = browser.new_context(viewport={'width': width, 'height': 812}, color_scheme=theme, timezone_id='Asia/Dushanbe')
        profile = json.dumps({'citizenship': country, 'schoolCountry': country, 'birthDate': '2009-06-25',
                              'schoolYears': 11, 'graduationYear': 2027, 'languageTests': [{'test':'IELTS','score':7}]})
        ctx.add_init_script(f"""localStorage.setItem('eligibility-profile', JSON.stringify({profile}));
            localStorage.setItem('eligibility-route', JSON.stringify({{version:2, goals:['postech'], done:{{}}, hoursPerWeek:6}}));""")
        page = ctx.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.clock.set_fixed_time('2026-12-18T06:00:00Z')
        page.goto(origin + '/#week')
        courses = page.locator('[data-plan-courses]')
        expect(courses).to_be_visible()
        courses.locator('summary').first.click()
        course = courses.locator('details').filter(has_text='Документы к подаче')
        course.locator('summary').click()
        expect(course).to_contain_text('Паспорт и бумаги из школы можно проверять параллельно')
        expect(course).not_to_contain_text('апостиль')
        expect(course.locator(f'a[href^="https://{host}/"]').first).to_be_visible()
        after = courses.locator('details').filter(has_text='Документы после решения: POSTECH')
        after.locator('summary').click()
        expect(after).to_contain_text('Не требуется для этой проверки до подачи')
        expect(after).to_contain_text('если тебя предварительно приняли')
        assert not errors, errors
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        print(f'PASS {country}, {width}px, {theme}: курс и официальный источник {host}', flush=True)
        ctx.close()
    browser.close()
