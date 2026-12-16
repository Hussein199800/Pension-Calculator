"use strict";
/* عناصر النموذج الديناميكية تحتاج أسماء بعد كل إعادة رسم. */
const Access = (() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    function theme(mode) {
        const dark = mode === "dark" || (mode !== "light" && media.matches);
        document.documentElement.dataset.theme = dark ? "dark" : "light";
        $("#themeBtn").setAttribute("aria-pressed", String(dark));
        $('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue("--canvas").trim();
    }
    function autoTheme() { theme(lsGet(KEY_THEME)); }
    media.addEventListener("change",autoTheme);
    autoTheme();

    $(".pension-jumps").onclick = e => {
        const button = e.target.closest("button[aria-controls]");
        if (!button) return;
        const panel = document.getElementById(button.getAttribute("aria-controls"));
        panel.focus({preventScroll:true});
        panel.scrollIntoView({block:"start"});
    };
    function tab(id) {
        for (const button of $$("[data-fs-tab]")) {
            const active = button.dataset.fsTab === String(id);
            button.setAttribute("aria-pressed", String(active));
            document.getElementById(button.getAttribute("aria-controls")).hidden = !active;
        }
    }
    $(".fs-tabs").onclick = e => {
        const button = e.target.closest("[data-fs-tab]");
        if (button) tab(button.dataset.fsTab);
    };
    function labelTables(container) {
        for (const el of container.querySelectorAll("input, select, textarea")) {
            if (el.labels?.length || el.hasAttribute("aria-label") || el.type === "hidden") continue;
            const td = el.closest("td"), tr = el.closest("tr");
            const header = td?.closest("table").tHead?.rows[0]?.cells[td.cellIndex];
            const name = header?.textContent || el.title || el.placeholder;
            if (name) el.setAttribute("aria-label", [name, tr?.dataset.age || tr?.dataset.y || tr?.rowIndex,
                el.dataset.k === "name" ? "الاسم" : ""].filter(Boolean).join(" "));
        }
        for (const box of container.querySelectorAll(".table-wrap")) {
            if (box.closest(".fee-party")) continue;
            box.tabIndex = 0;
            box.setAttribute("role","region");
            box.setAttribute("aria-label",box.closest(".card")?.querySelector("h3")?.textContent || "جدول قابل للتمرير");
        }
        for (const el of container.querySelectorAll("label.btn:has(input[type=file])")) {
            el.tabIndex = 0;
            el.setAttribute("role","button");
        }
        container.querySelectorAll(".ti").forEach(icon => icon.setAttribute("aria-hidden","true"));
    }
    labelTables(document);
    $$(".seg button:not([data-fs-tab])").forEach(button => button.setAttribute("aria-pressed",String(button.classList.contains("on"))));
    new MutationObserver(entries => {
        const parents = new Set();
        for (const e of entries) {
            if (e.type === "attributes") {
                if (e.target.matches(".seg button:not([data-fs-tab])")) e.target.setAttribute("aria-pressed", String(e.target.classList.contains("on")));
            } else if (Array.from(e.addedNodes).some(n => n.nodeType === 1)) parents.add(e.target);
        }
        for (const parent of parents) labelTables(parent);
    }).observe(document.body,{childList:true, subtree:true,attributes:true,attributeFilter:["class"]});
    document.addEventListener("keydown", e => {
        if (e.target.matches("label.btn[role=button]") && ["Enter"," "].includes(e.key)) {
            e.preventDefault(); e.target.click();
        }
    });

    // كتابة الأرقام قبل أن يرفض حقل type=number محارف الهاتف.
    const digits = s => s.replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)&15));
    document.addEventListener("beforeinput", e => {
        const el = e.target;
        if (e.isComposing || !e.cancelable || !el.matches("input[type=number]") || !e.data || digits(e.data)===e.data) return;
        e.preventDefault();
        document.execCommand("insertText",false,digits(e.data));
    });
    document.addEventListener("input", e => {
        const el = e.target;
        if (e.isComposing || !el.matches("input.num-in, input[inputmode=numeric], input[type=search], #caseSearch, #feeSearch")) return;
        const clean = digits(el.value);
        if (clean !== el.value) {
            const position = el.selectionStart;
            el.value = clean;
            if (position !== null) el.setSelectionRange(position,position);
        }
    },true);

    const pairs = [
        [/اسم المحامي/,"name"], [/الميلاد/,"birthDate"], [/الانتساب/,"joinDate"], [/الإيصال/,"receiptNo receiptDate"],
        [/سنوات|سنوية/,"annFrom annTo gapYears"], [/العمر/,"ageDirect"], [/سنة النهاية|الترقين|الوفاة/,"statusYear"],
        [/القرار|قرار إعادة/,"decisionDate"], [/الشطب|الترقين/,"eventDate"], [/آخر سنة/,"lastPaidYear"],
        [/الإحالة/,"retirementDate"], [/الخبرة الطبية/,"medicalDate"], [/الوفاة/,"deathDate"],
        [/اليمين/,"serviceStart"], [/الممارسة/,"manY manM"], [/الشهر/,"untilMonth"], [/الورثة/,"status"]
    ];
    function errors(box, list) {
        const form = box.closest("form");
        form.querySelectorAll('[aria-describedby="'+box.id+'"]').forEach(el=>{
            el.removeAttribute("aria-invalid"); el.removeAttribute("aria-describedby");
        });
        if (!list.length) return;
        const fields = new Set();
        for (const [re,names] of pairs) if (list.some(msg=>re.test(msg))) {
            for (const name of names.split(" ")) {
                const el = form.elements[name];
                if (el?.offsetWidth && !el.value) fields.add(el);
            }
        }
        if (!fields.size) {
            const first = Array.from(form.elements).find(el=>el.offsetWidth && el.matches("input,select") && el.name);
            if (first) fields.add(first);
        }
        for (const el of fields) {
            el.setAttribute("aria-invalid","true");
            el.setAttribute("aria-describedby",box.id);
        }
    }

    function trap(event, box) {
        if (event.key !== "Tab") return;
        const focusable = $$('input,select,textarea,button,summary,[tabindex="0"]',box).filter(e=>e.offsetWidth && !e.disabled);
        const first = focusable[0], last = focusable.at(-1);
        if (!first) return;
        if (!box.contains(document.activeElement) || document.activeElement === (event.shiftKey ? first : last)) {
            event.preventDefault();
            (event.shiftKey ? last : first).focus();
        }
    }
    return {theme,tab,errors,trap};
})();
