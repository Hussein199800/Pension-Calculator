"use strict";

/* تُحفظ كل معاملة في القائمة العادية. لا نحتفظ بملف Excel أو بنسخة ثانية من السجل. */
function setupFeeBatches({compute, key, toLatin, renderList}) {
    const file = $("#batchFile"), rate = $("#batchRate");
    const info = $("#batchInfo"), preview = $("#batchPreview"), save = $("#batchSave");
    const source = $("#feeSource"), batch = $("#feeBatch"), send = $("#batchExport");
    let rows = [], pending = [], request = 0, filename = "";

    function excel(name, data) {
        const bytes = XLSXIO.build([{name, rows:data, widths:[36,14,23,23], headerRows:[0]}]);
        download(name + ".xlsx", new Blob(bytes), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    }
    const F = FeesCalc, options = F.KIND_ORDER.filter(k => k !== "exempt");
    const fields = {
        name:"الاسم", ageDirect:"العمر", joinDate:"تاريخ الانتساب", fileNo:"رقم الإضبارة",
        operations:"العمليات", annFrom:"من سنة", annTo:"إلى سنة", birthDate:"تاريخ الميلاد",
        decisionDate:"تاريخ القرار", eventDate:"تاريخ الشطب أو الترقين", gapYears:"سنوات الانقطاع",
        lastPaidYear:"آخر سنة مدفوعة", masterDate:"تاريخ النقل للأساتذة"
    };
    const needed = {
        new:["ageDirect","joinDate","birthDate"], annualOnly:["joinDate","ageDirect","annFrom","annTo","birthDate"],
        secStruck:["decisionDate"], admStruck:["birthDate","decisionDate","eventDate","gapYears"],
        reCancel:["birthDate","decisionDate","eventDate","gapYears"], omitted:["decisionDate","joinDate","lastPaidYear"],
        cancelSelf:["eventDate","joinDate","lastPaidYear"], traineeToMaster:["masterDate"], transfer:[]
    };
    const chooser = $("#batchKinds"), from = $("#batchFrom"), to = $("#batchTo");
    chooser.innerHTML = options.map(k => '<label><input type="checkbox" value="' + k + '"' +
        (k === "new" ? " checked" : "") + '><b>' + esc(F.KINDS[k]) + '</b></label>').join("");
    View.decorateChoices(chooser);
    function selected() { return Array.from(chooser.querySelectorAll(":checked"), el => el.value); }
    function template(kinds) {
        const columns = Object.keys(fields).filter(k => ["name","fileNo","operations"].includes(k) ||
            kinds.some(op => needed[op].includes(k)));
        const sheets = [
            {name:"المعاملات", rows:[columns.map(k => fields[k])], widths:columns.map(k => k === "operations" ? 50 : 23), headerRows:[0]},
            {name:"دليل العمليات", rows:[["العمليات","الأعمدة المرتبطة"], ...options.map(k =>
                [F.KINDS[k], needed[k].map(v => fields[v]).join("، ")])], widths:[40,80], headerRows:[0]}
        ];
        download("نموذج العمليات.xlsx", new Blob(XLSXIO.build(sheets)), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    }
    $("#batchTemplate").onclick = () => template(selected());
    $("#batchAll").onclick = () => template(options);
    to.value = new Date().getFullYear();
    function configure() {
        const kinds = selected();
        $("#batchAnnual").hidden = !kinds.includes("annualOnly") && !rows.some(row =>
            key(row.cells.operations).includes(key(F.KINDS.annualOnly)));
        $("#batchHelp").textContent = "استخدم عمود «تاريخ الانتساب» أو «تاريخ القيد». " +
            (kinds.includes("new") ? "للقيد أدخل العمر عند الانتساب أو تاريخ الميلاد. القيود قبل 2026 تتبع جداول سنتها. يشمل القيد السنوي حتى السنة الحالية. اختر «رسوم سنوية» لتعديل الفترة. " : "") +
            ($("#batchAnnual").hidden ? "" : "اترك البداية فارغة للحساب من السنة التالية لقيد كل شخص. لا تتكرر سنوية القيد. للسنوي وحده اكتب العمر عند القيد إذا تجاوز 45. ") +
            "راجع أسماء العمليات في الورقة الثانية من النموذج.";
        review();
    }
    function prepare(cells, date1904) {
        const text = k => String(cells[k] ?? "").trim();
        const numeric = k => toLatin(text(k));
        const names = text("operations").split(/[+،,]/).map(key);
        const requested = text("operations") ? names.map(n => options.find(k => key(F.KINDS[k]) === n)) : selected();
        const kinds = options.filter(k => requested.includes(k));
        const has = k => kinds.includes(k);
        const c = {name:text("name"), fileNo:text("fileNo"), kinds, kind:kinds[0], scope:$("#batchScope input:checked").value,
            yearState:{}, status:"other", batch:{rate:null}};
        const fail = message => ({c, problem:message});
        if (!c.name) return fail("الاسم ناقص");
        if (requested.includes(undefined)) return fail("عملية غير معروفة: " + text("operations"));
        if (!kinds.length) return fail("اختر عملية");
        if (has("new") && !text("joinDate")) return fail("تاريخ الانتساب ناقص في صف المحامي");
        const use = k => kinds.some(op => needed[op].includes(k));
        for (const k of ["joinDate","birthDate","eventDate","decisionDate","masterDate"]) {
            if (!use(k)) continue;
            if (!text(k)) continue;
            const value = parseDay(cells[k], date1904);
            const day = F.parseDate(value);
            if (!day || day.y > F.YEAR_MAX || day.y < (k === "birthDate" ? 1900 : F.YEAR_MIN))
                return fail("تحقق من " + fields[k]);
            c[k] = value;
        }
        if (c.birthDate && (c.joinDate && c.birthDate >= c.joinDate || c.decisionDate && c.birthDate >= c.decisionDate))
            return fail("تحقق من تاريخ الميلاد");
        const year = c.joinDate?.slice(0,4);
        if (use("ageDirect") && text("ageDirect")) {
            c.ageDirect = numeric("ageDirect");
            if (!/^\d{1,3}$/.test(c.ageDirect) || +c.ageDirect < 1 || +c.ageDirect > 120) return fail("تحقق من العمر");
            if (has("new")) c.ageMode = "direct";
            if (c.birthDate && c.joinDate && F.ageRow(c.birthDate, c.joinDate).raw !== +c.ageDirect)
                return fail("العمر يختلف عن العمر المحسوب من الميلاد");
        }
        if (has("new")) {
            c.statusYear = has("annualOnly") ? year : String(Math.max(+year, new Date().getFullYear()));
            if (year >= 2026) c.batch.rate = Number(rate.value) || null;
        }
        if (has("annualOnly")) {
            const start = numeric("annFrom") || toLatin(from.value.trim());
            c.annTo = numeric("annTo") || toLatin(to.value.trim()) || String(new Date().getFullYear());
            if (!start && !numeric("annTo") && +year > +c.annTo && +c.annTo === new Date().getFullYear()) c.annTo = year;
            const included = year === c.annTo && !start;
            if (included && !has("new")) c.afterJoin = true;
            c.annFrom = start || (year && !included ? String(+year + 1) : "");
            c.annualRange = true;
            c.annOver45 = +c.ageDirect > 45;
            if (c.birthDate && !year && !c.ageDirect) return fail("أدخل تاريخ الانتساب لحساب العمر من الميلاد");
            if ((!c.annFrom && !included) || !c.annTo) return fail("حدّد بداية السنوي ونهايته أو أدخل تاريخ الانتساب");
            if (year && c.annFrom && +c.annFrom < +year) return fail("بداية السنوي قبل القيد");
        }
        if (has("traineeToMaster") && !c.masterDate) return fail("أدخل تاريخ النقل للأساتذة");
        for (const k of ["gapYears","lastPaidYear"]) if (use(k)) c[k] = numeric(k);
        return {c, problem:""};
    }

    function parseDay(value, date1904) {
        if (typeof value === "number" && value > 0 && value < 100000)
            return new Date((Math.floor(value) - (date1904 ? 24107 : 25569)) * 86400000).toISOString().slice(0,10);
        const raw = toLatin(String(value ?? "").trim());
        if (!raw) return "";
        const parts = raw.split(/[./-]/);
        if (parts.length !== 3) return "";
        if (parts[2].length === 4) parts.reverse();
        return parts.map(n => n.padStart(2,"0")).join("-");
    }
    function clear(message) {
        info.textContent = message;
        preview.replaceChildren();
        pending = [];
        save.hidden = true;
    }
    function review() {
        if (!rows.length) return;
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
        const seen = new Set(), files = new Set();
        function identity(c) {
            const kinds = [...(c.kinds || [c.kind])].sort();
            const signature = [kinds.join("+"), c.scope || "central",
                kinds.includes("annualOnly") && c.annFrom, kinds.includes("annualOnly") && c.annTo,
                c.decisionDate, c.eventDate, c.masterDate].join("|");
            const id = [key(c.name), c.joinDate, c.ageDirect || c.birthDate, signature].join("|");
            const number = key(c.fileNo) + "|" + signature;
            return {id, number:key(c.fileNo) ? number : ""};
        }
        function remember({id, number}) {
            seen.add(id);
            if (number) files.add(number);
        }
        function duplicate(c) {
            const original = identity(c);
            const found = original.number ? files.has(original.number) : seen.has(original.id);
            remember(original);
            c.batch.original = original;
            return found;
        }
        saved.forEach(c => {
            remember(identity(c));
            if (c.batch?.original) remember(c.batch.original);
        });
        const lines = [];
        let errors = 0, skipped = 0, firstIssue = "";
        for (const {cells, index, date1904} of rows) {
            let {c, problem} = prepare(cells, date1904);
            const r = problem ? null : compute(c);
            if (r && r.errors.length) problem = r.errors.join(" ");
            let note;
            if (problem) {
                errors++;
                note = problem;
                if (!firstIssue) firstIssue = "الصف " + index + " · " + problem;
            }
            else if (duplicate(c)) { skipped++; note = "مكرر، لن يُحفظ"; }
            else {
                c.savedTotal = r.total;
                pending.push(c);
                note = r.warnings.join(" ") || "جاهز";
            }
            const label = c.kinds.map(k => View.operation(k,F.KINDS[k])).join(" ");
            const first = r?.annFrom || (r?.joinYear && r.joinYear < r.endYear ? r.joinYear + 1 : null);
            const period = first ? first + "–" + (r.annTo || r.endYear) : r?.joinYear ? "ضمن القيد فقط" : "";
            lines.push("<tr><td><b>" + esc(c.name) + "</b><small>الصف " + index + "</small></td>" +
                '<td data-title="تاريخ الانتساب"><bdi>' + F.fmtDate(c.joinDate) + '</bdi></td><td class="n" data-title="المتبقي ل.س">' + (problem ? "—" : F.fmt(r.total)) +
                '</td><td data-title="الحالة" class="' + (note === "جاهز" ? "" : "field-warn") + '">' + esc(note) +
                '</td><td>' + label + '</td><td data-title="العمر">' + esc(c.ageDirect || r?.age?.raw || "—") +
                '</td><td dir="ltr" data-title="السنوي">' + esc(period || "—") + "</td></tr>");
        }
        info.textContent = filename + " · جاهز " + pending.length + " · مكرر " + skipped + " · أخطاء " + errors +
            (errors ? " — " + firstIssue + ". صحّح الصفوف في الملف وأعد رفعه قبل الحفظ." : "");
        preview.innerHTML = "<table><thead><tr><th>المحامي</th><th>تاريخ الانتساب</th><th>المتبقي ل.س</th><th>الحالة</th><th>العمليات</th><th>العمر</th><th>السنوي</th></tr></thead><tbody>" + lines.join("") + "</tbody></table>";
        save.hidden = errors > 0 || !pending.length;
        save.textContent = "حفظ " + pending.length + " معاملة";
        return saved;
    }
    file.onchange = async () => {
        const seq = ++request, input = file.files[0];
        rows = [];
        clear("");
        if (!input) return;
        info.textContent = "جارٍ قراءة الملف ومراجعة الصفوف…";
        try {
            filename = input.name;
            const book = await XLSXIO.read(await input.arrayBuffer());
            if (seq !== request) return;
            const [head = [], ...data] = book.sheets[0]?.rows || [];
            const headers = head.map(v => {
                const title = key(v);
                return [key("تاريخ القيد"), key("تاريخ الانتساب (القيد)")].includes(title) ? key(fields.joinDate) : title;
            });
            const columns = Object.values(fields).map(label => headers.indexOf(key(label)));
            if (headers.filter(v => v === key(fields.joinDate)).length > 1)
                throw Error("يوجد أكثر من عمود لتاريخ الانتساب. اعتمد عموداً واحداً في الملف.");
            if (columns[0] < 0) throw Error("استخدم النموذج المرفق. يلزم عمود الاسم في الورقة الأولى.");
            if (columns.some((j,i) => j !== -1 && headers.filter(v => v === key(Object.values(fields)[i])).length > 1))
                throw Error("عنوان عمود مكرر. راجع عناوين النموذج.");
            rows = data.map((row,i) => ({date1904:book.date1904, cells:Object.fromEntries(Object.keys(fields).map((k,n) => [k,row[columns[n]]])), index:i+2}))
                .filter(row => Object.values(row.cells).some(v => String(v ?? "").trim()));
            if (!rows.length) throw Error("لا أسماء في الورقة الأولى.");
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
