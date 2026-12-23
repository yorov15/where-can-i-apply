"""NERIO_CHROMIUM=/path/to/chromium python tests/week-recovery-browser.py."""
from functools import partial
from http.server import SimpleHTTPRequestHandler
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit
import os

from playwright.sync_api import expect, sync_playwright

from local_server import LocalServer


root = Path(os.getenv('NERIO_SITE', Path(__file__).resolve().parents[1]))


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


fixture = """([theme]) => {
    if (localStorage.getItem('recovery-fixture')) return;
    localStorage.setItem('theme', theme);
    localStorage.setItem('eligibility-profile', JSON.stringify({
      citizenship:'TJ', schoolCountry:'TJ', schoolYears:11, grade:11, graduationYear:2027
    }));
    localStorage.setItem('eligibility-route',JSON.stringify({
      version:2, goals:['toronto','smith-college','brunei-bdgs'], done:{}, hoursPerWeek:4,
      weekPlan:{
        '2027-W01':[
          {taskId:'week:2027-W01:apply:toronto',routeId:'apply:toronto',title:'Проверить заявку Toronto',
           kind:'action',checkpointKind:'apply',actionDue:'2027-01-15',minutes:20,done:false},
          {taskId:'week:2027-W01:apply:smith-college',title:'Проверить срок Smith',
           kind:'action',checkpointKind:'apply',minutes:20,done:false},
          {taskId:'plan:2027-W01:done-demo',title:'Сделанный черновик',kind:'action',
           minutes:15,completedAt:'2027-01-05',done:true},
          {taskId:'study:2027-W01:ielts:L',title:'Прошлая тренировка',kind:'practice',minutes:30,done:false}
        ]
      }
    }));
    localStorage.setItem('recovery-fixture','1');
}"""

with LocalServer(('127.0.0.1', 0), partial(Site, directory=root)) as server, sync_playwright() as p:
    Thread(target=server.serve_forever, daemon=True).start()
    base = f'http://127.0.0.1:{server.server_address[1]}'
    browser = p.chromium.launch(executable_path=os.getenv('NERIO_CHROMIUM'), headless=True,
        args=['--no-sandbox', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
    for width, theme in [(375,'light'), (375,'dark'), (1280,'light'), (1280,'dark')]:
        ctx = browser.new_context(viewport={'width':width,'height':812}, color_scheme=theme,
            timezone_id='Asia/Dushanbe', service_workers='block')
        ctx.add_init_script('(' + fixture + f')([{theme!r}])')
        page = ctx.new_page()
        errors = []
        external = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('request', lambda r: None if r.url.startswith(base) else external.append(r.url))
        page.clock.set_fixed_time('2027-01-19T07:00:00Z')
        page.goto(base + '/#week')
        expect(page.locator('html')).to_have_attribute('data-theme',theme)
        review = page.locator('[data-week-recovery]')
        expect(review.get_by_role('heading', name='План после паузы')).to_be_visible()
        review.locator('details > summary').first.click()
        expect(review.locator('[data-recovery-goal=closed]')).to_contain_text('15 января 2027')
        expect(review.locator('[data-recovery-goal=verify]').filter(has_text='Smith')).to_contain_text('Ожидаемая дата')
        expect(review.get_by_role('link', name='Стипендия правительства Брунея')).to_be_visible()
        expect(review.get_by_text('15 февраля 2027', exact=False)).to_be_visible()
        expect(review.get_by_text('Не в новом плане:', exact=False)).to_be_visible()
        dropped = review.locator('[data-recovery-task=drop]').filter(has_text='Прошлая тренировка')
        expect(dropped).to_be_visible()
        expect(dropped).to_contain_text('не добавляем')
        screenshots = os.getenv('NERIO_SCREENSHOTS')
        if screenshots:
            place = Path(screenshots)
            place.mkdir(parents=True, exist_ok=True)
            review.screenshot(path=str(place / f'week-recovery-{width}-{theme}.png'))
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        review.get_by_role('button', name='Понятно').click()
        expect(review).to_have_attribute('data-week-recovery', 'reviewed')
        expect(review.get_by_role('button', name='Понятно')).to_have_count(0)
        page.reload()
        expect(page.locator('#today [data-current-week]')).to_be_visible()
        # Сверенный блок уходит из первого экрана в настройки недели.
        page.locator('[data-fold=settings] > summary').click()
        expect(review).to_have_attribute('data-week-recovery', 'reviewed')
        expect(review).to_contain_text('Прошлые дела сверены 19 января 2027')
        expect(review).to_contain_text('Сверка не меняет сроки программ')
        expect(review.get_by_text('Нет в текущем плане:', exact=False)).to_be_visible()
        review.get_by_text('Что видно в журнале и плане').click()
        expect(review.locator('[data-recovery-task=completed]')).to_contain_text('Сделанный черновик')
        expect(review.locator('[data-recovery-task=outside]').filter(has_text='Прошлая тренировка')).to_be_visible()
        expect(review.get_by_role('button', name='Понятно')).to_have_count(0)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert page.evaluate("""() => {
          const state=JSON.parse(localStorage.getItem('eligibility-route'));
          return state.lastReview === '2027-01-19' && state.weekPlan['2027-W01']
            .some(x=>x.taskId==='plan:2027-W01:done-demo' && x.done && x.completedAt==='2027-01-05');
        }""")
        assert not errors, errors
        assert not external, external
        print(f'PASS {width} {theme}: просроченный и ожидаемый сроки, оставшаяся цель, причина, сохранение отметки', flush=True)
        ctx.close()
    browser.close()
