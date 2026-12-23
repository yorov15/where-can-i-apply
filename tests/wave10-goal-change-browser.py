"""NERIO_CHROMIUM=/path/to/chromium python tests/wave10-goal-change-browser.py."""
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
    if (localStorage.getItem('wave10-fixture')) return;
    localStorage.setItem('theme', theme);
    localStorage.setItem('eligibility-profile', JSON.stringify({
      citizenship:'TJ', schoolCountry:'TJ', schoolYears:11, grade:11, graduationYear:2027,
      languageTests:[{test:'IELTS',score:7}],
    }));
    localStorage.setItem('eligibility-route', JSON.stringify({
      version:2, goals:['icu-japan','kyoto-iup'], done:{'doc:transcript':'2026-12-19'},
      hoursPerWeek:4, scores:{ielts:[{date:'2026-12-19',overall:7,mock:true}]},
      examDates:{ielts:'2027-01-07'},
      applications:{version:1, decisions:[],materials:[{
        id:'essay-1', goalId:'icu-japan', createdOn:'2026-12-19', submittedVersionId:null,
        versions:[{id:'v1',number:1,kind:'essay',title:'Черновик ICU',text:'Мой собственный пример',references:[],savedOn:'2026-12-19'}]
      }]}
    }));
    localStorage.setItem('wave10-fixture','1');
}"""

# This is a navigation/retention test, not the performance benchmark.
expect.set_options(timeout=20000)

with LocalServer(("127.0.0.1", 0), partial(Site, directory=root)) as server, sync_playwright() as playwright:
    Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_address[1]}"
    browser = playwright.chromium.launch(executable_path=os.getenv("NERIO_CHROMIUM"), headless=True,
        args=["--no-sandbox", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"])
    for width, theme in [(375, "light"), (375, "dark"), (1280, "light"), (1280, "dark")]:
        ctx = browser.new_context(viewport={"width": width, "height": 812}, color_scheme=theme,
            timezone_id="Asia/Dushanbe", service_workers="block")
        ctx.add_init_script(f"({fixture})({theme!r})")
        ctx.route("**/*", lambda route: route.continue_() if route.request.url.startswith(base) else route.abort())
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.clock.set_fixed_time("2026-12-21T07:00:00Z")
        page.goto(base + "/#route/applications")
        expect(page.locator("html")).to_have_attribute("data-theme", theme)
        expect(page.get_by_text("Что может помешать", exact=False)).to_be_visible()
        expect(page.locator("[data-balance^='country:']")).to_contain_text("Япония")
        goal = page.locator("[data-goal='icu-japan']")
        goal.locator(":scope > summary").click()
        goal.get_by_text("Ещё", exact=True).click()
        picker = goal.locator("[data-replace-goal]")
        picker.locator(":scope > summary").click()
        expect(picker.get_by_role("button", name="Подтвердить замену")).to_be_disabled()
        picker.get_by_role("searchbox").fill("Toronto")
        picker.get_by_role("combobox").select_option("toronto")
        # No switch on typing or selecting.
        assert page.evaluate("JSON.parse(localStorage.getItem('eligibility-route')).goals[0]") == "icu-japan"
        picker.get_by_role("button", name="Подтвердить замену").click()
        expect(page.locator("[data-goal-change]")).to_contain_text("University of Toronto")
        expect(page.locator("[data-goal-change]")).to_contain_text("International Christian University")
        data = page.evaluate("JSON.parse(localStorage.getItem('eligibility-route'))")
        assert data["goals"] == ["toronto", "kyoto-iup"]
        assert data["examDates"]["ielts"] == "2027-01-07" and data["scores"]["ielts"][0]["overall"] == 7
        assert data["done"]["doc:transcript"] == "2026-12-19"
        assert data["applications"]["materials"][0]["goalId"] == "icu-japan"
        assert "toronto" not in data["statuses"]
        assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
        page.reload()
        summary = page.locator("[data-goal-change]")
        expect(summary).to_be_visible()
        summary.locator("details > summary").click()
        summary.get_by_role("link", name="Открыть материалы и ответы в «Заявках»").click()
        archived = page.locator("[data-application-goal='icu-japan']")
        archived.locator(":scope > summary").click()
        expect(archived).to_contain_text("Записи сохранены в архиве")
        expect(archived.get_by_text("Черновик ICU")).to_be_visible()
        page.goto(base + "/#week")
        page.locator("[data-goal-change]").get_by_role("button", name="Понятно").click()
        expect(page.locator("[data-goal-change]")).to_have_count(0)
        page.reload()
        expect(page.locator("[data-goal-change]")).to_have_count(0)
        assert not errors, errors
        print(f"PASS {width} {theme}: баланс, явная замена, архив и сохранение после reload")
        ctx.close()
    browser.close()
