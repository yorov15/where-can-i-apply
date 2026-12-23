"""Chromium task 0011 reproduction with local, synthetic versioned files."""
import argparse
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit
import os

from playwright.sync_api import expect, sync_playwright

from local_server import LocalServer

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--before', required=True, type=Path, help='копия прежнего sw.js')
parser.add_argument('--repro-only', action='store_true')
args = parser.parse_args()
ROOT = Path(__file__).resolve().parents[1]
original = args.before.read_bytes()
updated = (ROOT / 'sw.js').read_bytes()
# Без этих файлов новый sw не устанавливается: офлайн-неделю он сохраняет сразу.
WEEK = {'/offline-week.html': 'text/html; charset=utf-8', '/css/offline-week.css': 'text/css',
        '/js/today/offline-week-view.js': 'application/javascript; charset=utf-8'}
current = {'version': 1, 'worker': original, 'online': True}

class Site(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        url = urlsplit(self.path)
        if not current['online']:
            self.close_connection = True
            return
        v = current['version']
        if url.path in ('/', '/index.html'):
            kind = 'text/html; charset=utf-8'
            body = f'<!doctype html><html lang="ru"><title>Версия {v}</title><main hidden id="v{v}"></main><link rel="icon" href="data:,"><script src="/js/main.js"></script></html>'.encode()
        elif url.path == '/js/main.js':
            kind = 'application/javascript; charset=utf-8'
            body = f'''const screen = document.getElementById('v{v}');
function showScreen() {{ screen.hidden = false; screen.textContent = 'Оболочка v{v}'; }}
showScreen();
navigator.serviceWorker.register('/sw.js');
'''.encode()
        elif url.path == '/glossary.html':
            kind = 'text/html; charset=utf-8'
            body = ('<!doctype html><html lang="ru"><title>Словарь</title><link rel="icon" href="data:,">'
                    '<link rel="stylesheet" href="/css/style.css"><h1>Словарь</h1><p id="words"></p>'
                    '<script src="/js/glossary-page.js"></script></html>').encode()
        elif url.path == '/css/style.css':
            kind, body = 'text/css', b'h1 { color: rgb(10, 20, 30) }'
        elif url.path == '/js/glossary-page.js':
            kind = 'application/javascript; charset=utf-8'
            body = "document.getElementById('words').textContent = 'Справка сохранена';".encode()
        elif url.path == '/sw.js':
            kind, body = 'application/javascript; charset=utf-8', current['worker']
        elif url.path in WEEK:
            kind, body = WEEK[url.path], (ROOT / url.path[1:]).read_bytes()
        else:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header('Content-Type', kind)
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

def ready(page):
    page.evaluate('''async () => {
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange', resolve, {once: true}));
      }
    }''')

def cached(page, path):
    page.wait_for_function('(path) => caches.match(path).then(Boolean)', arg=path)

with LocalServer(('127.0.0.1', 0), Site) as server:
    Thread(target=server.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{server.server_address[1]}'
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get('NERIO_CHROMIUM'),
                                    headless=True, args=['--no-sandbox', '--disable-gpu'])
        context = browser.new_context()
        page = context.new_page()
        failures = []
        page.on('pageerror', lambda error: failures.append(str(error)))
        page.goto(base + '/')
        ready(page)
        page.goto(base + '/?login=ok')
        expect(page.locator('main')).to_have_text('Оболочка v1')
        cached(page, '/?login=ok')
        cached(page, '/js/main.js')
        page.evaluate("localStorage.setItem('eligibility-route', 'test-profile-not-for-upload')")
        current['version'] = 2
        page.goto(base + '/')
        expect(page.locator('main')).to_have_text('Оболочка v2')
        cached(page, '/')
        page.wait_for_function("caches.match('/js/main.js').then(r=>r.text()).then(s=>s.includes('v2'))")
        current['online'] = False
        page.goto(base + '/')
        expect(page.locator('main')).to_have_text('Оболочка v2')
        page.goto(base + '/?login=ok')
        expect(page.locator('main')).to_be_hidden()
        assert any('null' in problem for problem in failures), failures
        print('До: / работает из v2; /?login=ok получил HTML v1 + JS v2, showScreen бросил ошибку, экран пуст.')
        if args.repro_only:
            browser.close()
            raise SystemExit(0)
        failures.clear()
        current.update(online=True, worker=updated)
        page.goto(base + '/')
        expect(page.locator('main')).to_have_text('Оболочка v2')
        page.evaluate('''async () => {
          const reg = await navigator.serviceWorker.ready;
          const changed = new Promise(resolve => navigator.serviceWorker.addEventListener('controllerchange', resolve, {once: true}));
          await reg.update();
          if ((await caches.keys()).includes('nerio-v2')) await changed;
        }''')
        page.wait_for_function("caches.keys().then(keys => !keys.includes('nerio-v2'))")
        assert page.evaluate("localStorage.getItem('eligibility-route')") == 'test-profile-not-for-upload'
        current['online'] = True
        page.goto(base + '/?login=ok')
        expect(page.locator('main')).to_have_text('Оболочка v2')
        current['online'] = False
        for route in ('/', '/?login=ok'):
            page.goto(base + route)
            if route == '/':
                expect(page).to_have_title('Неделя без сети — Nerio')
                continue
            expect(page.get_by_role('heading', name='Не удалось открыть Nerio')).to_be_visible()
            assert page.get_by_role('link', name='Попробовать снова').get_attribute('href') == '/'
            assert page.locator('script').count() == 0
            assert not failures, failures
        current['online'] = True
        page.get_by_role('link', name='Попробовать снова').click()
        expect(page.locator('main')).to_have_text('Оболочка v2')
        assert page.evaluate("localStorage.getItem('eligibility-route')") == 'test-profile-not-for-upload'
        print('После: оба адреса показывают независимый офлайн-экран; онлайн отвечает v2; локальный тестовый профиль не удалён.')
        page.goto(base + '/glossary.html')
        expect(page.locator('#words')).to_have_text('Справка сохранена')
        for path in ('/glossary.html', '/css/style.css', '/js/glossary-page.js'):
            cached(page, path)
        current['online'] = False
        page.goto(base + '/glossary.html')
        expect(page.locator('#words')).to_have_text('Справка сохранена')
        expect(page.get_by_role('heading')).to_have_css('color', 'rgb(10, 20, 30)')
        assert not failures, failures
        print('Справка с сохранёнными стилями и скриптом работает без сети.')
        browser.close()
