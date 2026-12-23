"""Open v2 from the actual Preparation screen; no remote submission or accounts."""
from functools import partial
from http.server import SimpleHTTPRequestHandler
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit
import json
import os

from playwright.sync_api import expect, sync_playwright

from local_server import LocalServer

ROOT = Path(__file__).resolve().parents[1]
FIXTURE = """if (!localStorage.getItem('w14-essay-fixture')) {
  localStorage.setItem('eligibility-route', JSON.stringify({version:2, done:{}, hoursPerWeek:8,
    goals:['columbia-university','warwick','duke-kunshan','gks-korea','mext-japan','csc-china','caltech']}));
  localStorage.setItem('eligibility-profile', JSON.stringify({citizenship:'TJ', schoolCountry:'TJ', schoolYears:11, grade:11, graduationYear:2027}));
  localStorage.setItem('w14-essay-fixture', '1');
}"""
TYPES = {
    'personal':'Личное эссе Common App', 'why-us':'Почему этот вуз', 'csc':'План учёбы для CSC',
    'gks':'План учёбы для GKS', 'mext':'План учёбы для MEXT', 'europe':'Мотивационное письмо для Европы'
}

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
            return
        if path == '/_vercel/insights/script.js':
            self.send_response(204)
            self.end_headers()
            return
        try:
            super().do_GET()
        except (BrokenPipeError, ConnectionResetError):
            pass

def open_guide(panel):
    panel.locator(':scope > summary').click()
    expect(panel.get_by_role('heading', name='Вопросы к себе')).to_be_visible()
    return panel

def goal(page, id):
    box = page.locator(f'[data-essay-program="{id}"]')
    box.locator(':scope > summary').click()
    return box

with LocalServer(('127.0.0.1', 0), partial(Site, directory=ROOT)) as server, sync_playwright() as p:
    Thread(target=server.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{server.server_address[1]}'
    browser = p.chromium.launch(executable_path=os.environ.get('NERIO_CHROMIUM'), headless=True,
        args=['--no-sandbox', '--disable-dev-shm-usage','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
    for width, theme in [(375,'light'),(375,'dark'),(1280,'light'),(1280,'dark')]:
        context = browser.new_context(viewport={'width':width,'height':812}, color_scheme=theme,
                                      timezone_id='Asia/Dushanbe', service_workers='block')
        context.add_init_script(FIXTURE)
        context.add_init_script(f"localStorage.setItem('theme', {json.dumps(theme)})")
        page = context.new_page()
        page.clock.set_fixed_time('2026-12-19T12:00:00Z')
        errors, requests = [], []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('request', lambda request: requests.append((request.method, request.url)))
        page.goto(origin + '/#week')
        expect(page.locator('#today [data-current-week]')).to_be_visible()
        assert not any('essay-course-v2' in url for _,url in requests)
        page.goto(origin + '/#route')
        page.locator('[data-materials]').get_by_role('link', name='Эссе').click()
        expect(page.locator('[data-essay-courses]')).to_be_visible()
        gallery = open_guide(page.locator('[data-essay-course="all"]'))
        for value, title in TYPES.items():
            gallery.get_by_label('Тип текста').select_option(value)
            expect(gallery.get_by_role('heading', name=title)).to_be_visible()
            expect(gallery.get_by_role('heading', name='Собери свой план текста')).to_be_visible()
            expect(gallery.get_by_role('heading', name='Проверь перед отправкой')).to_be_visible()
            expect(gallery.get_by_role('checkbox')).to_have_count(6)
            expect(gallery.locator('textarea')).to_have_count(0)
            expect(gallery.get_by_text('Лимит слов',exact=False)).to_be_visible()

        gallery.get_by_role('checkbox').first.check()
        expect(gallery.get_by_role('status')).to_contain_text('1 из 6')
        gallery.get_by_label('Тип текста').select_option('csc')
        expect(gallery.get_by_role('status')).to_contain_text('0 из 6')
        gallery.get_by_label('Тип текста').select_option('europe')
        expect(gallery.get_by_role('status')).to_contain_text('1 из 6')

        field = goal(page,'columbia-university').locator('[data-essay-field="why-columbia"]')
        field.locator(':scope > summary').click()
        bound = open_guide(field.locator('[data-essay-course]'))
        expect(bound.get_by_text('Объём по источнику: до 150 слов.')).to_be_visible()
        expect(bound.get_by_role('link', name='Открыть проверенный источник программы')).to_have_attribute(
            'href','https://undergrad.admissions.columbia.edu/apply/process/columbia-questions')

        field = goal(page,'warwick').locator('[data-essay-field="ucas-personal-statement"]')
        field.locator(':scope > summary').click()
        bound = open_guide(field.locator('[data-essay-course]'))
        expect(bound).to_contain_text('до 4 000 знаков на все три вместе')

        field = goal(page,'duke-kunshan').locator('[data-essay-field="common-app"]')
        field.locator(':scope > summary').click()
        bound = open_guide(field.locator('[data-essay-course]'))
        expect(bound.get_by_text('Объём не подтверждён. Сверь своё поле в форме.')).to_be_visible()

        for id, title in [('mext-japan','План учёбы для MEXT'),('gks-korea','План учёбы для GKS'),('csc-china','План учёбы для CSC')]:
            bound = open_guide(goal(page,id).locator('[data-essay-course]'))
            expect(bound.get_by_role('heading', name=title)).to_be_visible()
            expect(bound.get_by_text('Лимит слов',exact=False)).to_be_visible()
            if id == 'mext-japan':
                expect(bound.get_by_text('не требование отдельного исследовательского плана',exact=False)).to_be_visible()
            if id == 'csc-china':
                expect(bound).not_to_contain_text('200 знаков')
        expect(goal(page,'caltech').locator('[data-essay-course]')).to_have_count(0)

        page.reload()
        gallery = page.locator('[data-essay-course="all"]')
        expect(gallery).to_be_visible()
        if not gallery.evaluate('(el) => el.open'):
            open_guide(gallery)
        gallery.get_by_label('Тип текста').select_option('europe')
        expect(gallery.get_by_role('status')).to_contain_text('1 из 6')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert not errors, errors
        assert not [(method,url) for method,url in requests if method != 'GET' or not url.startswith(origin)], requests
        print(f'PASS {width} {theme}: шесть курсов, официальный объём, закрытые/личные поля, локальные галочки.')
        context.close()

    # Тренировка доступна и без целей.
    page = browser.new_page(viewport={'width':375,'height':812})
    page.goto(origin + '/#route/essays')
    open_guide(page.locator('[data-essay-course="all"]'))
    expect(page.get_by_text('Тренироваться можно и без цели.', exact=False)).to_be_visible()
    browser.close()
