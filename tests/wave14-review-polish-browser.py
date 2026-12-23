"""NERIO_CHROMIUM=/path/to/chromium python tests/wave14-review-polish-browser.py."""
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
class Site(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        if urlsplit(self.path).path == '/api/account':
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(b'{"enabled":false,"user":null}')
        else:
            super().do_GET()

profile=dict(citizenship='TJ',schoolCountry='TJ',schoolYears=11,grade=11,graduationYear=2027,
             birthDate='2009-01-01',languageTests=[dict(test='IELTS',score=5.5)],
             exams=[dict(test='SAT',score=1250)])
state=dict(version=2,goals=['gist-korea','tohoku-gateway-college','nagoya-g30','jwu-global-full-tuition'],
           hoursPerWeek=2,planBudgetUsd=0,done={},statuses={'jwu-global-full-tuition':dict(status='submitted',since='2026-12-17')},
           schoolWeek=dict(start='2026-12-14',minutes=0,blockedDays=[]))

expect.set_options(timeout=20000)
with LocalServer(('127.0.0.1',0),partial(Site,directory=root)) as server, sync_playwright() as p:
    Thread(target=server.serve_forever,daemon=True).start()
    origin=f'http://127.0.0.1:{server.server_address[1]}'
    browser=p.chromium.launch(executable_path=os.getenv('NERIO_CHROMIUM'),headless=True,
        args=['--no-sandbox','--disable-dev-shm-usage','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
    for width,theme in [(375,'light'),(375,'dark'),(1280,'light'),(1280,'dark')]:
        ctx=browser.new_context(viewport={'width':width,'height':812},color_scheme=theme,
            timezone_id='Asia/Dushanbe',service_workers='block')
        ctx.add_init_script(f"""localStorage.setItem('theme',{json.dumps(theme)});
          localStorage.setItem('eligibility-profile',{json.dumps(json.dumps(profile))});
          localStorage.setItem('eligibility-route',{json.dumps(json.dumps(state))});""")
        page=ctx.new_page()
        errors,requests=[],[]
        page.on('pageerror',lambda error:errors.append(str(error)))
        page.on('request',lambda request:requests.append(request))
        ctx.route('**/*',lambda route:route.continue_() if route.request.url.startswith(origin) else route.abort())
        page.clock.set_fixed_time('2026-12-19T07:00:00Z')
        page.goto(origin+'/#week')
        expect(page.locator('html')).to_have_attribute('data-theme',theme)
        required=page.locator('[data-week-essentials]')
        page.locator('[data-fold=checks] > summary').click()
        expect(required).to_be_visible()
        expect(required).to_contain_text('Обязательное вне недели')
        expect(required).to_contain_text('Общего минимального балла нет')
        expect(required).to_contain_text('отдельное подтверждение по учебным предметам')
        expect(required).to_contain_text('рекомендация Tohoku')
        expect(required).to_contain_text('Не оплачивай новый тест до этой проверки')
        expect(required).not_to_contain_text('Johnson & Wales')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        saved=page.locator('[data-plan-decision=saved-status]')
        expect(saved).to_contain_text('Ты отметил подачу 17 декабря 2026')
        expect(saved).not_to_contain_text('Правило плана')
        saved.get_by_role('link',name='Открыть сохранённую заявку').click()
        entry=page.locator('[data-application-goal=jwu-global-full-tuition]')
        expect(entry).to_have_attribute('open','')
        assert not [r for r in requests if not r.url.startswith(origin) or r.method!='GET'],[(r.url,r.method) for r in requests]
        assert not errors,errors
        print(f'PASS {width} {theme}: разные подтверждения, бюджет, отметка подачи и открытие заявки',flush=True)
        ctx.close()
    browser.close()
