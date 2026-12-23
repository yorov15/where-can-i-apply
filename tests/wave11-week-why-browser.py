"""NERIO_CHROMIUM=/path/to/chromium python tests/wave11-week-why-browser.py."""
from functools import partial
from http.server import SimpleHTTPRequestHandler
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit
import os
import re

from playwright.sync_api import expect, sync_playwright

from local_server import LocalServer

root = Path(os.environ.get('NERIO_SITE', Path(__file__).resolve().parents[1]))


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


fixture = """if (!localStorage.getItem('why-fixture')) {
  localStorage.setItem('eligibility-route', JSON.stringify({version:2,
    goals:['tohoku-gateway-college','auca'], done:{}, hoursPerWeek:6}));
  localStorage.setItem('eligibility-profile', JSON.stringify({citizenship:'TJ',
    schoolCountry:'TJ', schoolYears:11, grade:11, graduationYear:2027,
    languageTests:[{test:'IELTS',score:5.5}]}));
  localStorage.setItem('why-fixture','1');
}"""

expect.set_options(timeout=20000)
with LocalServer(('127.0.0.1', 0), partial(Site, directory=root)) as server, sync_playwright() as p:
    Thread(target=server.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{server.server_address[1]}'
    browser = p.chromium.launch(executable_path=os.getenv('NERIO_CHROMIUM'), headless=True,
        args=['--no-sandbox', '--disable-dev-shm-usage', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
    for width, theme in [(375, 'light'), (375, 'dark'), (1280, 'light'), (1280, 'dark')]:
        ctx = browser.new_context(viewport={'width': width, 'height': 812}, color_scheme=theme,
                                  timezone_id='Asia/Dushanbe', service_workers='block')
        ctx.add_init_script(f"localStorage.setItem('theme', '{theme}');\n" + fixture)
        ctx.route('**/*', lambda route: route.continue_() if route.request.url.startswith(origin) else route.abort())
        page = ctx.new_page()
        page.on('request', lambda request: seen.append(urlsplit(request.url).path))
        page.on('pageerror', lambda error: errors.append(str(error)))
        seen, errors = [], []
        page.clock.set_fixed_time('2026-12-18T06:00:00Z')
        page.goto(origin + '/#week')
        expect(page.locator('html')).to_have_attribute('data-theme', theme)
        now = page.locator('#today .today-now [data-week-why]')
        # Причина очереди лежит под «Подробнее» карточки.
        page.locator('#today .today-now details > summary').filter(has_text='Подробнее').click()
        expect(now).to_be_visible()
        current = page.locator('#today [data-current-week]')
        if page.locator('[data-week-more]').count():
            page.locator('[data-week-more]').click()
        # Подробности строки строятся при первом раскрытии. Данные уже доехали:
        # иначе перерисовка опередит событие toggle и строки снова закроются.
        page.wait_for_load_state('networkidle')
        current.evaluate("node => node.querySelectorAll('details').forEach(box => { box.open = true; })")
        pending = current.locator('[data-week-task]').filter(has=page.locator('input.route-check:not(:checked):not(:disabled)'))
        expect(pending.first.locator('[data-week-why]')).to_be_attached()
        assert pending.count() >= 1
        for item in pending.all():
            line = item.locator('[data-week-why]')
            expect(line).to_have_count(1)
            expect(line).to_have_attribute('data-queue-rule', re.compile(r'.+'))
            expect(line.get_by_role('link', name='Почему такой порядок')).to_have_attribute('href', 'faq.html#plan-order')
            assert line.inner_text().strip() and not any(bad in line.inner_text() for bad in ('undefined', 'NaN', '\n'))
        # Первое дело стоит карточкой и в списке не повторяется.
        assert page.locator('.today-now').get_attribute('data-week-now') not in pending.evaluate_all('rows => rows.map(row => row.dataset.weekTask)')
        page.locator('[data-fold=checks] > summary').click()
        expect(page.locator('[data-plan-checkpoints]')).to_be_visible()
        expect(page.locator('[data-plan-checkpoints]')).to_contain_text('Следующий шаг:')
        expect(page.locator('#today')).not_to_contain_text('Это ещё не отмеченный шаг подготовки')
        decisions = page.locator('[data-plan-checkpoints] [data-plan-decision]')
        assert decisions.count() >= 2
        for item in decisions.all():
            assert item.inner_text().startswith('Почему: ')
            assert item.locator('a').get_attribute('href')
        future = page.locator('#upcoming-weeks details').first
        expect(future.locator('[data-week-why]')).to_have_count(0)
        page.locator('#upcoming-weeks > summary').click()
        future.locator('summary').first.click()
        future_rows = future.locator('li')
        assert future_rows.count() >= 1
        for row in future_rows.all():
            expect(row.locator('[data-week-why]')).to_have_count(1)
        assert not [p for p in seen if p.startswith('/api/') and p != '/api/account'], seen
        assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
        assert not errors, errors
        print(f'PASS {width} {theme}: следующее дело + {pending.count()} строк недели + {future_rows.count()} строк будущей недели; ноль запросов Nero')
        ctx.close()
    browser.close()
