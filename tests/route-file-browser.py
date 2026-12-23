"""NERIO_CHROMIUM=/path/to/chromium python tests/route-file-browser.py.

План из файла: чужой файл его не портит, отказ от замены не мешает выбрать
тот же файл ещё раз, на новом устройстве цели и анкета возвращаются."""
from functools import partial
from http.server import SimpleHTTPRequestHandler
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit
import json
import os

from playwright.sync_api import expect, sync_playwright

from local_server import LocalServer

root = Path(os.environ.get('NERIO_SITE', Path(__file__).resolve().parents[1]))
route = json.dumps({'version': 2, 'goals': ['kaist', 'toronto'], 'done': {}, 'hoursPerWeek': 6})
profile = json.dumps({'citizenship': 'TJ', 'schoolCountry': 'TJ', 'schoolYears': 11, 'grade': 11, 'graduationYear': 2027})
fixture = f"""if (!localStorage.getItem('fixture')) {{
  localStorage.setItem('fixture', '1');
  localStorage.setItem('eligibility-route', {json.dumps(route)});
  localStorage.setItem('eligibility-profile', {json.dumps(profile)});
}}"""


class Site(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == '/api/account' or path.startswith('/_vercel/'):
            body = b'{"enabled":false,"user":null}' if path == '/api/account' else b''
            self.send_response(200)
            self.send_header('Content-Type', 'application/json' if body else 'text/javascript')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        else:
            super().do_GET()


def stored(page, key):
    return page.evaluate('key => localStorage.getItem(key)', key)


with LocalServer(('127.0.0.1', 0), partial(Site, directory=root)) as server, sync_playwright() as p:
    Thread(target=server.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{server.server_address[1]}'
    browser = p.chromium.launch(executable_path=os.getenv('NERIO_CHROMIUM'),
        args=['--no-sandbox', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])

    def device(script=None):
        context = browser.new_context(viewport={'width': 375, 'height': 812}, timezone_id='Asia/Dushanbe',
                                      service_workers='block', accept_downloads=True)
        if script:
            context.add_init_script(script)
        page = context.new_page()
        page.goto(origin + '/#route/files')
        copy = page.locator('summary', has_text='Резервная копия')
        expect(copy).to_be_visible(timeout=20000)
        # Поздние данные перерисовывают раздел и сами дают новое поле файла.
        page.wait_for_load_state('networkidle')
        page.wait_for_timeout(500)
        copy.click()
        expect(page.get_by_role('button', name='Скачать план')).to_be_visible()
        return page

    page = device(fixture)
    asked = []
    page.on('dialog', lambda dialog: (asked.append(dialog.message), dialog.dismiss()))
    with page.expect_download() as download:
        page.get_by_role('button', name='Скачать план').click()
    saved = Path(download.value.path()).read_bytes()
    picker = page.locator('input[type=file]')
    before = stored(page, 'eligibility-route')
    for body in (b'', b'{', b'[]', b'{"a":1}'):
        picker.set_input_files({'name': 'other.json', 'mimeType': 'application/json', 'buffer': body})
        expect(page.get_by_text('Это не файл плана Nerio.')).to_be_visible()
        assert stored(page, 'eligibility-route') == before
    assert not asked
    picker.set_input_files({'name': 'nerio-route.json', 'mimeType': 'application/json', 'buffer': saved})
    expect(page.get_by_text('Загрузка отменена. Текущие записи сохранены.')).to_be_visible()
    assert len(asked) == 1 and stored(page, 'eligibility-route') == before
    # С непустым полем браузер не сообщил бы о повторном выборе того же файла:
    # раздел после сообщения рисуется заново, поле приходит пустым.
    expect(picker).to_have_value('')

    other = device()
    other.on('dialog', lambda dialog: dialog.accept())
    other.locator('input[type=file]').set_input_files({'name': 'nerio-route.json', 'mimeType': 'application/json', 'buffer': saved})
    expect(other.get_by_text('План, портфолио, заявки и анкета загружены.')).to_be_visible()
    assert json.loads(stored(other, 'eligibility-route'))['goals'] == ['kaist', 'toronto']
    assert json.loads(stored(other, 'eligibility-profile'))['citizenship'] == 'TJ'
    browser.close()
print('PASS: чужой файл не портит план, отказ не мешает выбрать файл снова, новое устройство получает план')
