"""NERIO_CHROMIUM=/path/to/chromium python tests/filing-readiness-browser.py.

Use NERIO_P93_FRESH=1 to overlay the changed canonical KAIST records through
the two compiler entry functions, without a full build. Omit it after build.
"""
from functools import partial
from http.server import SimpleHTTPRequestHandler
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit
import json
import os
import sys

from playwright.sync_api import expect, sync_playwright

from local_server import LocalServer

root = Path(__file__).resolve().parents[1]
overlay = {}
if os.environ.get('NERIO_P93_FRESH') == '1':
    sys.path.insert(0, str(root))
    from tools.build import details_entry, index_entry

    kaist = json.loads((root / 'data/programs/kaist.json').read_text(encoding='utf-8'))
    index = json.loads((root / 'data/index.json').read_text(encoding='utf-8'))
    details = json.loads((root / 'data/details.json').read_text(encoding='utf-8'))
    index['programs'] = [index_entry(kaist) if p['id'] == 'kaist' else p for p in index['programs']]
    details['programs']['kaist'] = details_entry(kaist)
    overlay = {f'/data/{name}.json': json.dumps(data, ensure_ascii=False).encode()
               for name, data in (('index', index), ('details', details))}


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


fixture = """if (!localStorage.getItem('filing-readiness-fixture')) {
    const goals = ['kaist','brunei-bdgs'];
    const makeMaterial = (id, submittedVersionId = null) => ({
        id, goalId:'kaist', createdOn:'2026-12-22', submittedVersionId,
        submittedOn: submittedVersionId ? '2026-12-22' : null,
        versions: [{id, title:id, number:1, kind:'essay', text:'Секретный текст', savedOn:'2026-12-22', references:[]}]
    });
    localStorage.setItem('eligibility-route', JSON.stringify({version:2, goals, done:{}, hoursPerWeek:4,
      applications:{version:1, materials:[makeMaterial('Эссе-черновик'),makeMaterial('Мотивационное','Мотивационное')], decisions:[]},
      recommenders:{people:[
        {id:'teacher-1',name:'Учитель один',goals:[{goalId:'kaist',status:'sent'}]},
        {id:'teacher-2',name:'Учитель два',goals:[{goalId:'kaist',status:'agreed'}]},
        {id:'teacher-3',name:'Чужой референт',goals:[{goalId:'brunei-bdgs',status:'sent'}]},
      ]}
    }));
    localStorage.setItem('eligibility-profile', JSON.stringify({citizenship:'TJ', schoolCountry:'TJ',
      schoolYears:11, grade:11, graduationYear:2027}));
    localStorage.setItem('filing-readiness-fixture','1');
}"""


with LocalServer(('127.0.0.1', 0), partial(Site, directory=root)) as server, sync_playwright() as p:
    Thread(target=server.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{server.server_address[1]}'
    browser = p.chromium.launch(executable_path=os.environ.get('NERIO_CHROMIUM'), headless=True,
        args=['--no-sandbox', '--disable-dev-shm-usage', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
    for width, theme in [(375, 'light'), (375, 'dark'), (1280, 'light'), (1280, 'dark')]:
        hawaii = theme == 'dark'
        zone = 'Pacific/Honolulu' if hawaii else 'Asia/Dushanbe'
        context = browser.new_context(viewport={'width': width, 'height': 812}, color_scheme=theme, timezone_id=zone)
        context.add_init_script(fixture)
        context.add_init_script(f"localStorage.setItem('theme', {json.dumps(theme)})")
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on("console", lambda msg: errors.append(msg.text) if msg.type == "error" else None)

        def visit(date):
            page.clock.set_fixed_time(f'{date}T12:00:00Z')
            page.goto(f'{origin}/?readiness-day={date}#week')
            expect(page.locator('#today [data-current-week]')).to_be_visible()
            page.evaluate("document.querySelectorAll('#today [data-readiness-audit]').forEach(box => { box.open = true; })")

        check = page.locator('#today [data-readiness]')
        app = check.locator('[data-readiness-audit=kaist][data-readiness-stage=application]')
        rec = check.locator('[data-readiness-audit=kaist][data-readiness-stage=recommendation]')
        brunei = check.locator('[data-readiness-audit=brunei-bdgs]')

        # В Гонолулу точный момент подачи приходится на предыдущий день.
        visit('2026-12-30' if hawaii else '2026-12-31')
        expect(app).to_have_attribute('data-readiness-days', '14')
        assert ('23:00' if hawaii else '14:00') in app.inner_text()
        app.get_by_role('combobox', name='Что загружено или отправлено').select_option('partial')
        app.get_by_role('textbox', name='Какие материалы уже отправлены').fill('Школьная выписка')
        app.get_by_role('combobox', name='Что подписано').select_option('na')
        app.get_by_role('button', name='Сохранить отметки').click()
        expect(app.get_by_role('status')).to_have_text('Отметки сохранены.')

        visit('2027-01-06' if hawaii else '2027-01-07')
        expect(app).to_have_attribute('data-readiness-days', '7')
        expect(rec).to_have_attribute('data-readiness-days', '14')
        expect(app.get_by_role('combobox', name='Что подписано')).to_have_value('na')
        expect(app.get_by_role('textbox', name='Какие материалы уже отправлены')).to_have_value('Школьная выписка')
        app.get_by_text('Что отмечено в «Заявках»', exact=True).click()
        expect(app.locator('[data-readiness-material=draft]')).to_contain_text('отправке нет')
        expect(app.locator('[data-readiness-material=marked-sent]')).to_contain_text('приём надо проверить отдельно')
        expect(app).not_to_contain_text('Секретный текст')
        expect(rec.locator('[data-readiness-sender=sent]')).to_contain_text('Учитель один')
        expect(rec.locator('[data-readiness-sender=agreed]')).to_contain_text('Учитель два')
        expect(rec).not_to_contain_text('Чужой референт')
        expect(rec.get_by_role('link', name='Сверить официальный срок')).to_have_attribute(
            'href', 'https://admission.kaist.ac.kr/intl-undergraduate/application/ApplicationGuide/ApplicationTimeline')
        expect(rec.get_by_text('Загрузка и подписи самой заявки', exact=False)).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth === document.documentElement.clientWidth')

        visit('2027-01-11' if hawaii else '2027-01-12')
        expect(app).to_have_attribute('data-readiness-days', '2')
        visit('2027-01-12' if hawaii else '2027-01-13')
        expect(check).to_have_count(0)  # D−1, а не просроченная проверка D−2.
        page.locator('[data-fold=checks] > summary').click()
        expect(page.locator('#today [data-readiness-upcoming]')).to_be_visible()

        visit('2027-01-18' if hawaii else '2027-01-19')
        expect(rec).to_have_attribute('data-readiness-days', '2')
        expect(app).to_have_count(0)
        visit('2027-02-01')
        expect(brunei).to_have_attribute('data-readiness-days', '14')
        expect(brunei.locator('[data-readiness-recommendation=referee-contact]')).to_contain_text('Самостоятельно загружать или отправлять письмо не нужно')
        expect(brunei.get_by_role('combobox', name='Email рекомендателя')).to_be_visible()
        expect(brunei.locator('[data-readiness-sender]')).to_have_count(0)
        assert not errors, errors
        print(f'PASS {width}px {theme} {zone}: D−14/7/2, reload, local zone, stage and scope')
        context.close()
    browser.close()
