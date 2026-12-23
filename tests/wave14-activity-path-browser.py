"""NERIO_CHROMIUM=/path/to/chromium python tests/wave14-activity-path-browser.py."""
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


expect.set_options(timeout=15000)
with LocalServer(('127.0.0.1', 0), partial(Site, directory=root)) as server, sync_playwright() as p:
    Thread(target=server.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{server.server_address[1]}'
    browser = p.chromium.launch(executable_path=os.getenv('NERIO_CHROMIUM'), headless=True,
        args=['--no-sandbox', '--disable-dev-shm-usage', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
    fixture = """
if (!localStorage.getItem('activity-fixture')) {
  localStorage.setItem('eligibility-route', JSON.stringify({version:2,goals:['gist-korea'],
    hoursPerWeek:3,planBudgetUsd:0,done:{}}));
  localStorage.setItem('eligibility-profile', JSON.stringify({citizenship:'KZ',schoolCountry:'KZ',
    schoolYears:11,graduationYear:2027,birthDate:'2011-02-15'}));
  localStorage.setItem('activity-fixture','1');
}
"""
    for width, theme in ((375,'light'),(375,'dark'),(1280,'light'),(1280,'dark')):
        ctx = browser.new_context(viewport={'width':width,'height':810}, color_scheme=theme, service_workers='block')
        ctx.add_init_script(f"localStorage.setItem('theme','{theme}');\n" + fixture)
        ctx.route('**/*', lambda route:route.continue_() if route.request.url.startswith(origin) else route.abort())
        page = ctx.new_page()
        errors, requests = [], []
        page.on('pageerror', lambda err:errors.append(str(err)))
        page.on('request', lambda r:requests.append((r.url, r.method)))
        page.clock.set_fixed_time('2026-12-19T06:00:00Z')
        page.goto(origin+'/#week')
        expect(page.locator('#today')).to_be_visible()
        expect(page.locator('html')).to_have_attribute('data-theme',theme)
        assert not any('/js/portfolio/activity-path' in url for url,_ in requests), requests
        page.goto(origin+'/#route/work')
        page.get_by_text('Идеи, если опыта мало', exact=True).click()
        box=page.locator('[data-activity-course]')
        box.locator('summary').first.click()
        expect(box.locator('[name=destination]')).to_have_value('KR')
        box.locator('[name=track]').select_option('school')
        box.locator('[name=weeks]').select_option('24')
        box.locator('[name=minutes]').select_option('60')
        box.get_by_role('button',name='Составить план занятий').click()
        plan=box.locator('[data-activity-plan]')
        expect(plan).to_contain_text('Твой план на 24 недели')
        expect(plan).to_contain_text('Бюджет нулевой')
        expect(plan).to_contain_text('Весь курс до ближайшего срока не поместится')
        expect(plan).to_contain_text('работаешь один')
        expect(plan.get_by_role('link', name='Срок подачи: 29 января 2027')).to_have_attribute('href','#program/gist-korea')
        expect(plan.get_by_role('link',name='Study in Korea: руководство GKS-U 2027')).to_have_attribute('rel','noopener noreferrer')
        mark=plan.locator('[data-activity-mark=choose]')
        expect(mark).to_be_disabled()
        plan.get_by_role('button',name='Сохранить план на этом устройстве').click()
        mark.check()
        expect(mark).to_be_checked()
        box.get_by_text('Официальные конкурсы · необязательно',exact=True).click()
        expect(box).to_contain_text('согласие родителя или опекуна')
        expect(box).to_contain_text('Это ссылка для ориентира, не открытый набор')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.reload()
        page.get_by_text('Идеи, если опыта мало', exact=True).click()
        box.locator('summary').first.click()
        expect(mark).to_be_checked()
        box.locator('[name=destination]').select_option('both')
        expect(plan).to_have_count(0)
        box.get_by_role('button',name='Составить план занятий').click()
        expect(plan.get_by_role('link',name='Common App: как описывать занятия')).to_have_count(1)
        expect(mark).to_be_disabled()
        assert page.evaluate("JSON.parse(localStorage.getItem('nerio-activity-path-v1')).done") == ['choose']
        assert page.evaluate("!((JSON.parse(localStorage.getItem('eligibility-route')).portfolio || {}).experiences || []).length")
        assert not errors, errors
        assert not [(url,method) for url,method in requests if not url.startswith(origin) or method!='GET'],requests
        print(f'PASS {width} {theme}: школа/сроки, 24 недели, локальная отметка, официальные конкурсы, без отправок')
        ctx.close()
    browser.close()
