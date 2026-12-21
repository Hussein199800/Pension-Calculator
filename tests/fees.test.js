// اختبارات حاسبة رسوم الانتساب وإعادة القيد
// التشغيل: node tests/fees.test.js
'use strict';
const assert = require('assert');
const F = require('../js/fees.js');
const SRC = require('./fees.source.json'); // منسوخ حرفياً من fees_2026.xlsx
let passed = 0;
function t(name, fn) { try { fn(); passed++; console.log('✔ ' + name); } catch (e) { console.error('✘ ' + name + '\n  ' + e.message); process.exitCode = 1; } }
const TODAY = { today: '2026-11-24' };
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);

// ---------- البيانات مطابقة لملف Excel خانة بخانة
t('الرسم السنوي 2011–2026 مطابق للملف', () => {
  for (const y in SRC.annual) assert.strictEqual(F.ANNUAL[y], SRC.annual[y], 'سنة ' + y);
});
t('جداول الانتساب 2020–2026 مطابقة للملف (كل الأعمار وكل البنود)', () => {
  for (const ty in SRC.tables) for (const age in SRC.tables[ty]) {
    const want = SRC.tables[ty][age], got = F.tableRow(+ty, +age);
    for (const k in want) assert.strictEqual(got[k], want[k], 'جدول ' + ty + ' عمر ' + age + ' ' + k);
    if (!('exam' in want)) assert.strictEqual(got.exam, 0);
  }
});
t('مجاميع جدول 2026 مطابقة للصورة المعلقة', () => {
  const total = (age) => sum(F.tableRow(2026, age));
  assert.strictEqual(total(30), 35000);
  assert.strictEqual(total(31), 36750);
  assert.strictEqual(total(45), 64250);
  assert.strictEqual(total(46), 58000);
  assert.strictEqual(total(50), 68000);
});

// ---------- اختيار الجدول
t('الجدول: السنة نفسها أو الذي بعدها', () => {
  assert.strictEqual(F.pickTable(2015).year, 2020);
  assert.strictEqual(F.pickTable(2019).year, 2020);
  assert.strictEqual(F.pickTable(2020).year, 2020);
  assert.strictEqual(F.pickTable(2023).year, 2023);
  assert.strictEqual(F.pickTable(2025).year, 2024);
  assert.strictEqual(F.pickTable(2018).year, 2020);
  assert.strictEqual(F.pickTable(2025, { tables: { 2025: F.DEFAULTS.TABLES[2024] } }).year, 2025);
  assert.strictEqual(F.pickTable(2026).year, 2026);
});

t('قيد 2025 مطابق لقيد 2024: السطر كاملاً مع سنويته، والسنوي من السنة التالية', () => {
  const q = (y, today) => F.compute({ kinds: ['new'], scope: 'central', ageMode: 'direct', ageDirect: '30', joinDate: y + '-05-01', status: 'active' }, { today });
  const a = q(2024, '2024-12-01'), b = q(2025, '2025-12-01');
  assert.strictEqual(b.total, a.total);
  assert.strictEqual(b.total, Object.values(F.tableRow(2024, 30)).reduce((s, v) => s + (Number(v) || 0), 0));
  assert.deepStrictEqual(q(2023, '2027-01-02').years.map(y => y.year), [2023, 2024, 2025, 2026, 2027]);
});
t('سنوي الفرع قبل 2026 يُضاف من الإعدادات فقط', () => {
  const inp = { kinds: ['annualOnly'], scope: 'branch', annFrom: '2024', annTo: '2026' };
  assert.strictEqual(F.compute(inp, TODAY).total, 3000);
  assert.strictEqual(F.compute(inp, { ...TODAY, data: { branchAnnual: { 2024: 1000, 2025: 2000 } } }).total, 6000);
});

// ---------- العمر
t('العمر: أي كسر يرفعه، دون 30 = 30، فوق 50 = 50', () => {
  assert.strictEqual(F.ageRow('1994-01-01', '2024-01-01').row, 30);   // 30 تماماً
  assert.strictEqual(F.ageRow('1994-01-01', '2024-01-02').row, 31);   // 30 ويوم
  assert.strictEqual(F.ageRow('1994-01-01', '2024-05-02').row, 31);   // مثال الملف
  assert.strictEqual(F.ageRow('2000-01-01', '2024-05-02').row, 30);   // 24 سنة
  const o = F.ageRow('1970-01-01', '2020-01-02'); assert.strictEqual(o.row, 50); assert.ok(o.over50);
  assert.ok(!F.ageRow('1970-01-01', '2020-01-01').over50);            // 50 تماماً
});

// ---------- الانتساب الجديد
const newCase = (o) => F.compute(Object.assign({ kind: 'new', status: 'active' }, o), TODAY);
t('انتساب 2026 بعمر 30: 35,000', () => {
  const R = newCase({ birthDate: '1996-03-01', joinDate: '2026-03-01' });
  assert.deepStrictEqual(R.errors, []);
  assert.strictEqual(R.table, 2026);
  assert.strictEqual(R.years.length, 1);
  assert.strictEqual(R.total, 35000);
});
t('انتساب 2026 بعمر 46: 58,000 بلا معونة وفاة، ورسم سنوي 4,000', () => {
  const R = newCase({ birthDate: '1980-01-01', joinDate: '2026-01-02' }); // 46 سنة ويوم ← سطر 47
  assert.strictEqual(R.age.row, 47);
  const R2 = newCase({ birthDate: '1980-01-02', joinDate: '2026-01-02' }); // 46 تماماً
  assert.strictEqual(R2.age.row, 46);
  assert.ok(!R2.items.some(i => i.label === 'معونة الوفاة'));
  assert.strictEqual(R2.years[0].amount, 4000);
  assert.strictEqual(R2.total, 58000);
});
t('مثال المالك: منتسب 2019 ← جدول 2020 بلا سنويه + سنوي 2019..2026', () => {
  const R = newCase({ birthDate: '1985-06-01', joinDate: '2019-03-10' }); // 33 سنة و9 أشهر ← 34
  assert.strictEqual(R.table, 2020);
  assert.strictEqual(R.age.row, 34);
  const row = F.tableRow(2020, 34);
  const regNoAnnual = sum(row) - row.annual;
  assert.strictEqual(R.itemsTotal, regNoAnnual);
  assert.deepStrictEqual(R.years.map(y => y.year), [2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026]);
  assert.deepStrictEqual(R.years.map(y => y.amount), [145, 155, 400, 650, 750, 750, 750, 5000]);
  assert.strictEqual(R.total, regNoAnnual + 145 + 155 + 400 + 650 + 750 + 750 + 750 + 5000);
});
t('منتسب 2022: جدول 2022، والسنوي 2022 مرة واحدة', () => {
  const R = newCase({ birthDate: '1990-01-01', joinDate: '2022-01-01' }); // 32 تماماً
  const row = F.tableRow(2022, 32);
  assert.strictEqual(R.total, sum(row) + 750 + 750 + 750 + 5000); // 2023..2026 بعد سطر 2022 (السنوي 650 من الجدول = الورقة)
});
t('منتسب فوق 45: الرسوم السنوية المخفّضة حيث يوجد جدول، و2011–2019 مثل غيره', () => {
  const R = newCase({ birthDate: '1966-01-01', joinDate: '2015-06-01' });
  assert.ok(R.over45);
  assert.deepStrictEqual(R.years.map(y => y.amount), [135, 135, 135, 145, 145, 130, 300, 500, 600, 600, 600, 4000]);
});
t('السنوات المدفوعة تُطرح', () => {
  const a = newCase({ birthDate: '1985-06-01', joinDate: '2019-03-10' });
  const b = newCase({ birthDate: '1985-06-01', joinDate: '2019-03-10', paidYears: [2019, 2020] });
  assert.strictEqual(a.total - b.total, 145 + 155);
  assert.strictEqual(b.paidCount, 2);
});
t('سنة النهاية حسب الوضع: مرقّن 2025 / متوفى 2024', () => {
  const c = newCase({ birthDate: '1985-06-01', joinDate: '2019-03-10', status: 'cancelled', statusYear: '2025' });
  assert.strictEqual(c.years[c.years.length - 1].year, 2025);
  const d = newCase({ birthDate: '1985-06-01', joinDate: '2019-03-10', status: 'deceased', statusYear: '2024' });
  assert.strictEqual(d.years[d.years.length - 1].year, 2024);
  assert.ok(newCase({ birthDate: '1985-06-01', joinDate: '2019-03-10', status: 'other' }).errors.length);
});
t('فوق 50: سطر 50 مع تنبيه، والحساب يمضي', () => {
  const R = newCase({ birthDate: '1970-01-01', joinDate: '2026-02-01' });
  assert.strictEqual(R.age.row, 50);
  assert.ok(R.warnings.some(w => w.indexOf('الخمسين') >= 0));
  assert.strictEqual(R.total, 68000);
});

// ---------- إعادة القيد والحالات الأخرى
t('مشطوب أمني: سنوي من 2011 حتى سنة القرار', () => {
  const R = F.compute({ kind: 'secStruck', decisionDate: '2026-05-01' }, TODAY);
  assert.strictEqual(R.years[0].year, 2011);
  assert.strictEqual(R.years.length, 16);
  assert.strictEqual(R.total, sum(F.ANNUAL));
});
t('مشطوب إداري بعمر 40 وانقطاع 3 سنوات وشهر ← 4 سنوات', () => {
  const R = F.compute({ kind: 'admStruck', birthDate: '1986-01-01', eventDate: '2022-01-01', decisionDate: '2025-02-01', optional: { id: true } }, TODAY);
  assert.deepStrictEqual(R.errors, []);
  assert.strictEqual(R.gapYears, 4);
  assert.strictEqual(R.total, 20000 + 20000 + 2500 + 4 * 2500 + 1000 + 1000 + 1000);
});
t('مشطوب إداري فوق 45: بلا معونة وفاة، والانقطاع يدوي', () => {
  const R = F.compute({ kind: 'admStruck', birthDate: '1970-01-01', decisionDate: '2026-01-01', gapYears: '2' }, TODAY);
  assert.strictEqual(R.total, 20000 + 20000 + 2 * 2500 + 1000 + 1000);
});
t('إعادة قيد بعد الترقين', () => {
  const R = F.compute({ kind: 'reCancel', birthDate: '1990-01-01', eventDate: '2023-06-01', decisionDate: '2026-06-01' }, TODAY);
  assert.strictEqual(R.gapYears, 3);
  assert.strictEqual(R.total, 10000 + 10000 + 2500 + 3 * 2500 + 1000 + 1000);
});
t('مُغفَل: 10,000 + السنوات غير المدفوعة', () => {
  const R = F.compute({ kind: 'omitted', decisionDate: '2026-03-01', lastPaidYear: '2023' }, TODAY);
  assert.deepStrictEqual(R.years.map(y => y.year), [2024, 2025, 2026]);
  assert.strictEqual(R.total, 3000 + 7000 + 750 + 750 + 5000);
});
t('ترقين بطلبه: سنة الترقين والسابق غير المدفوع', () => {
  const R = F.compute({ kind: 'cancelSelf', eventDate: '2025-04-01', lastPaidYear: '2024' }, TODAY);
  assert.strictEqual(R.total, 750);
});
t('النقل 10,000 مع تنبيه براءة الذمة', () => {
  const R = F.compute({ kind: 'transfer' }, TODAY);
  assert.strictEqual(R.total, 10000);
  assert.ok(R.warnings.length);
  assert.ok(!F.compute({ kind: 'transfer', clearance: true }, TODAY).warnings.length);
});
t('نقل المتمرن إلى الأساتذة 5,050', () => assert.strictEqual(F.compute({ kind: 'traineeToMaster' }, TODAY).total, 5050));
t('الأستذة حسب التاريخ: قبل 1/3/2026 مركزية 950، ومنه 5,050؛ والفرع 5,000 قابل للتعديل', () => {
  const k = (o) => F.compute(Object.assign({ kinds: ['traineeToMaster'], scope: 'both' }, o), TODAY);
  assert.strictEqual(k({ masterDate: '2026-02-28' }).centralTotal, 950);
  assert.strictEqual(k({ masterDate: '2025-06-01' }).centralTotal, 950);
  assert.strictEqual(k({ masterDate: '2026-03-01' }).centralTotal, 5050);
  assert.strictEqual(k({ masterDate: '2026-03-01' }).branchTotal, 5000);
  assert.strictEqual(k({ masterDate: '2025-06-01', brMasterAmount: '3000' }).branchTotal, 3000);
  assert.ok(k({}).warnings.some(w => w.indexOf('تاريخ النقل') >= 0));
  assert.strictEqual(F.compute({ kinds: ['traineeToMaster'], scope: 'both', masterDate: '2025-06-01' }, { data: { fixed: { tmOld: 1000, brMaster: 4000 } } }).total, 5000);
});
t('المعفى من التمرين: قيد الدراسة', () => assert.ok(F.compute({ kind: 'exempt' }, TODAY).errors.length));

// ---------- إعدادات المستخدم (تعديل الجداول) — بلا إعدادات تبقى النتائج كما هي
t('بلا إعدادات = القيم الافتراضية تماماً', () => {
  const a = newCase({ birthDate: '1985-06-01', joinDate: '2019-03-10' });
  const b = F.compute({ kind: 'new', status: 'active', birthDate: '1985-06-01', joinDate: '2019-03-10' }, { today: '2026-11-24', data: {} });
  assert.strictEqual(a.total, b.total);
});
t('تعديل رسم سنة، وإضافة سنة 2027 وجدولها', () => {
  const t27 = JSON.parse(JSON.stringify(F.DEFAULTS.TABLES[2026])); t27.rows[30].union = 6000;
  const data = { annual: { 2026: 5500, 2027: 6000 }, over45: { 2027: 4800 }, tables: { 2027: t27 } };
  const R = F.compute({ kind: 'new', status: 'active', birthDate: '1997-03-01', joinDate: '2027-03-01' }, { today: '2027-05-01', data });
  assert.strictEqual(R.table, 2027);
  assert.strictEqual(R.total, 35000 - 5000 + 1000 + 6000);
  const R2 = F.compute({ kind: 'secStruck', decisionDate: '2026-05-01' }, { today: '2026-11-24', data });
  assert.strictEqual(R2.total, sum(F.ANNUAL) + 500);
});
t('رسوم إعادة القيد قابلة للتعديل، والقيمة غير الصالحة تُهمل', () => {
  const R = F.compute({ kind: 'transfer', clearance: true }, { data: { fixed: { trfUnion: 6000, trfPension: -5 } } });
  assert.strictEqual(R.total, 11000);
});
t('جدول ناقص لا يُقبل ويبقى الافتراضي', () => {
  const R = F.compute({ kind: 'new', status: 'active', birthDate: '1996-03-01', joinDate: '2026-03-01' }, { today: '2026-11-24', data: { tables: { 2026: { rows: {} } } } });
  assert.strictEqual(R.total, 35000);
});
t('حذف رسم سنة (null) يظهر تنبيهاً', () => {
  const R = F.compute({ kind: 'secStruck', decisionDate: '2026-05-01' }, { today: '2026-11-24', data: { annual: { 2015: null } } });
  assert.ok(R.warnings.some(w => w.indexOf('2015') >= 0));
});

// ---------- رسوم الفروع والعمليات المتعددة
const BR_TOTALS = [26000, 28500, 31000, 33500, 36000, 38500, 41000, 43500, 46000, 48500, 51000, 54000, 54000, 57000, 60000, 63000, 66500, 70000, 73500, 77000, 80500];
t('جدول الفروع 2026 يطابق عمود «مجموع رسوم الفرع» في الصورة لكل الأعمار', () => {
  F.AGES.forEach((a, i) => assert.strictEqual(sum(F.DEFAULTS.BRANCH_TABLES[2026].rows[a]), BR_TOTALS[i], 'عمر ' + a));
});
const nb = (o) => F.compute(Object.assign({ kinds: ['new'], status: 'active', scope: 'both' }, o), TODAY);
t('انتساب 2026 بعمر 30: مركزية 35,000 + فرع 26,000', () => {
  const R = nb({ birthDate: '1996-03-01', joinDate: '2026-03-01' });
  assert.strictEqual(R.centralTotal, 35000); assert.strictEqual(R.branchTotal, 26000); assert.strictEqual(R.total, 61000);
  assert.strictEqual(F.compute({ kinds: ['new'], status: 'active', scope: 'branch', birthDate: '1996-03-01', joinDate: '2026-03-01' }, TODAY).total, 26000);
});
t('بلا scope (حسابات محفوظة قديمة) = مركزية فقط', () => {
  assert.strictEqual(F.compute({ kind: 'new', status: 'active', birthDate: '1996-03-01', joinDate: '2026-03-01' }, TODAY).total, 35000);
});
t('منتسب 2019 مع الفرع: رسم الفرع السنوي من 2026 فقط', () => {
  const R = nb({ birthDate: '1985-06-01', joinDate: '2019-03-10' });
  const brRow = F.DEFAULTS.BRANCH_TABLES[2026].rows[34];
  assert.strictEqual(R.branchTotal, sum(brRow) - brRow.annual + 3000);
  assert.deepStrictEqual(R.years.filter(y => y.branch).map(y => y.year), [2026]);
});
t('مطبوعات الفرع: خانة ومبلغ يدوي', () => {
  const R = nb({ birthDate: '1996-03-01', joinDate: '2026-03-01', branchPrints: { on: true, amount: '1500' } });
  assert.strictEqual(R.branchTotal, 27500);
});
t('انتساب + أستذة: البنود المكررة تُحسب مرتين، ويمكن إلغاء التكرار', () => {
  const R = nb({ kinds: ['new', 'traineeToMaster'], birthDate: '1996-03-01', joinDate: '2026-03-01' });
  assert.strictEqual(R.total, 61000 + 5050 + 5000);
  const dup = R.items.find(i => i.dup && i.label === 'الهوية');
  assert.ok(dup);
  const R2 = nb({ kinds: ['new', 'traineeToMaster'], birthDate: '1996-03-01', joinDate: '2026-03-01', excludeDup: [dup.key] });
  assert.strictEqual(R2.total, R.total - 1000);
});
t('إعادة قيد بعد الترقين + أستذة (مركزية + فرع)', () => {
  const R = F.compute({ kinds: ['reCancel', 'traineeToMaster'], scope: 'both', birthDate: '1990-01-01', eventDate: '2023-06-01', decisionDate: '2026-06-01' }, TODAY);
  assert.strictEqual(R.centralTotal, 10000 + 10000 + 2500 + 3 * 2500 + 1000 + 1000 + 5050);
  assert.strictEqual(R.branchTotal, 10000 + 5000);
});
t('النقل: مركزية 10,000 + فرع 5,000', () => assert.strictEqual(F.compute({ kinds: ['transfer'], scope: 'both', clearance: true }, TODAY).total, 15000));
t('المشطوب الأمني: رسم الفرع 20,000 ويمكن الإعفاء منه', () => {
  const a = F.compute({ kinds: ['secStruck'], scope: 'both', decisionDate: '2026-05-01' }, TODAY);
  const b = F.compute({ kinds: ['secStruck'], scope: 'both', decisionDate: '2026-05-01', secBranchWaived: true }, TODAY);
  assert.strictEqual(a.total - b.total, 20000);
  assert.strictEqual(b.total, sum(F.ANNUAL) + 3000);
});
t('نفقات إدارية ومتطلبات تمرين لا تُحسب هنا (حتى في حساب قديم فيه branchExtra)', () => {
  assert.strictEqual(F.compute({ kinds: ['transfer'], scope: 'both', clearance: true, branchExtra: { admin: true, training: true } }, TODAY).total, 15000);
  assert.ok(!F.FIXED_FIELDS.some(f => f[0] === 'brAdmin' || f[0] === 'brTraining'));
});
t('عمليتان بسنوات مشتركة: كل سنة مرة واحدة', () => {
  const R = F.compute({ kinds: ['secStruck', 'omitted'], scope: 'central', decisionDate: '2026-05-01', lastPaidYear: '2023' }, TODAY);
  assert.strictEqual(R.years.length, 16);
  assert.strictEqual(R.total, sum(F.ANNUAL) + 10000);
});

t('الإعفاء لكل عملية ولكل طرف (بلا الرسوم السنوية) ويظهر سببه', () => {
  const base = { kinds: ['reCancel', 'traineeToMaster'], scope: 'both', birthDate: '1990-01-01', eventDate: '2023-06-01', decisionDate: '2026-06-01' };
  const a = F.compute(base, TODAY);
  const b = F.compute(Object.assign({ exempt: { reCancel: { branch: true, reason: 'قرار مجلس الفرع' } } }, base), TODAY);
  assert.strictEqual(a.total - b.total, 10000);
  assert.ok(b.steps.some(s => s.indexOf('قرار مجلس الفرع') >= 0));
  const c = F.compute(Object.assign({ exempt: { traineeToMaster: { central: true, branch: true } } }, base), TODAY);
  assert.strictEqual(a.total - c.total, 5050 + 5000);
  const s0 = F.compute({ kinds: ['secStruck'], scope: 'both', decisionDate: '2026-05-01', exempt: { secStruck: { central: true } } }, TODAY);
  assert.ok(s0.years.every(y => y.exempt === '')); // بلا «يشمل الرسوم السنوية» تبقى السنوات مستحقة
  const st = {}; s0.years.forEach(y => { st['c' + y.year] = { s: 'exempt', reason: 'قرار' }; });
  const s1 = F.compute({ kinds: ['secStruck'], scope: 'both', decisionDate: '2026-05-01', exempt: { secStruck: { central: true } }, yearState: st }, TODAY);
  assert.strictEqual(s1.total, 20000 + 3000); // كل سنوات المركزية معفاة واحدة واحدة، ويبقى الفرع
  assert.ok(s1.years.every(y => y.exemptC && y.exempt === 'central' && y.exReasonC === 'قرار'));
  assert.strictEqual(s1.summary.central.exempt, s0.summary.central.due);
});

// ---------- إصلاحات مراجعة الدمج 6
t('العمر: 29 شباط 1980 حتى 1 آذار 2025 = 45 سنة ويوم ← سطر 46، و28 شباط = 45 بالضبط', () => {
  const a = F.ageRow('1980-02-29', '2025-03-01');
  assert.deepStrictEqual(a.ymd, { y: 45, m: 0, d: 1 }); assert.strictEqual(a.row, 46);
  const b = F.ageRow('1980-02-29', '2025-02-28');
  assert.deepStrictEqual(b.ymd, { y: 45, m: 0, d: 0 }); assert.strictEqual(b.row, 45);
  assert.strictEqual(F.ageRow('1994-01-31', '2024-02-29').row, 31); // 30 سنة وشهر تقريباً
  assert.deepStrictEqual(F.diffYMD({ y: 2022, m: 1, d: 1 }, { y: 2025, m: 2, d: 1 }), { y: 3, m: 1, d: 0 });
});
t('قراءة المبالغ والسنوات: 5,500 = 5500، و2026abc مرفوضة، والأرقام العربية والفارسية مقبولة', () => {
  assert.strictEqual(F.amountOf('5,500'), 5500); assert.strictEqual(F.amountOf('٥٬٥٠٠'), 5500); assert.strictEqual(F.amountOf('۵۵۰۰'), 5500);
  assert.ok(isNaN(F.amountOf('5.5'))); assert.ok(isNaN(F.amountOf('-100'))); assert.strictEqual(F.amountOf(''), null);
  assert.ok(isNaN(F.yearOf('2026abc'))); assert.ok(isNaN(F.yearOf('2026.5'))); assert.strictEqual(F.yearOf('٢٠٢٥'), 2025);
  const R = F.compute({ kinds: ['traineeToMaster'], scope: 'both', masterDate: '2026-05-01', brMasterAmount: '5,500' }, TODAY);
  assert.strictEqual(R.branchTotal, 5500);
  assert.ok(F.compute({ kinds: ['new'], scope: 'central', status: 'other', statusYear: '2026abc', birthDate: '1996-03-01', joinDate: '2026-03-01' }, TODAY).errors.length);
  assert.ok(F.compute({ kinds: ['omitted'], scope: 'central', decisionDate: '2026-03-01', lastPaidYear: '20x3' }, TODAY).errors.length);
});
t('مدة الانقطاع مطلوبة (الصفر الصريح مقبول)، والتاريخان بالترتيب', () => {
  const base = { kinds: ['reCancel'], scope: 'central', birthDate: '1990-01-01', decisionDate: '2026-06-01' };
  assert.ok(F.compute(base, TODAY).errors.length);
  assert.strictEqual(F.compute(Object.assign({ gapYears: '0' }, base), TODAY).total, 10000 + 10000 + 2500 + 1000 + 1000);
  assert.ok(F.compute(Object.assign({ eventDate: '2026-07-01' }, base), TODAY).errors.length);
  assert.ok(F.compute(Object.assign({ gapYears: 'ثلاث' }, base), TODAY).errors.length);
});
t('فرع فقط مع الشطب الإداري لا يحتاج تاريخ الميلاد', () => {
  const R = F.compute({ kinds: ['admStruck'], scope: 'branch', decisionDate: '2026-06-01', gapYears: '2' }, TODAY);
  assert.deepStrictEqual(R.errors, []); assert.strictEqual(R.total, 20000);
});
t('السنوي لكل طرف وحده: غياب المركزي لا يُسقط رسم الفرع', () => {
  const noC = {}; for (let y = 2011; y <= 2026; y++) noC[y] = null; noC[2027] = 5000;
  const R = F.compute({ kinds: ['new'], scope: 'both', status: 'active', birthDate: '1996-01-01', joinDate: '2026-01-01' }, { today: '2026-11-24', data: { annual: noC } });
  assert.strictEqual(R.branchTotal, 26000);
  assert.ok(R.warnings.some(w => w.indexOf('غير محدد') >= 0 || w.indexOf('قبل 2027') >= 0));
});
t('السنوي التقديري بعد آخر سنة يُذكر، ولا NaN عند غياب سنوي الفرع كله', () => {
  const R = F.compute({ kinds: ['new'], scope: 'branch', status: 'other', statusYear: '2028', birthDate: '1996-01-01', joinDate: '2026-01-01' }, { today: '2026-11-24', data: { branchAnnual: { 2027: 3500 } } });
  assert.deepStrictEqual(R.years.map(y => y.year + ':' + y.branch + ':' + y.bStatus), ['2026:3000:', '2027:3500:', '2028:3500:estimate']);
  assert.ok(R.warnings.some(w => w.indexOf('تقديري') >= 0));
  const R2 = F.compute({ kinds: ['new'], scope: 'both', status: 'active', birthDate: '1996-01-01', joinDate: '2026-01-01' }, { today: '2026-11-24', data: { branchAnnual: { 2026: null } } });
  assert.ok(!R2.steps.join(' ').includes('NaN')); assert.strictEqual(R2.branchTotal, 23000);
});
t('«مدفوع» لكل طرف: المركزية وحدها أو الفرع وحده، والقديم (paidYears) = الطرفان', () => {
  const b = { kinds: ['new'], scope: 'both', status: 'active', birthDate: '1996-03-01', joinDate: '2026-03-01' };
  const a = F.compute(b, TODAY);
  assert.strictEqual(a.total - F.compute(Object.assign({ paidC: [2026] }, b), TODAY).total, 5000);
  assert.strictEqual(a.total - F.compute(Object.assign({ paidB: [2026], paidDates: { b2026: '2026-10-01' } }, b), TODAY).total, 3000);
  const both = F.compute(Object.assign({ paidYears: [2026] }, b), TODAY);
  assert.strictEqual(a.total - both.total, 8000); assert.strictEqual(both.paidCount, 1);
  const y = F.compute(Object.assign({ paidB: [2026], paidDates: { b2026: '2026-10-01' } }, b), TODAY).years[0];
  assert.ok(y.paidB && !y.paidC && y.paidDateB === '2026-10-01');
});
t('رسم الفرع لكل عملية قابل للتعديل في الحساب', () => {
  const R = F.compute({ kinds: ['transfer', 'omitted'], scope: 'branch', clearance: true, decisionDate: '2026-03-01', lastPaidYear: '2026', brFee: { transfer: '7,000', omitted: '4000' } }, TODAY);
  assert.strictEqual(R.total, 11000);
  assert.ok(F.compute({ kinds: ['transfer'], scope: 'branch', clearance: true, brFee: { transfer: 'abc' } }, TODAY).errors.length);
});

// ---------- حالة كل بند: مستحق / مدفوع / مُلغى، و«الطرف مدفوع» لكل عملية
t('الأستذة طرفان: «الفرع مدفوع» يُسقط رسم الفرع من المطلوب ويبقى ظاهراً', () => {
  const b = { kinds: ['traineeToMaster'], scope: 'both', masterDate: '2026-05-01' };
  const a = F.compute(b, TODAY);
  const R = F.compute(Object.assign({ opPaid: { traineeToMaster: { branch: true, date: '2026-04-20' } } }, b), TODAY);
  assert.strictEqual(R.total, a.total - 5000); assert.strictEqual(R.branchTotal, 0);
  const it = R.items.find(x => x.fund === 'branch');
  assert.strictEqual(it.state, 'paid'); assert.strictEqual(it.paidDate, '2026-04-20');
  assert.deepStrictEqual(R.summary.branch, { original: 5000, paid: 5000, cancelled: 0, exempt: 0, due: 0 });
});
t('حالة البند تتقدم على زر الطرف، والملغى بسببه، والمجاميع للخلاصة', () => {
  const b = { kinds: ['traineeToMaster'], scope: 'both', masterDate: '2026-05-01' };
  const items = F.compute(b, TODAY).items, id = items.find(x => x.label === 'الهوية'), lic = items.find(x => x.label === 'ثمن إجازة المحاماة');
  const st = {}; st[id.key] = { s: 'cancel', reason: 'لديه هوية' }; st[lic.key] = { s: 'paid', date: '2026-01-02' };
  const R = F.compute(Object.assign({ itemState: st }, b), TODAY);
  assert.strictEqual(R.centralTotal, 5050 - 1000 - 50);
  assert.deepStrictEqual(R.summary.central, { original: 5050, paid: 50, cancelled: 1000, exempt: 0, due: 4000 });
  const st2 = {}; st2[R.items.find(x => x.fund === 'branch').key] = { s: 'due' };
  const R2 = F.compute(Object.assign({ itemState: st2, opPaid: { traineeToMaster: { branch: true } } }, b), TODAY);
  assert.strictEqual(R2.branchTotal, 5000);
  assert.ok(R.steps.some(x => x.indexOf('لديه هوية') >= 0));
});

// ---------- العمر مُدخل مباشرة للانتساب
t('العمر مباشرة: 34 = سطر 34 بلا تاريخ ميلاد، ومطابق لحساب التاريخ', () => {
  const a = F.compute({ kinds: ['new'], scope: 'both', status: 'active', ageMode: 'direct', ageDirect: '٣٤', joinDate: '2026-03-01' }, TODAY);
  assert.deepStrictEqual(a.errors, []); assert.strictEqual(a.age.row, 34); assert.ok(a.age.direct);
  const b = F.compute({ kinds: ['new'], scope: 'both', status: 'active', birthDate: '1992-03-01', joinDate: '2026-03-01' }, TODAY);
  assert.strictEqual(a.total, b.total);
  const o = F.compute({ kinds: ['new'], scope: 'central', status: 'active', ageMode: 'direct', ageDirect: '47', joinDate: '2026-03-01' }, TODAY);
  assert.ok(o.over45 && !o.items.some(i => i.label === 'معونة الوفاة')); assert.strictEqual(o.years[0].central, 4000);
  const u = F.compute({ kinds: ['new'], scope: 'central', status: 'active', ageMode: 'direct', ageDirect: '55', joinDate: '2026-03-01' }, TODAY);
  assert.strictEqual(u.age.row, 50); assert.ok(u.warnings.some(w => w.indexOf('الخمسين') >= 0));
  assert.ok(F.compute({ kinds: ['new'], scope: 'central', status: 'active', ageMode: 'direct', ageDirect: '34.5', joinDate: '2026-03-01' }, TODAY).errors.length);
  assert.ok(F.compute({ kinds: ['new'], scope: 'central', status: 'active', ageMode: 'direct', joinDate: '2026-03-01' }, TODAY).errors.length);
});

t('إعفاء الانتساب من الفرع لا يُسقط الرسم السنوي، وكل سنة لكل طرف حالتها', () => {
  const base = { kinds: ['new', 'traineeToMaster'], scope: 'both', birthDate: '1993-01-01', joinDate: '2023-05-28', masterDate: '2026-01-08' };
  const ex = { new: { branch: true, reason: 'مدفوع من سابق' }, traineeToMaster: { branch: true, reason: 'مدفوع من سابق' } };
  const R = F.compute(Object.assign({ exempt: ex }, base), TODAY);
  const y26 = R.years.find(y => y.year === 2026);
  assert.strictEqual(y26.branch, 3000);
  assert.strictEqual(R.summary.branch.due, 3000);
  // 2024 مركزية مدفوعة، 2025 مركزية معفاة، 2026 فرع معفى، والباقي مستحق
  const R2 = F.compute(Object.assign({ exempt: ex, paidC: [2024], yearState: { c2025: { s: 'exempt', reason: 'مرض' }, b2026: { s: 'exempt' } } }, base), TODAY);
  const g = y => R2.years.find(x => x.year === y);
  assert.ok(g(2024).paidC && !g(2024).exemptC && g(2025).exemptC && g(2026).exemptB && !g(2026).exemptC);
  assert.strictEqual(R.total - R2.total, 750 + 750 + 3000);
  assert.strictEqual(R2.summary.branch.exempt, R.summary.branch.exempt + 3000);
  assert.strictEqual(R2.summary.central.paid, 750);
});

t('رسوم سنوية فقط: من سنة إلى سنة، لكل طرف، وفوق 45 بالمربع', () => {
  const T = { today: '2026-11-24' };
  const a = F.compute({ kinds: ['annualOnly'], scope: 'both' }, T); // فارغ = السنة الحالية
  assert.deepStrictEqual(a.years.map(y => [y.year, y.central, y.branch]), [[2026, 5000, 3000]]);
  assert.strictEqual(a.items.length, 0); assert.strictEqual(a.total, 8000);
  const b = F.compute({ kinds: ['annualOnly'], scope: 'both', annFrom: '٢٠٢٤', annTo: '2026', paidB: [2026] }, T);
  assert.strictEqual(b.total, 750 + 750 + 5000);
  assert.strictEqual(F.compute({ kinds: ['annualOnly'], scope: 'central', annFrom: '2026', annTo: '2026', annOver45: true }, T).total, 4000);
  assert.strictEqual(F.compute({ kinds: ['annualOnly'], scope: 'branch', annFrom: '2026', annTo: '2026' }, T).total, 3000);
  assert.ok(F.compute({ kinds: ['annualOnly'], annFrom: '2026', annTo: '2025' }, T).errors.length);
  assert.ok(F.compute({ kinds: ['annualOnly'], annFrom: '26' }, T).errors.length);
  const e = F.compute({ kinds: ['annualOnly'], scope: 'both', yearState: { c2026: { s: 'exempt', reason: 'قرار' } } }, T);
  assert.strictEqual(e.total, 3000); assert.strictEqual(e.summary.central.exempt, 5000);
});
t('سنوية القيد لا تتكرر مع السنويات المضافة وتسديدها يخص جهة واحدة', () => {
  for (const year of [2018, 2020, 2026]) {
    const input = {kinds:['new'], scope:'both', ageMode:'direct', ageDirect:'35', joinDate:year + '-01-01', status:'active'};
    const base = F.compute(input, TODAY);
    const combined = {...input, kinds:['new','annualOnly'], annFrom:String(year), annTo:'2026'};
    const result = F.compute(combined, TODAY);
    assert.deepStrictEqual(result.errors, []);
    assert.deepStrictEqual(result.summary, base.summary);
    assert.strictEqual(result.years.filter(y => y.year === year).length, 1);
    const paid = F.compute({...combined, paidC:[year]}, TODAY);
    assert.strictEqual(paid.total, base.total - F.ANNUAL[year]);
    assert.strictEqual(paid.branchTotal, base.branchTotal);
  }
});
t('إعفاء بند وإلغاء سنوية مستقلان عن الجهة الأخرى وعن توثيق الإيصال', () => {
  const input = {kinds:['transfer','annualOnly'], scope:'both', clearance:true, annFrom:'2026', annTo:'2026'};
  const original = F.compute(input, TODAY);
  const item = original.items.find(i => i.fund === 'central');
  const result = F.compute({...input, itemState:{[item.key]:{s:'exempt', reason:'قرار'}},
    yearState:{b2026:{s:'cancel'}}, receiptNo:'789', receiptDate:'2026-12-01'}, TODAY);
  assert.strictEqual(result.summary.central.exempt, item.amount);
  assert.strictEqual(result.summary.branch.cancelled, 3000);
  assert.strictEqual(result.total, original.total - item.amount - 3000);
  assert.strictEqual(result.total, result.summary.central.due + result.summary.branch.due);
});
t('تثبيت تعرفة الدفعة على 2026 مع بقاء سنوية القيد ومفتاح السداد في 2027', () => {
  const data = {annual:{2027:9000}, branchAnnual:{2027:7000},
    tables:{2027:F.DEFAULTS.TABLES[2025]}, branchTables:{2027:F.DEFAULTS.BRANCH_TABLES[2026]}};
  const c = {kind:'new', scope:'both', joinDate:'2027-03-04', ageMode:'direct', ageDirect:'30',
    status:'other', statusYear:'2027', batch:{rate:2026}};
  const r = F.compute(c, {data});
  assert.deepStrictEqual(r.errors, []);
  assert.strictEqual(r.table, 2026);
  assert.strictEqual(r.branchTable, 2026);
  assert.deepStrictEqual(r.years.map(y => [y.year, y.central, y.branch]), [[2027,5000,3000]]);
  assert.strictEqual(F.compute({...c, paidC:[2027]}, {data}).total, r.total - 5000);
  assert.strictEqual(F.compute({...c, batch:null}, {data}).years[0].central, 9000);
  assert.ok(F.compute(c, {data:{annual:{2026:null}}}).errors.length);
});
t('فترة السنوي المستقلة تستثني سنة القيد وتقبل تعديل الطرفين', () => {
  const input = {kinds:['new','annualOnly'], scope:'both', joinDate:'2023-05-28',
    ageMode:'direct', ageDirect:'30', annualRange:true, annFrom:'2024', annTo:'2026'};
  const base = F.compute({...input, kinds:['new']}, TODAY);
  for (const annFrom of ['2023','2024']) {
    const r = F.compute({...input,annFrom}, TODAY);
    assert.deepStrictEqual(r.summary, base.summary);
    assert.strictEqual(r.annFrom, 2024);
    assert.deepStrictEqual(r.years.map(y=>y.year), [2023,2024,2025,2026]);
  }
  const edited = {...input,annFrom:'2025',annTo:'2025'};
  assert.deepStrictEqual(F.compute(edited,TODAY).years.map(y=>y.year),[2023,2025]);
  assert.deepStrictEqual(F.compute({...edited,annualRange:false},TODAY).summary,base.summary);
  const recent = {...input,joinDate:'2026-02-01',annFrom:''};
  const r = F.compute(recent,TODAY);
  assert.deepStrictEqual(r.years.map(y=>y.year),[2026]);
  assert.strictEqual(r.annFrom,undefined);
  assert.deepStrictEqual(r.summary,F.compute({...recent,kinds:['new']},TODAY).summary);
});
console.log('\n' + passed + ' اختباراً ناجحاً');
