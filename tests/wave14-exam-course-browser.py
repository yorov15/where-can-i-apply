"""NERIO_CHROMIUM=/path/to/chromium python tests/wave14-exam-course-browser.py."""
from functools import partial
from http.server import SimpleHTTPRequestHandler
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit
import os

from playwright.sync_api import expect, sync_playwright

from local_server import LocalServer

root = Path(os.environ.get('NERIO_SITE', Path(__file__).resolve().parents[1]))


class Site(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        path = urlsplit(self.path).path
        if path in ('/api/account', '/_vercel/insights/script.js'):
            body = b'{"enabled":false,"user":null}' if path == '/api/account' else b''
            self.send_response(200 if body else 204)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(body)
        else:
            super().do_GET()


expect.set_options(timeout=12000)
with LocalServer(('127.0.0.1', 0), partial(Site, directory=root)) as server, sync_playwright() as p:
    Thread(target=server.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{server.server_address[1]}'
    browser = p.chromium.launch(executable_path=os.getenv('NERIO_CHROMIUM'), headless=True,
        args=['--no-sandbox', '--disable-dev-shm-usage', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
    for width, theme in ((375, 'light'), (375, 'dark'), (1280, 'light'), (1280, 'dark')):
        ctx = browser.new_context(viewport={'width': width, 'height': 810}, color_scheme=theme, service_workers='block')
        ctx.add_init_script(f"""
          localStorage.setItem('theme','{theme}');
          if (!sessionStorage.getItem('course-seeded')) {{
            sessionStorage.setItem('course-seeded', '1');
            localStorage.setItem('eligibility-route', JSON.stringify({{
              version: 2, goals: ['itu'], done: {{}}, hoursPerWeek: 4
            }}));
            localStorage.setItem('eligibility-profile', JSON.stringify({{
              citizenship: 'TJ', schoolCountry: 'TJ', schoolYears: 11, grade: 11, graduationYear: 2027
            }}));
            localStorage.setItem('nerio:exam-diagnostic:v1', JSON.stringify({{
              IELTS: {{target: 6.5, current: null, upper: null, confidence: 'hard', hours: 1.5, focus: 'W', format: ''}}
            }}));
          }}
        """)
        ctx.route('**/*', lambda route: route.continue_() if route.request.url.startswith(origin) else route.abort())
        page = ctx.new_page()
        errors, requests = [], []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('request', lambda request: requests.append((request.url, request.method, request.post_data)))
        page.clock.set_fixed_time('2026-12-19T06:00:00Z')

        page.goto(origin + '/#route/exam-course/TRYOS')
        panel = page.locator('[data-exam-diagnostic="TRYOS"]')
        expect(panel.locator('[name="courseGoal"]')).to_have_value('itu')
        expect(panel.locator('[name="target"]')).to_have_value('400')
        expect(panel.locator('[name="hours"]')).to_have_attribute('max', '4')
        expect(page.locator('html')).to_have_attribute('data-theme', theme)
        expect(panel).to_contain_text('Это не полный пробник')
        expect(panel.get_by_role('link', name='Правила программы')).to_have_attribute('href', 'https://www.sis.itu.edu.tr/EN/regulations/valid-exam-results.php')
        panel.locator('[name="focus"]').select_option('Q')
        panel.locator('[name="confidence"]').select_option('hard')
        panel.locator('[name="hours"]').fill('1.5')
        panel.get_by_role('button', name='Подобрать курс').click()
        plan = panel.locator('[data-exam-course-plan="TRYOS"]')
        expect(plan).to_contain_text('Твоя цель: 400')
        expect(plan.locator('[data-exam-course-week="1"]')).to_contain_text('Реши задания на логику')
        expect(plan.locator('[data-exam-course-week="1"]')).to_have_attribute('open', '')
        assert plan.locator('[data-exam-course-week]').count() == int(plan.get_attribute('data-weeks'))
        expect(plan.locator('[data-exam-course-checkpoint]')).to_have_count(1)
        plan.locator('[name="checkpointState"]').select_option('needs-work')
        plan.get_by_role('button', name='Сохранить контрольную').click()
        followup = plan.locator('[data-exam-course-next]')
        expect(followup).to_contain_text('Балл не измерен')
        expect(followup.get_by_role('link', name='SAT')).to_have_count(1)
        expect(followup.get_by_role('link', name='IELTS')).to_have_count(0)
        expect(followup).to_contain_text('Сначала сверь дату экзамена')
        page.reload()
        expect(followup).to_contain_text('Балл не измерен')
        expect(panel.locator('[name="hours"]')).to_have_value('1.5')

        panel.locator('[name="exam"]').select_option('IELTS')
        legacy = panel.locator('[data-exam-course-plan="IELTS"]')
        expect(legacy).to_contain_text('Твоя цель: 6,5')
        expect(legacy.locator('[data-exam-course-week="1"]')).to_contain_text('Напиши ответ')
        panel.locator('[name="exam"]').select_option('DUOLINGO')
        panel.locator('[name="target"]').fill('120')
        panel.get_by_role('button', name='Подобрать курс').click()
        det = panel.locator('[data-exam-course-plan="DUOLINGO"]')
        det.locator('[name="checkpointState"]').select_option('scored')
        det.locator('[name="checkpointScore"]').fill('115')
        det.locator('[name="checkpointUpper"]').fill('125')
        det.get_by_role('button', name='Сохранить контрольную').click()
        expect(det.locator('[data-exam-course-next]')).to_contain_text('Цель внутри диапазона')
        expect(det.locator('[data-exam-course-next]')).to_contain_text('Пока нет подтверждённой замены')
        panel.locator('[name="exam"]').select_option('TESTDAF')
        panel.locator('[name="format"]').select_option('paper')
        expect(panel.locator('[data-exam-practice-source="sample"]')).to_contain_text('бумажные Modelltests')
        panel.locator('[name="exam"]').select_option('GOETHE')
        expect(panel.locator('[data-exam-practice-source="practice"]')).to_contain_text('Goethe-Institut')
        assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
        assert not errors, errors
        assert not [(url, body) for url, method, body in requests if not url.startswith(origin) or method != 'GET'], requests
        print(f'PASS {width} {theme}: ITU/TR-YÖS/SAT, week schedule, local storage v1/checkpoint, DET bounds, TestDaF/Goethe; no POST or third-party requests')
        ctx.close()
    browser.close()
