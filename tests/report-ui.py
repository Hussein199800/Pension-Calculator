"""Run against a local copy, with Python Playwright and Chromium installed."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from shutil import which
from threading import Thread

from playwright.sync_api import sync_playwright


ROOT = Path(__file__).resolve().parents[1]


def check_inline_waivers(browser, url):
    page = browser.new_page(viewport={"width":360, "height":800})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script("""localStorage.setItem("pc.feesDraft.v1", JSON.stringify({
        name:"اختبار الإعفاء", scope:"both", kinds:["new","traineeToMaster"],
        joinDate:"2023-05-28", ageMode:"direct", ageDirect:"30", status:"other",
        statusYear:"2026", masterDate:"2026-01-08"}))""")
    page.goto(url + "/#fcalc")
    page.fill("#loginUser","admin")
    page.fill("#loginPass","1234")
    page.click("#loginForm [type=submit]")
    page.fill('#feeForm [name=fatherName]', 'وليد <اختبار>')
    assert page.locator('#exemptBox > section').evaluate_all('els=>els.map(e=>e.id)') == ['operation-new','operation-traineeToMaster']
    assert page.input_value('#operation-new [name=joinDate]') == "2023-05-28"
    assert page.input_value('#operation-traineeToMaster [name=masterDate]') == "2026-01-08"
    annual = page.locator('#feeForm [name=kinds][value=annualOnly]')
    annual.check()
    assert page.locator('#operation-annualOnly #annualWaivers').count() == 1
    start = page.locator('#operation-annualOnly [name=annFrom]')
    end = page.locator('#operation-annualOnly [name=annTo]')
    assert start.is_visible() and start.input_value() == "2024" and end.input_value() == "2026"
    start.fill("2023")
    start.press("Tab")
    assert start.input_value() == "2024"
    assert page.locator('[data-ys=c2023]').count() == 1
    start.fill("2025")
    end.fill("2025")
    end.press("Tab")
    assert page.locator('[data-ys=c2024]').count() == 0 and page.locator('[data-ys=c2026]').count() == 0
    assert page.locator('[data-ys=c2023]').count() == 1
    start.fill("")
    start.press("Tab")
    end.fill("")
    end.press("Tab")
    assert start.input_value() == "2024" and end.input_value() == "2026"
    assert 'سنة القيد' in page.inner_text('#annualWaivers option[value="2023"]')
    assert page.locator('#operation-annualOnly .op-number bdi').inner_text() == "3"
    assert page.locator('#operation-annualOnly .op-title').inner_text().startswith('رسوم سنوية')
    annual.uncheck()
    assert page.input_value('#operation-new [name=ageDirect]') == "30"
    assert page.input_value('#operation-traineeToMaster [name=masterDate]') == "2026-01-08"
    for kind, fund, reason in [("new","branch","قرار القيد"),("traineeToMaster","central","قرار النقل")]:
        block = page.locator(f'#operation-{kind} .ex-row [data-ek={kind}]')
        block.locator('[data-ef=reason]').fill(reason)
        block.locator(f'[data-ef={fund}]').check()
    assert page.locator('[data-ys=c2023]').input_value() == 'due'
    page.select_option('[data-pick-year]', '2025')
    page.check('[data-waive-year=c2025]')
    page.fill('[data-year-reason=c2025]', 'قرار سنوي')
    assert page.input_value('[data-reason=c2025]') == 'قرار سنوي'
    assert page.input_value('[data-ys=c2025]') == 'exempt'
    assert page.input_value('[data-ys=c2024]') == 'due'
    assert page.inner_text('#statementAmount bdi') == page.inner_text('#feeRemaining .due-banner strong').split()[0]
    page.click('#statementAmount')
    assert page.locator('#feeRemaining').bounding_box()['y'] < 800
    page.click('#sectionTabs [data-go=fcases]')
    page.click('#sectionTabs [data-go=fcalc]')
    assert page.input_value('[data-reason=c2025]') == 'قرار سنوي'
    page.select_option('[data-pick-year]', '2026')
    page.select_option('[data-ys=b2026]', 'paid')
    assert not page.locator('[data-waive-year=b2026]').count()
    page.select_option('[data-ys=b2026]', 'due')
    page.check('[data-waive-year=b2026]')
    page.uncheck('[data-waive-year=b2026]')
    assert page.input_value('[data-ys=b2026]') == 'due'
    page.click('#feeForm [data-fact=save]')
    page.evaluate("go('fcases')")
    page.locator('[data-fopen]').first.click()
    assert page.is_checked('[data-ek=new] [data-ef=branch]')
    assert page.is_checked('[data-ek=traineeToMaster] [data-ef=central]')
    page.select_option('[data-pick-year]', '2025')
    assert page.input_value('[data-year-reason=c2025]') == 'قرار سنوي'
    page.evaluate("document.querySelector('#feeForm').requestSubmit()")
    for kind, reason in [('new','قرار القيد'),('traineeToMaster','قرار النقل'),('annualOnly','قرار سنوي')]:
        assert reason in page.inner_text(f'#feeReport [data-waiver={kind}]')
    for mode in ['compact','full']:
        page.check(f'#feeReportMode [value={mode}]')
        assert page.inner_text('#feeReport .father-name strong') == 'وليد <اختبار>'
        assert page.inner_text('#feeReport').count('اسم الأب') == 1
    assert not errors, errors
    page.close()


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
        page.check(f'#feeReportMode [value={mode}]')
        assert "اسم الأب" not in report.inner_text()
        assert bool(report.locator(".ty").count()) == (mode == "full")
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
    for kind, text in [('new','قرار خاص'),('annualOnly','قرار الفرع')]:
        assert text in form.locator(f'#feeRemaining [data-waiver="{kind}"]').inner_text()
    page.locator("#rptInfo summary").click()
    form.locator("[name=notes]").fill("ملاحظة عامة")
    form.locator("[type=submit]").click()
    assert "قرار خاص" in report.inner_text() and "قرار الفرع" in report.inner_text()
    for kind, text in [('new','قرار خاص'),('annualOnly','قرار الفرع')]:
        line = report.locator(f'.waivers .waiver-row [data-waiver="{kind}"]')
        assert text in line.inner_text()
        if kind == 'annualOnly': assert '2026' in line.inner_text() and 'الفرع' in line.inner_text()
    assert "ملاحظة عامة" in report.locator(".final ~ .note").last.inner_text()
    assert "سنوية سنة القيد 2018" not in report.inner_text()
    page.check('#feeReportMode [value=full]')
    page.uncheck("#feeReportDue")
    assert report.inner_text().count("سنوية سنة القيد 2018") == 1
    assert report.inner_text().count("إضبارة أخرى") == 1
    assert report.locator(".tc .year-title + tr").first.inner_text().startswith("2019")
    assert not any("2018" in row for row in report.locator(".year-title ~ .item").all_inner_texts())
    assert 'قرار الفرع' in report.locator('.waivers [data-waiver=annualOnly]').inner_text()
    assert 'قرار خاص' in report.locator('.waivers [data-waiver=new]').inner_text()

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


def check_batch(browser, url):
    page = browser.new_page(viewport={"width":390, "height":850})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("https://**/*", lambda route: route.abort())
    page.goto(url + "/#fcalc")
    page.fill("#loginUser","admin")
    page.fill("#loginPass","1234")
    page.click("#loginForm [type=submit]")
    page.click("#batchPanel summary")
    assert not page.locator("#batchDate").count()
    def upload(rows, column="تاريخ الانتساب", duplicate=False):
        page.evaluate("""([rows,column,duplicate]) => {
            const data = XLSXIO.build([{name:'دفعة', rows:[['الاسم','العمر',column,'رقم الإضبارة',duplicate?'تاريخ القيد':'العمليات','من سنة','إلى سنة','تاريخ النقل للأساتذة'], ...rows]}]);
            const transfer = new DataTransfer();
            transfer.items.add(new File(data, 'example.xlsx'));
            const input = document.querySelector('#batchFile');
            input.files = transfer.files;
            return input.onchange();
        }""", [rows,column,duplicate])
        assert not errors, errors
    upload([["ناقص", ""],["تاريخ خاطئ", 30, "2027-02-30"]])
    assert page.is_hidden("#batchSave")
    upload([["أول",30,"2027-01-15"],["ثان",32,""]])
    assert page.is_hidden("#batchSave") and "الصف 3" in page.inner_text("#batchInfo")
    assert "تاريخ الانتساب ناقص" in page.inner_text("#batchInfo")
    upload([["تاريخ خاطئ",30,"2027-02-30"]])
    assert page.is_hidden("#batchSave")
    upload([["عمودان",30,"2027-01-15","","2026-01-15"]], duplicate=True)
    assert page.is_hidden("#batchSave") and "أكثر من عمود" in page.inner_text("#batchInfo")
    upload([["اختبار الجهة",30,"2027-01-15"]])
    amounts = {}
    for fund in ("central", "branch", "both"):
        page.click(f'#batchScope label[data-fund="{fund}"]')
        amounts[fund] = int(page.inner_text("#batchPreview td.n b").replace(",", ""))
        assert page.inner_text("#batchPreview bdi") == "15/1/2027"
    assert amounts["central"] + amounts["branch"] == amounts["both"]
    rows = [[f"منتسب تجريبي {i}", 27 + i % 24, "2027-01-20", f"ف{i}"] for i in range(100)]
    rows[0][1:3] = ["٣٠", "21/01/2027"]
    rows[1][2] = "٢٢/٠١/٢٠٢٧"
    rows[2][2] = 46410.5  # Excel date with time
    upload(rows + [rows[0]], "تاريخ القيد")
    assert page.inner_text("#batchSave") == "حفظ 100 معاملة", page.inner_text("#batchInfo")
    assert page.evaluate("document.documentElement.scrollWidth") <= 390
    page.click("#batchSave")
    page.wait_for_selector("#feeCasesList .case-row")
    assert page.locator("#feeCasesList .case-row").count() == 100
    assert page.evaluate("""() => JSON.parse(localStorage.getItem('pc.fees.v1')).slice(0,3).map(c=>c.joinDate)""") == [
        '2027-01-21','2027-01-22','2027-01-23']
    assert page.evaluate("""() => JSON.parse(localStorage.getItem('pc.fees.v1')).every(c => {
        const ref = FeesCalc.compute({...c,batch:null,joinDate:'2026-01-01',statusYear:'2026'});
        const live = FeesCalc.compute(c);
        return ref.total === c.savedTotal && live.centralTotal === ref.centralTotal &&
            live.branchTotal === ref.branchTotal && live.years.length === 1 && live.years[0].year === 2027;
    })""")
    page.locator("[data-frep]").first.click()
    assert "21/1/2027" in page.inner_text("#feeReport")
    page.evaluate("go('fcalc')")
    page.select_option("[data-ys=c2027]", "paid")
    page.click('#feeForm [data-fact=save]')
    page.evaluate("go('fcases')")
    page.select_option("#feeSource","single")
    assert page.locator("#feeCasesList .case-row").count() == 0
    page.select_option("#feeSource","group")
    page.select_option("#feeBatch",index=1)
    assert page.locator("#feeCasesList .case-row").count() == 100
    with page.expect_download() as download:
        page.click("#batchExport")
    sheet = page.evaluate("""async data =>
        (await XLSXIO.read(new Uint8Array(data).buffer)).sheets[0].rows""",
        list(download.value.path().read_bytes()))
    assert len(sheet) == 101 and all(len(row) == 4 for row in sheet)
    assert sheet[1][1:3] == [30, "21/1/2027"]
    assert sheet[1][-1] == page.evaluate("FeesCalc.compute({kind:'new',scope:'both',ageMode:'direct',ageDirect:'30',joinDate:'2026-01-01',status:'other',statusYear:'2026'}).total") - 5000
    page.evaluate("go('fcalc')")
    upload(rows)
    assert page.is_hidden("#batchSave")
    # The import appends to existing local records without rewriting earlier cases.
    page.evaluate("""() => {
        localStorage.setItem('pc.cases.v1', JSON.stringify([{id:'p', name:'تقاعد'}]));
        localStorage.setItem('pc.feeSettings.v1', JSON.stringify({org:'فرع تجريبي'}));
        const old = JSON.parse(localStorage.getItem('pc.fees.v1'));
        old.push({id:'legacy',kind:'new',name:'فردي قديم',savedTotal:123});
        localStorage.setItem('pc.fees.v1',JSON.stringify(old));
    }""")
    snapshot = """() => ['pc.fees.v1','pc.cases.v1','pc.feeSettings.v1'].map(k => JSON.parse(localStorage.getItem(k)))"""
    previous = page.evaluate(snapshot)
    page.click("#batchPanel summary")
    page.check('#batchKinds [value=annualOnly]')
    page.fill("#batchTo","2026")
    mixed = [[f"اسم تجريبي {i}", 30, f"{2018+i%6}-01-01", f"ق{i}"] for i in range(50)]
    mixed += [
        ["تسديد سنوي", 47, "", "ف0", "رسوم سنوية", 2023, 2025],
        ["نقل وسنوي", 32, "", "م1", "نقل المتمرن إلى جدول الأساتذة + رسوم سنوية", 2026, 2026, "2026-01-05"],
        ["نقل فقط", "", "", "م2", "النقل من فرع إلى آخر"],
    ]
    upload([["خطأ",30,"2022-01-01","","عملية مجهولة"]])
    assert page.is_hidden("#batchSave")
    upload(mixed)
    assert page.inner_text("#batchSave") == "حفظ 53 معاملة", page.inner_text("#batchInfo")
    page.click("#batchSave")
    current = page.evaluate(snapshot)
    assert current[0][53:] == previous[0] and current[1:] == previous[1:]
    assert page.evaluate("""() => {
        const list = JSON.parse(localStorage.getItem('pc.fees.v1'));
        return list.slice(0,50).every((c,i) => {
            const single = FeesCalc.compute({kind:'new',scope:'both',ageMode:'direct',ageDirect:'30',
                joinDate:c.joinDate,status:'other',statusYear:'2026'});
            const r = FeesCalc.compute(c);
            return +c.annFrom === 2019+i%6 && r.years.length === 2027-(2018+i%6) && single.total === c.savedTotal &&
                r.years[0].year === 2018+i%6 && r.years.at(-1).year === 2026;
        }) && list[50].annOver45 && list[50].annTo === '2025' && list[51].kinds.length === 2;
    }""")
    page.locator("[data-frep]").first.click()
    assert "2018" in page.inner_text("#feeReport")
    for mode in ("full", "compact"):
        page.check(f'#feeReportMode [value={mode}]')
        html = page.inner_html("#feeReport")
        assert html.count("سنوية سنة القيد 2018") == 1
        assert "الرسم السنوي 2018" not in html
        assert all(word not in html for word in ["جماعي","فردي","دفعة","data-share-case", current[0][0]["batch"]["id"]])
    page.evaluate("go('fcases')")
    assert page.locator(".case-source.group").count() == 53
    page.locator("[data-share-case]").first.check()
    page.select_option("#feeSource","single")
    assert page.locator(".case-source.single").count() == 1
    page.click("#feeSelect")
    page.evaluate("""() => Object.defineProperty(navigator, 'share', {value: args => {window.testShare = args.text;}})""")
    page.click("#feeShare")
    assert page.locator("#sharePreview tbody tr").count() == 2
    assert page.locator("#sharePreview th").count() == 2
    page.click("#shareText")
    text = page.evaluate("window.testShare")
    assert "اسم تجريبي 0" in text and "فردي قديم" in text
    assert all(word not in text for word in ["ق0","جماعي","دفعة","اسم تجريبي 1","انتساب جديد"])
    page.check("#shareOp")
    with page.expect_download() as share_file:
        page.click("#shareExcel")
    shared = page.evaluate("""async data =>
        (await XLSXIO.read(new Uint8Array(data).buffer)).sheets[0].rows""",
        list(share_file.value.path().read_bytes()))
    assert len(shared) == 3 and shared[0] == ["الاسم","العملية","المتبقي ل.س"]
    assert shared[1][2] == current[0][0]["savedTotal"] and shared[2][2] == 123
    page.click(".modal [data-modal=cancel]")
    page.click("#feeUnselect")
    page.select_option("#feeSource","group")
    page.select_option("#feeBatch",index=1)

    page.evaluate("go('fcases')")
    page.locator("[data-fopen]").first.click()
    page.select_option("[data-ys=c2020]", "cancel")
    page.fill("[data-reason=c2020]", "تصحيح سنة")
    page.locator("#feeForm label.type").filter(has=page.locator("[value=traineeToMaster]")).click()
    page.fill("#feeForm [name=masterDate]", "2026-01-05")
    page.click("#feeForm [data-fact=save]")
    edited = page.evaluate(snapshot)
    changed = edited[0][0]
    assert edited[0][1:] == current[0][1:] and edited[1:] == current[1:]
    assert changed["id"] == current[0][0]["id"] and changed["batch"] == current[0][0]["batch"]
    assert "traineeToMaster" in changed["kinds"]
    assert changed["yearState"]["c2020"] == {"s":"cancel","reason":"تصحيح سنة"}
    assert changed["savedTotal"] == page.evaluate("c => FeesCalc.compute(c).total",changed)
    page.evaluate("go('fcases')")
    page.locator("[data-fopen]").first.click()
    assert page.input_value("[data-ys=c2020]") == "cancel"
    assert page.input_value("#feeForm [name=masterDate]") == "2026-01-05"
    page.fill("#feeForm [name=annTo]", "2010")
    page.click("#feeForm [data-fact=save]")
    assert page.evaluate(snapshot) == edited
    page.click("#batchPanel summary")
    upload(mixed)
    assert page.is_hidden("#batchSave")
    page.evaluate("localStorage.setItem('pc.fees.v1','invalid')")
    upload([["حماية",30,"2026-01-01"]])
    assert page.is_hidden("#batchSave") and page.evaluate("localStorage.getItem('pc.fees.v1')") == "invalid"
    assert not errors, errors
    page.close()


def check_batch_exceptions(browser, url):
    """Exceptions reach the saved record, its report and the reopened form with the same total."""
    page = browser.new_page(viewport={"width":390, "height":850})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.set_default_timeout(8000)
    page.route("https://**/*", lambda route: route.abort())
    page.goto(url + "/#fcalc")
    page.fill("#loginUser","admin")
    page.fill("#loginPass","1234")
    page.click("#loginForm [type=submit]")
    page.click("#batchPanel summary")
    head = ["الاسم","اسم الأب","رقم الإضبارة","تاريخ الانتساب","العمر","معفى من","سبب الإعفاء","مدفوع سابقاً","سنوات معفاة مركزية","بنود معفاة","ملاحظات","الجامعة"]
    def upload(rows):
        page.evaluate("""rows => {
            const transfer = new DataTransfer();
            transfer.items.add(new File(XLSXIO.build([{name:'كشف', rows}]), 'example.xlsx'));
            const input = document.querySelector('#batchFile');
            input.files = transfer.files;
            return input.onchange();
        }""", [head] + rows)
    # The empty template carries the exception columns and is refused until it holds names.
    with page.expect_download() as download:
        page.click("#batchTemplate")
    titles = page.evaluate("""async data => (await XLSXIO.read(new Uint8Array(data).buffer)).sheets.map(s => [s.name, s.rows[0]])""",
        list(download.value.path().read_bytes()))
    assert [name for name, _ in titles] == ["المعاملات","طريقة التعبئة","أمثلة","القوائم"]
    assert {"معفى من","سبب الإعفاء","مدفوع سابقاً","بنود معفاة","سنوات مدفوعة فرع"} <= set(titles[0][1])
    # Anything unreadable blocks the file, and the row that blocks it is listed first.
    upload([["سليم","","1","15/1/2026",30],["خطأ","","2","15/1/2026",30,"نعم"]])
    assert page.is_hidden("#batchSave") and "الصف 3" in page.inner_text("#batchInfo")
    assert "خطأ" in page.inner_text("#batchPreview tbody tr:first-child")
    # The same file number under another name is an error, never a silent skip.
    upload([["سليم","","1","15/1/2026",30],["غيره","","1","15/1/2026",30]])
    assert page.is_hidden("#batchSave") and "مستعمل باسم" in page.inner_text("#batchInfo")
    # Two people sharing a name, date and age are told apart by the father's name.
    upload([["محمد","علي","","15/1/2026",30],["محمد","حسن","","15/1/2026",30],["محمد","علي","","15/1/2026",30]])
    assert page.inner_text("#batchSave") == "حفظ 2 معاملة" and "الصفوف المكررة: 4" in page.inner_text("#batchInfo")
    rows = [["عادي","","11","15/1/2026",30],
        ["معفى فرع","","12","15/1/2026",30,"الفرع مع سنوية القيد","قرار"],
        ["مدفوع مركزي","","13","15/1/2026",30,"","","المركزية"],
        ["سنة وبند","","14","28/5/2023",30,"","خدمة","","2024","إضبارة وروب"]]
    upload(rows)
    assert page.is_visible("#batchSave") and page.is_hidden("#batchAgree")
    # A column the calculator does not know, or a note that mentions an exemption, needs consent.
    upload([rows[0] + ["","","","","","معفى بقرار","حلب"]] + rows[1:])
    assert page.is_hidden("#batchSave") and page.is_visible("#batchAgree")
    agree = page.inner_text("#batchAgreeList")
    assert "الجامعة" in agree and "معفى بقرار" in agree
    page.check("#batchAgreeBox")
    assert page.evaluate("document.documentElement.scrollWidth") <= 390
    page.click("#batchSave")
    page.wait_for_selector("#feeCasesList .case-row")
    saved = page.evaluate("JSON.parse(localStorage.getItem('pc.fees.v1')).map(c => [c.id, c.savedTotal])")
    assert [total for _, total in saved] == [61000, 35000, 31000, 35050 - 750 - 3000], saved
    for case, total in saved:
        page.evaluate("go('fcases')")
        page.click(f'[data-frep="{case}"]')
        assert page.inner_text("#feeReport .lead .v").replace(",", "").split()[0] == str(total)
    assert not errors, errors
    page.close()


def check_personal_view(browser, url):
    page = browser.new_page(viewport={"width":390,"height":844})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.set_default_timeout(6000)
    page.route("https://**/*", lambda route: route.abort())
    page.goto(url + "/#fcalc")
    page.fill("#loginUser", "admin")
    page.fill("#loginPass", "1234")
    page.click("#loginForm [type=submit]")
    for k,v in {"name":"اسم تجريبي طويل للمراجعة", "joinDate":"2026-02-15", "birthDate":"1995-01-01"}.items():
        page.fill(f'#feeForm [name="{k}"]',v)
    assert page.is_visible('#feeNotes')
    page.click('#feeRemaining .note-link')
    assert page.locator('#feeNotes').evaluate("el=>el===document.activeElement")
    page.fill("#feeForm [name=notes]", "ملاحظة أولى\nملاحظة ثانية")
    page.wait_for_selector("#feeRemaining .memo")
    page.wait_for_selector("#toasts .feedback")
    assert "المسودة" in page.inner_text("#toasts")
    amount = page.inner_text(".due-banner strong")
    page.click("#feeForm [data-fact=save]")
    assert "المعاملة" in page.inner_text("#toasts")
    data = """() => ['pc.fees.v1','pc.cases.v1','pc.settings.v1','pc.feeSettings.v1'].map(k=>localStorage.getItem(k))"""
    before = page.evaluate(data)
    page.click("#viewBtn")
    for field, value in [("scale","large"), ("density","tight"), ("start","fcases"), ("appearance","dark")]:
        page.select_option("#"+field, value)
    page.check("#still")
    page.click("#viewPanel .primary")
    assert page.inner_text(".due-banner strong") == amount
    for w in [320,390,768,1280]:
        page.set_viewport_size({"width":w,"height":850})
        assert page.evaluate("document.documentElement.scrollWidth") <= w
    page.click("#feeForm [type=submit]")
    assert page.inner_text("#feeReport .final .v") == amount
    page.select_option('[data-format=feeReport] select', "l")
    page.check('[data-format=feeReport] input')
    page.check('#feeReportMode [value=full]')
    assert page.locator("#feeReport .rpt.fs-l.economy").count() == 1
    page.click("[data-format=feeReport] button")
    page.keyboard.press("Escape")
    assert not page.locator(".reading").count()
    page.evaluate("window.dispatchEvent(new Event('beforeprint'))")
    assert page.inner_html("#printArea") == page.inner_html("#feeReport")
    assert page.evaluate(data) == before
    with page.expect_download() as exported:
        page.click('#feeReportBox [data-fact=download]')
    offline = browser.new_page(viewport={"width":320,"height":720}, offline=True)
    offline.set_content(exported.value.path().read_text())
    offline.evaluate("document.fonts.ready")
    assert offline.inner_text('.rpt .final .v') == amount
    assert offline.evaluate("document.documentElement.scrollWidth") <= 320
    assert "data:font/woff;base64," in offline.content()
    offline.close()
    for section, field in [('settings','#setOrg'),('fsettings','#fsOrg')]:
        page.evaluate("s => go(s)",section)
        page.fill(field,'مسودة إعدادات')
        page.evaluate("go('help')")
        page.evaluate("s => go(s)",section)
        assert page.input_value(field) == 'مسودة إعدادات'
    assert page.evaluate(data) == before
    page.evaluate("history.replaceState(null,'','/')")
    page.reload()
    page.wait_for_selector('[data-page="fcases"]')
    assert page.get_attribute("html","data-scale") == "large"
    page.keyboard.press("Control+k")
    page.fill("#jumpSearch","حاسبة الراتب")
    page.press("#jumpSearch","Enter")
    assert "انتقلت" in page.inner_text("#toasts")
    for k,v in {"name":"اختبار التقاعد","joinDate":"1992-01-01","birthDate":"1960-01-01",
                "retirementDate":"2026-01-01","serviceStart":"1992-01-01"}.items():
        page.fill(f'#caseForm [name="{k}"]',v)
    page.click("#caseForm [type=submit]")
    page.select_option('[data-format=report] select', "s")
    assert page.locator("#report .rpt.fs-s").count() == 1
    assert page.evaluate(data) == before
    page.click("#viewBtn")
    page.uncheck("#notices")
    page.click("#viewPanel .primary")
    page.evaluate("go('fcalc')")
    assert not page.locator("#toasts .feedback").count()
    page.evaluate("""() => {
        const set = Storage.prototype.setItem;
        Storage.prototype.setItem = function(k, v) {
            if (k === 'pc.feesDraft.v1') throw new Error('quota');
            return set.call(this, k, v);
        };
    }""")
    page.fill("#feeForm [name=name]", "تعديل تجريبي")
    page.wait_for_selector("#toasts .bad button")
    assert "المسودة" in page.inner_text("#toasts .bad")
    assert page.evaluate(data) == before
    assert not errors, errors
    page.close()


def check_home(browser, url):
    page = browser.new_page(viewport={"width":320,"height":720}, reduced_motion="reduce")
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.set_default_timeout(6000)
    page.route("https://**/*",lambda r:r.abort())
    page.add_init_script("""localStorage.setItem('pc.cases.v1',JSON.stringify([{name:'أحمد',fileNo:'123',type:'ordinary',id:'p1',phone:'777',savedAt:'2025-04-11'}]));
    localStorage.setItem('pc.fees.v1',JSON.stringify([{name:'أحمد',fileNo:'456',kinds:['new'],scope:'both',id:'f1',motherName:'ليلى',savedAt:'2025-06-20'}]));
    localStorage.setItem('pc.draft.v1',JSON.stringify({name:'مسودة',type:'ordinary'}))""")
    page.goto(url)
    page.fill("#loginUser","admin")
    page.fill("#loginPass","1234")
    page.click("#loginForm [type=submit]")
    page.wait_for_selector('#homeTitle')
    assert "أحمد" not in page.inner_text("body")
    page.click("#homeRecent summary")
    page.wait_for_selector("#homeRecent button")
    assert "الرسوم" in page.locator("#homeRecent .case-row").first.inner_text()
    page.click("#homeRecent summary")
    page.fill("#homeSearch","احمد")
    assert page.locator("#homeMatches button").count()==2
    page.fill("#homeSearch","١٢٣")
    page.click("#homeMatches button")
    page.click('[data-modal=cancel]')
    assert page.input_value('#caseForm [name=name]')=="مسودة"
    page.click("#homeMatches button")
    page.click('[data-modal=ok]')
    page.wait_for_selector('#caseForm')
    assert page.input_value('#caseForm [name=name]')=="أحمد"
    assert not page.is_visible('#caseForm [name=phone]')
    page.click('#caseForm .more-info summary')
    assert page.input_value('#caseForm [name=phone]')=='777'
    page.click(".top-brand")
    assert not page.input_value("#homeSearch")
    page.fill("#homeSearch","456")
    page.click("#homeMatches button")
    page.click('[data-modal=ok]')
    page.wait_for_selector('#feeForm')
    assert page.input_value('#feeForm [name=name]')=="أحمد"
    assert not page.is_visible('#moreInfo [name=motherName]')
    page.click('#moreInfo summary')
    assert page.input_value('#moreInfo [name=motherName]')=="ليلى"
    assert not errors, errors
    page.close()


def check_print_date(browser, url):
    """التاريخ يُعتمد لحظة الطباعة، والتقرير لا يبقى على بيانات قديمة."""
    page = browser.new_page(accept_downloads=True)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.clock.set_fixed_time("2026-12-21T12:00:00")
    page.goto(url + "/#fcalc")
    page.fill("#loginUser", "admin")
    page.fill("#loginPass", "1234")
    page.click("#loginForm [type=submit]")
    page.evaluate("window.print = () => {}")

    # سجل قديم بلا yearState، واسم فرع يبدأ بكلمة «فرع»
    page.evaluate("""FeesUI.openCase({id:'old', name:'سجل قديم', branch:'فرع دمشق', kind:'new',
        birthDate:'1990-01-01', joinDate:'2023-05-28', status:'active', savedTotal:1})""")
    assert "المجموع المحفوظ" in page.locator("#toasts").inner_text()
    page.evaluate("document.querySelector('#feeForm').requestSubmit()")
    text = page.locator("#feeReport").inner_text()
    assert "فرع دمشق" in text and "فرع فرع" not in text
    date = "#feeReport .print-date"
    assert page.locator(date).text_content() == "21/12/2026"
    with page.expect_download() as info:
        page.click("#feeReportBox [data-fact=download]")
    saved = Path(info.value.path()).read_text(encoding="utf8")
    page.clock.set_fixed_time("2026-12-22T09:00:00")
    page.click("#feeReportBox [data-fact=print]")
    assert page.locator("#printArea .print-date").text_content() == "22/12/2026"
    assert page.locator(date).text_content() == "22/12/2026"

    copy = browser.new_page(offline=True)
    copy.clock.set_fixed_time("2027-01-03T09:00:00")
    copy.set_content(saved)
    assert copy.locator(".print-date").text_content() == "21/12/2026"
    copy.evaluate("dispatchEvent(new Event('beforeprint'))")
    assert copy.locator(".print-date").text_content() == "3/1/2027"
    # تنسيق تواريخ البيان المختصر مضمّن في الملف المنزّل
    assert copy.locator(".brief-dates").evaluate("el => getComputedStyle(el).display") == "flex"
    copy.close()

    # من انتسب هذه السنة: لا تُقترح سنة بداية بعد سنة النهاية
    page.evaluate("FeesUI.openCase({name:'منتسب جديد', kinds:['annualOnly'], scope:'both'})")
    page.fill("#feeForm [name=joinDate]", "2026-03-01")
    page.locator("#feeForm [name=joinDate]").press("Tab")
    assert page.input_value("#feeForm [name=annFrom]") == "" and page.input_value("#feeForm [name=annTo]") == "2026"
    assert page.locator("#feeLive [data-ys]").count() == 0
    assert "ضمن رسوم الانتساب" in page.locator("#feeLive").inner_text()
    page.click("#feeForm [data-fact=save]")
    page.evaluate("FeesUI.openCase(load(KEY_FEES, [])[0])")
    assert page.locator("#feeLive [data-ys]").count() == 0
    # القيد 2023: السنوي من 2024 حتى السنة الحالية، ويمتد وحده إلى 2027
    for year in (2026, 2027):
        page.clock.set_fixed_time(f"{year}-12-22T09:00:00")
        for kinds in ("['annualOnly']", "['new','annualOnly']", "['new']"):
            page.evaluate("FeesUI.openCase({name:'قيد 2023', scope:'central', status:'active', ageMode:'direct', ageDirect:'30', kinds:" + kinds + "})")
            page.fill("#feeForm [name=joinDate]", "2023-05-28")
            page.locator("#feeForm [name=joinDate]").press("Tab")
            if "annualOnly" in kinds:
                assert page.input_value("#feeForm [name=annFrom]") == "2024"
                assert page.input_value("#feeForm [name=annTo]") == str(year)
            keys = page.locator("#feeLive select[data-ys]").evaluate_all("els => els.map(e => e.dataset.ys)")
            assert keys == [f"c{y}" for y in range(2023 if "new" in kinds else 2024, year + 1)], keys
    page.clock.set_fixed_time("2026-12-22T09:00:00")

    # تعديل حاسبة التقاعد بعد إنشاء التقرير ينعكس عليه وعلى المحفوظ
    page.evaluate("""() => {
        openPensionCase({type:'ordinary', name:'أحمد', includeAid:false, untilMonth:'2026-12', retirementDate:'2026-01-01',
            service:{mode:'dates', start:'1980-01-01'}});
        document.querySelector('#caseForm').requestSubmit();
    }""")
    page.evaluate("go('calc')")
    page.fill("#caseForm [name=name]", "أحمد المعدل")
    page.evaluate("go('report')")
    assert "أحمد المعدل" in page.locator("#report").inner_text()
    page.evaluate("preparePrint()")
    assert page.locator("#printArea .print-date").text_content() == "22/12/2026"
    page.click("#reportBox [data-act=save]")
    assert page.evaluate("load(KEY_CASES, []).map(c => c.name)") == ["أحمد المعدل"]
    page.evaluate("go('cases')")
    page.fill("#caseSearch", "احمد")
    assert page.locator("#casesList .case-row").count() == 1
    page.evaluate("go('calc')")
    page.fill("#caseForm [name=name]", "")
    page.evaluate("go('report')")
    assert page.locator("#reportEmpty").is_visible() and not page.locator("#reportBox").is_visible()
    assert not errors, errors
    page.close()


if __name__ == "__main__":
    handler = partial(SimpleHTTPRequestHandler, directory=ROOT)
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(executable_path=which("chromium"))
                check_home(browser, f"http://127.0.0.1:{server.server_port}")
                check_inline_waivers(browser, f"http://127.0.0.1:{server.server_port}")
                check_report(browser, f"http://127.0.0.1:{server.server_port}")
                check_batch(browser, f"http://127.0.0.1:{server.server_port}")
                check_batch_exceptions(browser, f"http://127.0.0.1:{server.server_port}")
                check_personal_view(browser, f"http://127.0.0.1:{server.server_port}")
                check_print_date(browser, f"http://127.0.0.1:{server.server_port}")
                browser.close()
        finally:
            server.shutdown()
