"""Живая Неделя: пакетный вход, переход в обычное приложение, отказ пакета."""
from functools import partial
from http.server import SimpleHTTPRequestHandler
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit
import os

from playwright.sync_api import expect, sync_playwright

from local_server import LocalServer

ROOT = Path(__file__).resolve().parents[1]
FIXTURE = """() => {
  const RealDate=Date, fixed=RealDate.parse('2026-12-19T12:00:00Z');
  function FixedDate(...args) {
    return new.target ? Reflect.construct(RealDate,args.length?args:[fixed],new.target) : new RealDate(fixed).toString();
  }
  Object.setPrototypeOf(FixedDate,RealDate);
  FixedDate.prototype=RealDate.prototype;
  Object.defineProperty(FixedDate,'now',{value:()=>fixed});
  globalThis.Date=FixedDate;
  if (localStorage.getItem('packet-test')) return;
  localStorage.setItem('packet-test','1');
  localStorage.setItem('eligibility-profile', JSON.stringify({
    citizenship:'TJ',schoolCountry:'TJ',schoolYears:11,graduationYear:2027,priorityCountries:['JP','KG']}));
  localStorage.setItem('eligibility-route', JSON.stringify({
    version:2,goals:['tohoku-gateway-college','auca'],done:{},hoursPerWeek:4}));
}"""
OBSERVE = """() => {
  window.firstPacketPaint = [];
  new PerformanceObserver(list => {
    for (const e of list.getEntries()) {
      if (e.name !== 'nerio-week-first-task') continue;
      const card = document.querySelector('#today [data-week-first-paint]');
      if (card) firstPacketPaint.push({at:e.startTime,title:card.querySelector('h3').textContent});
    }
  }).observe({type:'mark',buffered:true});
}"""

class Site(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def copyfile(self, source, output):
        try:
            super().copyfile(source, output)
        except (BrokenPipeError, ConnectionResetError):
            pass  # The browser may close outstanding loads on navigation.

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == '/api/account':
            body = b'{"enabled":false,"user":null}'
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif path.startswith('/_vercel/'):
            self.send_response(204)
            self.end_headers()
        else:
            super().do_GET()


with LocalServer(('127.0.0.1', 0), partial(Site, directory=ROOT)) as server:
    Thread(target=server.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{server.server_port}'
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get('NERIO_CHROMIUM'), headless=True,
                                    args=['--no-sandbox', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
        for width, scheme in ((375, 'light'), (375, 'dark'), (1280, 'light'), (1280, 'dark')):
            ctx = browser.new_context(viewport={'width':width,'height':812}, color_scheme=scheme,
                                      timezone_id='Asia/Dushanbe', service_workers='block')
            ctx.add_init_script(f'({FIXTURE})()')
            ctx.add_init_script(f'({OBSERVE})()')
            page = ctx.new_page()
            errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            for route in ('/#week','/'):
                page.goto(base + route, wait_until='commit')
                expect(page.locator('#today [data-current-week]')).to_be_visible()
                first = page.evaluate('window.firstPacketPaint')
                assert len(first) == 1 and first[0]['title'] == page.locator('.today-now-title').text_content(), (width, scheme, route, first)
                resources = page.evaluate("""() => performance.getEntriesByType('resource').map(e=>({
                    name:new URL(e.name).pathname, start:e.startTime, end:e.responseEnd
                  }))""")
                prior = [r for r in resources if r['start'] < first[0]['at']]
                assert not any(r['name'] in ('/js/main.js','/data/index.json','/data/details.json') or
                               r['name'].startswith('/js/account/') for r in prior), prior
                packets = [r for r in prior if r['name'].startswith('/data/week/v1/')]
                assert len(packets) == 4 and all(r['end'] <= first[0]['at'] for r in packets), packets
                assert len({r['name'] for r in packets}) == 4, packets
            page.get_by_role('link', name='Программы', exact=True).click()
            expect(page.locator('#answer .card').first).to_be_visible()
            page.goto(base + '/#me/profile')
            expect(page.locator('#profile-box')).to_be_visible()
            expect(page.locator('#profile-box')).to_have_js_property('inert', False)
            expect(page.locator('#profile-box')).to_have_js_property('open', True)
            assert page.locator('[name=priorityCountry]').evaluate_all('(items) => items.map(item => item.value)') == ['JP', 'KG']
            assert not errors, errors
            ctx.close()
        ctx = browser.new_context(service_workers='block')
        ctx.add_init_script(f'({FIXTURE})()')
        ctx.add_init_script(f'({OBSERVE})()')
        page = ctx.new_page()
        page.route('**/data/week/v1/auca.json*', lambda route: route.fulfill(status=404, body=''))
        page.goto(base + '/#today', wait_until='commit')
        expect(page.locator('#today [data-current-week]')).to_be_visible()
        assert not page.evaluate('window.firstPacketPaint')
        assert page.locator('.today-now-title').text_content()
        expected = page.locator('[data-current-week] [data-week-task]').evaluate_all(
            '(rows) => rows.map(row => row.dataset.weekTask)')
        assert expected
        ctx.close()

        # Контроль: вся интерактивная Неделя на том же состоянии работает до
        # любых ответов каталога. Совпадают id, отметка переживает перезапуск.
        ctx = browser.new_context(service_workers='block')
        ctx.add_init_script(f'({FIXTURE})()')
        ctx.add_init_script(f'({OBSERVE})()')
        page = ctx.new_page()
        page.route('**/data/index.json', lambda route: route.abort())
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(base + '/#today', wait_until='commit')
        expect(page.locator('#today [data-current-week]')).to_be_visible()
        rows = page.locator('[data-current-week] [data-week-task]')
        assert rows.evaluate_all('(rows) => rows.map(row => row.dataset.weekTask)') == expected
        first = rows.first.locator('input[type=checkbox]')
        first.check()
        expect(first).to_be_checked()
        local = page.evaluate("JSON.parse(localStorage.getItem('eligibility-route'))")
        assert any(task['done'] for week in local['weekPlan'].values() for task in week)
        page.reload(wait_until='commit')
        expect(page.locator('[data-current-week] input[type=checkbox]:checked').first).to_be_attached()
        assert not errors, errors
        ctx.close()
        browser.close()
print('Обычный и повторный вход: дело до каталога в четырёх раскладках; переход в каталог; отказ пакета не ломает Неделю.')
