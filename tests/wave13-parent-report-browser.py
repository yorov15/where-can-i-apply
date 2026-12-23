"""NERIO_CHROMIUM=/path/to/chromium python tests/wave13-parent-report-browser.py."""
from functools import partial
from http.server import SimpleHTTPRequestHandler
from io import BytesIO
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit
import json
import os

from playwright.sync_api import expect, sync_playwright
from local_server import LocalServer
from pypdf import PdfReader

root = Path(os.environ.get('NERIO_SITE', Path(__file__).resolve().parents[1]))
fixture = """localStorage.setItem('eligibility-route',JSON.stringify({
  version:2, done:{}, goals:['kaist','icu-japan','corvinus','alberta','aus-uae','bit','ada-university','hku'],
  planBudgetUsd:7937, hoursPerWeek:6,
  recommenders:{people:[{id:'ref-1',name:'PRIVATE-REF-NAME',email:'private-ref@invalid.test',goals:[]}]}
}));
localStorage.setItem('eligibility-profile',JSON.stringify({
  citizenship:'TJ',schoolCountry:'TJ',schoolYears:11,grade:11,graduationYear:2027
}));
window.print=()=>{window.__printRequests=(window.__printRequests || 0)+1;};"""

# Сроки программ уточняют: месяцы берём из каталога, а не держим числом.
goals = {'kaist', 'icu-japan', 'corvinus', 'alberta', 'aus-uae', 'bit', 'ada-university', 'hku'}
catalogue = json.loads((root / 'data/index.json').read_text(encoding='utf8'))['programs']
months = sorted({item['deadline']['closes'][:7] for item in catalogue if item['id'] in goals}) + ['unknown']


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


expect.set_options(timeout=22000)
with LocalServer(('127.0.0.1', 0), partial(Site, directory=root)) as server, sync_playwright() as p:
    Thread(target=server.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{server.server_address[1]}'
    browser = p.chromium.launch(executable_path=os.getenv('NERIO_CHROMIUM'),
        args=['--no-sandbox', '--disable-dev-shm-usage', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
    for width, theme in [(375, 'light'), (375, 'dark'), (1280, 'light'), (1280, 'dark')]:
        ctx = browser.new_context(viewport={'width': width, 'height': 810}, color_scheme=theme,
                                  timezone_id='Asia/Dushanbe', service_workers='block', permissions=['clipboard-read','clipboard-write'])
        ctx.add_init_script(f"localStorage.setItem('theme','{theme}');\n" + fixture)
        ctx.route('**/*', lambda route: route.continue_() if route.request.url.startswith(origin) else route.abort())
        page = ctx.new_page()
        errors, requests = [], []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('request', lambda req: requests.append((req.method, req.url, req.post_data)))
        page.clock.set_fixed_time('2026-12-19T06:00:00Z')
        page.goto(origin + '/#me')
        expect(page.locator('html')).to_have_attribute('data-theme', theme)
        preview = page.locator('[data-parent-report]')
        page.locator('#route').get_by_text('Календарь и печать', exact=True).click()
        expect(preview).to_be_visible()
        assert preview.get_attribute('open') is None
        assert not any('/parent-report' in url for _, url, _ in requests)
        before = len(requests)
        preview.get_by_text('Лист для родителей и учителя', exact=True).click()
        opened = preview.get_by_role('button', name='Распечатать или сохранить PDF')
        expect(opened).to_be_visible()
        expect(preview.locator('[data-report-goal]')).to_have_count(8)
        expect(preview.locator('[data-report-month]')).to_have_count(len(months))
        assert preview.locator('[data-report-month]').evaluate_all('rows => rows.map(row => row.dataset.reportMonth)') == months
        expect(preview.locator('[data-report-goal="1"]')).to_contain_text('14.01.2027')
        expect(preview.locator('[data-report-goal="1"]')).to_contain_text('21.01.2027')
        expect(preview.locator('[data-report-month="2027-02"]')).to_contain_text('30\u00a0000\u00a0JPY')
        expect(preview.locator('[data-report-month="unknown"]')).to_contain_text('сумма или необходимость не ясны')
        expect(preview.locator('[data-report-section="teacher"]')).to_contain_text('рекоменд')
        expect(preview.locator('[data-report-section="teacher"]')).to_contain_text('справки')
        expect(preview.locator('[data-report-section="parents"]')).to_contain_text('подписи')
        preview.get_by_role('button', name='Скопировать лист').click()
        text = page.evaluate('navigator.clipboard.readText()')
        assert 'KAIST' in text and 'Бюджет подачи по месяцам' in text
        assert 'PRIVATE' not in text and '7937' not in text and 'private-ref' not in text
        assert page.evaluate('document.documentElement.scrollWidth === innerWidth')
        for paper in ['A4','Letter']:
            opened.click()
            expect(page.locator('#parent-print')).to_be_attached()
            pdf = PdfReader(BytesIO(page.pdf(format=paper, display_header_footer=False,
                margin={'top':'12mm','bottom':'12mm','left':'12mm','right':'12mm'})))
            assert len(pdf.pages) == 1, (width, theme, paper, len(pdf.pages))
            contents = pdf.pages[0].extract_text()
            assert 'KAIST' in contents and 'учителя' in contents and 'подписи' in contents, contents
            assert not any(s in contents for s in ['PRIVATE','7937','Календарь','Резервная копия']), contents
            page.evaluate("dispatchEvent(new Event('afterprint'))")
            expect(page.locator('#parent-print')).to_have_count(0)
        sent = requests[before:]
        assert not [(method, url, data) for method, url, data in sent
            if method != 'GET' or data or not url.startswith(origin) or '/api/nero' in url], sent
        assert not errors, errors
        print(f'PASS {width} {theme}: 8 целей, 8 месяцев + неизвестно, PDF A4/Letter по 1 с., личных отправок нет')
        ctx.close()
    browser.close()
