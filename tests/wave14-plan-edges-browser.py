"""NERIO_CHROMIUM=/path/to/chromium python tests/wave14-plan-edges-browser.py."""
from functools import partial
from http.server import SimpleHTTPRequestHandler
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit
import json
import os
import re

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


profile = dict(citizenship='TJ', schoolCountry='TJ', schoolYears=11, graduationYear=2027,
               birthDate='2009-01-01', gpa=dict(value=4.8, scale='TJ_5'))
catalogue = json.loads((root / 'data/index.json').read_text())
bit = next(item for item in catalogue['programs'] if item['id'] == 'bit')

expect.set_options(timeout=20000)
with LocalServer(('127.0.0.1', 0), partial(Site, directory=root)) as server, sync_playwright() as p:
    Thread(target=server.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{server.server_address[1]}'
    browser = p.chromium.launch(executable_path=os.getenv('NERIO_CHROMIUM'), headless=True,
        args=['--no-sandbox', '--disable-dev-shm-usage', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'])
    cases = [
        ('empty', {},
         ['tohoku-gateway-college'], '2026-12-19T07:00:00Z'),
        ('conflict', {**profile, 'birthDate': '2014-01-01', 'graduationYear': 2024},
         ['tohoku-gateway-college'], '2026-12-19T07:00:00Z'),
        ('closed-cycle', profile,
         ['tohoku-gateway-college', 'auca'], '2027-07-01T07:00:00Z'),
        ('no-fit', profile, [], '2026-12-19T07:00:00Z'),
        ('geo-none', {**profile, 'priorityCountries': ['DE', 'JP']}, [], '2026-12-19T07:00:00Z'),
        ('geo-match', {**profile, 'priorityCountries': ['CN']}, [], '2026-12-19T07:00:00Z'),
        ('invalid-birth', {**profile, 'birthDate': '2018-07-01', 'priorityCountries': ['CN']}, [], '2026-12-19T07:00:00Z'),
        ('grant-supplements', {**profile, 'languageTests': [{'test': 'IELTS', 'score': 7.5}]},
         ['hult-boston-scholar-grant'], '2027-02-02T07:00:00Z'),
    ]
    for width, theme in [(375, 'light'), (375, 'dark'), (1280, 'light'), (1280, 'dark')]:
        for case, answers, goals, instant in cases:
            if case not in os.environ.get('NERIO_CASE', case).split(','):
                continue
            ctx = browser.new_context(viewport={'width': width, 'height': 812}, color_scheme=theme,
                                      timezone_id='Asia/Dushanbe', service_workers='block')
            state = json.dumps({'version': 2, 'goals': goals, 'done': {}, 'hoursPerWeek': 6})
            ctx.add_init_script(f"""localStorage.setItem('theme', {json.dumps(theme)});
                localStorage.setItem('eligibility-profile', {json.dumps(json.dumps(answers))});
                localStorage.setItem('eligibility-route', {json.dumps(state)});""")

            def serve(route):
                if not route.request.url.startswith(origin):
                    route.abort()
                elif case == 'no-fit' and urlsplit(route.request.url).path == '/data/index.json':
                    # Фикстура из одной настоящей карточки: её условия и даты не подменяем.
                    route.fulfill(json={**catalogue, 'programs': [bit]})
                else:
                    route.continue_()

            ctx.route('**/*', serve)
            page = ctx.new_page()
            seen, errors = [], []
            page.on('request', lambda request: seen.append(urlsplit(request.url).path))
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.clock.set_fixed_time(instant)
            page.goto(origin + '/#week')
            expect(page.locator('html')).to_have_attribute('data-theme', theme)
            panel = page.locator(f'#today [data-plan-edge="{case}"]')
            if case not in ('grant-supplements', 'geo-none', 'geo-match', 'invalid-birth'):
                expect(panel).to_be_visible()
            if case == 'geo-none':
                intro = page.locator('[data-choose-geography="no-exact-match"]')
                expect(intro).to_contain_text('Германия, Япония')
                expect(page.locator('#today h2')).to_contain_text('нет точных совпадений')
                outside = page.locator('[data-choose-elsewhere]')
                expect(outside).to_be_visible()
                expect(outside).to_contain_text('в других странах')
                intro.get_by_role('link', name='Измени страны поиска').click()
                expect(page.locator('#priority-countries')).to_be_focused()
                expect(page.locator('#priority-countries [data-value="DE"]')).to_have_attribute('aria-pressed', 'true')
            elif case == 'geo-match':
                intro = page.locator('[data-choose-geography="matches"]')
                expect(intro).to_contain_text('Китай')
                expect(page.get_by_role('link', name=re.compile('Duke Kunshan')).first).to_be_visible()
                expect(page.locator('[data-choose-elsewhere]')).to_have_count(0)
                intro.get_by_role('link', name='Сравни программы в выбранных странах').click()
                expect(page.locator('#program-body h2')).to_have_text('Китай')
            elif case == 'invalid-birth':
                expect(page.locator('[data-plan-edge="conflict"]')).to_contain_text('Проверь дату рождения: год от')
                expect(page.locator('[data-choose-geography]')).to_have_count(0)
            elif case in ('empty', 'conflict'):
                expect(page.locator('#today .today-now')).to_have_count(0)
                expect(page.locator('#today [data-week-first-paint]')).to_have_count(0)
                expect(panel.get_by_role('link', name='Открыть анкету')).to_have_attribute('href', '#profile')
                expect(panel).to_contain_text('Выбранные программы и отметки сохранены')
                expect(panel).to_contain_text('число лет школы' if case == 'empty' else 'лет от рождения меньше')
                if case == 'conflict':
                    panel.get_by_role('link', name='Открыть анкету').click()
                    expect(page.locator('[name="birthDate"]')).to_have_attribute('aria-invalid', 'true')
            elif case == 'closed-cycle':
                expect(panel).to_contain_text('2028 — ориентир для подготовки')
                expect(panel).to_contain_text('Сайт не подтверждает открытие')
                expect(panel.locator('ol li')).to_have_count(3)
                expect(page.locator('#today .today-now')).to_have_count(0)
                next_cycle = panel.get_by_role('link', name=re.compile('^Проверь следующий набор:'))
                expect(next_cycle).to_have_attribute('href',
                    panel.get_by_role('link', name=re.compile('Официальные условия')).first.get_attribute('href'))
                expect(panel.get_by_role('link', name=re.compile('Официальные условия')).first).to_have_attribute('href', re.compile(r'^https://'))
                expect(page.locator('#today [data-week-first-paint]')).to_have_count(0)
            elif case == 'grant-supplements':
                card = page.locator('#today .today-now')
                expect(card).to_contain_text('Сверь обязательный комплект гранта')
                expect(card).to_contain_text('эссе, рекомендацию и CSS Profile')
                expect(card.locator('[data-week-why="grant-supplements"]')).to_contain_text('не заменяет')
                card.get_by_text('Подробнее', exact=True).click()
                expect(card.get_by_role('link', name='Условия на сайте вуза')).to_have_attribute(
                    'href', 'https://www.hult.edu/undergraduate/admissions/hult-scholar-grant/')
                assert 'подай заявку' not in card.locator('.today-now-title').inner_text()
                card.get_by_role('button', name='Готово', exact=True).click()
                state_after = page.evaluate("JSON.parse(localStorage.getItem('eligibility-route'))")
                goal = 'hult-boston-scholar-grant'
                assert state_after.get('statuses', {}).get(goal, {}).get('status') != 'submitted'
                assert f'apply:{goal}' not in state_after.get('done', {})
                assert any(task['done'] for week in state_after['weekPlan'].values() for task in week
                           if task['taskId'].endswith(f':apply:{goal}'))
            else:
                expect(panel).to_contain_text('IELTS от 6')
                expect(panel).to_contain_text('не гарантия')
                expect(panel.get_by_role('link', name=re.compile('Beijing Institute'))).to_have_attribute('href', '#program/bit')
            assert not [path for path in seen if path.startswith('/api/') and path != '/api/account'], seen
            assert page.evaluate('document.documentElement.scrollWidth === innerWidth')
            assert not errors, errors
            print(f'PASS {width} {theme}: {case}', flush=True)
            ctx.close()
    browser.close()
