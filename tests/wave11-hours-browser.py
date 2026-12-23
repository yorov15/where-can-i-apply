"""Chromium: NERIO_CHROMIUM=/path/to/chromium python tests/wave11-hours-browser.py."""
from functools import partial
from http.server import SimpleHTTPRequestHandler
from pathlib import Path
from threading import Thread
from urllib.parse import urlsplit
import os

from playwright.sync_api import expect, sync_playwright

from local_server import LocalServer

root = Path(os.getenv("NERIO_SITE", Path(__file__).resolve().parents[1]))


class Site(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/api/account":
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(b'{"enabled":false,"user":null}')
        elif path == "/_vercel/insights/script.js":
            self.send_response(204)
            self.end_headers()
        else:
            super().do_GET()


fixture = """theme => {
    if (localStorage.getItem('wave11-hours-fixture')) return;
    localStorage.setItem('theme', theme);
    localStorage.setItem('eligibility-profile', JSON.stringify({
      citizenship:'TJ', schoolCountry:'TJ', schoolYears:11, grade:11, graduationYear:2027,
      languageTests:[{test:'IELTS',score:7}],
    }));
    localStorage.setItem('eligibility-route', JSON.stringify({
      version:2, goals:['kaist','toronto','icu-japan','kyoto-iup'],
      done:{}, hoursPerWeek:3, examDates:{ielts:'2027-01-07'},
      weekPlan:{'2026-W52':[
        {taskId:'already-a', title:'Собери папки', kind:'action', minutes:90, done:true},
        {taskId:'already-b', title:'Разбери условия', kind:'action', minutes:75, done:true}
      ]}
    }));
    localStorage.setItem('wave11-hours-fixture','1');
}"""


def check(browser, origin, width, theme):
    context = browser.new_context(viewport={"width": width, "height": 812}, color_scheme=theme,
                                  timezone_id="Asia/Dushanbe", service_workers="block")
    context.add_init_script(f"({fixture})({theme!r})")
    context.route("**/*", lambda route: route.continue_() if route.request.url.startswith(origin) else route.abort())
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.clock.set_fixed_time("2026-12-21T07:00:00Z")
    page.goto(origin + "/#week")
    inspect = "() => JSON.parse(localStorage.getItem('eligibility-route'))"
    form = page.locator("[data-week-hours]")
    select = form.get_by_label("Часов в неделю")
    expect(page.locator("html")).to_have_attribute("data-theme", theme)
    expect(select).to_have_value("3")
    assert select.locator("option").evaluate_all("items => items.map(x => x.value)") == ["3", "6", "10", "15"]
    page.locator("[data-fold=settings] > summary").click()
    expect(form.get_by_role("status")).to_contain_text("180 мин")
    outside = form.locator("[data-week-hours-outside]")
    expect(outside).to_be_visible()
    outside.locator("summary").click()
    expect(outside.locator("li").first).to_be_visible()
    expect(outside).to_contain_text("по оценке")
    small = page.evaluate(inspect)
    small_rows = small["weekPlan"]["2026-W52"]
    assert sum(row["minutes"] for row in small_rows if not row["done"]) <= 15

    for hours in [6, 10, 15]:
        select.select_option(str(hours))
        assert page.evaluate(inspect)["hoursPerWeek"] != hours, "Selection applies only on confirmation"
        form.get_by_role("button", name="Применить").click()
        expect(form.get_by_role("status")).to_contain_text(f"На эту неделю: {hours * 60} мин")
        expect(select).to_be_focused()
        state = page.evaluate(inspect)
        rows = state["weekPlan"]["2026-W52"]
        assert state["hoursPerWeek"] == hours
        assert sum(row["minutes"] for row in rows if not row["done"]) <= hours * 60 - 165
        assert {"already-a", "already-b"} <= {row["taskId"] for row in rows if row["done"]}
    assert len([row for row in rows if not row["done"]]) > len([row for row in small_rows if not row["done"]])

    page.reload()
    page.locator("[data-fold=settings] > summary").click()
    expect(select).to_have_value("15")
    expect(form.get_by_role("status")).to_contain_text("900 мин")
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
    assert not errors, errors
    context.close()
    print(f"PASS {width} {theme}: 3/6/10/15, очередь, не вошедшие дела, фокус и повторный вход", flush=True)


expect.set_options(timeout=20000)
with LocalServer(("127.0.0.1", 0), partial(Site, directory=root)) as server, sync_playwright() as playwright:
    Thread(target=server.serve_forever, daemon=True).start()
    origin = f"http://127.0.0.1:{server.server_address[1]}"
    browser = playwright.chromium.launch(executable_path=os.getenv("NERIO_CHROMIUM"), headless=True,
        args=["--no-sandbox", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"])
    for width, theme in [(375, "light"), (375, "dark"), (1280, "light"), (1280, "dark")]:
        check(browser, origin, width, theme)
    browser.close()
