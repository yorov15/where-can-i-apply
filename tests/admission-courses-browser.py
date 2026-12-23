"""NERIO_CHROMIUM=/path/to/chromium python tests/admission-courses-browser.py.

NERIO_P83_FRESH=1 serves the two changed derived files from canonical data
without writing them to the checkout. Normal runs use the integrated build.
"""
from functools import partial
from http.server import SimpleHTTPRequestHandler
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit
import json
import os
import re
import sys

from playwright.sync_api import expect, sync_playwright

from local_server import LocalServer

root = Path(__file__).resolve().parents[1]
overlay = {}
if os.environ.get('NERIO_P83_FRESH') == '1':
    sys.path.insert(0, str(root))
    from tools.build import conditions_entry, conditions_text
    from tools.interview import build_interview, interview_text

    programs = [json.loads((root / 'data/programs' / f'{id}.json').read_text(encoding='utf-8'))
                for id in ('kaist', 'mext-japan', 'postech', 'icu-japan')]
    overlay.update({f'/data/conditions/{p["id"]}.json': conditions_text(conditions_entry(p)).encode()
                    for p in programs})
    overlay['/data/interview.json'] = interview_text(build_interview(programs)).encode()


class Site(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == '/_vercel/insights/script.js':
            self.send_response(204)
            self.end_headers()
            return
        body = b'{"enabled":false,"user":null}' if path == '/api/account' else overlay.get(path)
        if body is None:
            return super().do_GET()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            pass


fixture = """if (!localStorage.getItem('p83-fixture')) {
  localStorage.setItem('eligibility-route', JSON.stringify({version:2,
    goals:['kaist','mext-japan','postech','icu-japan'], done:{}, hoursPerWeek:8}));
  localStorage.setItem('eligibility-profile', JSON.stringify({citizenship:'KZ',
    schoolCountry:'KZ', schoolYears:11, grade:11, graduationYear:2027}));
  localStorage.setItem('p83-fixture','1');
}"""

with LocalServer(('127.0.0.1', 0), partial(Site, directory=root)) as server, sync_playwright() as p:
    Thread(target=server.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{server.server_address[1]}'
    browser = p.chromium.launch(executable_path=os.environ.get('NERIO_CHROMIUM'), headless=True,
        args=['--no-sandbox', '--disable-dev-shm-usage', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
    for width, theme in [(375, 'light'), (375, 'dark'), (1280, 'light'), (1280, 'dark')]:
        context = browser.new_context(viewport={'width': width, 'height': 812}, color_scheme=theme, timezone_id='Asia/Dushanbe')
        context.add_init_script(fixture)
        context.add_init_script(f"localStorage.setItem('theme', {json.dumps(theme)})")
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.clock.set_fixed_time('2026-12-18T06:00:00Z')
        page.goto(origin + '/#week')
        courses = page.locator('#today [data-plan-courses]')
        expect(courses).to_be_visible()
        courses.locator(':scope > summary').click()
        recommendation = courses.get_by_text(re.compile(r'^Рекомендации: KAIST'), exact=False)
        expect(recommendation).to_be_visible()
        recommendation.click()
        expect(courses.get_by_text(re.compile('21 января 2027 года'))).to_be_visible()
        expect(recommendation.locator('..').get_by_text(re.compile('Передай автору письма памятку')).first).to_be_visible()
        expect(courses.get_by_text(re.compile('^Репетиция собеседования: POSTECH', re.I))).to_have_count(0)
        expect(courses.get_by_text(re.compile('^Репетиция собеседования: .*MEXT'))).to_be_visible()
        # Переходим именно из курса, а не напрямую в DOM репетиции.
        interview = courses.get_by_text(re.compile(r'^Репетиция собеседования: KAIST'))
        interview.click()
        rehearsal = courses.get_by_role('link', name='Открыть репетицию').first
        rehearsal.click()
        expect(page).to_have_url(re.compile(r'#route/interview/kaist$'))
        expect(page.locator('#route-body')).to_contain_text('KAIST')
        page.goto(origin + '/#route/interview/icu-japan')
        choose_b = page.get_by_role('button', name='Мой тип подачи: Type B')
        choose_a = page.get_by_role('button', name='Мой тип подачи: Type A')
        practice = page.get_by_role('heading', name='Общие вопросы для тренировки, не от программы')
        expect(choose_b).to_be_visible()
        expect(practice).to_have_count(0)
        choose_b.click()
        expect(practice).to_be_visible()
        page.reload()
        expect(practice).to_be_visible()
        choose_a.click()
        expect(practice).to_have_count(0)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert not errors, errors
        print(f'{width} {theme}: PASS курсы KAIST/MEXT, POSTECH исключён, ссылка на репетицию; ICU требует явного выбора B')
        context.close()
    browser.close()
