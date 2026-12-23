"""Chromium: NERIO_CHROMIUM=/path/to/chromium python tests/perf-routes-browser.py."""
from functools import partial
from http.server import SimpleHTTPRequestHandler
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit
import os

from playwright.sync_api import expect, sync_playwright

from local_server import LocalServer

root = Path(__file__).resolve().parents[1]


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


fixture = """const RealDate = Date, fixed = Date.parse('2026-12-18T06:00:00Z');
globalThis.Date = class extends RealDate {
  constructor(...args) { super(...(args.length ? args : [fixed])); }
  static now() { return fixed; }
};
if (!localStorage.getItem('perf-fixture')) {
  localStorage.setItem('eligibility-route', JSON.stringify({version:2,
    goals:['tohoku-gateway-college','auca'], done:{}, hoursPerWeek:4}));
  localStorage.setItem('eligibility-profile', JSON.stringify({citizenship:'TJ',
    schoolCountry:'TJ', schoolYears:11, grade:11, graduationYear:2027}));
  localStorage.setItem('perf-fixture','1');
}
const ready = new MutationObserver(() => {
  if (!document.querySelector('#today [data-current-week]')) return;
  performance.mark('nerio-browser-test-week');
  ready.disconnect();
});
ready.observe(document, {childList: true, subtree: true});"""


def has_program(page):
    expect(page.locator('#program-body h2')).to_contain_text('Tohoku')


def has_plan(page):
    expect(page.locator('#route-body[data-layer=preparation] .route-goal-meta').first).to_be_attached()


with LocalServer(('127.0.0.1', 0), partial(Site, directory=root)) as server, sync_playwright() as p:
    Thread(target=server.serve_forever, daemon=True).start()
    site = f'http://127.0.0.1:{server.server_address[1]}'
    browser = p.chromium.launch(executable_path=os.environ.get('NERIO_CHROMIUM'), headless=True,
        args=['--no-sandbox', '--disable-dev-shm-usage', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
    for width, theme in [(375, 'light'), (375, 'dark'), (1280, 'light'), (1280, 'dark')]:
        ctx = browser.new_context(viewport={'width': width, 'height': 812}, color_scheme=theme, timezone_id='Asia/Dushanbe')
        ctx.add_init_script(fixture)
        page = ctx.new_page()
        errors, requests = [], []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('request', lambda req: requests.append(urlsplit(req.url).path))
        page.goto(site + '/#week')
        expect(page.locator('#today [data-current-week]')).to_be_visible()
        # Индекс из preload переиспользован fetch, а большой файл не забирает
        # сеть у первого вычисления недели.
        page.wait_for_function("() => performance.getEntriesByName(new URL('/data/details.json', location.href).href).length > 0")
        assert requests.count('/data/index.json') == 1, requests
        assert page.evaluate("() => performance.getEntriesByName(new URL('/data/details.json', location.href).href)[0].startTime >= performance.getEntriesByName('nerio-browser-test-week')[0].startTime")
        # Без визита в карточку или План их модули не нужны на Неделе.
        deferred = ('/js/route/route-view.js', '/js/catalog/program-view.js', '/js/guide/glossary-view.js')
        catalog_ui = ('/js/catalog/render.js', '/js/catalog/filter-view.js', '/js/catalog/country-view.js')
        assert not set(deferred + catalog_ui).intersection(requests), requests
        expect(page.locator('#app-boot')).to_be_hidden()
        expect(page.locator('footer')).to_be_attached()

        page.locator('#tabbar [data-tab=programs]').click()
        expect(page.locator('#answer .card').first).to_be_visible()
        assert all(path in requests for path in catalog_ui[:2]), requests
        assert catalog_ui[2] not in requests, requests
        assert not set(deferred).intersection(requests), requests
        # Страна берёт общий каталог, без содержимого отдельной карточки.
        page.evaluate("location.hash='#country/JP'")
        expect(page.locator('#program-body a[href="#program/tohoku-gateway-college"]')).to_be_visible()
        assert not set(deferred).intersection(requests), requests

        page.locator('#program-body a[href="#program/tohoku-gateway-college"]').click()
        has_program(page)
        page.reload()
        has_program(page)
        # Обычная навигация «Назад» с загруженной карточки возвращает страну.
        page.go_back()
        expect(page.locator('#program-body a[href="#program/tohoku-gateway-college"]')).to_be_visible()

        page.locator('#tabbar [data-tab=plan]').click()
        has_plan(page)
        page.goto(site + '/#route/preparation')
        has_plan(page)
        page.reload()
        has_plan(page)
        for path in deferred:
            assert path in requests, (path, requests)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert not errors, errors
        print(width, theme, 'PASS: неделя, каталог, страна, карточка, план, reload, назад', flush=True)
        ctx.close()
    browser.close()
