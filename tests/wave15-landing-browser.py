"""Лендинг без счётчиков: первый HTML, загрузка каталога и переходы."""
from functools import partial
from http.server import SimpleHTTPRequestHandler
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit
import os
import re

from playwright.sync_api import expect, sync_playwright

from local_server import LocalServer


root = Path(__file__).resolve().parents[1]
heading = 'Составь план поступления за границу'
copy = 'Сравни сроки, условия и расходы по официальным источникам. Выбери программы и получи план по неделям: экзамены, документы и эссе.'
count_claim = re.compile(r'(?:[0-9]+|сотни|тысячи)\s+(?:программ|стран)', re.IGNORECASE)


class Site(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def copyfile(self, source, output):
        try:
            super().copyfile(source, output)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == '/api/account':
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(b'{"enabled":false,"user":null}')
        elif path.startswith('/_vercel/'):
            self.send_response(204)
            self.end_headers()
        else:
            super().do_GET()


with LocalServer(('127.0.0.1', 0), partial(Site, directory=root)) as server, sync_playwright() as pw:
    Thread(target=server.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{server.server_port}'
    browser = pw.chromium.launch(executable_path=os.getenv('NERIO_CHROMIUM'), headless=True,
        args=['--no-sandbox', '--disable-dev-shm-usage', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
    for width, theme in ((360, 'light'), (375, 'light'), (375, 'dark'), (1280, 'light'), (1280, 'dark')):
        opts = dict(viewport={'width': width, 'height': 812}, color_scheme=theme, timezone_id='Asia/Dushanbe',
                    service_workers='block')
        with browser.new_context(java_script_enabled=False, **opts) as ctx:
            page = ctx.new_page()
            page.goto(origin)
            land = page.locator('#landing')
            expect(land.locator('.land-pitch h2')).to_have_text(heading)
            expect(land.locator('.land-pitch p').first).to_have_text(copy)
            expect(land.locator('[data-landing-countries] a')).to_have_attribute('href', 'countries/')
            assert not count_claim.search(land.inner_text())
        with browser.new_context(**opts) as ctx:
            ctx.add_init_script(f"localStorage.setItem('theme', '{theme}')")
            page = ctx.new_page()
            page.clock.set_fixed_time('2026-12-19T07:00:00Z')
            errors, external = [], []
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
            page.on('request', lambda req: external.append(req.url) if not req.url.startswith(origin) else None)
            page.goto(origin)
            land = page.locator('#landing')
            countries = land.locator('[data-landing-countries]')
            expect(countries).to_have_attribute('data-ready', '1')
            expect(page.locator('html')).to_have_attribute('data-theme', theme)
            expect(land.locator('.land-pitch p').first).to_have_text(copy)
            expect(land.locator('.land-demo .land-verdict').first).to_be_visible()
            assert not count_claim.search(land.inner_text())
            country_links = countries.locator('a')
            assert country_links.count() > 1
            assert all(not re.search(r'\d', name) for name in country_links.all_inner_texts())
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            country_name = country_links.first.inner_text()
            destination = country_links.first.get_attribute('href')
            assert destination.startswith('#country/')
            country_links.first.click()
            expect(page).to_have_url(origin + '/' + destination)
            region = page.get_by_role('region', name='Страны', exact=True)
            expect(region.get_by_role('heading', name=country_name, exact=True)).to_be_visible()
            expect(region.locator('a[href^="#program/"]').first).to_be_visible()
            page.goto(origin)
            start = land.locator('[data-landing-cta]').first
            expect(start).to_have_attribute('href', '#check')
            start.click()
            expect(page).to_have_url(origin + '/#profile')
            expect(page.locator('#profile-box')).to_be_visible()
            assert not errors and not external, (errors, external)
        print(f'PASS {width} {theme}: статический и загруженный лендинг, страна, анкета, нет счётчиков или ошибок', flush=True)
    browser.close()
