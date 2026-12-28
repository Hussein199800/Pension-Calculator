"use strict";

/* قراءة الملف وفهم الصفوف في fee-roster.js، وهنا المعاينة والحفظ فقط.
   تُحفظ كل معاملة في القائمة العادية. لا نحتفظ بملف Excel أو بنسخة ثانية من السجل. */
function setupFeeBatches({compute, key, renderList}) {
    const file = $("#batchFile"), rate = $("#batchRate");
    const info = $("#batchInfo"), preview = $("#batchPreview"), save = $("#batchSave");
    const source = $("#feeSource"), batch = $("#feeBatch"), send = $("#batchExport");
    const totals = $("#batchTotals"), agree = $("#batchAgree"), check = $("#batchCheck");
    let rows = [], pending = [], reviewed = [], ignored = [], request = 0, filename = "";

    const F = FeesCalc, Roster = FeeRoster, options = Roster.OPTIONS, fields = Roster.LABEL;
    const today = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2,"0")).join("-"); };
    const data = () => (load(KEY_FSET, null) || {}).data;
    function workbook(name, sheets) {
        download(name + ".xlsx", new Blob(XLSXIO.build(sheets)), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    }
    function excel(name, data, widths = [36,14,23,23]) { workbook(name, [{name, rows:data, widths, headerRows:[0]}]); }
    const chooser = $("#batchKinds"), from = $("#batchFrom"), to = $("#batchTo");
    chooser.innerHTML = options.map(k => '<label><input type="checkbox" value="' + k + '"' +
        (k === "new" ? " checked" : "") + '><b>' + esc(F.KINDS[k]) + '</b></label>').join("");
    View.decorateChoices(chooser);
    function selected() { return Array.from(chooser.querySelectorAll(":checked"), el => el.value); }
    function template(kinds, name) {
        if (!kinds.length) { toast("اختر عملية واحدة على الأقل لتجهيز نموذجها.", "warn"); return; }
        workbook(name, Roster.template(kinds, {today:today(), data:data()}));
    }
    $("#batchTemplate").onclick = () => template(selected(), "نموذج العمليات المختارة");
    $("#batchAll").onclick = () => template(options, "نموذج كل العمليات");
    to.value = new Date().getFullYear();
    function configure() {
        const kinds = selected();
        $("#batchAnnual").hidden = !kinds.includes("annualOnly") && !rows.some(row =>
            Roster.parseKinds(row.cells.operations).kinds.includes("annualOnly"));
        $("#batchHelp").textContent = "استخدم عمود «تاريخ الانتساب» أو «تاريخ القيد». " +
            (kinds.includes("new") ? "للقيد أدخل العمر عند الانتساب أو تاريخ الميلاد. القيود قبل 2026 تتبع جداول سنتها. يشمل القيد السنوي حتى السنة الحالية، أو حتى «إلى سنة» إن كُتبت في الصف. " : "") +
            ($("#batchAnnual").hidden ? "" : "اترك البداية فارغة للحساب من السنة التالية لقيد كل شخص. لا تتكرر سنوية القيد. للسنوي وحده اكتب العمر عند القيد إذا تجاوز 45. ") +
            "الاستثناءات (إعفاء، دفع سابق، سنوات، بنود) لها أعمدة ذهبية في النموذج.";
        review();
    }
    function settings() {
        return {kinds:selected(), scope:$("#batchScope input:checked").value, from:from.value, to:to.value,
            rate:rate.value, today:today(), data:data()};
    }

    function clear(message) {
        info.textContent = message;
        preview.replaceChildren();
        totals.replaceChildren();
        agree.hidden = check.hidden = true;
        pending = [];
        reviewed = [];
        save.hidden = true;
    }
    function review() {
        if (!rows.length) return;
        const agreed = $("#batchAgreeBox").checked ? $("#batchAgreeList").textContent : "";
        clear("");
        let saved;
        try {
            const raw = localStorage.getItem(KEY_FEES);
            saved = raw === null ? [] : JSON.parse(raw);
            if (!Array.isArray(saved) || saved.some(c => !c || typeof c !== "object" || (c.kinds && !Array.isArray(c.kinds)))) throw Error();
        } catch {
            clear("تعذرت قراءة المحفوظات. لم يتغير أي سجل.");
            return;
        }
        // Records by person, by file number and by operation, to tell a repeated row from a different person.
        const seen = new Map(), files = new Map(), people = new Map();
        const push = (map, id, value) => { if (id) map.set(id, [...(map.get(id) || []), value]); };
        function identity(c) {
            const kinds = [...(c.kinds || [c.kind])].sort();
            const signature = [kinds.join("+"), c.scope || "central",
                kinds.includes("annualOnly") && c.annFrom, kinds.includes("annualOnly") && c.annTo,
                c.decisionDate, c.eventDate, c.masterDate].join("|");
            const id = [key(c.name), c.joinDate, c.ageDirect || c.birthDate, signature].join("|");
            const number = key(c.fileNo) + "|" + signature;
            return {id, number:key(c.fileNo) ? number : ""};
        }
        function remember(c, {id, number}, where, total) {
            const entry = {name:id.split("|")[0], title:c.name, file:key(c.fileNo), father:key(c.fatherName), where, total};
            push(seen, id, entry);
            push(files, number, entry);
            push(people, entry.file ? "f" + entry.file : "", entry);
            push(people, "n" + entry.name + "|" + (c.joinDate || ""), entry);
        }
        // {problem} the number belongs to someone else, {same} the row repeats a record, {note} another record of the person.
        function compare(c, original, total) {
            const mine = {name:key(c.name), file:key(c.fileNo), father:key(c.fatherName)};
            const agrees = e => (!mine.file || !e.file || mine.file === e.file) && (!mine.father || !e.father || mine.father === e.father);
            const byFile = original.number ? files.get(original.number) || [] : [];
            const same = byFile.find(e => e.name === mine.name) || (seen.get(original.id) || []).find(agrees);
            if (same) return {same, note:"مكرر مع " + same.where + "، لن يُحفظ" + (mine.file || mine.father ? "" : ". إن كان شخصاً آخر فاكتب اسم الأب") + (same.total != null && same.total !== total ?
                ". المبلغ هناك مختلف: " + F.fmt(same.total) + ". لتعديله افتح الحساب المحفوظ أو صحّح الملف" : "")};
            if (byFile.length) return {problem:"رقم الإضبارة " + c.fileNo + " مستعمل باسم «" + byFile[0].title + "» في " + byFile[0].where};
            const other = [...(mine.file ? people.get("f" + mine.file) || [] : []), ...(people.get("n" + mine.name + "|" + (c.joinDate || "")) || []).filter(agrees)][0];
            return {note:other ? "للشخص معاملة أخرى في " + other.where + "، تأكد من عدم تكرار الرسوم." : ""};
        }
        saved.forEach(c => {
            const now = identity(c), old = c.batch?.original;
            remember(c, now, "المحفوظات", c.savedTotal);
            if (old && (old.id !== now.id || old.number !== now.number)) remember(c, old, "المحفوظات", c.savedTotal);
        });
        const opts = settings(), sum = {central:0, branch:0, total:0};
        const confirm = ignored.map(x => "العمود «" + x.title + "» لا تعرفه الحاسبة ولن يُستعمل (" + x.count + " خانة، مثل «" + x.sample.slice(0,40) + "»).");
        for (const row of rows) {
            const item = {index:row.index, ...Roster.evaluate(row, opts)}, {c, r} = item;
            let state = "", note = "";
            if (!item.problem) {
                const original = identity(c), found = compare(c, original, r.total);
                if (found.problem) item.problem = found.problem;
                else if (found.same) { state = "skip"; note = found.note; }
                else {
                    if (found.note) item.notes.unshift(found.note);
                    remember(c, original, "الصف " + row.index, r.total);
                    c.batch.original = original;
                    c.savedTotal = r.total;
                    sum.central += r.summary.central.due;
                    sum.branch += r.summary.branch.due;
                    sum.total += r.total;
                    pending.push(c);
                    item.confirm.forEach(text => confirm.push("الصف " + row.index + ": " + text));
                }
            }
            item.state = item.problem ? "error" : state || (item.notes.length ? "note" : "ready");
            item.message = item.problem || note || item.notes.join(" ") || "جاهز";
            reviewed.push(item);
        }
        const count = state => reviewed.filter(x => x.state === state).length;
        const errors = count("error"), skipped = count("skip"), firstError = reviewed.find(x => x.state === "error");
        const list = state => { const all = reviewed.filter(x => x.state === state).map(x => x.index); return all.slice(0,12).join("، ") + (all.length > 12 ? "…" : ""); };
        info.textContent = filename + " · جاهز " + pending.length + " · مكرر " + skipped + " · أخطاء " + errors +
            (errors ? " — الصف " + firstError.index + " · " + firstError.problem + ". صحّح الصفوف (" + list("error") + ") في الملف وأعد رفعه قبل الحفظ." : ".") +
            (skipped ? " لن تُحفظ الصفوف المكررة: " + list("skip") + "." : "") +
            (count("note") ? " صفوف عليها تنبيه: " + list("note") + "." : "");
        const party = (name, value) => "<div>" + name + " <b><bdi>" + F.fmt(value) + "</bdi></b></div>";
        totals.innerHTML = pending.length ? party("المركزية", sum.central) + party("الفرع", sum.branch) + party("إجمالي " + pending.length + " معاملة ل.س", sum.total) : "";
        // Rows that block saving come first.
        const lines = [...reviewed.filter(x => x.problem), ...reviewed.filter(x => !x.problem)].map(item => {
            const {c, r} = item, ok = !item.problem;
            const first = r?.annFrom || (r?.joinYear && r.joinYear < r.endYear ? r.joinYear + 1 : null);
            const period = first ? first + "–" + (r.annTo || r.endYear) : r?.joinYear ? "ضمن القيد فقط" : "";
            const share = ok && c.scope === "both" ? "<small>مركزية " + F.fmt(r.summary.central.due) + "</small><small>فرع " + F.fmt(r.summary.branch.due) + "</small>" : "";
            const age = r?.age ? r.age.raw + (r.age.row !== r.age.raw ? " (سطر " + r.age.row + ")" : "") : c.ageDirect || "—";
            return '<tr class="batch-' + item.state + '"><td><b>' + esc(c.name || "—") + "</b><small>الصف " + item.index + (c.fatherName ? " · الأب " + esc(c.fatherName) : "") + "</small></td>" +
                '<td data-title="تاريخ الانتساب"><bdi>' + F.fmtDate(c.joinDate) + '</bdi></td><td class="n" data-title="المتبقي ل.س">' + (ok ? "<b>" + F.fmt(r.total) + "</b>" + share : "—") +
                '</td><td data-title="الحالة" class="' + (item.state === "ready" ? "" : "field-warn") + '">' + esc(item.message) +
                '</td><td>' + c.kinds.map(k => View.operation(k,F.KINDS[k])).join(" ") + item.exceptions.map(text => '<small class="batch-exc">' + esc(text) + "</small>").join("") +
                '</td><td data-title="العمر">' + esc(age) + '</td><td dir="ltr" data-title="السنوي">' + esc(period || "—") + "</td></tr>";
        });
        preview.innerHTML = "<table><thead><tr><th>المحامي</th><th>تاريخ الانتساب</th><th>المتبقي ل.س</th><th>الحالة</th><th>العمليات</th><th>العمر</th><th>السنوي</th></tr></thead><tbody>" + lines.join("") + "</tbody></table>";
        $("#batchAgreeList").innerHTML = confirm.map(text => "<li>" + esc(text) + "</li>").join("");
        agree.hidden = !confirm.length || !pending.length || errors > 0;
        $("#batchAgreeBox").checked = !!confirm.length && agreed === $("#batchAgreeList").textContent;
        check.hidden = false;
        offer();
        return saved;
    }
    function offer() {
        save.hidden = reviewed.some(x => x.state === "error") || !pending.length || (!agree.hidden && !$("#batchAgreeBox").checked);
        save.textContent = "حفظ " + pending.length + " معاملة";
    }
    $("#batchAgreeBox").onchange = offer;
    check.onclick = () => {
        const state = {error:"خطأ", note:"جاهز مع تنبيه", skip:"مكرر لن يُحفظ", ready:"جاهز"};
        const head = ["الصف","الاسم","اسم الأب","رقم الإضبارة","العمليات","تاريخ الانتساب","العمر المعتمد","الجهة","أصل الرسوم","المعفى","المدفوع سابقاً",
            "المتبقي للمركزية","المتبقي للفرع","المتبقي ل.س","الاستثناءات","الحالة","التنبيه أو الخطأ"];
        excel("كشف مراجعة الدفعة", [head, ...reviewed.map(({c, r, index, ...item}) => {
            const both = k => r.summary.central[k] + r.summary.branch[k];
            return [index, c.name, c.fatherName, c.fileNo, c.kinds.map(k => F.KINDS[k]).join(" + "), c.joinDate ? F.fmtDate(c.joinDate) : "", r?.age?.raw ?? c.ageDirect, F.SCOPE[c.scope],
                ...(item.problem ? ["","","","","",""] : [both("original"), both("exempt"), both("paid"), r.summary.central.due, r.summary.branch.due, r.total]),
                item.exceptions.join("؛ "), state[item.state], item.message === "جاهز" ? "" : item.message];
        })], [7,28,16,14,34,15,12,16,13,11,14,16,14,14,48,18,60]);
    };
    file.onchange = async () => {
        const seq = ++request, input = file.files[0];
        rows = [];
        ignored = [];
        clear("");
        if (!input) return;
        info.textContent = "جارٍ قراءة الملف ومراجعة الصفوف…";
        try {
            filename = input.name;
            const book = await XLSXIO.read(await input.arrayBuffer());
            if (seq !== request) return;
            const roster = Roster.readBook(book);
            rows = roster.rows;
            ignored = roster.ignored;
            $("#batchAgreeBox").checked = false;
            configure();
        } catch (error) {
            if (seq === request) { rows = []; clear(error.message || "تعذرت قراءة الملف."); }
        } finally {
            if (seq === request) file.value = "";
        }
    };
    chooser.onchange = configure;
    rate.onchange = from.onchange = to.onchange = $("#batchScope").onchange = review;
    configure();
    save.onclick = () => {
        const before = JSON.stringify(pending);
        const saved = review();
        if (save.hidden || !pending.length) return;
        if (before !== JSON.stringify(pending)) { toast("تغيّرت البيانات. راجع المعاينة ثم احفظ.", "warn"); return; }
        const now = new Date();
        const id = crypto.randomUUID ? crypto.randomUUID() : now.getTime() + "-" + Math.random().toString(36).slice(2);
        const label = "دفعة " + now.toLocaleString("ar-SY-u-nu-latn") + " · " + pending.length + " معاملة";
        const cases = pending.map((c,i) => ({...c, batch:{...c.batch, id, label}, id:"f" + id + "-" + (i+1),
            savedBy:me ? me.username : "", savedAt:now.toISOString()}));
        if (!store(KEY_FEES, cases.concat(saved))) {
            toast("تعذّر حفظ الدفعة. تأكد من المساحة المتاحة.", "bad", 0, true); return;
        }
        rows = [];
        clear("تم حفظ " + cases.length + " معاملة.");
        $("#feeSearch").value = "";
        chosen.clear();
        source.value = "group";
        filter(cases);
        batch.value = id;
        $("#batchPanel").open = false;
        go("fcases");
        toast("حُفظت " + cases.length + " معاملة مستقلة", "ok");
    };

    // يبقى التحديد أثناء البحث، ولا نمرر للمشاركة إلا الأعمدة المعروضة في المعاينة.
    const chosen = new Set(), openShare = $("#feeShare");
    let visible = [];
    function shareable(c) { return !!c.id && Number.isFinite(c.savedTotal); }
    function checkBox(c) {
        return '<input type="checkbox" data-share-case="' + esc(c.id) + '" aria-label="تحديد ' + esc(c.name) +
            '" ' + (chosen.has(c.id) ? "checked " : "") + (shareable(c) ? "" : 'disabled title="أكمل الحساب واحفظه أولاً"') + '>';
    }
    function selection() {
        openShare.disabled = !chosen.size;
        openShare.textContent = "معاينة ومشاركة (" + chosen.size + ")";
        $("#feeUnselect").disabled = !chosen.size;
        $("#feeSelect").disabled = !visible.some(shareable);
        send.hidden = chosen.size > 0;
        $("#exportHint").hidden = chosen.size > 0;
    }
    $("#feeCasesList").addEventListener("change", e => {
        const el = e.target.closest("[data-share-case]");
        if (!el) return;
        if (el.checked) chosen.add(el.dataset.shareCase);
        else chosen.delete(el.dataset.shareCase);
        selection();
    });
    $("#feeSelect").onclick = () => {
        visible.filter(shareable).forEach(c => chosen.add(c.id));
        renderList();
    };
    $("#feeUnselect").onclick = () => { chosen.clear(); renderList(); };
    openShare.onclick = () => {
        const selected = load(KEY_FEES, []).filter(c => chosen.has(c.id) && shareable(c));
        if (selected.length !== chosen.size) { renderList(); toast("تغيّرت المحفوظات، راجع التحديد.", "warn"); return; }
        modal(`<h3>كشف المستحقات · ${selected.length} معاملة</h3>
            <p>راجع الأسماء قبل المشاركة. يشمل الكشف كل ما حدّدته حتى خارج نتائج البحث الحالية.</p>
            <div class="row">
                <label class="check"><input type="checkbox" id="shareOp"> نوع العملية</label>
                <label class="check"><input type="checkbox" id="shareDate"> تاريخ الانتساب</label>
            </div>
            <div class="table-wrap" id="sharePreview"></div>
            <textarea id="shareFallback" readonly hidden aria-label="النص للنسخ"></textarea>
            <div class="actions">
                <button class="btn primary" id="shareText">مشاركة النص</button>
                <button class="btn" id="copyText">نسخ النص</button>
                <button class="btn" id="shareExcel">تنزيل Excel</button>
                <button class="btn" data-modal="cancel">إغلاق</button>
            </div>`, {wide:true});
        let table, message;
        const fallback = $("#shareFallback");
        function draw() {
            const op = $("#shareOp").checked, day = $("#shareDate").checked;
            table = [["الاسم", ...(op ? ["العملية"] : []), ...(day ? ["تاريخ الانتساب"] : []), "المتبقي ل.س"]];
            selected.forEach(c => {
                const row = [c.name];
                if (op) row.push((c.kinds || [c.kind]).map(k => F.KINDS[k]).join(" + "));
                if (day) row.push(F.fmtDate(c.joinDate));
                table.push([...row, c.savedTotal]);
            });
            const display = table.map(row => row.map(v => typeof v === "number" ? F.fmt(v) : v));
            const tr = (row, tag) => "<tr>" + row.map(v => "<" + tag + ">" + esc(v) + "</" + tag + ">").join("") + "</tr>";
            $("#sharePreview").innerHTML = "<table><thead>" + tr(display[0], "th") + "</thead><tbody>" +
                display.slice(1).map(row => tr(row,"td")).join("") + "</tbody></table>";
            message = display.map(row => row.join(" | ")).join("\n");
            fallback.hidden = true;
            fallback.value = message;
        }
        $("#shareOp").onchange = $("#shareDate").onchange = draw;
        draw();
        $("#shareExcel").onclick = () => excel("كشف المستحقات", table);
        $("#copyText").onclick = async () => {
            try { await navigator.clipboard.writeText(message); toast("نُسخ الكشف", "ok"); }
            catch { fallback.hidden = false; fallback.select(); }
        };
        $("#shareText").hidden = !navigator.share;
        $("#shareText").onclick = async () => {
            try { await navigator.share({text:message}); }
            catch (e) { if (e.name !== "AbortError") toast("تعذرت المشاركة. انسخ النص أو نزّل الملف.", "warn"); }
        };
    };

    function filter(all) {
        const valid = new Set(all.filter(shareable).map(c => c.id));
        chosen.forEach(id => { if (!valid.has(id)) chosen.delete(id); });
        const selected = batch.value;
        const groups = new Map(all.filter(c => c.batch).map(c => [c.batch.id, c.batch.label]));
        batch.replaceChildren(new Option("كل الدفعات", ""));
        groups.forEach((label,id) => batch.add(new Option(label,id)));
        batch.disabled = source.value === "single";
        if (!batch.disabled && groups.has(selected)) batch.value = selected;
        return all.filter(c => (!source.value || source.value === (c.batch ? "group" : "single")) &&
            (!batch.value || c.batch?.id === batch.value));
    }
    source.onchange = batch.onchange = renderList;
    function updateExport(list) {
        visible = list;
        selection();
        send.disabled = !batch.value || !list.length || list.some(c => c.savedTotal == null);
        send.textContent = "تنزيل كشف الدفعة Excel" + (batch.value ? " (" + list.length + ")" : "");
        send.onclick = () => {
            if (send.disabled) return;
            const data = list.map(c => [c.name, c.ageDirect && (c.ageMode === "direct" || !c.kinds.includes("new")) ? Number(c.ageDirect) :
                (compute(c).age?.raw ?? ""), FeesCalc.fmtDate(c.joinDate), c.savedTotal]);
            excel("كشف المستحقات", [[fields.name, fields.ageDirect, fields.joinDate, "المتبقي ل.س"], ...data]);
        };
    }
    return {filter, updateExport, checkBox};
}
