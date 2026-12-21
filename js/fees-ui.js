/* =========================================================
   حاسبة المحامي — قسم «الانتساب والرسوم» (الواجهة والحفظ والتقرير)
   ---------------------------------------------------------
   - منفصل تماماً عن قسم التقاعد: نموذج مستقل (#feeForm)، وحالات مستقلة
     (pc.fees.v1)، ومسودة مستقلة (pc.feesDraft.v1)، وتقرير مستقل.
   - الحساب كله في fees.js (FeesCalc). يستعمل أدوات app.js العامة فقط
     ($ و $$ و load و store و toast و confirmBox و esc و go و download).
   ========================================================= */
"use strict";
(function () {
    const F = window.FeesCalc;
    const fform = $("#feeForm");
    const fmt = F.fmt;
    let rollback = null, currentBatch = null;
    let legacyWaive = false;
    let fCurrentId = null, fLastInput = null, fLastResult = null;
    /* «مدفوع» لكل طرف مع تاريخ اختياري. الحسابات القديمة (paidYears) = الطرفان مدفوعان */
    let paidC = [], paidB = [], paidDates = {}, brFee = {};
    /* حالة كل بند (مستحق / مدفوع / مُلغى) و«الطرف مدفوع» لكل عملية */
    let itemState = {}, opPaid = {}, yearState = {};
    /* إعدادات قسم الرسوم (pc.feeSettings.v1): الجهة والطباعة والجداول المعدّلة. الغائب = المعتمد */
    const FEES_SIGNS = [{ title: "منظم التقرير", src: "preparer" }, { title: "المدقق", src: "reviewer" }, { title: "الخازن / المحاسب", src: "fixed", name: "" }];
    function feeSettings() { return load(KEY_FSET, null) || {}; }

    /* ---------- الجمع والتعبئة ---------- */
    function fval(n) { const el = fform.elements[n]; if (!el) return ""; if (el.type === "checkbox") return el.checked; return (el.value || "").trim(); }
    function kinds() { return $$("#feeForm input[name=kinds]:checked").map(function (el) { return el.value; }); }
    function scope() { const el = fform.querySelector("input[name=scope]:checked"); return el ? el.value : "both"; }
    function toLatin(s) { return String(s || "").replace(/[٠-٩]/g, function (c) { return "٠١٢٣٤٥٦٧٨٩".indexOf(c); }); }
    let excludeDup = [], exempt = {};
    /* الإعفاءات: لكل عملية مختارة خانتان (مركزية / فرع) وسبب */
    // Keep the original input nodes, values and handlers when a selection changes.
    const unusedFields = $("#unusedFields");
    const fieldsByKind = $$("#unusedFields > .grid > [data-fk], #unusedFields > [data-fk]");
    const ageFields = $("#fee-person .birth-or-age");
    const personalGrid = ageFields.parentElement;

    const annualKinds = ["annualOnly","new","secStruck","cancelSelf","omitted"];
    const operationHints = {
        new:"تاريخ القيد والعمر وخيارات الانتساب",
        secStruck:"قرار إعادة القيد والسنوات المستحقة",
        admStruck:"تاريخ الشطب ومدة الانقطاع",
        cancelSelf:"تاريخ الترقين وآخر سنة مسدّدة",
        reCancel:"تاريخ القرار ومدة الانقطاع",
        omitted:"استعادة القيد والرسوم السابقة",
        transfer:"براءة الذمة ورسوم النقل",
        traineeToMaster:"تاريخ النقل ورسوم الأستذة",
        annualOnly:"الفترة المطلوبة وإعفاء السنوات"
    };
    function renderOperations() {
        const sc = scope(), ks = kinds();
        const cards = $("#exemptBox"), links = $("#operationLinks");
        unusedFields.append(...fieldsByKind);
        personalGrid.append(ageFields);
        cards.replaceChildren();
        links.replaceChildren();
        $("#fee-dates").hidden = !ks.length;
        const owners = new Map(fieldsByKind.map(el => [el, ks.find(k => el.dataset.fk.split(" ").includes(k))]));
        const annual = annualKinds.find(k => ks.includes(k));
        const X = F.dataWith(feeSettings().data).flat;
        const BR = { secStruck: X.brStruck, admStruck: X.brStruck, reCancel: X.brReCancel, omitted: X.brOmitted, transfer: X.brTransfer, traineeToMaster: X.brMaster };
        for (const k of ks) {
            const number = ks.indexOf(k) + 1;
            const card = document.createElement("section");
            card.id = "operation-" + k;
            card.className = "card operation-step";
            card.tabIndex = -1;
            card.setAttribute("aria-labelledby", card.id + "-title");
            const title = fform.querySelector('[name=kinds][value="' + k + '"]').closest("label");
            const tone = Array.from(title.classList).find(c => c.startsWith("tone-"));
            if (tone) card.classList.add(tone);
            card.innerHTML = '<h3 id="' + card.id + '-title"><span class="op-number">العملية <bdi>' +
                number + '</bdi></span><span class="op-title">' + esc(F.KINDS[k]) +
                '<small>' + esc(operationHints[k]) + '</small></span></h3><div class="grid g3 op-inputs"></div>';
            cards.append(card);
            const grid = card.querySelector(".op-inputs");
            const shared = new Set();
            for (const [el, owner] of owners) {
                if (owner === k) {
                    if (el.matches(".opt-row,.branch-box")) card.append(el);
                    else grid.append(el);
                    if (k === "new" && el.querySelector('[name=joinDate]')) grid.append(ageFields);
                } else if (el.dataset.fk.split(" ").includes(k) && !(el.matches(".opt-row") && sc === "branch")) {
                    shared.add(owner);
                }
            }
            if (k !== annual && annualKinds.includes(k)) {
                card.insertAdjacentHTML("beforeend", '<button type="button" class="btn sm shared-link" data-jump="annualWaivers">إعفاء السنوات حسب الجهة</button>');
            }
            for (const owner of shared) {
                card.insertAdjacentHTML("beforeend", '<button type="button" class="btn sm shared-link" data-jump="operation-' +
                    owner + '">الحقول المشتركة مع ' + esc(F.KINDS[owner]) + '</button>');
            }
            links.insertAdjacentHTML("beforeend", '<button type="button" class="btn sm" data-jump="' + card.id +
                '">' + number + ' · ' + esc(F.KINDS[k]) + '</button>');
            const e = exempt[k] || {};
            const name = esc(F.KINDS[k]);
            let fields = "";
            if (!["annualOnly","cancelSelf","exempt"].includes(k)) {
                const toggle = (fund, title) => '<label class="check" data-fund="' + fund + '"><input type="checkbox" data-ef="' +
                    fund + '"' + (e[fund] ? " checked" : "") + '>إعفاء ' + title + '</label>';
                if (sc !== "branch" && k !== "secStruck") fields += toggle("central","المركزية");
                if (sc !== "central") fields += toggle("branch","الفرع");
            }
            if (fields) {
                const fee = sc !== "central" && (k in BR) ? '<label class="ex-fee">رسم الفرع (الافتراضي ' +
                    fmt(BR[k]) + ')<input data-ef="brfee" inputmode="numeric" class="num-in" placeholder="' +
                    fmt(BR[k]) + '" value="' + esc(brFee[k] || "") + '"></label>' : "";
                fields = '<div class="op-waiver" role="group" aria-label="إعفاء ' + name + '" data-ek="' + k + '">' +
                    fields + '<label class="ex-fee">سبب الإعفاء (اختياري)<input data-ef="reason" value="' +
                    esc(e.reason || "") + '"></label>' + fee + '</div>';
            }
            if (k === annual) fields += '<div id="annualWaivers" tabindex="-1" role="group" aria-label="إعفاء الرسوم السنوية"></div>';
            if (fields) card.insertAdjacentHTML("beforeend", '<div class="ex-row">' + fields + '</div>');
        }
    }

    // The year controls mirror the computed rows, including the registration year.
    // Never create a separate annual charge or override a paid/cancelled entry.
    function showAnnualWaivers() {
        const box = $("#annualWaivers");
        if (!box) return;
        const rows = $$("#feeLive select[data-ys]");
        const years = [...new Set(rows.map(el => el.dataset.ys.slice(1)))].sort();
        const current = box.querySelector("select")?.value;
        const year = years.includes(current) ? current : years[0];
        const title = '<b><i class="ti ti-discount-check"></i> إعفاء الرسوم السنوية حسب السنة</b>';
        if (!year) {
            box.innerHTML = title + '<span class="muted">تظهر الجهات والسنوات المتاحة بعد اكتمال بيانات الحساب.</span>';
            return;
        }
        const focused = box.contains(document.activeElement) ? document.activeElement : null;
        const key = focused?.dataset.waiveYear;
        const joinYear = kinds().includes("new") ? fval("joinDate").slice(0,4) : "";
        const guide = kinds().filter(k => annualKinds.includes(k)).length > 1
            ? '<span class="wide muted">تشمل القائمة سنوات جميع العمليات. تظهر السنة المشتركة مرة واحدة.</span>' : "";
        box.innerHTML = title + guide + '<label class="annual-pick">السنة<select data-pick-year>' +
            years.map(y => '<option value="' + y + '"' + (year === y ? ' selected' : '') + '>' + y +
                (y === joinYear ? " · سنة القيد" : "") + '</option>').join("") +
            '</select></label>' + rows.filter(el => el.dataset.ys.slice(1) === year).map(el => {
                const id = el.dataset.ys, central = id[0] === "c", fund = central ? "المركزية" : "الفرع";
                const checked = el.value === "exempt";
                if (!checked && el.value !== "due") return '<span>' + fund + ' · ' + esc(el.selectedOptions[0].textContent) + '</span>';
                return '<label class="check" data-fund="' + (central ? "central" : "branch") +
                    '"><input type="checkbox" data-waive-year="' + id + '"' + (checked ? " checked" : "") +
                    '>إعفاء ' + fund + '</label>' + (checked ? '<label class="ex-fee">سبب إعفاء ' + fund +
                    ' (اختياري)<input data-year-reason="' + id + '" value="' + esc(yearState[id]?.reason || "") + '"></label>' : "");
            }).join("");
        if (focused) box.querySelector(key ? '[data-waive-year="' + key + '"]' : "select")?.focus({preventScroll:true});
    }
    function readExempt() {
        $$("#exemptBox [data-ek]").forEach(function (row) {
            const k = row.dataset.ek, c = row.querySelector("[data-ef=central]"), b = row.querySelector("[data-ef=branch]"), r = row.querySelector("[data-ef=reason]"), bf = row.querySelector("[data-ef=brfee]");
            if (bf) { const v = toLatin(bf.value.trim()); if (v) brFee[k] = v; else delete brFee[k]; }
            const e = { central: c ? c.checked : !!(exempt[k] || {}).central, branch: b ? b.checked : !!(exempt[k] || {}).branch, reason: r.value.trim() };
            if (e.central || e.branch || e.reason) exempt[k] = e; else delete exempt[k];
        });
    }
    // Track the two ends independently. Clearing a field restores its suggestion.
    const manualYears = new Set();
    let annualRange = false;
    function suggestYears() {
        const ks = kinds();
        if (!ks.includes("annualOnly")) return;
        const joined = F.parseDate(fval("joinDate"))?.y;
        const limit = ks.includes("new") && !currentBatch && fval("status") !== "active"
            ? Number(toLatin(fval("statusYear"))) : 0;
        const end = limit || new Date().getFullYear();
        const fields = fform.elements;
        if (!manualYears.has("annTo")) fields.annTo.value = Math.max(joined || 0, end);
        const joinedAtEnd = joined === Number(fields.annTo.value);
        if (!manualYears.has("annFrom")) {
            /* سنوية سنة القيد ضمن الانتساب دائماً، والسنوي من السنة التالية */
            const included = joinedAtEnd;
            fields.annFrom.value = included ? "" : joined ? joined + 1 : end;
            fields.annFrom.placeholder = included ? "لا سنوات إضافية" : "السنة الحالية";
        }
        $("#annualHint").textContent = joinedAtEnd
            ? "سنوية القيد ضمن الانتساب، ولا تتكرر."
            : "تبدأ تلقائياً بعد سنة القيد. امسح أي سنة لاستعادة الاقتراح.";
    }
    function fcollect() {
        const ks = kinds();
        const c = {
            name: fval("name"), fatherName: fval("fatherName"), regStatus: fval("regStatus"), motherName: fval("motherName"), birthDate: fval("birthDate"),
            nationalId: fval("nationalId"), memberNo: fval("memberNo"), branch: fval("branch"), fileNo: fval("fileNo"), phone: fval("phone"),
            receiptNo: fval("receiptNo"), receiptDate: fval("receiptDate"),
            kinds: ks, kind: ks[0] || "", scope: scope(),
            joinDate: fval("joinDate"), status: fval("status") || "active", statusYear: toLatin(fval("statusYear")),
            ageMode: fval("ageDirectOn") ? "direct" : "", ageDirect: toLatin(fval("ageDirect")),
            masterDate: fval("masterDate"), brFee: (function () { const o = {}; ks.forEach(function (k) { if (brFee[k]) o[k] = toLatin(brFee[k]); }); return o; })(),
            eventDate: fval("eventDate"), decisionDate: fval("decisionDate"), gapYears: toLatin(fval("gapYears")), lastPaidYear: toLatin(fval("lastPaidYear")),
            annFrom: toLatin(fval("annFrom")), annTo: toLatin(fval("annTo")), annOver45: fval("annOver45"),
            clearance: fval("clearance"), optional: { id: fval("opt_id"), license: fval("opt_license"), badge: fval("opt_badge") },
            branchPrints: { on: fval("bp_on"), amount: toLatin(fval("bp_amount")) },
            excludeDup: excludeDup.slice(),
            exempt: (function () { const o = {}; ks.forEach(function (k) { if (exempt[k]) o[k] = Object.assign({}, exempt[k]); }); return o; })(),
            paidC: paidC.slice(), paidB: paidB.slice(), paidDates: Object.assign({}, paidDates),
            itemState: JSON.parse(JSON.stringify(itemState)), yearState: JSON.parse(JSON.stringify(yearState)), opPaid: JSON.parse(JSON.stringify(opPaid)), preparer: fval("preparer"), reviewer: fval("reviewer"), notes: fval("notes")
        };
        if (ks.includes("annualOnly")) {
            c.manualYears = Array.from(manualYears);
            c.annualRange = annualRange;
            if (!ks.includes("new") && !c.annFrom && !manualYears.has("annFrom") && c.annTo && c.joinDate.slice(0,4) === c.annTo) c.afterJoin = true;
        }
        if (legacyWaive) c.secBranchWaived = true;
        if (currentBatch) c.batch = currentBatch;
        if (fCurrentId) c.id = fCurrentId;
        return c;
    }
    function ffill(c) {
        fform.reset();
        manualYears.clear();
        const savedAnnual = (c.kinds || [c.kind]).includes("annualOnly");
        annualRange = !savedAnnual || !!c.annualRange;
        for (const key of ["annFrom","annTo"]) {
            if (key === "annFrom" && c.afterJoin) continue;
            if (savedAnnual && (c.id || (c.manualYears ? c.manualYears.includes(key) : c[key]))) manualYears.add(key);
        }
        $("#lawyerMatches").hidden = true;
        $("#quickFees").checked = load("pc.quickFees", true) !== false;
        rollback = null;
        const map = {
            opt_id: (c.optional || {}).id, opt_license: (c.optional || {}).license, opt_badge: (c.optional || {}).badge,
            bp_on: (c.branchPrints || {}).on, bp_amount: (c.branchPrints || {}).amount,
            ageDirectOn: c.ageMode === "direct"
        };
        Array.prototype.forEach.call(fform.elements, function (el) {
            if (!el.name || el.type === "radio" || el.name === "kinds") return;
            const v = el.name in map ? map[el.name] : c[el.name];
            if (v === undefined || v === null) return;
            if (el.type === "checkbox") el.checked = !!v; else el.value = v;
        });
        /* الحساب المحفوظ قبل العمليات المتعددة فيه kind واحد، وقبل الفرع ليس فيه scope (= مركزية فقط) */
        const ks = Array.isArray(c.kinds) && c.kinds.length ? c.kinds : [c.kind || "new"];
        $$("#feeForm input[name=kinds]").forEach(function (el) { el.checked = !el.disabled && ks.indexOf(el.value) >= 0; });
        const sc = fform.querySelector('input[name=scope][value="' + (c.scope || "central") + '"]');
        if (sc) sc.checked = true;
        const legacyPaid = (c.paidYears || []).map(Number);
        paidC = uniq((c.paidC || []).map(Number).concat(legacyPaid));
        paidB = uniq((c.paidB || []).map(Number).concat(legacyPaid));
        paidDates = Object.assign({}, c.paidDates || {});
        itemState = {};
        yearState = JSON.parse(JSON.stringify(c.yearState || {}));
        Object.keys(c.itemState || {}).forEach(function (k) { itemState[k.replace("|رسم الأستذة", "|رسم النقل إلى جدول الأساتذة")] = c.itemState[k]; });
        excludeDup = (c.excludeDup || []).map(function (k) { return k.replace("|رسم الأستذة", "|رسم النقل إلى جدول الأساتذة"); });
        /* اقتراحات «وضع القيد» من الحسابات المحفوظة */
        const regs = {}; ["أحرار"].concat(load(KEY_FEES, []).map(function (x) { return x.regStatus; })).forEach(function (v) { if (v) regs[v] = 1; });
        $("#regStatusList").innerHTML = Object.keys(regs).map(function (v) { return '<option value="' + esc(v) + '"></option>'; }).join("");
        opPaid = JSON.parse(JSON.stringify(c.opPaid || {}));
        brFee = Object.assign({}, c.brFee || {});
        if (c.brMasterAmount && !brFee.traineeToMaster) brFee.traineeToMaster = c.brMasterAmount; /* حقل قديم */
        /* التقرير المعروض يخص الحساب السابق: يُفرَّغ عند فتح حساب آخر أو بدء حساب جديد */
        clearReport();
        exempt = JSON.parse(JSON.stringify(c.exempt || {}));
        /* الخيار القديم «إعفاء المشطوب الأمني من رسم الفرع» يبقى كما حُفظ */
        legacyWaive = !!c.secBranchWaived;
        fCurrentId = c.id || null;
        currentBatch = c.batch || null;
        renderOperations();
        $$("#moreInfo, #rptInfo, #feeLive details").forEach(panel => panel.open = false);
        if (typeof checkSame === "function") setTimeout(checkSame, 0);
        $("#feeBadge").textContent = fCurrentId ? "من المحفوظات" : "حساب جديد";
        frefresh();
    }

    /* إظهار الحقول حسب العمليات المختارة والنطاق والوضع */
    function frefresh() {
        const ks = kinds(), st = fval("status"), sc = scope();
        $$("#feeForm [data-fk]").forEach(function (el) { el.hidden = !el.getAttribute("data-fk").split(" ").some(function (k) { return ks.indexOf(k) >= 0; }); });
        suggestYears();
        // One label for a shared date even when several operations need it.
        if (ks.includes("new")) $("#joinOriginal").hidden = true;
        if (ks.includes("admStruck") && (ks.includes("cancelSelf") || ks.includes("reCancel"))) {
            $("#strikeLabel").textContent = "تاريخ الشطب أو الترقين";
            $("#cancelLabel").hidden = true;
        } else $("#strikeLabel").textContent = "تاريخ الشطب";
        $$("#feeForm [data-fstatus]").forEach(function (el) {
            const byFk = el.hasAttribute("data-fk") && el.hidden;
            el.hidden = byFk || el.getAttribute("data-fstatus").split(" ").indexOf(st) < 0;
        });
        updateDateHints();
        fform.classList.toggle("quick-fees", $("#quickFees").checked);
        $("#branchBox").hidden = sc === "central" || ks.indexOf("new") < 0;
        const direct = fval("ageDirectOn") && ks.indexOf("new") >= 0;
        $$("#feeForm [data-agedirect]").forEach(function (el) { if (!el.hidden) el.hidden = !fval("ageDirectOn"); });
        /* العمر المباشر يخص الانتساب: يُخفي تاريخ الميلاد إلا إذا احتاجته عملية أخرى (إعادة القيد) */
        const needsBirth = ks.some(k => ["admStruck", "reCancel"].includes(k)) && sc !== "branch";
        $("#feeForm [data-birth]").hidden = (direct && !needsBirth) || ($("#quickFees").checked && !needsBirth && !ks.some(k => ["new", "secStruck", "cancelSelf", "omitted"].includes(k)) && !fval("birthDate"));
        $$("#feeForm .opt-row").forEach(function (el) { if (sc === "branch") el.hidden = true; });
        const a45 = $("#feeForm [data-annover45]"); if (a45 && !a45.hidden) a45.hidden = sc === "branch";
        $$("#feeForm .bp-amount").forEach(function (el) { if (!el.hidden) el.hidden = !fval("bp_on"); });
        $$("#feeForm .ftypes .type").forEach(function (l) { const i = l.querySelector("input"); l.classList.toggle("on", i.checked); });
        renderLive();
    }

    /* ---------- النتيجة الحية تحت النموذج ---------- */
    // Keep the engine's per-year accounting. Only regroup its rows for display.
    function annualRow(y, fund, c) {
        const suffix = fund === "central" ? "C" : "B";
        const key = suffix.toLowerCase() + y.year;
        const detail = (c.yearState || {})[key] || {}; /* الحسابات الأقدم بلا yearState */
        const state = y["paid" + suffix] ? "paid" : y["cancel" + suffix] ? "cancel" : "due";
        const exempt = y["exempt" + suffix];
        return {
            fund, state, exempt, excluded: exempt, annualKey: key, amount: y[fund],
            label: "الرسم السنوي " + y.year, paidDate: y["paidDate" + suffix],
            paidNote: detail.reason, cancelReason: detail.reason, exReason: detail.reason,
            note: y[key[0] + "Status"] === "estimate" ? "تقديري" : ""
        };
    }
    function compute(c) {
        const result = F.compute(c, { data: feeSettings().data });
        if (result.errors.length) return result;
        const registration = result.ops.find(op => op.kind === "new");
        const first = result.years.find(y => y.year === result.joinYear);
        if (registration && first) {
            ["central", "branch"].forEach(function (fund) {
                if (!first[fund]) return;
                const row = annualRow(first, fund, c);
                row.op = "new";
                row.label = "سنوية سنة القيد " + first.year;
                registration.items.push(row);
                result.items.push(row);
            });
            result.years = result.years.filter(y => y !== first);
        }
        return result;
    }
    /* أوصاف أنواع العملية تُكتب من الجداول النافذة، فتبقى صحيحة بعد أي تعديل في الإعدادات */
    function updateHints() {
        const X = F.dataWith(feeSettings().data).flat, n = fmt, sc = scope();
        const C = sc !== "branch", B = sc !== "central";
        const both = function (c, b) { return (C ? c : "") + (C && B ? " · " : "") + (B ? "فرع " + b : ""); };
        const hints = {
            new: (C ? "مركزية: جدول سنة الانتساب حسب العمر + الرسوم السنوية" : "") + (C && B ? " · " : "") + (B ? "فرع: جدول الفروع حسب العمر" : ""),
            secStruck: (C ? "الرسوم السنوية من " + X.securityFrom + " حتى سنة القرار" : "") + (C && B ? " · " : "") + (B ? "فرع " + n(X.brStruck) + " (يمكن الإعفاء) + رسم الفرع السنوي" : ""),
            admStruck: both("نقابة " + n(X.admUnion) + " + تقاعد " + n(X.admPension) + " + سنوات الانقطاع", n(X.brStruck)),
            reCancel: both("نقابة " + n(X.reUnion) + " + تقاعد " + n(X.rePension) + " + سنوات الانقطاع", n(X.brReCancel)),
            cancelSelf: "رسم سنة الترقين وما سبقه غير مدفوع",
            omitted: both("نقابة " + n(X.omUnion) + " + تقاعد " + n(X.omPension) + " + الرسوم المترتبة", n(X.brOmitted)),
            transfer: both("نقابة " + n(X.trfUnion) + " + تقاعد " + n(X.trfPension), n(X.brTransfer)),
            annualOnly: "قيده سارٍ ومسدد: رسم السنوات المختارة فقط" + (C ? " · مركزية" : "") + (B ? " · فرع" : ""),
            traineeToMaster: both("مركزية " + n(X.tmUnion + X.tmPension + X.tmLicenseFee + X.tmId + X.tmLicensePrice) + " من 1/3/2026 (" + n(X.tmOld) + " قبلها)", n(X.brMaster))
        };
        Object.keys(hints).forEach(function (k) { const el = fform.querySelector('input[name=kinds][value="' + k + '"] + span small'); if (el) el.textContent = hints[k]; });
        $$("#feeForm .opt-row .check").forEach(function (l) {
            const nm = l.querySelector("input").name, v = { opt_id: X.optId, opt_license: X.optLicense, opt_badge: X.optBadge }[nm];
            l.lastChild.textContent = " " + { opt_id: "الهوية", opt_license: "إجازة المحاماة", opt_badge: "شارة الصدر" }[nm] + " (" + n(v) + ")";
        });
        const w = fform.elements.secBranchWaived; if (w) w.parentNode.lastChild.textContent = " إعفاء المشطوب الأمني من رسم إعادة القيد للفرع (" + n(X.brStruck) + ")";
    }
    function statement(c, result) {
        const ready = !result.errors.length;
        $("#statementName").textContent = c.name || "الانتساب وإعادة القيد";
        const amount = $("#statementAmount"), funds = $("#statementFunds");
        amount.hidden = funds.hidden = !ready;
        $("#statementHint").hidden = ready;
        if (!ready) {
            amount.textContent = funds.textContent = "";
            return;
        }
        amount.innerHTML = '<span>المتبقي للدفع</span><strong><bdi>' + fmt(result.total) +
            '</bdi> ل.س</strong><span>عرض التفاصيل ←</span>';
        funds.innerHTML = ["central","branch"].filter(k => result.scope === "both" || k === result.scope)
            .map(k => '<button type="button" data-jump="fees-' + k + '"><i aria-hidden="true" class="ti ti-' +
                (k === "central" ? 'building' : 'route') + '"></i>' + (k === "central" ? "المركزية" : "الفرع") +
                ' <bdi>' + fmt(result.summary[k].due) + '</bdi></button>').join("");
    }
    function renderLive() {
        const c = fcollect(), R = compute(c), box = $("#feeLive");
        statement(c,R);
        $("#feeJump").textContent = R.errors.length ? "عرض النتيجة" : "المتبقي " + fmt(R.total) + " ل.س";
        if (R.errors.length) {
            box.innerHTML = '<div class="res-head"><h3><i class="ti ti-calculator"></i>النتيجة</h3></div><p class="muted">' + R.errors.map(esc).join("<br>") + "</p>";
            showAnnualWaivers();
            return;
        }
        const howOpen = !!box.querySelector(".fee-breakdown[open]");
        let h = R.warnings.map(w => '<div class="field-warn">' + esc(w) + '</div>').join("");
        const parties = ["central", "branch"].filter(fund => R.scope === "both" || R.scope === fund);
        const fundName = {central:"النقابة المركزية", branch:"الفرع"};
        const initials = (c.name || "").split(/\s+/).slice(0,2).map(part => part[0]).join(" ");
        const breakdown = '<div class="desktop-breakdown"><h3>المستحق حسب العملية</h3>' +
            feeGroups(R).map(g => '<div>' + View.operation(g.kind,g.name) + '<span><bdi>' +
                fmt(subtotal(g.items)) + '</bdi> ل.س</span></div>').join("") + '</div>';
        h += '<div class="ledger-head">' + breakdown + '<div class="client-id"><div class="monogram" aria-hidden="true">' + esc(initials || "§") +
            '</div><div><small>اسم المحامي' + (c.fileNo ? " · إضبارة " + esc(c.fileNo) : "") + '</small><strong>' + esc(c.name || "لم يُدخل الاسم بعد") +
            '</strong><div class="operation-tags">' + R.ops.map(op => View.operation(op.kind,op.name)).join("") + '</div></div></div>' +
            '<div class="ledger-links">' + parties.map(fund => '<button type="button" data-jump="fees-' + fund + '" class="jump-' + fund + '">' +
                fundName[fund] + ' <b>' + fmt(R.summary[fund].due) + '</b></button>').join("") +
            '<button type="button" data-jump="feeRemaining">المتبقي للدفع <b><bdi>' + fmt(R.total) + '</bdi> ل.س</b></button></div></div>';
        if (rollback) h += '<button class="btn sm undo-fees" type="button" data-undo-fees>تراجع عن آخر تعديل لحالة الرسوم</button>';
        function feeRow(i) {
            const off = i.excluded || i.state !== "due";
            const state = i.exempt ? "exempt" : i.excluded ? "cancel" : i.state;
            const key = esc(i.annualKey || i.key);
            const attr = i.annualKey ? "data-ys" : "data-is";
            let control = "";
            if (i.excluded && !i.individualExemption && !i.annualKey) {
                control = '<span class="locked-state">' + (i.exempt ? "معفى ضمن العملية" : "تكرار ملغى") + "</span>";
            } else {
                const options = {due:"مستحق", paid:"مدفوع سابقاً", exempt:"معفى", cancel:"ملغى"};
                control = '<select class="it-state" aria-label="حالة ' + esc(i.label) + '" ' + attr + '="' + key + '">' +
                    Object.keys(options).map(v => '<option value="' + v + '"' + (state === v ? " selected" : "") + '>' + options[v] + '</option>').join("") + '</select>';
                if (state === "paid") control += '<input type="date" class="yr-date" title="تاريخ الدفع" ' + (i.annualKey ? "data-pd" : "data-isd") + '="' + key + '" value="' + esc(i.paidDate || "") + '">';
                if (state !== "due") {
                    const prompt = {paid:"بيان الدفع السابق", exempt:"سبب الإعفاء", cancel:"سبب الإلغاء"}[state] + " (اختياري)";
                    const reason = state === "paid" ? i.paidNote : state === "cancel" ? i.cancelReason : i.exReason;
                    control += '<input class="it-reason" data-reason="' + key + '" placeholder="' + prompt + '" aria-label="' + prompt + '" value="' + esc(reason || "") + '">';
                }
            }
            const dup = i.dup ? '<label class="dup-chk"><input type="checkbox" data-dup="' + key + '"' + (i.excluded && !i.exempt ? "" : " checked") + '> احتساب المكرر</label>' : "";
            return '<tr class="fee-state-' + state + '"><td>' + esc(i.label) + (i.note ? '<small class="item-note">' + esc(i.note) + '</small>' : "") + dup + '</td><td>' + control + '</td><td class="n">' + (off ? "<s>" + fmt(i.amount) + "</s>" : fmt(i.amount)) + '</td></tr>';
        }
        function table(items, name, ref) {
            const total = '<div class="op-total"><div>مجموع المستحق · ' + esc(name) +
                (ref ? '<small>' + esc(ref) + '</small>' : '') + '</div><b><bdi>' + fmt(subtotal(items)) + '</bdi> ل.س</b></div>';
            return '<div class="table-wrap"><table class="fee-tbl"><thead><tr><th>الرسم</th><th>الحالة</th><th>ل.س</th></tr></thead><tbody>' + items.map(feeRow).join("") + '</tbody></table></div>' + total;
        }
        parties.forEach(function (fund) {
            h += '<section class="fee-party" id="fees-' + fund + '"><h3><span>' + fundName[fund] + '</span><b>' + fmt(R.summary[fund].due) + ' ل.س</b></h3>';
            R.ops.forEach(function (op) {
                const items = op.items.filter(i => i.fund === fund);
                if (!items.length) return;
                h += '<div class="op-head">' + View.operation(op.kind,op.name);
                if (items.some(i => !i.annualKey && (!i.excluded || i.individualExemption))) {
                    h += '<label class="op-paid"><input type="checkbox" data-opp="' + op.kind + '|' + fund + '"' +
                        ((opPaid[op.kind] || {})[fund] ? " checked" : "") + '> بنود العملية مدفوعة عدا السنوي</label>';
                }
                h += '</div>';
                h += table(items, op.name, op.kind === "new" ? registrationRef(R,fund) : "") + waiver(R, op.kind, fund);
            });
            const years = R.years.filter(y => y[fund]).map(y => annualRow(y, fund, c));
            if (years.length > 1) {
                const choices = years.map(i => "<option>" + i.annualKey.slice(1) + "</option>").join("");
                h += '<details class="how"><summary>تسديد أو إعفاء عدة سنوات مستحقة</summary><div class="row">' +
                    '<label>من <select data-start>' + choices + '</select></label><label>حتى <select data-end>' + choices + '</select></label>' +
                    '<select aria-label="حالة السنوات" data-bulk-state><option value="paid">مدفوع سابقاً</option><option value="exempt">معفى</option></select>' +
                    '<input data-bulk-note placeholder="السبب (اختياري)"><button type="button" class="btn sm" data-bulk="' + fund[0] + '">تطبيق على المستحق فقط</button></div></details>';
            }
            if (years.length) h += '<h4>' + View.operation("annualOnly","الرسوم السنوية") + '</h4>' + table(years, "الرسوم السنوية") + waiver(R, "annualOnly", fund);
            const summary = R.summary[fund];
            if (summary.original !== summary.due) {
                h += '<p class="fee-sub">أصل الرسوم ' + fmt(summary.original) +
                    ' · المدفوع ' + fmt(summary.paid) + ' · المعفى ' + fmt(summary.exempt) +
                    ' · الملغى ' + fmt(summary.cancelled) + ' · المتبقي ' + fmt(summary.due) + ' ل.س</p>';
            }
            h += '</section>';
        });
        h += '<details class="how fee-breakdown"' + (howOpen ? " open" : "") + '><summary>كيف حُسب؟</summary><ol>' + R.steps.map(s => "<li>" + esc(s) + "</li>").join("") + "</ol></details>";
        h += '<section id="feeRemaining" aria-label="مراجعة المتبقي"><div class="due-banner"><div>المتبقي للدفع' +
            (c.name ? '<small>' + esc(c.name) + '</small>' : '') + '</div><strong>' + fmt(R.total) +
            ' <small>ل.س</small></strong></div><div class="due-funds">' +
            parties.map(fund => '<div>' + fundName[fund] + ' <b>' + fmt(R.summary[fund].due) + '</b></div>').join("") +
            '</div>' + (c.notes ? '<aside class="memo"><b>ملاحظة التقرير</b>' + esc(c.notes) + '</aside>' : "") +
            '<button type="button" class="note-link" data-jump="feeNotes"><i class="ti ti-edit"></i>' +
            (c.notes ? "تعديل الملاحظة" : "إضافة ملاحظة للتقرير") + '</button>' +
            remainingFeesTable(R, false, true) + '</section>';
        clearTimeout(fform._t);
        const focused = document.activeElement;
        const attr = ["data-ys", "data-dup", "data-is", "data-opp"].find(name => focused && focused.hasAttribute(name));
        const keep = attr ? "[" + attr + '="' + CSS.escape(focused.getAttribute(attr)) + '"]' : null;
        box.innerHTML = h;
        showAnnualWaivers();
        box.querySelectorAll("[data-end]").forEach(el => { el.selectedIndex = el.options.length - 1; });
        if (keep) { const el = box.querySelector(keep); if (el) el.focus({preventScroll:true}); }
    }
    function setYearStatus(key, status, reason) {
        const year = Number(key.slice(1));
        const paid = (key[0] === "c" ? paidC : paidB).filter(y => y !== year);
        if (status === "paid") paid.push(year);
        else delete paidDates[key];
        if (key[0] === "c") paidC = paid; else paidB = paid;
        if (status === "due") delete yearState[key];
        else yearState[key] = {s:status, reason};
    }
    function rememberStatuses() {
        rollback = JSON.stringify({paidC, paidB, paidDates, itemState, yearState, opPaid, excludeDup});
    }
    $("#feeLive").addEventListener("click", function (e) {
        if (e.target.closest("[data-undo-fees]") && rollback) {
            ({paidC, paidB, paidDates, itemState, yearState, opPaid, excludeDup} = JSON.parse(rollback));
            rollback = null;
            View.notice("تم التراجع عن التعديل");
            renderLive();
            fsaveDraft();
            return;
        }
        const button = e.target.closest("[data-bulk]");
        if (!button) return;
        const panel = button.closest("details");
        const start = Number(panel.querySelector("[data-start]").value);
        const end = Number(panel.querySelector("[data-end]").value);
        if (end < start) { toast("سنة النهاية تسبق سنة البداية.", "bad"); return; }
        const status = panel.querySelector("[data-bulk-state]").value;
        const reason = panel.querySelector("[data-bulk-note]").value.trim();
        let count = 0;
        button.closest(".fee-party").querySelectorAll("[data-ys]").forEach(function (el) {
            const year = Number(el.dataset.ys.slice(1));
            if (el.value !== "due" || year < start || year > end) return;
            if (!count) rememberStatuses();
            setYearStatus(el.dataset.ys, status, reason);
            count++;
        });
        renderLive();
        fsaveDraft();
        toast("عدد السنوات المعدّلة: " + count, "ok");
    });
    $("#feeLive").addEventListener("input", function (e) {
        const key = e.target.dataset.reason;
        if (!key) return;
        const value = e.target.value.trim();
        if (key.includes("|")) {
            const item = itemState[key] || {s:"paid"};
            if (item.s === "paid") item.note = value;
            else item.reason = value;
            itemState[key] = item;
        } else {
            yearState[key] = {s:(yearState[key] || {}).s || "paid", reason:value};
        }
        const mirror = fform.querySelector('[data-year-reason="' + CSS.escape(key) + '"]');
        if (mirror && mirror.value !== e.target.value) mirror.value = e.target.value;
        // Update only the summaries so typing never replaces the focused field.
        if ((itemState[key] || yearState[key] || {}).s === "exempt") {
            const R = compute(fcollect());
            if (!R.errors.length) $("#feeLive").querySelectorAll("[data-waiver]").forEach(el => {
                el.innerHTML = waiverText(R, el.dataset.waiver, el.dataset.fund);
            });
        }
        fsaveDraft();
    });
    $("#feeLive").addEventListener("change", function (e) {
        const {is, isd, opp, ys, pd, dup} = e.target.dataset;
        if (is || opp || ys || dup) rememberStatuses();
        if (is) itemState[is] = {s:e.target.value};
        if (isd) itemState[isd] = Object.assign({}, itemState[isd], {s:"paid", date:e.target.value});
        if (opp) {
            const pr = opp.split("|"), o = opPaid[pr[0]] || {};
            o[pr[1]] = e.target.checked;
            opPaid[pr[0]] = o;
            Object.keys(itemState).forEach(function (key) {
                if (key.startsWith(opp + "|") && itemState[key].s !== "exempt" && itemState[key].s !== "cancel") delete itemState[key];
            });
        }
        if (ys) setYearStatus(ys, e.target.value, "");
        if (pd) paidDates[pd] = e.target.value;
        if (dup) {
            excludeDup = excludeDup.filter(k => k !== dup);
            if (!e.target.checked) excludeDup.push(dup);
        }
        if (is || ys) View.notice("حالة الرسم " + (ys ? ys.slice(1) + " · " : "") + e.target.selectedOptions[0].textContent);
        if (is || opp || ys || dup) renderLive();
        fsaveDraft();
    });

    fform.addEventListener("change", function (e) {
        if (e.target.closest("#feeLive") || e.target === lookup) return;
        if (e.target.closest("#annualWaivers")) {
            const key = e.target.dataset.waiveYear;
            if (key) {
                const el = fform.querySelector('[data-ys="' + key + '"]');
                if (el && ["due","exempt"].includes(el.value)) {
                    el.value = e.target.checked ? "exempt" : "due";
                    el.dispatchEvent(new Event("change", {bubbles:true}));
                }
            } else if (e.target.hasAttribute("data-pick-year")) showAnnualWaivers();
            return;
        }
        if (e.target.closest("[data-ek]")) { readExempt(); renderLive(); fsaveDraft(); return; }
        if (e.target.name === "annFrom" && kinds().includes("new") && annualRange &&
            fval("annFrom") && fval("annFrom") === fval("joinDate").slice(0,4)) {
            manualYears.delete("annFrom");
        }
        if (e.target.id === "quickFees") store("pc.quickFees", e.target.checked);
        if (e.target.name === "scope") updateHints();
        if (e.target.name === "scope" || e.target.name === "kinds") renderOperations();
        frefresh(); fsaveDraft();
        if (e.target.name === "kinds") View.notice((e.target.checked ? "أُضيفت عملية " : "أُزيلت عملية ") + F.KINDS[e.target.value] + " · " + kinds().length);
    });
    fform.addEventListener("input", function (e) {
        if (e.target.closest("#feeLive")) return;
        if (e.target === lookup) return;
        if (["annFrom","annTo"].includes(e.target.name)) {
            annualRange = true;
            if (e.target.value.trim()) manualYears.add(e.target.name);
            else manualYears.delete(e.target.name);
        }
        if (["joinDate","statusYear"].includes(e.target.name)) suggestYears();
        if (e.target.classList.contains("num-in")) { const v = toLatin(e.target.value); if (v !== e.target.value) e.target.value = v; }
        if (e.target.closest("#annualWaivers")) {
            const key = e.target.dataset.yearReason;
            if (key) {
                const input = fform.querySelector('[data-reason="' + key + '"]');
                if (input) {
                    input.value = e.target.value;
                    input.dispatchEvent(new Event("input", {bubbles:true}));
                }
            }
            return;
        }
        if (e.target.closest("[data-ek]")) readExempt();
        clearTimeout(fform._t); fform._t = setTimeout(function () { renderLive(); fsaveDraft(); }, 300);
    });

    // Shortcuts update the same form fields as manual entry.
    function localDay(offset) {
        const date = new Date();
        date.setDate(date.getDate() - offset);
        return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
    }
    function updateDateHints() {
        fform.querySelectorAll(".date-shortcuts").forEach(function (actions) {
            const value = actions.previousElementSibling.value;
            actions.querySelectorAll("button").forEach((button, index) => button.setAttribute("aria-pressed", String(value === localDay(index))));
            const hint = actions.nextElementSibling;
            hint.hidden = !value;
            if (value) {
                const day = new Date(value + "T12:00:00");
                const future = value > localDay(0);
                hint.textContent = day.toLocaleDateString("ar-SY-u-nu-latn", {day:"numeric", month:"long", year:"numeric"}) + (future ? " · تاريخ مستقبلي" : "");
                hint.classList.toggle("future-day", future);
            }
        });
    }
    ["joinDate", "masterDate", "decisionDate", "eventDate", "receiptDate"].forEach(function (name) {
        const input = fform.elements[name];
        const actions = document.createElement("span");
        actions.className = "date-shortcuts";
        ["اليوم", "أمس", "قبل يومين"].forEach(function (text, offset) {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = text;
            button.onclick = function (e) {
                e.preventDefault();
                input.value = localDay(offset);
                input.dispatchEvent(new Event("change", {bubbles:true}));
            };
            actions.appendChild(button);
        });
        const hint = document.createElement("small");
        hint.className = "date-confirm";
        input.after(actions, hint);
    });
    fform.closest("[data-page]").addEventListener("click", function (e) {
        const jump = e.target.closest("[data-jump]");
        if (!jump) return;
        const target = document.getElementById(jump.dataset.jump);
        if (!target) return;
        if (target === fform.elements.notes) {
            target.focus({preventScroll:true});
            target.scrollIntoView({block:"center"});
        } else {
            if (target.matches(".operation-step,#annualWaivers")) target.focus({preventScroll:true});
            target.scrollIntoView({block:"start"});
        }
    });
    fform.addEventListener("keydown", function (e) {
        if (e.isComposing) return;
        if (e.ctrlKey && e.key === "Enter") {
            e.preventDefault();
            fform.requestSubmit();
        } else if (e.target.id === "findLawyer" && e.key === "Enter") {
            e.preventDefault();
            $("#lawyerMatches button")?.focus();
        }
    });

    /* ---------- التحقق والتقرير ---------- */
    function fvalidate(c) {
        const e = [];
        if (!c.name) e.push("أدخل اسم المحامي.");
        if (!!c.receiptNo !== !!c.receiptDate) e.push("لإثبات التسديد، أدخل رقم الإيصال وتاريخه معاً.");
        return e.concat(compute(c).errors);
    }
    function showErrs(list) {
        const box = $("#feeErrors");
        Access.errors(box,list);
        if (!list.length) { box.classList.add("hidden"); return; }
        box.innerHTML = "<b>يرجى استكمال ما يلي:</b><ul style=\"margin:6px 20px 0 0\">" + list.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul>";
        box.classList.remove("hidden"); box.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    /* ---------- بيان الرسوم الرسمي (قرار المالك 2026-11-27): مختصر، صفحتان تقريباً ----------
       الترويسة ← بيانات المحامي ووضع القيد ← أولاً المركزية ← ثانياً الفرع ← الرسوم السنوية ← الإجمالي ← التوقيع */
    // التلخيص للعرض فقط بعد نقل سنوية القيد إلى بنود الانتساب.
    function dueItems(items) {
        return items.filter(i => !i.excluded && !i.exempt && i.state === "due" && i.amount > 0);
    }
    function subtotal(items) {
        return dueItems(items).reduce((sum,i) => sum + i.amount, 0);
    }
    function feeGroups(R) {
        const groups = R.ops.filter(op => op.items.length).map(op => ({
            kind:op.kind, name:op.name, items:dueItems(op.items)
        }));
        // نستعمل السنوات المتبقية بعد فصل سنة القيد. لا نجمعها لكل عملية تطلب السنوي.
        const years = [];
        for (const fund of ["central","branch"]) {
            const suffix = fund === "central" ? "C" : "B";
            for (const y of R.years) {
                if (!y[fund] || y["paid"+suffix] || y["exempt"+suffix] || y["cancel"+suffix]) continue;
                years.push({fund, year:y.year, label:"الرسم السنوي " + y.year, amount:y[fund], state:"due"});
            }
        }
        if (R.years.length) groups.push({kind:"annualOnly", name:"الرسوم السنوية", items:years});
        return groups;
    }
    function registrationRef(R, fund) {
        const table = fund === "central" ? R.table : R.branchTable;
        return table && R.age ? "جدول " + table + " · سطر العمر " + R.age.row : "";
    }
    function remainingFeesTable(R, compact, interactive) {
        const rows = [];
        function row(label, fund, amount) {
            rows.push('<tr><td>' + esc(label) + '</td><td class="fund-' + fund + '"><span class="to-' + fund + '">' + esc(F.FUND[fund]) + '</span></td><td class="n">' + fmt(amount) + '</td></tr>');
        }
        for (const group of feeGroups(R)) {
            const note = waiver(R, group.kind, "", 3);
            if (!group.items.length && !note) continue;
            const title = interactive ? View.operation(group.kind,group.name) : esc(group.name);
            const tables = [];
            if (group.kind === "new") {
                const funds = [...new Set(group.items.map(i => i.fund))];
                for (const fund of funds) {
                    const ref = registrationRef(R, fund);
                    if (ref) tables.push((funds.length > 1 ? F.FUND[fund] + " " : "") + ref);
                }
            }
            rows.push('<tr class="operation-row"><td colspan="3">' + title +
                (tables.length ? " · " + esc(tables.join(" / ")) : "") + "</td></tr>");
            for (const fund of ["central","branch"]) {
                const items = group.items.filter(i => i.fund === fund);
                if (compact && group.kind === "annualOnly" && items.length > 1) {
                    row("الرسم السنوي " + items.map(i => i.year).join("، "), fund, subtotal(items));
                } else {
                    items.forEach(i => row(i.label, fund, i.amount));
                }
            }
            rows.push('<tr class="op-total"><td colspan="2">مجموع ' + esc(group.name) +
                '</td><td class="n">' + fmt(subtotal(group.items)) + '</td></tr>' + note);
        }
        if (!rows.length) return '<p class="brief">لا توجد رسوم متبقية في الحساب.</p>';
        return '<h2>تفصيل المتبقي</h2><table class="fee-tbl due-list"><thead><tr><th>الرسم</th><th>الجهة</th><th class="n">المبلغ (ل.س)</th></tr></thead><tbody>' + rows.join("") + "</tbody></table>";
    }
    function waiverText(R, kind, onlyFund) {
        const lines = [];
        const op = R.ops.find(o => o.kind === kind);
        for (const fund of onlyFund ? [onlyFund] : ["central", "branch"]) {
            function entry(label, reason) {
                lines.push('<div><b>إعفاء · ' + (fund === "central" ? "المركزية" : "الفرع") +
                    '</b> — ' + esc(label) + (reason ? " · السبب: " + esc(reason) : "") + '</div>');
            }
            if (kind !== "annualOnly") {
                if (!op) continue;
                const ex = R.exempt[kind] || {};
                const items = op.items.filter(i => i.fund === fund && i.exempt);
                if (ex[fund] && items.some(i => !i.annualKey)) entry(op.name, ex.reason);
                for (const i of items) {
                    if (i.annualKey || !ex[fund]) entry(i.label, i.exReason);
                }
                continue;
            }
            const suffix = fund === "central" ? "C" : "B";
            const yearsByReason = new Map();
            for (const y of R.years) {
                if (!y["exempt" + suffix]) continue;
                const reason = y["exReason" + suffix];
                if (!yearsByReason.has(reason)) yearsByReason.set(reason, []);
                yearsByReason.get(reason).push(y.year);
            }
            yearsByReason.forEach((years, reason) => entry("الرسم السنوي " + years.join("، "), reason));
        }
        return lines.join("");
    }
    function waiver(R, kind, fund, columns) {
        const text = waiverText(R, kind, fund);
        if (!text) return "";
        const content = '<div class="waiver-line" data-waiver="' + esc(kind) +
            '" data-fund="' + fund + '">' + text + '</div>';
        return columns ? '<tr class="waiver-row"><td colspan="' + columns + '">' + content + '</td></tr>' : content;
    }
    function buildReport(c, R, compact, dueOnly, showSigns) {
        const statement = compact && dueOnly;
        const receipted = !!(c.receiptNo && c.receiptDate);
        const fs = feeSettings();
        const d = function (s) { return s ? F.fmtDate(s) : ""; };
        const has = function (k) { return R.kinds.indexOf(k) >= 0; };
        const C = R.scope !== "branch", B = R.scope !== "central";
        const many = R.ops.length > 1;
        const h = [];
        h.push('<div class="rpt ' + (statement ? "brief-sheet" : "rpt-official") + (compact ? ' is-short' : '') + (dueOnly ? ' due-only' : '') + Rp.sizeClass(fs.fontSize) + '">');
        h.push('<div class="mast">' + (window.Letterhead ? Letterhead.html(fs) : ""));
        const meta = [R.scopeName];
        h.push('<header class="doc-title"><h1>بيان رسوم' + (compact ? " مختصر" : "") + (dueOnly ? " <small>المتبقي فقط</small>" : "") + '</h1>' +
            '<div class="meta">' + Rp.printDate() + meta.filter(Boolean).map(v => '<span>' + esc(v) + '</span>').join("") +
            (fs.org ? '<span class="office">' + esc(fs.org) + '</span>' : '') + '</div></header></div>');

        const age = R.age ? R.age.raw + " سنة" + (R.age.direct ? "" : " (" + esc(F.fmtYMD(R.age.ymd)) + ")") + (R.age.row !== R.age.raw ? " ← سطر " + R.age.row : "") : "";
        const ja = !(R.age && R.age.direct) && c.birthDate && c.joinDate ? F.ageRow(c.birthDate, c.joinDate) : null;
        const joinAge = ja ? ja.raw + " سنة (" + esc(F.fmtYMD(ja.ymd)) + ")" + (ja.row !== ja.raw ? " ← سطر " + ja.row : "") : "";
        const father = String(c.fatherName || "").trim();
        h.push('<div class="lawyer-line">' + (c.name ? '<span class="person-name">اسم المحامي <strong>' + esc(c.name) + '</strong></span>' : '') +
            (father ? '<span class="father-name">اسم الأب <strong>' + esc(father) + '</strong></span>' : '') +
            (c.branch ? '<span>الفرع <strong>' + esc(c.branch) + '</strong></span>' : '') +
            [["رقم الإضبارة",c.fileNo],["رقم العضوية",c.memberNo]].filter(x => x[1]).map(x => '<span>' + x[0] + ' <strong>' + esc(x[1]) + '</strong></span>').join("") +
            '<div class="report-ops"><span class="l">نوع المعاملة</span>' + R.ops.map(op => '<span>' + esc(op.name) + '</span>').join("") + '</div>');
        if (compact) h.push('<div class="brief-dates">' + [
            ["تاريخ الميلاد", d(c.birthDate), ""],
            ["العمر يوم الانتساب", joinAge || (R.age && R.age.direct ? age : ""), "age-join"],
            [has("new") ? "تاريخ الانتساب" : "تاريخ الانتساب الأصلي", d(c.joinDate), "date-join"],
            ["النقل إلى جدول الأساتذة", has("traineeToMaster") ? (c.masterDate ? d(c.masterDate) : "اليوم") : "", "date-master"]
        ].filter(function (x) { return x[1]; }).map(function (x) { return '<span>' + x[0] + ' <strong class="' + x[2] + '">' + x[1] + '</strong></span>'; }).join("") + "</div>");
        const pairs = compact ? [] : [
            ["وضع القيد", c.regStatus ? '<span class="reg-badge">' + esc(c.regStatus) + "</span>" : ""],
            [R.age && R.age.direct ? "العمر" : "تاريخ الميلاد", R.age && R.age.direct ? age : d(c.birthDate)],
            [R.age && R.age.direct ? "" : "العمر يوم الانتساب", joinAge ? '<strong class="age-join">' + joinAge + "</strong>" : ""],
            [has("new") ? "تاريخ الانتساب" : "تاريخ الانتساب الأصلي", c.joinDate ? '<span class="date-join">' + d(c.joinDate) + "</span>" : ""],
            ["تاريخ النقل إلى جدول الأساتذة", has("traineeToMaster") ? '<span class="date-master">' + (c.masterDate ? d(c.masterDate) : "اليوم") + "</span>" : ""],
            ["تاريخ القرار", ["secStruck", "admStruck", "reCancel", "omitted"].some(has) ? d(c.decisionDate) : ""],
            [has("admStruck") ? "تاريخ الشطب" : "تاريخ الترقين", (has("admStruck") || has("reCancel") || has("cancelSelf")) ? d(c.eventDate) : ""],
            ["اسم الأم", esc(c.motherName)], ["الرقم الوطني", esc(c.nationalId)],
            ["وضع المحامي", has("new") ? c.batch && c.status === "other" ? "حتى سنة " + esc(c.statusYear) : esc(F.STATUS[c.status] || "") + (c.status !== "active" ? " — " + esc(c.statusYear) : "") : ""],
            ["الرسوم السنوية المطلوبة", has("annualOnly") && (!has("new") || c.annualRange) && R.annFrom ? (R.annFrom === R.annTo ? "سنة " + R.annFrom : "من " + R.annFrom + " حتى " + R.annTo) : ""],
            ["انتسب فوق 45", has("annualOnly") && R.annOver45 && C ? "نعم (رسم مركزي مخفّض)" : ""],
            ["براءة الذمة", has("transfer") ? (c.clearance ? '<span class="yes">بريء الذمة</span>' : '<span class="no">لم تُؤكَّد</span>') : ""]
        ].filter(function (p) { return p[1]; });
        h.push(Rp.identity(pairs.map(([label, value]) => [label, value, true])) + '</div>');

        const SM = R.summary || {}, sf = ["central", "branch"].filter(f => (f === "central" ? C : B) && SM[f]);
        const payable = receipted ? "صافي الرسوم بعد الحسم" : "المبلغ المطلوب دفعه";
        h.push('<section class="lead"><div><div class="l">' + payable + '</div><div class="v">' + fmt(R.total) + ' ل.س</div>' +
            (R.total ? '<div class="w">' + esc(PensionCalc.amountWords(R.total)) + ' فقط لا غير</div>' : '') + '</div>' +
            '<div class="fund-split">' + sf.map(f => '<div class="fund-' + f + '">' +
                (f === "central" ? "النقابة المركزية" : statement ? "صندوق الفرع" : "الفرع") +
                (sf.length > 1 ? ' <bdi class="n">' + fmt(f === "central" ? R.centralTotal : R.branchTotal) + '</bdi>' : '') +
                '</div>').join("") + '</div></section>');
        if (receipted) h.push('<p class="brief"><b>سدّد الرسوم بالإيصال رقم <bdi>' + esc(c.receiptNo) + "</bdi> بتاريخ <bdi>" + d(c.receiptDate) + "</bdi></b></p>");


        /* شرح خفيف لكل قسم: سطر لكل عملية */
        const brief = function (op, f) {
            const k = op.kind;
            if (k === "new") return f === "central" ? "جدول رسوم الانتساب لعام " + R.table + "، سطر العمر " + (R.age ? R.age.row : "") + "."
                : "جدول رسوم الانتساب للفروع لعام " + R.branchTable + "، سطر العمر " + (R.age ? R.age.row : "") + ".";
            if (k === "traineeToMaster") return f === "central" ? "رسم النقل إلى جدول الأساتذة " + (op.items.some(function (i) { return i.note === "قبل 1/3/2026"; }) ? "قبل 1/3/2026." : "من 1/3/2026.") : "رسم الفرع للنقل إلى جدول الأساتذة.";
            if (k === "admStruck" || k === "reCancel") return f === "central" ? "رسوم إعادة القيد" + (R.gapYears ? " مع " + R.gapYears + " سنة انقطاع" : "") + "." : "رسم الفرع لإعادة القيد.";
            if (k === "omitted") return f === "central" ? "رسم استعادة القيد، والرسوم السنوية غير المدفوعة في قسمها." : "رسم الفرع لإعادة قيد المُغفَل.";
            if (k === "transfer") return f === "central" ? "رسم النقل من فرع إلى آخر." : "رسم الفرع للنقل.";
            if (k === "secStruck") return f === "central" ? "رسومه السنوية فقط (في قسمها)." : "رسم الفرع لإعادة قيد المشطوب.";
            return "";
        };
        // Group each fund once. The annual rows already exclude the initial registration year.
        const groups = feeGroups(R);
        const entries = groups.filter(g => !dueOnly || g.items.length || waiverText(R,g.kind,""));
        const exemptions = groups.map(g => waiver(R, g.kind, "")).filter(Boolean);
        const ords = ["أولاً", "ثانياً", "ثالثاً"];
        const branchStart = B && F.dataWith(fs.data).BRANCH_FIRST;
        let order = 0;

        function itemRow(i) {
            const off = i.exempt || i.state !== "due";
            const note = i.exempt ? "" : i.state === "paid" ?
                "مدفوع سابقاً" + (i.paidNote ? " — " + i.paidNote : "") + (i.paidDate ? " " + d(i.paidDate) : "") :
                i.state === "cancel" ? "مُلغى" + (i.cancelReason ? " — " + i.cancelReason : "") :
                i.dup ? "مكرر مع «" + i.dupOf + "»" : "";
            const status = i.exempt ? "exempt" : i.state;
            return '<tr class="item' + (off ? " off status-" + esc(status) : "") + '"><td>' + esc(i.label) +
                (note ? '<span class="st">' + esc(note) + '</span>' : '') + '</td><td class="n">' +
                (off ? "<s>" + fmt(i.amount) + "</s>" : fmt(i.amount)) + '</td></tr>';
        }
        function opTotal(label, items) {
            return '<tr class="op-total"><td>' + esc(label) + '</td><td class="n">' + fmt(subtotal(items)) + '</td></tr>';
        }
        function table(f, rows, extra) {
            const central = f === "central";
            const classes = central ? "tc central-list" : "tb branch-list";
            const title = central ? "النقابة المركزية" : "الفرع";
            const total = central ? R.centralTotal : R.branchTotal;
            rows += '<tr class="balance fund-total"><td>' + (central ? 'مجموع النقابة المركزية' : 'مجموع الفرع') + '</td><td class="n">' + fmt(total) + '</td></tr>';
            if (statement && total && !receipted) rows += '<tr class="receipt-row"><td colspan="2">سُدّد إلى ' + (central ? title : "صندوق الفرع") +
                ' بموجب الإيصال رقم (........................) تاريخ (...... / ...... / ............)</td></tr>';
            return '<table class="fund-detail ' + classes + ' ' + extra + '"><thead><tr><th class="fund-' + f + '">' +
                ords[order++] + ' · رسوم ' + title + '</th><th class="n">المبلغ (ل.س)</th></tr></thead><tbody>' + rows + '</tbody></table>';
        }
        function dueTable(f) {
            let rows = "";
            for (const group of entries) {
                const items = group.items.filter(i => i.fund === f);
                if (!items.length) continue;
                const ref = group.kind === "new" && registrationRef(R,f);
                if (compact && group.kind === "annualOnly") {
                    rows += itemRow({label:"الرسم السنوي " + items.map(i => i.year).join("، "),state:"due",amount:subtotal(items)});
                } else {
                    if (items.length > 1 || ref) rows += '<tr class="operation-row"><td colspan="2">' +
                        esc(group.name) + (ref ? ' · ' + esc(ref) : '') + '</td></tr>';
                    rows += items.map(itemRow).join("");
                    if (items.length > 1) rows += '<tr class="part-total"><td>مجموع · ' + esc(group.name) +
                        '</td><td class="n">' + fmt(subtotal(items)) + '</td></tr>';
                }
            }
            return rows ? table(f, rows, "due-list") : "";
        }
        function fullTable(f) {
            const central = f === "central";
            let body = "", original = 0;
            for (const op of R.ops) {
                const part = op.items.filter(i => i.fund === f);
                if (!part.length) continue;
                const description = brief(op, f);
                body += '<tr class="grp"><td colspan="2">' + esc(op.name) +
                    (description ? ' · <span>' + esc(description) + '</span>' : '') + '</td></tr>';
                for (const i of part) {
                    if (i.excluded && !i.exempt) continue;
                    original += i.amount;
                    body += itemRow(i);
                }
                body += opTotal("المستحق · " + op.name,part);
            }
            if (body && (many || original !== subtotal(R.items.filter(i => i.fund === f)))) {
                body += '<tr class="total"><td colspan="2"><div class="section-balance"><span>أصل بنود ' +
                    (central ? "المركزية" : "الفرع") + ' قبل الحسم <bdi>' + fmt(original) +
                    '</bdi></span><strong>صافي البنود أعلاه <bdi>' + fmt(subtotal(R.items.filter(i => i.fund === f))) +
                    '</bdi></strong></div></td></tr>';
            }
            if (!body && R.items.length) body = '<tr><td colspan="2">لا رسوم لهذه الجهة في هذه العمليات' +
                (R.years.some(y => y[f]) ? " عدا الرسوم السنوية." : ".") + '</td></tr>';
            if (R.years.length) {
                const detail = central ? (R.over45 ? " · رسم من انتسب فوق 45" : "") :
                    (branchStart ? " · ابتداءً من " + branchStart : " · لا يوجد رسم سنوي مسجّل");
                body += '<tr class="year-title"><td colspan="2">الرسوم السنوية' + esc(detail) + '</td></tr>';
                const annual = R.years.map(y => {
                    const row = annualRow(y,f,c);
                    const code = central ? y.cStatus : y.bStatus;
                    row.label = String(y.year) + (code === "estimate" ? " · تقديري" : code === "missing" ? " · غير محدد" : "");
                    return row;
                });
                // Keep each year visible, but list consecutive zero-rate years on one line.
                const free = [];
                function flushFree() {
                    if (!free.length) return;
                    body += itemRow({label:free.join("، "),amount:0,state:"due"});
                    free.length = 0;
                }
                for (const row of annual) {
                    if (row.amount === 0 && row.state === "due" && !row.exempt && /^\d{4}$/.test(row.label)) {
                        free.push(row.label);
                    } else {
                        flushFree();
                        body += itemRow(row);
                    }
                }
                flushFree();
                body += opTotal("المستحق من الرسوم السنوية",annual);
            }
            return body ? table(f,body,R.years.length ? "ty" : "") : "";
        }
        if (dueOnly) {
            const remaining = sf.map(dueTable).join("");
            h.push(remaining || '<p class="brief">لا توجد رسوم متبقية في الحساب.</p>');
        } else if (compact) {
            for (const f of sf) {
                const rows = groups.map(g => opTotal(g.name,g.items.filter(i => i.fund === f))).join("");
                if (rows) h.push(table(f,rows,"compact-list"));
            }
        } else {
            h.push(sf.map(fullTable).join(""));
        }
        h.push('<div class="closing">');
        if (entries.length) {
            // Reuse the due rows already grouped for display, including the registration-year fee.
            const split = sf.length === 2;
            const columns = split ? '<th class="share-central">للمركزية</th><th class="share-branch">للفرع</th>' : '';
            const totals = entries.map(group => {
                const shares = split ? sf.map(f => {
                    const amount = subtotal(group.items.filter(i => i.fund === f));
                    return '<td class="share-' + f + '" data-fund="' + (f === "central" ? "المركزية" : "الفرع") +
                        '"><bdi dir="ltr">' + fmt(amount) + '</bdi></td>';
                }).join("") : "";
                return '<tr class="op-total"><td>' + esc(group.name) + '</td>' + shares +
                    '<td class="n">' + fmt(subtotal(group.items)) + '</td></tr>';
            }).join("");
            h.push('<table class="op-summary' + (statement ? ' final' : '') + (split ? ' split-summary' : '') + '"><thead><tr><th>مجموع كل عملية' + (split ? ' ولكل جهة' : '') + '</th>' +
                columns + '<th>مجموع العملية</th></tr></thead><tbody>' + totals +
                '<tr class="balance grand-total"><td>' +
                (receipted ? payable : split ? 'المجموع الكلي للجهتين' : 'المجموع الكلي') + '</td>' + (split ? sf.map(f => '<td class="share-' + f + '" data-fund="' +
                    (f === "central" ? "المركزية" : "الفرع") + '"><bdi dir="ltr">' + fmt(f === "central" ? R.centralTotal : R.branchTotal) + '</bdi></td>').join("") : "") + '<td class="v">' + fmt(R.total) + ' ل.س</td></tr></tbody></table>');
        }
        if (exemptions.length) {
            h.push('<section class="waivers"><h2>' + ords[order++] + ' · الرسوم المعفاة</h2>' +
                exemptions.map(w => '<div class="waiver-row">' + w + '</div>').join("") + '</section>');
        }

        /* الإجمالي: الرسوم، المحسوم بأنواعه، المطلوب */
        const line = function (key, label, neg, cls) {
            const vals = sf.map(function (f) { return SM[f][key]; }), tot = vals.reduce(function (a, b) { return a + b; }, 0);
            if (neg && !tot) return "";
            const cell = (name, amount) => '<td class="n" data-key="' + name + '"><bdi dir="ltr">' +
                (neg && amount ? "−" : "") + fmt(amount) + '</bdi></td>';
            return "<tr" + (cls ? ' class="' + cls + '"' : "") + "><td>" + label + "</td>" +
                vals.map((v,i) => cell(sf[i] === "central" ? "النقابة المركزية" : "الفرع",v)).join("") +
                (sf.length > 1 ? cell("المجموع",tot) : "") + "</tr>";
        };
        if (!dueOnly) h.push('<section class="totals"><table class="tt"><thead><tr><th>الإجمالي: قبل الحسم وبعده</th>' + sf.map(function (f) { return '<th class="n fund-' + f + '">' + (f === "central" ? "النقابة المركزية" : "الفرع") + "</th>"; }).join("") + (sf.length > 1 ? '<th class="n">المجموع</th>' : "") + "</tr></thead><tbody>" +
            (line("original", "أصل الرسوم قبل الحسم") + line("paid", "المدفوع سابقاً", true) + line("cancelled", "المُلغى", true) + line("exempt", "المعفى منه", true)) + line("due", receipted ? "صافي الرسوم بعد الحسم" : "المطلوب دفعه", false, "total") + "</tbody></table></section>");
        if (!statement) h.push('<div class="payment-block"><div class="final"><div class="l">' + payable +
            '</div><div class="v">' + fmt(R.total) + ' ل.س</div></div>');
        if (R.warnings.length) h.push('<div class="note"><b>تنبيه:</b> ' + R.warnings.map(esc).join("<br>") + "</div>");
        if (c.notes) h.push('<div class="note general-note"><strong>ملاحظة</strong>' + (statement ? " · " : "<br>") + esc(c.notes) + "</div>");
        if (!statement) h.push("</div>");
        h.push('<div class="endorsement">');
        if (showSigns) h.push(Rp.signBlock(fs.signs || FEES_SIGNS, c));
        if (!compact || fs.footer) h.push('<div class="foot">' + (fs.footer ? esc(fs.footer).replace(/\n/g, "<br>") : "أُعدّ هذا البيان وفق جداول الرسوم المعتمدة في النقابة المركزية والفروع (المبالغ بالعملة الجديدة)، ويُعتمد بعد تدقيق الإيصالات في إضبارة المحامي.") + "</div>");
        h.push("</div></div></div>");
        const html = h.join("");
        if (!statement) return html;
        const lines = (html.match(/<tr|class="waiver-row"/g) || []).length + Math.ceil((c.notes || "").length / 95) + (c.notes || "").split("\n").length - 1;
        return html.replace("rpt brief-sheet", "rpt brief-sheet " + Rp.density(lines).trim());
    }
    function renderReportMode() {
        $("#feeReport").innerHTML = buildReport(fLastInput, fLastResult, $("#feeReportMode input:checked").value === "compact", $("#feeReportDue").checked, $("#feeReportSigns").checked);
        View.format("feeReport");
    }
    ["#feeReportMode", "#feeReportDue", "#feeReportSigns"].forEach(function (id) {
        $(id).addEventListener("change", renderReportMode);
    });
    function showReport(c, R) {
        const fs = feeSettings();
        $("#feeReportMode input[value=" + (fs.reportMode === "full" ? "full" : "compact") + "]").checked = true;
        $("#feeReportDue").checked = fs.reportDue !== false;
        $("#feeReportSigns").checked = fs.reportSigns !== false;
        fLastInput = c; fLastResult = R;
        renderReportMode();
        $("#feeReportEmpty").hidden = true; $("#feeReportBox").hidden = false;
    }
    fform.addEventListener("submit", function (e) {
        e.preventDefault();
        const c = fcollect(), errs = fvalidate(c);
        if (errs.length) { showErrs(errs); return; }
        showErrs([]);
        showReport(c, compute(c));
        go("freport"); toast("أُنشئ تقرير الرسوم", "ok", 2500);
    });

    /* ---------- الحفظ (إضافي: لا يُحذف شيء إلا بطلب صريح) ---------- */
    function fsaveDraft() { View.draft(KEY_FDRAFT, fcollect()); }
    function fsave() {
        const c = fcollect();
        if (!c.name) { toast("أدخل اسم المحامي قبل الحفظ.", "bad"); return; }
        const R = compute(c);
        if (c.batch && R.errors.length) {
            toast("صحّح البيانات قبل تحديث المعاملة. بقيت النسخة المحفوظة كما هي.", "warn");
            go("fcalc");
            showErrs(R.errors);
            return;
        }
        const list = load(KEY_FEES, []);
        c.id = fCurrentId || c.id || ("f" + (crypto.randomUUID ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(36).slice(2)));
        c.savedAt = new Date().toISOString();
        c.savedBy = me ? me.username : "";
        c.savedTotal = R.errors.length ? null : R.total; /* النتيجة كما كانت وقت الحفظ */
        const next = list.filter(function (x) { return x.id !== c.id; }); next.unshift(c);
        if (store(KEY_FEES, next)) {
            /* التقرير يُفرَّغ عند فتح أي حساب آخر، فهو والنموذج للسجل نفسه دائماً */
            fCurrentId = c.id;
            if (fLastInput) fLastInput.id = c.id;
            $("#feeBadge").textContent = "من المحفوظات";
            fsaveDraft(); checkSame();
            toast("محفوظ ✓ · المعاملة · " + esc(c.name), "ok");
        } else toast("تعذر الحفظ في هذا المتصفح. حمّل نسخة احتياطية.", "bad", 0, true);
    }
    function fileName(ext) { const c = fLastInput || fcollect(); return ("تقرير رسوم" + ($("#feeReportMode input:checked").value === "compact" ? " مختصر" : "") + ($("#feeReportDue").checked ? " - المتبقي" : "") + " - " + (c.name || "بدون اسم") + (c.fileNo ? " - " + c.fileNo : "")).replace(/[\\/:*?"<>|]/g, "-") + "." + ext; }
    document.addEventListener("click", async function (e) {
        const b = e.target.closest("[data-fact]"); if (!b) return;
        const a = b.dataset.fact;
        if (a === "quickPrint") {
            const c = fcollect(), errors = fvalidate(c);
            showErrs(errors);
            if (errors.length) return;
            showReport(c, compute(c));
            go("freport");
            printPage();
        }
        if (a === "save") fsave();
        if (a === "print" && fLastInput) printPage();
        if (a === "download" && fLastInput) download(fileName("html"), await Rp.portable($("#feeReport").innerHTML, "تقرير رسوم - " + (fLastInput.name || "")), "text/html");
        if (a === "new") {
            if (!await confirmBox("حساب رسوم جديد", "ستُفرَّغ حاسبة الرسوم. الحسابات المحفوظة لا تتأثر.", "بدء حساب جديد")) return;
            ffill({ kinds: ["new"], scope: "both", status: "active" });
            fsaveDraft();
            go("fcalc");
        }
    });

    /* ---------- قائمة الحسابات المحفوظة ---------- */
    function norm(s) { return toLatin(String(s || "")).toLowerCase().replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي"); }
    const batches = setupFeeBatches({compute, key, toLatin, renderList});
    function renderList() {
        const q = key($("#feeSearch").value);
        const list = batches.filter(load(KEY_FEES, [])).filter(function (c) { return !q || [c.name, c.fileNo, c.memberNo, c.id, c.receiptNo].some(function (x) { return key(x).indexOf(q) >= 0; }); });
        batches.updateExport(list);
        const box = $("#feeCasesList");
        if (!list.length) { box.innerHTML = '<p class="empty">' + (q || $("#feeSource").value ? "لا نتائج مطابقة." : "لا توجد حسابات رسوم محفوظة بعد.") + "</p>"; return; }
        box.innerHTML = list.map(function (c) {
            return '<div class="case-row"><div><label>' + batches.checkBox(c) + "<b>" + esc(c.name) + '</b></label> <span class="case-source ' + (c.batch ? "group" : "single") + '">'  + (c.batch ? "جماعي" : "فردي") + "</span><small>" + (Array.isArray(c.kinds) && c.kinds.length ? c.kinds : [c.kind]).map(k => View.operation(k,F.KINDS[k] || "")).join(" ") + " · " + esc(F.SCOPE[c.scope] || F.SCOPE.central) + (c.savedTotal != null ? " · " + fmt(c.savedTotal) + " ل.س" : "") +
                " · رقم المعاملة <bdi>" + esc(c.id) + "</bdi> · إضبارة " + esc(c.fileNo || "—") + (c.branch ? " · " + esc(c.branch) : "") +
                " · حُفظ " + (c.savedAt ? new Date(c.savedAt).toLocaleString("ar-SY-u-nu-latn", { dateStyle: "medium", timeStyle: "short" }) : "") + "</small></div>" +
                '<div class="row"><button class="btn sm primary" data-fopen="' + esc(c.id) + '"><i class="ti ti-folder-open"></i>فتح وتعديل</button>' +
                '<button class="btn sm" data-frep="' + esc(c.id) + '"><i class="ti ti-file-invoice"></i>التقرير</button>' +
                '<button class="btn sm danger" data-fdel="' + esc(c.id) + '" aria-label="حذف"><i class="ti ti-trash"></i>حذف</button></div></div>';
        }).join("");
    }
    $("#feeSearch").addEventListener("input", renderList);
    function totalChanged(c) {
        const R = compute(c);
        if (c.savedTotal != null && !R.errors.length && R.total !== c.savedTotal)
            toast("تنبيه: المجموع المحفوظ " + fmt(c.savedTotal) + " ل.س، وبالجداول الحالية " + fmt(R.total) + " ل.س.", "warn", 7000);
    }
    $("#feeCasesList").addEventListener("click", async function (e) {
        const all = load(KEY_FEES, []);
        const find = function (id) { return all.find(function (x) { return x.id === id; }); };
        const o = e.target.closest("[data-fopen]"), r = e.target.closest("[data-frep]"), d = e.target.closest("[data-fdel]");
        if (o) openCase(find(o.dataset.fopen));
        if (r) {
            const c = find(r.dataset.frep); ffill(c); fsaveDraft();
            const cc = fcollect(), errs = fvalidate(cc);
            if (errs.length) { go("fcalc"); showErrs(errs); return; }
            showReport(cc, compute(cc)); go("freport"); totalChanged(c);
        }
        if (d) {
            const c = find(d.dataset.fdel);
            if (!await confirmBox("حذف حساب", "هل تريد حذف حساب الرسوم لـ <b>" + esc(c.name) + "</b> نهائياً من هذا الجهاز؟ يُنصح بتحميل نسخة احتياطية أولاً.", "حذف", true)) return;
            if (!store(KEY_FEES, load(KEY_FEES, []).filter(function (x) { return x.id !== c.id; }))) { toast("تعذر الحذف في هذا المتصفح.", "bad"); return; }
            if (fCurrentId === c.id) { fCurrentId = null; currentBatch = null; $("#feeBadge").textContent = "حساب جديد"; fsaveDraft(); }
            if (fLastInput && fLastInput.id === c.id) clearReport();
            renderList(); checkSame(); toast("حُذف الحساب", "ok");
        }
    });

    function uniq(a) { return a.filter(function (x, i) { return a.indexOf(x) === i; }); }
    function clearReport() {
        fLastInput = null; fLastResult = null;
        $("#feeReport").innerHTML = ""; $("#feeReportEmpty").hidden = false; $("#feeReportBox").hidden = true;
    }

    /* ---------- الشخص نفسه في حسابات محفوظة: تنبيه بما دفعه سابقاً ---------- */
    function key(s) { return norm(String(s || "").trim()).replace(/[\u064B-\u0652\u0640]/g, "").replace(/\s+/g, " "); }
    function samePerson(a, b) {
        if (key(a.fileNo) && key(a.fileNo) === key(b.fileNo)) return true;
        return !!(key(a.name) && key(a.fatherName) && key(a.motherName) && key(a.name) === key(b.name) && key(a.fatherName) === key(b.fatherName) && key(a.motherName) === key(b.motherName));
    }
    function paidOf(c) {
        const legacy = (c.paidYears || []).map(Number), d = c.paidDates || {};
        const list = function (arr, p) { return uniq(arr.map(Number).concat(legacy)).sort().map(function (y) { return y + (d[p + y] ? " (" + F.fmtDate(d[p + y]) + ")" : ""); }); };
        return { c: list(c.paidC || [], "c"), b: list(c.paidB || [], "b") };
    }
    const personFields = ["name", "fatherName", "motherName", "nationalId", "memberNo", "birthDate", "branch", "phone", "fileNo"];
    const lookup = $("#findLawyer"), matches = $("#lawyerMatches");
    lookup.addEventListener("input", function () {
        const query = key(lookup.value);
        matches.replaceChildren();
        matches.hidden = query.length < 2;
        if (matches.hidden) return;
        const people = [];
        for (const c of load(KEY_FEES, [])) {
            if (![c.fileNo, c.memberNo, c.name].some(v => key(v).includes(query))) continue;
            if (!people.some(person => samePerson(person, c))) people.push(c);
            if (people.length === 6) break;
        }
        if (!people.length) matches.textContent = "لا نتائج مطابقة";
        people.forEach(function (person) {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = [person.name, person.fatherName && "الأب " + person.fatherName, person.fileNo && "إضبارة " + person.fileNo, person.branch].filter(Boolean).join(" · ");
            button.onclick = function () {
                if (personFields.some(field => fval(field) && person[field] && key(fval(field)) !== key(person[field]))) {
                    toast("البيانات الحالية تختلف عن الحساب المختار. افتح معاملة جديدة أو صحّح الحقول المختلفة.", "warn");
                    return;
                }
                fillPerson(person);
                lookup.value = "";
                matches.hidden = true;
                fform.elements.name.focus();
            };
            matches.appendChild(button);
        });
    });
    lookup.addEventListener("keydown", function (e) {
        if (e.key === "Escape") matches.hidden = true;
    });
    function fillPerson(source) {
        personFields.forEach(function (field) {
            if (!fval(field) && source[field]) fform.elements[field].value = source[field];
        });
        frefresh();
        fsaveDraft();
        checkSame();
    }
    let sameMatches = [];
    function checkSame() {
        const cur = { name: fval("name"), fatherName: fval("fatherName"), motherName: fval("motherName"), fileNo: fval("fileNo") }, box = $("#samePerson");
        sameMatches = load(KEY_FEES, []).filter(function (x) { return x.id !== fCurrentId && samePerson(cur, x); });
        if (!sameMatches.length) { box.classList.add("hidden"); box.innerHTML = ""; return; }
        box.classList.remove("hidden");
        box.innerHTML = '<div class="alert warn"><b><i class="ti ti-user-search"></i> يوجد حساب محفوظ للشخص نفسه (' + sameMatches.length + ')</b><ul class="imp-list">' +
            sameMatches.map(function (x, index) {
                const p = paidOf(x);
                return "<li><b>" + esc(x.name) + "</b> · " + esc((x.kinds && x.kinds.length ? x.kinds : [x.kind]).map(function (k) { return F.KINDS[k] || ""; }).join(" + ")) +
                    (x.savedAt ? " · حُفظ " + new Date(x.savedAt).toLocaleDateString("ar-SY-u-nu-latn") : "") +
                    ' <button type="button" class="btn sm" data-copy-person="' + index + '">تعبئة بيانات المحامي الناقصة</button>' +
                    "<br>دفع مركزية: " + (p.c.length ? esc(p.c.join("، ")) : "لا شيء مسجل") + " — دفع فرع: " + (p.b.length ? esc(p.b.join("، ")) : "لا شيء مسجل") + "</li>";
            }).join("") + "</ul>" +
            '<button type="button" class="btn sm" data-same-apply><i class="ti ti-checks"></i>اعتبر ما دفعه هناك مدفوعاً هنا</button></div>';
    }
    $("#samePerson").addEventListener("click", function (e) {
        const copy = e.target.closest("[data-copy-person]");
        if (copy) {
            const source = sameMatches[copy.dataset.copyPerson];
            if (!samePerson(fcollect(), source)) { checkSame(); return; }
            fillPerson(source);
            return;
        }
        if (!e.target.closest("[data-same-apply]")) return;
        let n = 0;
        rememberStatuses();
        sameMatches.forEach(function (x) {
            const legacy = (x.paidYears || []).map(Number), d = x.paidDates || {};
            (x.paidC || []).map(Number).concat(legacy).forEach(function (y) { if (paidC.indexOf(y) < 0) { paidC.push(y); n++; } if (d["c" + y] && !paidDates["c" + y]) paidDates["c" + y] = d["c" + y]; });
            (x.paidB || []).map(Number).concat(legacy).forEach(function (y) { if (paidB.indexOf(y) < 0) { paidB.push(y); n++; } if (d["b" + y] && !paidDates["b" + y]) paidDates["b" + y] = d["b" + y]; });
        });
        renderLive(); fsaveDraft();
        toast(n ? "عُلّمت " + n + " دفعة سابقة مدفوعةً في هذا الحساب." : "لا دفعات جديدة لتعليمها.", n ? "ok" : "warn");
    });
    ["name", "fatherName", "motherName", "fileNo"].forEach(function (n) { fform.elements[n].addEventListener("input", function () { clearTimeout(checkSame._t); checkSame._t = setTimeout(checkSame, 350); }); });

    /* ---------- الربط مع التنقل ---------- */
    function openCase(c) {
        ffill(c); fsaveDraft(); go("fcalc"); toast("فُتح الحساب", "ok", 2000); totalChanged(c);
    }
    window.FeesUI = {
        openCase,
        onPage: function (sec) {
            if (sec === "freport" && fLastInput) {
                const c = fcollect();
                if (JSON.stringify(c) === JSON.stringify(fLastInput)) return;
                const errors = fvalidate(c);
                if (errors.length) {
                    clearReport();
                    toast(esc(errors[0]), "bad");
                } else {
                    fLastInput = c;
                    fLastResult = compute(c);
                    renderReportMode();
                }
            }
            if (sec === "fcases") renderList();
            if (sec === "fcalc") { updateHints(); renderLive(); }
            if (sec === "fsettings" && window.FeeSettingsUI) openSettings(sec, window.FeeSettingsUI.fill);
            if (sec === "help" && window.HelpUI) window.HelpUI.render();
        },
        settings: feeSettings,
        signs: FEES_SIGNS,
        /* بعد حفظ الإعدادات: تحديث الأوصاف والنتيجة الحية والتقرير المفتوح */
        refresh: function () { updateHints(); renderLive(); if (fLastInput) showReport(fLastInput, compute(fLastInput)); }
    };
    updateHints();
    const draft = load(KEY_FDRAFT, null);
    ffill(draft && (draft.kind || (draft.kinds && draft.kinds.length)) ? draft : { kinds: ["new"], scope: "both", status: "active" });
})();
