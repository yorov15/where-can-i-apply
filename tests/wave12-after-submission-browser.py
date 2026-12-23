"""NERIO_CHROMIUM=/path/to/chromium python tests/wave12-after-submission-browser.py."""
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


fixture = """if (!localStorage.getItem('after-fixture')) {
  localStorage.setItem('eligibility-route', JSON.stringify({version:2, goals:['kaist'],
    statuses:{kaist:{status:'submitted',since:'2026-12-18'}}, done:{}, hoursPerWeek:6}));
  localStorage.setItem('eligibility-profile', JSON.stringify({citizenship:'TJ',
    schoolCountry:'TJ', schoolYears:11, grade:11, graduationYear:2027}));
  localStorage.setItem('after-fixture','1');
}"""


def show(form):
    panel = form.locator('..')
    expect(panel).to_be_attached()
    panel.evaluate("node => node.open = true")


def week(page, origin):
    page.goto(origin + '/#week')
    current = page.locator('#today [data-current-week]')
    expect(current).to_be_attached()
    # Первое дело недели стоит карточкой над списком, хвост и сделанное раскрываются по нажатию.
    more = current.locator('[data-week-more]')
    if more.count():
        more.click()
    current.locator('details').evaluate_all("nodes => nodes.forEach(node => { node.open = true; })")
    return page.locator('#today')


expect.set_options(timeout=20000)
with LocalServer(('127.0.0.1', 0), partial(Site, directory=root)) as server, sync_playwright() as p:
    Thread(target=server.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{server.server_address[1]}'
    browser = p.chromium.launch(executable_path=os.getenv('NERIO_CHROMIUM'), headless=True,
        args=['--no-sandbox', '--disable-dev-shm-usage', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
    for width, theme in [(375, 'light'), (375, 'dark'), (1280, 'light'), (1280, 'dark')]:
        ctx = browser.new_context(viewport={'width': width, 'height': 810}, color_scheme=theme,
                                  timezone_id='Asia/Dushanbe', service_workers='block')
        ctx.add_init_script(f"localStorage.setItem('theme','{theme}');\n" + fixture)
        ctx.route('**/*', lambda route: route.continue_() if route.request.url.startswith(origin) else route.abort())
        page = ctx.new_page()
        page.set_default_timeout(22000)
        errors, requests = [], []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('request', lambda request: requests.append(urlsplit(request.url).path))
        page.clock.set_fixed_time('2026-12-21T06:00:00Z')
        page.goto(origin + '/#route/applications')
        expect(page.locator('html')).to_have_attribute('data-theme', theme)
        invite = page.locator('[data-interview-invite="kaist"]')
        show(invite)
        invite.locator('[name="interviewInvited"]').select_option('yes')
        invite.locator('[name="interviewOn"]').fill('2026-12-26')
        invite.get_by_role('button', name='Сохранить приглашение').click()
        current = week(page, origin)
        meeting = current.locator('[data-week-now*="after-interview"]')
        expect(meeting).to_contain_text('Дата из приглашения: 26 декабря 2026')
        expect(meeting.locator('[data-week-why]')).to_contain_text('Ты записал приглашение')

        page.goto(origin + '/#route/applications')
        answer = page.locator('[data-decision-form="kaist"]')
        show(answer)
        answer.locator('[name="responseBy"]').fill('2026-12-25')
        answer.locator('[name="depositRequired"]').select_option('yes')
        answer.locator('[name="depositBy"]').fill('2026-12-26')
        answer.locator('[name="documentsBy"]').fill('2026-12-27')
        answer.get_by_role('button', name='Сохранить ответ').click()
        current = week(page, origin)
        expect(current.locator('[data-week-now*="after-interview"], [data-week-task*="after-interview"]')).to_have_count(0)
        expect(current.locator('[data-week-now$=":reply"]')).to_contain_text('Срок из ответа: 25 декабря 2026')
        dep = current.locator('[data-week-task*="after-deposit"]')
        expect(dep).to_contain_text('Срок из ответа: 26 декабря 2026')
        expect(current.locator('[data-week-task*="after-documents"]')).to_contain_text('Срок из ответа: 27 декабря 2026')
        visa = current.locator('[data-week-task*="after-visa"]')
        expect(visa.get_by_role('link', name='Официальный источник о визе')).to_have_attribute('href', 'https://overseas.mofa.go.kr/tj-tg/wpge/m_9120/contents.do')
        expect(visa).not_to_contain_text('Срок из ответа')
        expect(current.locator('[data-week-task*="after-housing"]')).to_contain_text('Не бронируй')
        expect(current.locator('[data-week-task*="after-travel"]')).to_contain_text('Не покупай невозвратный билет')
        # Отмеченное дело сразу уходит под «Сделано», поэтому click, а не check.
        dep.get_by_role('checkbox').click()
        current = week(page, origin)
        restored = current.locator('[data-week-task*="after-deposit"]')
        expect(restored.get_by_role('checkbox')).to_be_checked()
        assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
        assert not errors, errors
        assert not [path for path in requests if path.startswith('/api/') and path!='/api/account'], requests
        print(f'PASS {width} {theme}: приглашение, личные даты оффера, официальный визовый источник, сохранение галочки; Nero 0')
        ctx.close()
    browser.close()
