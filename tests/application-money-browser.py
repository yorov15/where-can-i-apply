"""Проверка входа #week без полной сборки: подставляем те же проекции сборщика."""
import json
import os
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

from local_server import LocalServer

root = Path(os.environ.get("NERIO_SITE", Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(root))
from tools.build import conditions_entry, conditions_text, details_text  # noqa: E402
from tools.fee_waivers import attach_fee_waivers, load_fee_waivers  # noqa: E402


goals = ["mit", "cuhk", "uca"]
details = json.loads((root / "data/details.json").read_text(encoding="utf-8"))
attach_fee_waivers(details, load_fee_waivers(root))
payloads = {"/data/details.json": details_text(details), "/api/account": '{"enabled":false,"user":null}'}
for goal in goals:
    program = json.loads((root / "data/programs" / f"{goal}.json").read_text(encoding="utf-8"))
    payloads[f"/data/conditions/{goal}.json"] = conditions_text(conditions_entry(program, root))


class Site(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/_vercel/insights/script.js":
            self.send_response(204)
            self.end_headers()
        elif path in payloads:
            body = payloads[path].encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=UTF-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        else:
            super().do_GET()


with LocalServer(("127.0.0.1", 0), partial(Site, directory=root)) as server, sync_playwright() as p:
    Thread(target=server.serve_forever, daemon=True).start()
    origin = f"http://127.0.0.1:{server.server_address[1]}"
    browser = p.chromium.launch(executable_path=os.getenv("NERIO_CHROMIUM"), headless=True,
        args=["--no-sandbox", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"])
    profile = {"citizenship":"TJ","schoolCountry":"TJ","birthDate":"2009-06-25","schoolYears":11,
               "graduationYear":2027,"languageTests":[{"test":"IELTS","score":7}]}
    for width, theme in [(375, "light"), (375, "dark"), (1280, "light"), (1280, "dark")]:
        ctx = browser.new_context(viewport={"width":width,"height":812}, color_scheme=theme,
                                  timezone_id="Asia/Dushanbe", service_workers="block")
        state = {"version":2,"goals":goals,"done":{},"hoursPerWeek":6,"planBudgetUsd":0}
        ctx.add_init_script(f"""localStorage.setItem('eligibility-profile', JSON.stringify({json.dumps(profile)}));
                localStorage.setItem('eligibility-route', JSON.stringify({json.dumps(state)}));""")
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.clock.set_fixed_time("2026-12-18T06:00:00Z")
        page.goto(origin + "/#week")
        courses = page.locator("[data-plan-courses]")
        expect(courses).to_be_visible()
        courses.locator("summary").first.click()
        course_section = courses.locator("details").filter(has=page.locator("[data-application-money]")).first
        course_section.get_by_text("Деньги на подачу", exact=True).click()
        course = page.locator("[data-application-money]")
        expect(course.get_by_text("Если денег на подачу нет", exact=True)).to_be_visible()
        month = course.locator('[data-money-month="2027-01"]')
        heading = month.locator("summary")
        expect(heading).to_contain_text("500\u00a0гонконгских долл.")
        expect(heading).to_contain_text("75\u00a0долл. США")
        heading.click()
        expect(course.get_by_role("link", name="Официальные условия снятия взноса").first).to_have_attribute(
            "href", "https://mitadmissions.org/help/faq/how-much-is-the-application-fee/")
        undated = course.locator('[data-money-month="unknown"]')
        undated.locator("summary").click()
        expect(undated.get_by_text("Сумма не опубликована", exact=False).first).to_be_visible()
        expect(undated.get_by_text("Онлайн-прокторинг:", exact=False).first).to_contain_text("38\u00a0долл. США")
        expect(undated.get_by_text("Замена экзамена:", exact=False).first).to_be_visible()
        assert not errors, errors
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        print(f"PASS #week {width}px {theme}: два бюджета в разных валютах, освобождение, нулевая стратегия", flush=True)
        ctx.close()
    browser.close()
