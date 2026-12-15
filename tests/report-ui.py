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
    form.locator("[name=name]").press("Control+Enter")

    report = page.locator("#feeReport")
    page.uncheck("#feeReportDue")
    for mode in ("full", "compact"):
        page.select_option("#feeReportMode", mode)
        assert report.locator(".ty").count() == int(mode == "full")
        page.evaluate("window.dispatchEvent(new Event('beforeprint'))")
        assert page.locator("#printArea").inner_html() == report.inner_html()
        page.evaluate("window.dispatchEvent(new Event('afterprint'))")
        assert not page.locator("#printArea").inner_html()

    page.evaluate("go('fcalc')")
    form.locator("[name=name]").fill("معاملة معدلة")
    form.locator("[data-fact=save]").click()
    page.evaluate("go('freport')")
    assert "معاملة معدلة" in report.inner_text()
    page.locator("#feeReportBox [data-fact=save]").click()
    saved = page.evaluate("JSON.parse(localStorage.getItem('pc.fees.v1'))")
    assert len(saved) == 1 and saved[0]["id"] not in report.inner_html()

    page.evaluate("go('fcalc')")
    form.locator("label.type").filter(has=page.locator("[value=new]")).click()
    form.locator("[name=name]").fill("")
    form.locator("#findLawyer").fill("معدلة")
    form.locator("#lawyerMatches button").click()
    assert form.locator("[name=name]").input_value() == "معاملة معدلة"
    form.locator("[name=joinDate] + .date-shortcuts button").first.click()
    assert form.locator("[name=joinDate]").input_value() == page.evaluate("new Date().toLocaleDateString('sv-SE')")
    form.locator("[name=birthDate]").fill("1985-01-01")
    form.locator("[name=joinDate]").fill("2018-01-01")
    form.locator("[name=annFrom]").fill("2018")
    form.locator("[name=annTo]").press("Tab")
    assert form.locator("[data-ys=c2018]").count() == 1
    form.locator("[data-ys=c2018]").select_option("paid")
    form.locator("[data-reason=c2018]").fill("إضبارة أخرى")
    form.locator("[data-ys=c2019]").select_option("cancel")
    form.locator("[data-ys=b2026]").select_option("exempt")
    form.locator("[data-reason=b2026]").fill("قرار الفرع")
    form.locator("[data-is]").first.select_option("exempt")
    form.locator("[data-reason]").first.fill("قرار خاص")
    page.locator("#rptInfo summary").click()
    form.locator("[name=notes]").fill("ملاحظة عامة")
    form.locator("[type=submit]").click()
    assert "قرار خاص" in report.inner_text() and "قرار الفرع" in report.inner_text()
    assert "ملاحظة عامة" in report.locator(".final ~ .note").last.inner_text()
    assert "سنوية سنة القيد 2018" not in report.inner_text()
    page.select_option("#feeReportMode", "full")
    page.uncheck("#feeReportDue")
    assert report.inner_text().count("سنوية سنة القيد 2018") == 1
    assert report.inner_text().count("إضبارة أخرى") == 1
    assert report.locator(".ty tbody tr").first.inner_text().startswith("2019")
    assert "2018" not in report.locator(".ty").inner_text()

    page.evaluate("go('fcalc')")
    form.locator(".fee-party details summary").first.click()
    form.locator("[data-start]").first.select_option("2019")
    form.locator("[data-end]").first.select_option("2021")
    form.locator("[data-bulk]").first.click()
    assert form.locator("[data-ys=c2019]").input_value() == "cancel"
    assert form.locator("[data-ys=c2020]").input_value() == "paid"
    assert form.locator("[data-ys=c2021]").input_value() == "paid"
    assert form.locator("[data-ys=c2022]").input_value() == "due"
    assert form.locator("[data-ys=b2026]").input_value() == "exempt"
    form.locator("[data-undo-fees]").click()
    assert form.locator("[data-ys=c2020]").input_value() == "due"
    assert form.locator("[data-ys=c2019]").input_value() == "cancel"
    for width in (320, 390, 768, 1280):
        page.set_viewport_size({"width": width, "height": 850})
        assert form.locator("#feeRemaining").evaluate("el => el.scrollWidth <= el.clientWidth + 1")
    page.evaluate("window.print = () => window.dispatchEvent(new Event('beforeprint'))")
    form.locator("[data-fact=quickPrint]").click()
    assert page.locator("#printArea").inner_html() == report.inner_html()
    page.evaluate("window.dispatchEvent(new Event('afterprint'))")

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
