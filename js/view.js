"use strict";
/* إعدادات مستقلة عن بيانات الحساب والتعرفة. */
const View = (() => {
    const root = document.documentElement, panel = $("#viewPanel"), jump = $("#jumpPanel");
    const defaults = {scale:"normal", density:"regular", start:"home", notices:true, still:false};
    const controls = Object.keys(defaults);
    let preferences = {...defaults}, noticeTime = 0, draftTimer;
    const prefKey = () => "pc.view.v1." + me.id;

    function apply() {
        for (const name of controls) {
            const field = $("#" + name);
            if (field.type === "checkbox") field.checked = preferences[name];
            else field.value = preferences[name];
        }
        for (const prop of ["scale","density","still"]) root.dataset[prop] = preferences[prop];
        panel.querySelector("#viewStatus").textContent = "";
        if (!preferences.notices) $("#toasts .feedback")?.remove();
    }
    function savePreferences() {
        apply();
        const ok = store(prefKey(), preferences);
        $("#viewStatus").textContent = ok ? "حُفظت تفضيلات العرض" : "تعذّر حفظ التفضيلات على الجهاز";
    }
    function init() {
        clearTimeout(draftTimer);
        for (const bar of $$("[data-format]")) {
            bar.querySelector("select").value = "auto";
            bar.querySelector("input").checked = false;
            bar.classList.remove("reading-bar");
            bar.querySelector("button").textContent = "قراءة موسّعة";
            $("#" + bar.dataset.format).classList.remove("reading");
        }
        preferences = {...defaults};
        const saved = load(prefKey(), null);
        for (const name of controls) {
            if (!saved) break;
            const field = $("#" + name);
            if (field.type === "checkbox" ? typeof saved[name] === "boolean" :
                Array.from(field.options).some(o => o.value === saved[name])) preferences[name] = saved[name];
        }
        apply();
        $("#toasts").replaceChildren();
        ["report","feeReport"].forEach(format);
    }
    panel.onchange = e => {
        const el = e.target;
        if (el.id === "appearance") {
            Access.theme(el.value);
            $("#viewStatus").textContent = lsSet(KEY_THEME,el.value) ? "حُفظ وضع العرض" : "تعذّر حفظ الوضع";
            return;
        }
        if (!controls.includes(el.id)) return;
        preferences[el.id] = el.type === "checkbox" ? el.checked : el.value;
        savePreferences();
    };
    $("#resetView").onclick = () => { preferences = {...defaults}; savePreferences(); };
    $("#viewBtn").onclick = () => { $("#appearance").value = ["light","dark"].includes(lsGet(KEY_THEME)) ? lsGet(KEY_THEME) : "auto"; $("#viewStatus").textContent = ""; panel.showModal(); };
    for (const dialog of [panel,jump]) dialog.addEventListener("click", e => {
        const rect = dialog.getBoundingClientRect();
        if (e.target === dialog && (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom)) dialog.close();
    });

    // إشعار واحد للعمليات السريعة، مع أولوية لرسائل الحفظ والفشل.
    function notice(message) {
        if (!me || !preferences.notices || panel.open || jump.open || $$("#toasts .bad").some(el => el.style.display !== "none")) return;
        const holder = $("#toasts");
        holder.querySelector(".feedback")?.remove();
        holder.querySelector(".ok")?.remove();
        const el = document.createElement("div");
        el.className = "toast feedback";
        el.textContent = message;
        holder.append(el);
        noticeTime = Date.now();
        setTimeout(() => el.remove(), 1850);
    }
    function draft(key, value) {
        const saved = store(key, value);
        const id = key === KEY_DRAFT ? "calc" : "fcalc";
        const issue = document.querySelector('[data-failed="' + id + '"]');
        if (!saved) {
            clearTimeout(draftTimer);
            if (!issue) {
                toast("تعذّر حفظ المسودة على الجهاز. احتفظ بالبيانات قبل مغادرة الصفحة.", "bad", 0, true);
                $("#toasts").lastElementChild.dataset.failed = id;
            }
            return;
        }
        issue?.remove();
        clearTimeout(draftTimer);
        if (!me || current !== id || !document.activeElement?.closest("#feeForm, #caseForm")) return;
        draftTimer = setTimeout(() => {
            if (current === id && Date.now() - noticeTime > 2300 && !$("#toasts .toast"))
                notice("حُفظت المسودة على الجهاز");
        }, 550);
    }
    const search = $("#jumpSearch"), results = $("#jumpResults");
    const normal = s => s.replace(/[أإآ]/g,"ا").replace(/[ً-ْ]/g,"").replace(/ة/g,"ه").trim();
    function matches() {
        const words = normal(search.value).split(/\s+/);
        results.replaceChildren();
        const pages = Object.entries(PAGES).map(([id,p]) => ({
            id, label:p.title, hint:$('#sideNav [data-sec="' + id + '"] small').textContent
        }));
        pages.unshift({id:"fcalc", label:"العمليات الجماعية", hint:"استيراد Excel", batch:true});
        for (const p of pages) {
            if (!words.every(w => normal(p.label + " " + p.hint).includes(w))) continue;
            const button = document.createElement("button");
            button.innerHTML = "<b>" + esc(p.label) + "</b><small>" + esc(p.hint) + "</small>";
            button.onclick = () => {
                jump.close();
                go(p.id);
                if (p.batch) { $("#batchPanel").open = true; $("#batchPanel summary").focus(); }
            };
            results.append(button);
        }
        if (!results.children.length) results.textContent = "لا يوجد قسم مطابق";
    }
    $("#jumpBtn").onclick = () => { search.value = ""; matches(); jump.showModal(); search.focus(); };
    $("#closeJump").onclick = () => jump.close();
    search.oninput = matches;
    search.onkeydown = e => { if (e.key === "Enter" && !e.isComposing) results.firstElementChild?.click(); };
    document.addEventListener("keydown", e => {
        if (me && (e.ctrlKey || e.metaKey) && e.code === "KeyK" && !panel.open && !$("#modalRoot").children.length) {
            e.preventDefault();
            if (jump.open) jump.close(); else $("#jumpBtn").click();
        }
    });

    // تنسيق النسخة المعروضة فقط. يتبعها التنزيل والطباعة من العنصر نفسه.
    function format(id) {
        const paper = $("#" + id), doc = paper.querySelector(".rpt");
        if (!doc) return;
        const prefs = document.querySelector('[data-format="' + id + '"]');
        const size = prefs.querySelector("select").value;
        const base = id === "feeReport" ? FeesUI.settings().fontSize : pensionPrint().fontSize;
        const font = size === "auto" ? base : size;
        doc.classList.toggle("fs-l", font === "l");
        doc.classList.toggle("fs-s", font === "s");
        doc.classList.toggle("economy", prefs.querySelector("input").checked);
    }
    for (const id of ["report","feeReport"]) {
        const paper = $("#" + id), bar = document.createElement("div");
        bar.dataset.format = id;
        bar.className = "print-options";
        bar.innerHTML = '<label>خط التقرير <select><option value="auto">حسب الإعدادات</option><option value="s">صغير</option><option value="">عادي</option><option value="l">كبير</option></select></label>' +
            '<label class="check"><input type="checkbox"> توفير الحبر</label><button class="btn sm" type="button">قراءة موسّعة</button>';
        paper.before(bar);
        bar.onchange = () => format(id);
        bar.querySelector("button").onclick = () => {
            const on = paper.classList.toggle("reading");
            bar.querySelector("button").textContent = on ? "إنهاء القراءة" : "قراءة موسّعة";
            bar.classList.toggle("reading-bar",on);
            if (on) paper.scrollTop = 0;
        };
        document.addEventListener("keydown", e => {
            if (e.key === "Escape" && paper.classList.contains("reading")) bar.querySelector("button").click();
        });
    }
    // نفس الرمز واللون للعملية عند اختيارها وفي النتائج والمحفوظات.
    const operationStyles = new Map([
        ["new", ["success","user-plus"]], ["secStruck", ["danger","user-shield"]],
        ["admStruck", ["warning","briefcase"]], ["cancelSelf", ["cancel","calendar-minus"]],
        ["reCancel", ["renew","restore"]], ["omitted", ["accent","hourglass"]],
        ["transfer", ["branch","route"]], ["traineeToMaster", ["central","id-badge-2"]],
        ["annualOnly", ["annual","calendar-dollar"]], ["exempt", ["exempt","discount-check"]],
        ["ordinary", ["central","briefcase"]], ["health", ["danger","heart-rate-monitor"]],
        ["heirs", ["renew","users-group"]]
    ]);
    function operation(kind, title) {
        const [tone, icon] = operationStyles.get(kind) || ["cancel","file-text"];
        return '<span class="op-chip tone-' + tone + '"><i class="ti ti-' + icon + '" aria-hidden="true"></i>' + esc(title) + '</span>';
    }
    function decorateChoices(container) {
        for (const input of container.querySelectorAll("label>input")) {
            const style = operationStyles.get(input.value);
            if (!style) continue;
            const label = input.closest("label");
            label.classList.add("tone-" + style[0], "operation-choice");
            const icon = document.createElement("i");
            icon.className = "ti ti-" + style[1];
            icon.setAttribute("aria-hidden","true");
            label.prepend(icon);
        }
    }
    document.querySelectorAll(".types").forEach(decorateChoices);
    return {operation, decorateChoices, init, start:() => preferences.start, notice, draft, format};
})();
