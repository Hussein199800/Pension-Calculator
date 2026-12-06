"""Run against a local copy, with Python Playwright and Chromium installed."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from shutil import which
from threading import Thread

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]


def check_report(browser, url):
    page = browser.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("https://**/*", lambda route: route.abort())
    page.goto(url + "/#fcalc")
    page.locator("#loginUser").fill("admin")
    page.locator("#loginPass").fill("1234")
    page.locator("#loginForm [type=submit]").click()
    form = page.locator("#feeForm")
    form.locator("[name=name]").fill("اختبار الطباعة")
    for kind in ("annualOnly", "new"):
        form.locator("label.type").filter(has=page.locator(f"[value={kind}]")).click()
    form.locator("[name=annFrom]").fill("2026")
    form.locator("[name=annTo]").fill("2026")
    form.locator("[type=submit]").click()

    report = page.locator("#feeReport")
    for mode in ("full", "compact"):
        page.select_option("#feeReportMode", mode)
        assert report.locator(".ty").count() == int(mode == "full")
        page.evaluate("window.dispatchEvent(new Event('beforeprint'))")
        assert page.locator("#printArea").inner_html() == report.inner_html()
        page.evaluate("window.dispatchEvent(new Event('afterprint'))")
        assert not page.locator("#printArea").inner_html()

    # Check that every section can be entered at both desktop and phone widths.
    for width in (1280, 390):
        page.set_viewport_size({"width": width, "height": 800})
        for section in page.locator("#sideNav [data-sec]").evaluate_all(
            "buttons => buttons.map(b => b.dataset.sec)"
        ):
            page.evaluate("section => go(section)", section)
            assert page.locator(f'[data-page="{section}"]').is_visible()
    assert not errors, errors


if __name__ == "__main__":
    handler = partial(SimpleHTTPRequestHandler, directory=ROOT)
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(executable_path=which("chromium"))
                check_report(browser, f"http://127.0.0.1:{server.server_port}")
                browser.close()
        finally:
            server.shutdown()
