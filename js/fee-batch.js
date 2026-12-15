"use strict";

/* تُحفظ كل معاملة في القائمة العادية. لا نحتفظ بملف Excel أو بنسخة ثانية من السجل. */
function setupFeeBatches({compute, key, toLatin, renderList}) {
    const headers = ["الاسم", "العمر", "تاريخ الانتساب", "رقم الإضبارة"];
    const file = $("#batchFile"), date = $("#batchDate"), rate = $("#batchRate");
    const info = $("#batchInfo"), preview = $("#batchPreview"), save = $("#batchSave");
    const source = $("#feeSource"), batch = $("#feeBatch"), send = $("#batchExport");
    let rows = [], pending = [], request = 0, filename = "";

    function excel(name, data) {
        const bytes = XLSXIO.build([{name, rows:data, widths:[36,14,23,23], headerRows:[0]}]);
        download(name + ".xlsx", new Blob(bytes), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    }
    $("#batchTemplate").onclick = () => excel("نموذج الانتساب", [headers]);

    function parseDay(value) {
        if (typeof value === "number" && Number.isInteger(value) && value > 0 && value < 100000)
            return new Date((value - 25569) * 86400000).toISOString().slice(0,10);
        const raw = toLatin(String(value ?? "").trim());
        if (!raw) return date.value;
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
        const saved = load(KEY_FEES, []);
        const seen = new Set(), files = new Set();
        function duplicate(c) {
            const id = key(c.name) + "|" + c.joinDate + "|" + Number(c.ageDirect);
            const number = key(c.fileNo);
            const found = number ? files.has(number) : seen.has(id);
            seen.add(id);
            if (number) files.add(number);
            return found;
        }
        saved.filter(c => (c.kinds || [c.kind]).includes("new")).forEach(duplicate);
        const lines = [];
        let errors = 0, skipped = 0;
        for (const {cells, index} of rows) {
            const name = String(cells[0] ?? "").trim();
            const ageDirect = toLatin(String(cells[1] ?? "").trim());
            const joinDate = parseDay(cells[2]), day = FeesCalc.parseDate(joinDate);
            const c = {name, ageDirect, ageMode:"direct", joinDate, fileNo:String(cells[3] ?? "").trim(),
                yearState:{}, status:"other", statusYear:joinDate.slice(0,4), scope:"both", kind:"new", kinds:["new"],
                batch:{rate:Number(rate.value) || null}};
            let problem = "";
            if (!name) problem = "الاسم ناقص";
            else if (!/^\d{1,3}$/.test(ageDirect)) problem = "أدخل العمر بالسنوات";
            else if (!day || day.y < 2026 || day.y > FeesCalc.YEAR_MAX) problem = "حدّد تاريخاً صحيحاً من 2026";
            const r = problem ? null : compute(c);
            if (r && r.errors.length) problem = r.errors.join(" ");
            let note;
            if (problem) { errors++; note = problem; }
            else if (duplicate(c)) { skipped++; note = "مكرر، لن يُحفظ"; }
            else {
                c.savedTotal = r.total;
                pending.push(c);
                note = r.warnings.join(" ") || "جاهز";
            }
            lines.push("<tr><td>" + index + "</td><td>" + esc(name) + "</td><td>" + esc(ageDirect) +
                "</td><td>" + FeesCalc.fmtDate(day) + "</td><td>" + (problem ? "—" : FeesCalc.fmt(r.total)) +
                '</td><td class="' + (note === "جاهز" ? "" : "field-warn") + '">' + esc(note) + "</td></tr>");
        }
        info.textContent = filename + " · جاهز " + pending.length + " · مكرر " + skipped + " · أخطاء " + errors +
            (errors ? " — صحّح الصفوف في الملف وأعد رفعه قبل الحفظ." : "");
        preview.innerHTML = "<table><thead><tr><th>الصف</th><th>الاسم</th><th>العمر</th><th>الانتساب</th><th>المتبقي ل.س</th><th>الحالة</th></tr></thead><tbody>" + lines.join("") + "</tbody></table>";
        save.hidden = errors > 0 || !pending.length;
        save.textContent = "حفظ " + pending.length + " معاملة";
    }
    file.onchange = async () => {
        const seq = ++request, input = file.files[0];
        rows = [];
        clear("");
        if (!input) return;
        try {
            filename = input.name;
            const book = await XLSXIO.read(await input.arrayBuffer());
            if (seq !== request) return;
            const [head = [], ...data] = book.sheets[0]?.rows || [];
            const columns = headers.map(label => head.findIndex(v => key(v) === key(label)));
            if (columns[0] < 0 || columns[1] < 0) throw Error("استخدم النموذج المرفق. يلزم عمود الاسم وعمود العمر.");
            if (columns.some((j,i) => j !== -1 && head.filter(v => key(v) === key(headers[i])).length > 1))
                throw Error("عنوان عمود مكرر. راجع عناوين النموذج.");
            rows = data.map((row,i) => ({cells:columns.map(j => row[j]), index:i+2}))
                .filter(row => row.cells.some(v => String(v ?? "").trim()));
            if (!rows.length) throw Error("لا أسماء في الورقة الأولى.");
            review();
        } catch (error) {
            if (seq === request) { rows = []; clear(error.message || "تعذرت قراءة الملف."); }
        } finally {
            if (seq === request) file.value = "";
        }
    };
    date.onchange = rate.onchange = review;
    save.onclick = () => {
        const before = JSON.stringify(pending);
        review();
        if (save.hidden || !pending.length) return;
        if (before !== JSON.stringify(pending)) { toast("تغيّرت البيانات. راجع المعاينة ثم احفظ.", "warn"); return; }
        const now = new Date();
        const id = crypto.randomUUID ? crypto.randomUUID() : now.getTime() + "-" + Math.random().toString(36).slice(2);
        const label = "دفعة " + now.toLocaleString("ar-SY") + " · " + pending.length + " منتسب";
        const cases = pending.map((c,i) => ({...c, batch:{...c.batch, id, label}, id:"f" + id + "-" + (i+1),
            savedBy:me ? me.username : "", savedAt:now.toISOString()}));
        if (!store(KEY_FEES, cases.concat(load(KEY_FEES, [])))) {
            toast("تعذّر حفظ الدفعة. تأكد من المساحة المتاحة.", "bad"); return;
        }
        rows = [];
        clear("تم حفظ " + cases.length + " معاملة.");
        $("#feeSearch").value = "";
        source.value = "group";
        filter(cases);
        batch.value = id;
        go("fcases");
    };

    function filter(all) {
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
        send.disabled = !batch.value || !list.length || list.some(c => c.savedTotal == null);
        send.textContent = "تنزيل كشف الدفعة Excel" + (batch.value ? " (" + list.length + ")" : "");
        send.onclick = () => {
            if (send.disabled) return;
            const data = list.map(c => [c.name, c.ageMode === "direct" ? Number(c.ageDirect) :
                (compute(c).age?.raw ?? ""), FeesCalc.fmtDate(c.joinDate), c.savedTotal]);
            excel("كشف المستحقات", [[...headers.slice(0,3), "المتبقي ل.س"], ...data]);
        };
    }
    return {filter, updateExport};
}
