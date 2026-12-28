// اختبارات العمليات الجماعية: قراءة الجدول والاستثناءات، ومطابقة المبالغ بحساب مستقل عن fees.js
// التشغيل: node tests/roster.test.js
'use strict';
const assert = require('assert');
const fs = require('fs');
const F = require('../js/fees.js'), R = require('../js/fee-roster.js'), X = require('../js/xlsx-io.js');
const SRC = JSON.parse(fs.readFileSync(__dirname + '/fees.source.json', 'utf8'));
const TODAY = '2026-12-28';
const OPT = { kinds: ['new'], scope: 'both', from: '', to: '2026', rate: '2026', today: TODAY };
let passed = 0;
async function t(name, fn) { try { await fn(); passed++; console.log('✔ ' + name); } catch (e) { console.error('✘ ' + name + '\n  ' + e.message); process.exitCode = 1; } }
const bufOf = sheets => Buffer.concat(X.build(sheets).map(b => Buffer.from(b)));
const load = async sheets => R.readBook(await X.read(bufOf(sheets)));
const one = (cells, opt) => R.evaluate({ cells, index: 2 }, { ...OPT, ...opt });
const total = (cells, opt) => { const v = one(cells, opt); assert.strictEqual(v.problem, '', v.problem); return v.r.total; };
const bad = (cells, re, opt) => { const v = one(cells, opt); assert.ok(re.test(v.problem), 'توقع خطأ ' + re + ' فجاء: ' + (v.problem || v.r.total)); };

/* ---------- حساب مستقل: من ملف المصدر المنسوخ من fees_2026.xlsx، بلا أي دالة من fees.js ---------- */
const OVER = { 2020: 130, 2021: 300, 2022: 500, 2023: 600, 2024: 600, 2025: 600, 2026: 4000 };
const annualC = (y, over) => (over && OVER[y]) || SRC.annual[y];
const annualB = y => (y >= 2026 ? 3000 : 0);
const tableOf = y => (y <= 2020 ? 2020 : y === 2025 ? 2024 : y);
const sum = o => Object.entries(o).reduce((s, [k, v]) => s + (k === 'annual' ? 0 : v), 0);
/* جدول الفرع 2026 مكتوب هنا من جديد: قيد + إسعاف + تعاون + تكافل + تمرين + إضبارة */
function branchItems(row) {
  const i = row - 30, reg = i <= 10 ? 10000 + i * 1000 : i <= 15 ? 21500 + (i - 11) * 1500 : 29500 + (i - 16) * 2000, fund = 2000 + i * 500;
  return reg + fund * 2 + (fund - 1000) + (row <= 41 ? 5000 : 2000) + 3000;
}
function expected(join, raw, end) {
  const row = Math.min(50, Math.max(30, raw)), over = raw > 45, items = { ...SRC.tables[tableOf(join)][row] };
  if (row > 45) items.death = 0;
  let c = sum(items), b = branchItems(row);
  for (let y = join; y <= end; y++) { c += annualC(y, over); b += annualB(y); }
  return { c, b };
}

(async () => {
  await t('مطابقة 2,592 حالة انتساب (كل سنة 2018–2026، كل عمر 18–65، ثلاث جهات، عمر أو ميلاد) بحساب مستقل', () => {
    let n = 0;
    for (let join = 2018; join <= 2026; join++) for (let age = 18; age <= 65; age++) for (const scope of ['both', 'central', 'branch']) {
      const e = expected(join, age, 2026), want = scope === 'central' ? e.c : scope === 'branch' ? e.b : e.c + e.b;
      assert.strictEqual(total({ name: 'أ', joinDate: '15/6/' + join, ageDirect: age }, { scope }), want, [join, age, scope].join());
      /* الميلاد الذي يعطي العمر نفسه بعد رفع الكسر: قبل الانتساب بـ(age−1) سنة ويوم */
      assert.strictEqual(total({ name: 'أ', joinDate: '15/6/' + join, birthDate: '14/6/' + (join - age + 1) }, { scope }), want, 'ميلاد ' + [join, age, scope].join());
      n += 2;
    }
    assert.strictEqual(n, 2592);
  });
  await t('السنوات والدفع والإعفاء لكل طرف: 1,458 تركيبة تطابق الطرح اليدوي', () => {
    let n = 0;
    for (const age of [30, 45, 46]) for (let join = 2018; join <= 2026; join++) for (const ex of ['', 'المركزية', 'الفرع', 'الجهتان', 'الجهتان مع سنوية القيد'])
      for (const pd of ['', 'المركزية', 'الفرع مع سنوية القيد']) for (const y of ['', String(join), join + '-2026']) for (const yp of ['', '2026']) {
        if ((ex.includes('المركزية') || ex.includes('الجهتان')) && pd.includes('المركزية')) continue;
        if ((ex.includes('الفرع') || ex.includes('الجهتان')) && pd.includes('الفرع')) continue;
        const v = one({ name: 'أ', joinDate: '1/1/' + join, ageDirect: age, exemptOf: ex, paidOf: pd, exemptYearsC: y, paidYearsB: yp });
        const over = age > 45, items = { ...SRC.tables[tableOf(join)][age] }; if (over) items.death = 0;
        const exC = /المركزية|الجهتان/.test(ex), exB = /الفرع|الجهتان/.test(ex), pC = /المركزية/.test(pd), pB = /الفرع/.test(pd);
        let c = exC || pC ? 0 : sum(items), b = exB || pB ? 0 : branchItems(age);
        for (let k = join; k <= 2026; k++) {
          const offC = (y === String(join) && k === join) || y.includes('-') || (ex.includes('سنوية') && k === join);
          const offB = (yp && k === 2026) || ((ex.includes('سنوية') || pd.includes('سنوية')) && k === join);
          c += offC ? 0 : annualC(k, over); b += offB ? 0 : annualB(k);
        }
        /* سنة 2026 معفاة ومدفوعة معاً للفرع: يجب أن تُرفض */
        if (ex.includes('سنوية') && yp && join === 2026) { assert.ok(/معفاة ومدفوعة/.test(v.problem), v.problem); n++; continue; }
        assert.strictEqual(v.problem, '', v.problem);
        assert.deepStrictEqual([v.r.summary.central.due, v.r.summary.branch.due, v.r.total], [c, b, c + b], [age, join, ex, pd, y, yp].join('|'));
        n++;
      }
    assert.strictEqual(n, 27 * 9 * 6);
  });
  await t('العمليات الأخرى بمبالغ محسوبة باليد', () => {
    const y = (a, b, over) => { let s = 0; for (let i = a; i <= b; i++) s += annualC(i, over) + annualB(i); return s; };
    assert.strictEqual(total({ name: 'أ', operations: 'رسوم سنوية', joinDate: '1/1/2019', ageDirect: 47, lastPaidYear: 2020 }), y(2021, 2026, true));
    assert.strictEqual(total({ name: 'أ', operations: 'رسوم سنوية', annFrom: 2024, annTo: 2025, ageDirect: 30 }), 1500);
    assert.strictEqual(total({ name: 'أ', operations: 'رسوم سنوية', joinDate: '1/1/2026' }), 0);
    assert.strictEqual(total({ name: 'أ', operations: 'النقل من فرع إلى آخر' }), 15000);
    assert.strictEqual(total({ name: 'أ', operations: 'النقل من فرع إلى آخر', branchFee: '7,500' }), 17500);
    assert.strictEqual(total({ name: 'أ', operations: 'أستذة', masterDate: '28/2/2026' }), 950 + 5000);
    assert.strictEqual(total({ name: 'أ', operations: 'أستذة', masterDate: '1/3/2026' }), 5050 + 5000);
    assert.strictEqual(total({ name: 'أ', operations: 'إعادة قيد مشطوب أمني', decisionDate: '1/6/2026' }), y(2011, 2026) + 20000);
    assert.strictEqual(total({ name: 'أ', operations: 'إعادة قيد مشطوب إداري', birthDate: '1/1/1985', eventDate: '1/3/2022', decisionDate: '1/6/2026' }), 20000 + 20000 + 2500 + 5 * 2500 + 2000 + 20000);
    assert.strictEqual(total({ name: 'أ', operations: 'إعادة القيد بعد الترقين', birthDate: '1/1/1970', gapYears: '0', decisionDate: '1/6/2026', optional: 'الهوية، شارة الصدر' }), 10000 + 10000 + 2000 + 2000 + 10000);
    assert.strictEqual(total({ name: 'أ', operations: 'إعادة قيد المُغفَل', lastPaidYear: 2022, decisionDate: '1/6/2026', ageDirect: 30 }), 10000 + 5000 + y(2023, 2026));
    assert.strictEqual(total({ name: 'أ', operations: 'انتساب جديد + رسوم سنوية', joinDate: '1/1/2020', ageDirect: 30 }), total({ name: 'أ', joinDate: '1/1/2020', ageDirect: 30 }));
    assert.strictEqual(total({ name: 'أ', joinDate: '15/1/2026', ageDirect: 30, printsAmount: '1500' }), 61000 + 1500);
  });
  await t('أخطاء النسخة السابقة: التخفيض فوق 45، «إلى سنة»، سنة الميلاد وحدها، آخر سنة مدفوعة', () => {
    assert.strictEqual(total({ name: 'أ', operations: 'ترقين القيد بطلب المحامي', birthDate: '1/1/1970', joinDate: '1/1/2020', eventDate: '1/5/2026', lastPaidYear: 2023 }), 600 + 600 + 4000 + 3000);
    const e = expected(2020, 30, 2022);
    assert.strictEqual(total({ name: 'أ', joinDate: '1/1/2020', ageDirect: 30, annTo: 2022 }), e.c + e.b);
    bad({ name: 'أ', joinDate: '1/1/2026', birthDate: 1996 }, /ليس تاريخاً كاملاً/);
    bad({ name: 'أ', joinDate: '1/1/2026', birthDate: '1996' }, /ليس تاريخاً كاملاً/);
    assert.strictEqual(total({ name: 'أ', operations: 'رسوم سنوية', joinDate: '1/1/2020', ageDirect: 30, lastPaidYear: 2024 }), 750 + 5000 + 3000);
    bad({ name: 'أ', operations: 'رسوم سنوية', joinDate: '1/1/2020', annFrom: 2022, lastPaidYear: 2024 }, /لا يوافق/);
  });
  await t('التواريخ: نص، أرقام عربية، تسلسل Excel (1900 و1904)، ووقت ملحق؛ والمبهم يُرفض', () => {
    for (const [v, w] of [['28/5/2023', '2023-05-28'], ['٢٨/٠٥/٢٠٢٣', '2023-05-28'], ['2023-5-28', '2023-05-28'], ['28.5.2023', '2023-05-28'], ['\u200f28/5/2023 ', '2023-05-28'], ['2023-05-28 00:00:00', '2023-05-28'], [45074, '2023-05-28'], [45074.7, '2023-05-28']]) assert.strictEqual(R.parseDay(v), w, String(v));
    assert.strictEqual(R.parseDay(45074 - 1462, true), '2023-05-28');
    for (const v of ['5/28/2023', '30/2/2023', '5/6/23', '2023', 2023, 20230528, 'أيار 2023', '28/5/2023/1']) assert.strictEqual(R.parseDay(v), null, String(v));
  });
  await t('السنوات والجهات: صيغ مختلفة، وغير المفهوم يُرفض ولا يُخمَّن', () => {
    for (const [v, w] of [['2024', [2024]], [2024, [2024]], ['2023-2025', [2023, 2024, 2025]], ['من 2023 إلى 2025', [2023, 2024, 2025]], ['٢٠٢٢، ٢٠٢٤', [2022, 2024]], ['2022 و 2024', [2022, 2024]], ['2024 و2022', [2022, 2024]], ['لا', []]]) assert.deepStrictEqual(R.parseYears(v).years, w, String(v));
    for (const v of ['2025-2023', '24', '2024 تقريباً', 20242025, 'نعم']) assert.strictEqual(R.parseYears(v), null, String(v));
    assert.deepStrictEqual(R.parseParty('المركزية والفرع'), { central: true, branch: true, year: false });
    assert.deepStrictEqual(R.parseParty('الفرع مع سنوية القيد'), { central: false, branch: true, year: true });
    for (const v of ['نعم', 'غير معفى من الفرع', 'نصف الفرع', 'سنوية القيد']) assert.strictEqual(R.parseParty(v), null, v);
  });
  await t('لا تجاهل بصمت: كل خانة غير مستعملة أو متناقضة خطأ واضح', () => {
    const N = { name: 'أ', joinDate: '15/1/2026', ageDirect: 30 };
    bad({ ...N, annFrom: 2024 }, /لا تستعمله/); bad({ ...N, masterDate: '1/1/2026' }, /لا تستعمله/);
    bad({ ...N, exemptOf: 'نعم' }, /غير مفهوم/); bad({ ...N, exemptOf: 'الفرع', paidOf: 'الفرع' }, /معفاة ومدفوعة/);
    bad({ ...N, exemptOf: 'الفرع', scope: 'المركزية' }, /خارج جهة/); bad({ ...N, exemptReason: 'قرار' }, /بلا تحديد/);
    bad({ ...N, exemptItems: 'بند خيالي' }, /لا يوجد بند/); bad({ ...N, exemptItems: 'رسم الانتساب' }, /أكثر من بند/);
    bad({ ...N, exemptYearsC: '2026', paidYearsC: '2026' }, /معفاة ومدفوعة/); bad({ ...N, exemptYearsC: '2019' }, /لا رسم سنوي/);
    bad({ ...N, birthDate: '1/1/1980' }, /يختلف عن العمر/); bad({ ...N, ageDirect: '#N/A' }, /خطأ من Excel/); bad({ ...N, ageDirect: 30.5 }, /غير صالح/);
    bad({ ...N, regStatus: 'متوفى' }, /إلى سنة/); bad({ ...N, receiptNo: '5' }, /معاً/); bad({ ...N, operations: 'نقل' }, /غير معروفة/);
    bad({ name: 'أ', operations: 'رسوم سنوية', joinDate: '1/1/2020', exemptOf: 'الفرع' }, /أعمدة السنوات/);
    bad({ name: 'أ', operations: 'المغفل', decisionDate: '1/1/2026', lastPaidYear: 2020, ageDirect: 47 }, /فوق 45/);
    bad({ name: 'أ', operations: 'مشطوب إداري', birthDate: '1/1/1985', eventDate: '1/3/2022', decisionDate: '1/6/2026', gapYears: 2 }, /تخالف المحسوبة/);
    assert.strictEqual(one({ ...N, notes: 'معفى من الفرع' }).confirm.length, 1);
    assert.strictEqual(one({ ...N, notes: 'طالب نشيط' }).confirm.length, 0);
    assert.ok(one({ ...N, exemptOf: 'الفرع' }).notes.some(x => /سنوية القيد 2026 للفرع \(3,000\) ما زالت مطلوبة/.test(x)));
  });
  await t('عدة عمليات: الاستثناء لكل العمليات أو لعملية بعينها، وبند واحد بلا بقية البنود', () => {
    const M = { name: 'أ', operations: 'انتساب جديد + أستذة', joinDate: '1/1/2024', ageDirect: 30, masterDate: '5/4/2026' }, base = one(M).r;
    const reg = branchItems(30);
    assert.strictEqual(total({ ...M, exemptOf: 'الفرع' }), base.total - reg - 5000);
    assert.strictEqual(total({ ...M, exemptOf: 'الفرع', onlyOps: 'أستذة' }), base.total - 5000);
    const N = { name: 'أ', joinDate: '15/1/2026', ageDirect: 30 };
    assert.strictEqual(total({ ...N, exemptItems: 'إضبارة وروب' }), 58000);
    assert.strictEqual(total({ ...N, exemptItems: 'إضبارة وروب', exemptOf: 'الفرع' }), total({ ...N, exemptOf: 'الفرع' }));
    bad({ ...N, paidItems: 'إضبارة وروب', exemptOf: 'الفرع' }, /معفى ومدفوعاً/);
    assert.strictEqual(total({ ...N, paidItems: 'اضبارة وروب، متطلبات التمرين' }), 53000);
  });
  await t('قراءة الورقة: صف عنوان قبل الجدول، ترتيب مختلف، أعمدة مجهولة تُبلَّغ، وورقة الأمثلة لا تُقرأ', async () => {
    const book = await load([{ name: 'كشف', rows: [['كشف منتسبي 2026'], [], ['م', 'العمر', 'اسم المحامي', 'تاريخ القيد', 'الجامعة'], [1, 30, 'سامي', '15/1/2026', 'حلب'], [], [2, '٣٢', 'ليلى', 46037, ''], [3]] }, { name: 'أمثلة', rows: [['الاسم'], ['مثال']] }]);
    assert.deepStrictEqual(book.rows.map(r => [r.index, r.cells.name]), [[4, 'سامي'], [6, 'ليلى']]);
    assert.deepStrictEqual(book.ignored, [{ title: 'الجامعة', count: 1, sample: 'حلب' }]);
    await assert.rejects(load([{ name: 'a', rows: [['الاسم'], ['س']] }, { name: 'b', rows: [['الاسم'], ['ص']] }]), /أكثر من ورقة/);
    await assert.rejects(load([{ name: 'a', rows: [['الاسم', 'تاريخ القيد', 'تاريخ الانتساب'], ['س']] }]), /أكثر من عمود/);
    await assert.rejects(load([{ name: 'a', rows: [['العمر'], [3]] }]), /عمود «الاسم»/);
    await assert.rejects(load([{ name: 'a', rows: [['الاسم']].concat(Array.from({ length: 5001 }, (_, i) => ['س' + i])) }]), /5,000/);
  });
  await t('ملف حقيقي: خلايا مدموجة ومعادلة بلا نتيجة وصف مخفي ونص مشترك فارغ لا يزيح الأسماء', async () => {
    const enc = new TextEncoder();
    /* نعيد كتابة ورقة النموذج نفسها بمحتوى يدوي */
    const patch = async (sheetXml, shared) => {
      const b = await bufOf([{ name: 'a', rows: [['الاسم']] }]);
      const files = await X.unzip(b), dec = new TextDecoder(), out = {};
      for (const k of Object.keys(files)) out[k] = dec.decode(files[k]);
      out['xl/worksheets/sheet1.xml'] = '<worksheet><sheetData>' + sheetXml + '</worksheet>';
      if (shared) out['xl/sharedStrings.xml'] = shared;
      return zipOf(out, enc);
    };
    const H = '<row r="1"><c r="A1" t="inlineStr"><is><t>الاسم</t></is></c><c r="B1" t="inlineStr"><is><t>العمر</t></is></c></row>';
    const row = (n, more, attrs) => '<row r="' + n + '"' + (attrs || '') + '><c r="A' + n + '" t="inlineStr"><is><t>س' + n + '</t></is></c>' + (more || '') + '</row>';
    const read = async (xml, sh) => R.readBook(await X.read(await patch(xml, sh)));
    await assert.rejects(read(H + row(2) + '</sheetData><mergeCells><mergeCell ref="B2:B3"/></mergeCells>'), /مدموجة/);
    await assert.rejects(read(H + row(2, '<c r="B2"><f>1+1</f></c>') + '</sheetData>'), /معادلات/);
    const v = await read(H + '<row r="2" ht="5"/>' + row(3, '', ' hidden="1"') + '</sheetData>');
    assert.deepStrictEqual(v.rows.map(r => [r.index, r.hidden]), [[3, true]]);
    const s = await read('<row r="1"><c r="A1" t="s"><v>0</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c></row></sheetData>', '<sst><si><t>الاسم</t></si><si/><si><t>سعيد</t></si></sst>');
    assert.strictEqual(s.rows[0].cells.name, 'سعيد');
  });
  await t('النموذج: فارغ يُرفض بوضوح، وأمثلته كلها صالحة، ويُقرأ بعد تعبئته كما كُتب', async () => {
    for (const kinds of [['new'], ['annualOnly'], R.OPTIONS]) {
      const T = R.template(kinds, { today: TODAY });
      await assert.rejects(load(T), /لا أسماء في ورقة «المعاملات»/);
      const heads = T[0].rows[0].map(c => c.v), rows = R.examples(kinds);
      T[0].rows = T[0].rows.concat(rows.map(e => heads.map(h => { const c = R.COLUMNS.find(x => x.label === h); return e[c.id] === undefined ? '' : e[c.id]; })));
      const book = await load(T);
      assert.strictEqual(book.rows.length, rows.length); assert.strictEqual(book.ignored.length, 0);
      book.rows.forEach((r, i) => {
        const { k, about, ...cells } = rows[i], a = R.evaluate(r, OPT), b = one(cells);
        assert.strictEqual(a.problem, '', about + ': ' + a.problem); assert.strictEqual(a.r.total, b.r.total);
      });
    }
  });
  await t('كل اسم بند في ورقة «القوائم» مقبول في عموده', () => {
    const lists = R.template(R.OPTIONS, { today: TODAY })[3].rows.slice(1).filter(r => r[5]);
    assert.ok(lists.length > 30);
    for (const [, , , , , op, , label] of lists) {
      const k = R.parseKinds(op).kinds[0];
      const cells = { name: 'أ', operations: op, exemptItems: label };
      if (k === 'new') Object.assign(cells, { joinDate: '15/1/2026', ageDirect: 30 });
      if (k === 'traineeToMaster') cells.masterDate = '5/4/2026';
      if (['secStruck', 'admStruck', 'reCancel', 'omitted'].includes(k)) Object.assign(cells, { birthDate: '1/1/1990', joinDate: '1/1/2016', decisionDate: '1/6/2026' });
      if (['admStruck', 'reCancel'].includes(k)) cells.eventDate = '1/1/2022';
      if (k === 'omitted') cells.lastPaidYear = 2024;
      if (['secStruck', 'admStruck', 'reCancel'].includes(k)) cells.optional = 'الهوية، إجازة المحاماة، شارة الصدر';
      const v = one(cells);
      assert.strictEqual(v.problem, '', op + ' / ' + label + ': ' + v.problem);
      assert.strictEqual(v.r.items.filter(i => i.exempt).length, 1);
    }
  });
  console.log(passed + ' اختبارات ناجحة');
})();

/* كاتب ZIP بسيط للاختبار (بلا ضغط، والقارئ لا يفحص CRC) */
function zipOf(files, enc) {
  const parts = [], central = []; let off = 0;
  const w = (n, v) => { const b = Buffer.alloc(n); n === 2 ? b.writeUInt16LE(v) : b.writeUInt32LE(v); return b; };
  for (const [name, text] of Object.entries(files)) {
    const n = Buffer.from(enc.encode(name)), d = Buffer.from(enc.encode(text)), sizes = Buffer.concat([w(4, 0), w(4, d.length), w(4, d.length), w(2, n.length), w(2, 0)]);
    const local = Buffer.concat([w(4, 0x04034b50), w(2, 20), w(2, 0), w(2, 0), w(4, 0), sizes, n, d]);
    central.push(w(4, 0x02014b50), w(2, 20), w(2, 20), w(2, 0), w(2, 0), w(4, 0), sizes, w(2, 0), w(2, 0), w(2, 0), w(4, 0), w(4, off), n);
    parts.push(local); off += local.length;
  }
  const c = Buffer.concat(central), k = Object.keys(files).length;
  return Buffer.concat([...parts, c, w(4, 0x06054b50), w(2, 0), w(2, 0), w(2, k), w(2, k), w(4, c.length), w(4, off), w(2, 0)]);
}
