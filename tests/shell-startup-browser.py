"""Проверка первого запуска на настоящих файлах Nerio: HTML пришёл, JS и CSS нет."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit
import os

from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
partial_load = True

class Site(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        path = urlsplit(self.path).path
        if partial_load and path.startswith(('/js/', '/css/')):
            self.close_connection = True
            return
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

# Модулей больше сотни: очередь по умолчанию (5) роняет часть соединений.
ThreadingHTTPServer.request_queue_size = 256
with ThreadingHTTPServer(('127.0.0.1', 0), partial(Site, directory=root)) as server:
    Thread(target=server.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{server.server_address[1]}'
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get('NERIO_CHROMIUM'),
                                    headless=True, args=['--no-sandbox', '--disable-gpu',
                                    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
        ctx = browser.new_context(viewport={'width': 375, 'height': 812})
        ctx.add_init_script("""if (!sessionStorage.getItem('fixture-startup')) {
          localStorage.setItem('eligibility-profile', JSON.stringify({citizenship: 'TJ', schoolCountry: 'TJ', schoolYears: 11, grade: 11, graduationYear: 2027}));
          localStorage.setItem('eligibility-route', JSON.stringify({version: 2, goals: ['auca'], done: {}}));
          sessionStorage.setItem('fixture-startup', '1');
        }""")
        page = ctx.new_page()
        errors, console, requests = [], [], []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('console', lambda msg: console.append(msg.text) if msg.type == 'error' else None)
        page.on('request', lambda req: requests.append(req.url) if not req.url.startswith(base) else None)
        for path in ('/', '/?login=ok#today'):
            response = page.goto(base + path)
            assert response.status == 200
            expect(page.locator('#app-boot')).to_be_visible()
            assert page.locator('#main').evaluate('el=>el.inert')
            assert page.locator('.data-cleanup').evaluate('el=>el.inert')
            assert page.locator('#tabbar').is_hidden()
            assert not page.locator('body').get_attribute('data-screen')
            retry = page.get_by_role('link', name='Попробовать снова')
            expect(retry).to_be_visible()
            retry.focus()
            expect(retry).to_be_focused()
            assert retry.evaluate("el=>el.href") == base + '/'
        assert not errors and not requests, (errors, requests)
        # Failed resource errors above are deliberate, not application exceptions.
        assert console and all('Failed to load resource' in text for text in console), console
        page.wait_for_load_state('networkidle')
        console.clear()
        partial_load = False
        retry.press('Enter')
        page.wait_for_url(base + '/')
        expect(page.locator('#app-boot')).to_be_hidden()
        expect(page.locator('#today-body')).to_have_attribute('data-stage', 'plan')
        assert not page.locator('#main').evaluate('el=>el.inert')
        # Неделя рисуется раньше полного кода: дождёмся и его.
        page.wait_for_function("() => !document.querySelector('.data-cleanup').inert")
        assert page.evaluate("JSON.parse(localStorage.getItem('eligibility-route')).goals[0]") == 'auca'
        # И старый URL возврата входит через ту же успешную отрисовку; логина в тесте нет.
        page.goto(base + '/?login=ok#today')
        expect(page.locator('#app-boot')).to_be_hidden()
        expect(page.locator('#today-body')).to_have_attribute('data-stage', 'plan')
        assert not page.locator('#main').evaluate('el=>el.inert')
        assert not errors and not console and not requests, (errors, console, requests)
        print('HTML 200, JS/CSS прерваны: независимая подсказка и клавиатурный retry на обоих адресах. '
              'Онлайн после retry и на прежнем адресе: приложение работает, профиль сохранён, ошибок нет.')
        ctx.close()
        browser.close()
