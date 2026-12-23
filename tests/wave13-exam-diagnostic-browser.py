"""NERIO_CHROMIUM=/path/to/chromium python tests/wave13-exam-diagnostic-browser.py."""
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
        ctx.add_init_script(f"localStorage.setItem('theme','{theme}');")
        ctx.route('**/*', lambda route: route.continue_() if route.request.url.startswith(origin) else route.abort())
        page = ctx.new_page()
        errors, requests = [], []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('request', lambda request: requests.append((request.url, request.method, request.post_data)))
        page.clock.set_fixed_time('2026-12-19T06:00:00Z')

        page.goto(origin + '/#route/preparation')
        page.get_by_role('link', name='Пройти самопроверку к экзамену').click()
        panel = page.locator('[data-exam-diagnostic]')
        expect(panel).to_contain_text('10–15 минут')
        expect(page.locator('html')).to_have_attribute('data-theme', theme)
        panel.locator('[name="target"]').fill('6.5')
        panel.locator('[name="confidence"]').select_option('hard')
        panel.locator('[name="focus"]').select_option('W')
        panel.locator('[name="hours"]').fill('2')
        panel.get_by_role('button', name='Подобрать курс').click()
        result = panel.locator('[data-exam-course-plan="IELTS"]')
        expect(result).to_contain_text('Твоя цель: 6,5')
        expect(result).to_contain_text('Стартовый балл не измерен')
        expect(result).to_contain_text('Напиши ответ')
        expect(result).to_contain_text('не обещание результата')
        expect(result).to_have_attribute('data-hours', '2')
        slow = int(result.get_attribute('data-weeks'))
        panel.locator('[name="hours"]').fill('6')
        panel.get_by_role('button', name='Подобрать курс').click()
        expect(result).to_have_attribute('data-hours', '6')
        assert int(result.get_attribute('data-weeks')) < slow
        assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
        page.reload()
        expect(panel.locator('[name="hours"]')).to_have_value('6')

        panel.locator('[name="exam"]').select_option('SAT')
        expect(panel.get_by_role('link', name='College Board: бесплатная проба SAT в Bluebook')).to_have_attribute('rel', 'noopener noreferrer')
        expect(panel).to_contain_text('нужны Bluebook и аккаунт College Board')
        panel.locator('[name="exam"]').select_option('TOPIK')
        panel.locator('[name="target"]').select_option('4')
        panel.locator('[name="format"]').select_option('ibt')
        expect(panel.locator('[data-exam-practice-source="preview"]')).to_have_text('NIIED: демо TOPIK II IBT')
        expect(panel).to_contain_text('не полный пробник IBT')
        panel.locator('[name="exam"]').select_option('JLPT')
        expect(panel).to_contain_text('официальные бесплатные задания JLPT пока недоступны', ignore_case=True)
        expect(panel).to_contain_text('это не пробник JLPT', ignore_case=True)
        panel.locator('[name="target"]').select_option('4')
        panel.get_by_role('button', name='Подобрать курс').click()
        expect(panel.locator('[data-exam-course-plan="JLPT"]')).to_contain_text('Твоя цель: N2')
        assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
        assert not errors, errors
        assert not [(url, body) for url, method, body in requests if not url.startswith(origin) or method != 'GET'], requests
        print(f'PASS {width} {theme}: вход, изменение курса, локальное сохранение, источники; внешних запросов и POST нет')
        ctx.close()
    browser.close()
