"""Локально: NERIO_CHROMIUM=/path/to/chromium python tests/week-offline-browser.py."""
from functools import partial
from http.client import HTTPConnection, RemoteDisconnected
from http.server import SimpleHTTPRequestHandler
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from urllib.parse import urlsplit
import json
import os

from playwright.sync_api import expect, sync_playwright

from local_server import LocalServer

root = Path(__file__).resolve().parents[1]
offline = False

class Site(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        if offline:
            self.close_connection = True
            return
        path = urlsplit(self.path).path
        if path == '/api/account':
            payload = b'{"enabled":false,"user":null}'
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(payload)
        elif path == '/_vercel/insights/script.js':
            self.send_response(204)
            self.end_headers()
        else:
            super().do_GET()


def launch(p, directory, width, theme, zone):
    return p.chromium.launch_persistent_context(
        directory, executable_path=os.environ.get('NERIO_CHROMIUM'), headless=True,
        viewport={'width': width, 'height': 812}, color_scheme=theme, timezone_id=zone,
        args=['--no-sandbox', '--disable-gpu', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
    )


def assert_fits(page):
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')


with TemporaryDirectory(prefix='nerio-week-') as data, \
        LocalServer(('127.0.0.1', 0), partial(Site, directory=root)) as server, \
        sync_playwright() as p:
    Thread(target=server.serve_forever, daemon=True).start()
    site = f'http://127.0.0.1:{server.server_address[1]}'
    for i, (width, theme) in enumerate([(375, 'light'), (375, 'dark'), (1280, 'light'), (1280, 'dark')]):
        zone = 'Asia/Bishkek' if i % 2 else 'Asia/Dushanbe'
        directory = str(Path(data) / f'guest-{i}')
        ctx = launch(p, directory, width, theme, zone)
        ctx.add_init_script("""if (!localStorage.getItem('fixture')) {
          localStorage.setItem('eligibility-route', JSON.stringify({version:2, goals:['brunei-bdgs'], done:{}, hoursPerWeek:4}));
          localStorage.setItem('eligibility-profile', JSON.stringify({citizenship:'TJ', schoolCountry:'TJ', grade:11, schoolYears:11, graduationYear:2027}));
          localStorage.setItem('fixture','1');
        }""")
        page = ctx.pages[0]
        errors = []
        page.on('pageerror', lambda problem: errors.append(str(problem)))
        before = '2027-01-03T17:59:00Z' if i % 2 else '2027-01-03T18:59:00Z'
        after = '2027-01-03T18:00:00Z' if i % 2 else '2027-01-03T19:00:00Z'
        page.clock.set_fixed_time(before)
        page.goto(site + '/#week')
        expect(page.locator('[data-current-week]')).to_have_attribute('data-current-week', '2026-W53')
        page.clock.set_fixed_time(after)
        page.evaluate("dispatchEvent(new Event('focus'))")
        expect(page.locator('[data-current-week]')).to_have_attribute('data-current-week', '2027-W01')
        # Каталог догружается после первого показа и уточняет состав недели.
        page.wait_for_load_state('networkidle')
        # Сделанное дело уходит под «Сделано», поэтому ищем его по номеру, а не по месту.
        task_id = page.locator('[data-week-task]').first.get_attribute('data-week-task')
        check = page.locator(f'[data-week-task="{task_id}"] input[type=checkbox]')
        check.evaluate("(el) => { for (let p=el.parentElement; p; p=p.parentElement) if (p.tagName === 'DETAILS') p.open=true; }")
        check.click()
        expect(check).to_be_checked()
        saved = page.evaluate("JSON.parse(localStorage.getItem('nerio-offline-week'))")
        live = [f"{row['title']} · {row['minutes']} мин" for row in saved['tasks']]
        shown = page.locator('[data-week-task] > details > summary').evaluate_all('(rows) => rows.map(row => row.firstChild.textContent)')
        assert shown and set(shown) <= {row['title'] for row in saved['tasks']}
        assert saved['start'] == '2027-01-04' and [row['done'] for row in saved['tasks']].count(True) == 1
        assert page.evaluate("""Object.values(JSON.parse(localStorage.getItem('eligibility-route')).weekPlan)
           .flat().some(task => task.done && task.completedAt === '2027-01-04')""")
        page.evaluate('navigator.serviceWorker.ready')
        page.wait_for_function('navigator.serviceWorker.controller !== null')
        assert_fits(page)
        assert not errors, errors
        ctx.close()

        offline = True
        # Chromium может сообщать onLine=true при холодном открытии через
        # Service Worker. Проверяем, что реальный origin не отдаёт страницу.
        direct = HTTPConnection('127.0.0.1', server.server_address[1], timeout=3)
        direct.request('GET', '/')
        try:
            direct.getresponse()
        except RemoteDisconnected:
            pass
        else:
            raise AssertionError('Тестовый origin не отключён')
        finally:
            direct.close()
        ctx = launch(p, directory, width, theme, zone)
        ctx.set_offline(True)
        page = ctx.pages[0]
        requests = []
        page.on('request', lambda req: requests.append(req.url))
        page.on('pageerror', lambda problem: errors.append(str(problem)))
        response = page.goto(site + '/#week')
        assert response.from_service_worker
        expect(page.get_by_role('heading', name='Неделя без сети')).to_be_visible()
        expect(page.locator('#saved-week h2')).to_have_text('Неделя 04.01.2027 – 10.01.2027')
        assert [text.strip() for text in page.locator('#saved-week label').all_text_contents()] == live
        expect(page.locator('#saved-week input').first).to_be_checked()
        assert not errors, errors
        assert all(url.startswith(site) and '/api/' not in url and 'analytics' not in url and 'insights' not in url for url in requests), requests
        assert_fits(page)

        if i == 0:
            # Имитация метки аккаунта/выхода из другой вкладки и оставшейся старой копии.
            page.evaluate("localStorage.setItem('nerio-sync', JSON.stringify({owner:'fixture-logged-out'}))")
            page.reload()
            expect(page.locator('#copy-status')).to_contain_text('из аккаунта недоступна')
            expect(page.locator('#saved-week input')).to_have_count(0)
            assert page.evaluate("localStorage.getItem('nerio-offline-week') === null")
        if i == 1:
            page.evaluate("localStorage.removeItem('nerio-offline-week')")
            page.reload()
            expect(page.locator('#copy-status')).to_contain_text('Нет сохранённой копии недели')
            expect(page.locator('#saved-week input')).to_have_count(0)

        ctx.close()
        offline = False
        print(f'PASS: {width}px, {theme}, {zone}: смена недели, отметка и холодный запуск без сети', flush=True)

    ctx = launch(p, str(Path(data) / 'deadlines'), 375, 'light', 'Asia/Dushanbe')
    page = ctx.pages[0]
    page.clock.set_fixed_time('2027-01-10T23:59:59Z')
    page.goto(site + '/opportunities.html')
    ted = page.locator('article').filter(has_text='Learning to Be Heard')
    expect(ted).to_contain_text('Подача по твоему времени: до 11.01.2027 в 04:59')
    expect(ted).to_contain_text('Набор идёт')
    page.clock.set_fixed_time('2027-01-11T00:00:00Z')
    page.locator('[name=openOnly]').uncheck()
    expect(ted).to_contain_text('Набор завершён')
    assert_fits(page)
    ctx.close()
    print('PASS: настоящий подписанный конкурс с UK-временем, граница до/после в Asia/Dushanbe')
