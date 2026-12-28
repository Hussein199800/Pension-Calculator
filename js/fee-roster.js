/* =========================================================
   حاسبة المحامي — قراءة جداول العمليات الجماعية (كشوف الأشخاص) من Excel
   ---------------------------------------------------------
   - منطق خالص بلا واجهة: يعمل في المتصفح (FeeRoster) وفي Node للاختبار.
   - لا يحسب شيئاً بنفسه: يحوّل كل صف إلى مدخلات الحاسبة الفردية نفسها، والحساب كله في fees.js.
   - القاعدة: لا يُتجاهل شيء بصمت. الخانة غير المفهومة خطأ، والعمود المجهول يحتاج موافقة.
   - الاستثناءات تُكتب في حقول الحاسبة الموجودة: exempt، opPaid، yearState، paidC/paidB، itemState.
   ========================================================= */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./fees.js'));
  else root.FeeRoster = factory(root.FeesCalc);
})(typeof self !== 'undefined' ? self : this, function (F) {
  'use strict';

  const SHEET = 'المعاملات', GUIDE = 'طريقة التعبئة', EXAMPLES = 'أمثلة', LISTS = 'القوائم', OLD_GUIDE = 'دليل العمليات';
  const OPTIONS = F.KIND_ORDER.filter(k => k !== 'exempt');
  const NO_ITEMS = ['annualOnly', 'cancelSelf'];
  const ANNUAL = ['new', 'secStruck', 'cancelSelf', 'omitted', 'annualOnly'];
  const BRANCH_FEE = ['secStruck', 'admStruck', 'reCancel', 'omitted', 'transfer', 'traineeToMaster'];
  const EXTRAS = { id: 'الهوية', license: 'إجازة المحاماة', badge: 'شارة الصدر' };
  const PARTY = { central: 'المركزية', branch: 'الفرع' };

  /* type: date / year / years / party / scope / items / amount / text. fk: العمليات التي يخصها العمود */
  const COLUMNS = [
    { id: 'name', label: 'الاسم', group: 'main', alias: ['اسم المحامي', 'الاسم الكامل', 'الاسم الثلاثي', 'الاسم والكنية', 'الاسم والنسبة', 'اسم المنتسب', 'اسم الطالب', 'اسم المتمرن'], width: 30, help: 'إلزامي. صف واحد لكل شخص.', ex: 'سامي أحمد' },
    { id: 'surname', label: 'الكنية', hidden: true, alias: ['النسبة', 'اللقب'] },
    { id: 'fatherName', label: 'اسم الأب', group: 'info', alias: ['الأب', 'اسم الاب'], width: 16, help: 'اختياري. يميّز بين شخصين بالاسم نفسه، ويظهر في التقرير.', ex: 'خالد' },
    { id: 'motherName', label: 'اسم الأم', hidden: true, alias: ['الأم'] },
    { id: 'fileNo', label: 'رقم الإضبارة', group: 'info', alias: ['الإضبارة', 'رقم الاضبارة'], width: 14, help: 'اختياري. يمنع تكرار الشخص نفسه.', ex: '1250' },
    { id: 'memberNo', label: 'رقم العضوية', hidden: true, alias: ['رقم القيد', 'الرقم النقابي'] },
    { id: 'nationalId', label: 'الرقم الوطني', hidden: true, alias: [] },
    { id: 'phone', label: 'الهاتف', hidden: true, alias: ['رقم الهاتف', 'الجوال', 'الموبايل', 'رقم الجوال'] },
    { id: 'branch', label: 'فرع المحامي', hidden: true, alias: ['اسم الفرع', 'الفرع'] },
    { id: 'operations', label: 'العمليات', group: 'main', alias: ['العملية', 'نوع العملية', 'نوع المعاملة'], width: 34, help: 'اختر من القائمة. لأكثر من عملية اكتبها وافصل بينها بعلامة +. الفارغ = العمليات المحددة في الصفحة عند الرفع.', ex: 'انتساب جديد' },
    { id: 'joinDate', label: 'تاريخ الانتساب', group: 'main', type: 'date', fk: ANNUAL, alias: ['تاريخ القيد', 'تاريخ الانتساب (القيد)', 'تاريخ التسجيل', 'تاريخ قيد المحامي'], width: 16, help: 'إلزامي للانتساب الجديد. اكتبه يوم/شهر/سنة.', ex: '28/5/2023' },
    { id: 'birthDate', label: 'تاريخ الميلاد', group: 'main', type: 'date', fk: ['new', 'annualOnly', 'secStruck', 'cancelSelf', 'omitted', 'admStruck', 'reCancel'], alias: ['المواليد', 'تاريخ الولادة', 'التولد'], width: 16, help: 'تاريخ كامل: يوم/شهر/سنة. السنة وحدها لا تكفي. إذا كُتب مع العمر فالميلاد هو المعتمد.', ex: '10/2/1995' },
    { id: 'ageDirect', label: 'العمر', group: 'main', fk: ['new', 'annualOnly'], alias: ['العمر عند الانتساب', 'العمر بتاريخ الانتساب', 'العمر يوم الانتساب', 'السن'], width: 9, help: 'العمر يوم الانتساب، عدد صحيح. يكفي بدل تاريخ الميلاد، ويُعتمد كما هو سطراً في الجدول.', ex: 30 },
    { id: 'decisionDate', label: 'تاريخ القرار', group: 'main', type: 'date', fk: ['secStruck', 'admStruck', 'reCancel', 'omitted'], alias: ['تاريخ قرار إعادة القيد'], width: 16, help: 'تاريخ قرار إعادة القيد. إلزامي لعمليات إعادة القيد.', ex: '1/6/2026' },
    { id: 'eventDate', label: 'تاريخ الشطب أو الترقين', group: 'main', type: 'date', fk: ['admStruck', 'reCancel', 'cancelSelf'], alias: ['تاريخ الشطب', 'تاريخ الترقين'], width: 22, help: 'لإعادة قيد المشطوب إدارياً أو المرقّن، وللترقين بطلب المحامي.', ex: '1/3/2022' },
    { id: 'gapYears', label: 'سنوات الانقطاع', group: 'main', fk: ['admStruck', 'reCancel'], alias: ['عدد سنوات الانقطاع'], width: 15, help: 'اتركه فارغاً إذا كتبت تاريخ الشطب أو الترقين، فيُحسب تلقائياً.', ex: '' },
    { id: 'lastPaidYear', label: 'آخر سنة مدفوعة', group: 'main', type: 'year', fk: ['omitted', 'cancelSelf', 'annualOnly'], alias: ['آخر سنة دفع رسمها', 'آخر سنة مسددة'], width: 16, help: 'سنة من 4 أرقام. يبدأ حساب السنوي من السنة التالية لها.', ex: 2023 },
    { id: 'masterDate', label: 'تاريخ النقل للأساتذة', group: 'main', type: 'date', fk: ['traineeToMaster'], alias: ['تاريخ النقل إلى جدول الأساتذة', 'تاريخ الأستذة'], width: 20, help: 'إلزامي لنقل المتمرن. قبل 1/3/2026 رسم، وبعده رسم آخر.', ex: '5/4/2026' },
    { id: 'annFrom', label: 'من سنة', group: 'main', type: 'year', fk: ['annualOnly'], alias: ['السنوي من سنة'], width: 10, help: 'بداية الرسوم السنوية. الفارغ = السنة التالية للانتساب.', ex: '' },
    { id: 'annTo', label: 'إلى سنة', group: 'main', type: 'year', fk: ['annualOnly', 'new'], alias: ['حتى سنة', 'السنوي حتى سنة'], width: 10, help: 'آخر سنة تُحسب. الفارغ = السنة الحالية. اكتبها لمن توقف قيده في سنة سابقة.', ex: '' },
    { id: 'scope', label: 'جهة التحصيل', group: 'exc', type: 'scope', alias: ['الجهة', 'نطاق الحساب'], width: 16, help: 'اتركه فارغاً لاعتماد اختيار الصفحة. اكتبه فقط لمن يختلف عن البقية.', ex: '' },
    { id: 'exemptOf', label: 'معفى من', group: 'exc', type: 'party', alias: ['معفى', 'الإعفاء', 'إعفاء', 'الجهة المعفاة'], width: 26, help: 'يعفي من بنود العملية لتلك الجهة. الرسوم السنوية لا تدخل إلا إذا اخترت «مع سنوية القيد» أو كتبتها في عمودي السنوات المعفاة.', ex: 'الفرع' },
    { id: 'exemptReason', label: 'سبب الإعفاء', group: 'exc', alias: ['السبب', 'أسباب الإعفاء'], width: 24, help: 'اختياري. يظهر في التقرير بجانب الإعفاء.', ex: 'قرار الفرع' },
    { id: 'paidOf', label: 'مدفوع سابقاً', group: 'exc', type: 'party', alias: ['المدفوع سابقاً', 'الجهة المدفوعة', 'دفع سابقاً'], width: 26, help: 'الجهة التي سُددت بنود العملية لها سابقاً، فلا تُطلب ثانية.', ex: 'المركزية مع سنوية القيد' },
    { id: 'onlyOps', label: 'الاستثناء يخص عملية', group: 'exc', multi: true, alias: [], width: 26, help: 'عند وجود أكثر من عملية في الصف: اسم العملية التي يخصها الإعفاء أو الدفع. الفارغ = كل عمليات الصف.', ex: '' },
    { id: 'exemptYearsC', label: 'سنوات معفاة مركزية', group: 'exc', type: 'years', fk: ANNUAL, alias: ['سنوات معفاة للمركزية'], width: 20, help: 'مثل: 2024 أو 2023-2025 أو 2022، 2024 أو كل السنوات.', ex: '2024' },
    { id: 'exemptYearsB', label: 'سنوات معفاة فرع', group: 'exc', type: 'years', fk: ANNUAL, alias: ['سنوات معفاة للفرع'], width: 20, help: 'مثل: 2026. لا رسم سنوي للفرع قبل 2026.', ex: '' },
    { id: 'paidYearsC', label: 'سنوات مدفوعة مركزية', group: 'exc', type: 'years', fk: ANNUAL, alias: ['سنوات مدفوعة للمركزية'], width: 21, help: 'السنوات التي سُدد رسمها السنوي للمركزية. مثل: 2024-2025.', ex: '2024-2025' },
    { id: 'paidYearsB', label: 'سنوات مدفوعة فرع', group: 'exc', type: 'years', fk: ANNUAL, alias: ['سنوات مدفوعة للفرع'], width: 20, help: 'السنوات التي سُدد رسمها السنوي للفرع.', ex: '' },
    { id: 'exemptItems', label: 'بنود معفاة', group: 'exc', type: 'items', alias: ['بند معفى'], width: 28, help: 'لإعفاء بند واحد لا الجهة كلها. اكتب اسم البند كما في ورقة «القوائم»، وافصل بفاصلة.', ex: 'إضبارة وروب' },
    { id: 'paidItems', label: 'بنود مدفوعة', group: 'exc', type: 'items', alias: ['بند مدفوع'], width: 28, help: 'لبند سُدد وحده سابقاً. اكتب اسم البند كما في ورقة «القوائم»، وافصل بفاصلة.', ex: '' },
    { id: 'printsAmount', label: 'مطبوعات الفرع ومفكرة', group: 'exc', type: 'amount', fk: ['new'], alias: ['مطبوعات + مفكرة'], width: 20, help: 'مبلغ يُضاف لرسوم الفرع في الانتساب الجديد إن وُجد.', ex: '' },
    { id: 'branchFee', label: 'رسم الفرع المعدّل', group: 'exc', type: 'amount', fk: BRANCH_FEE, alias: ['رسم الفرع المعدل'], width: 18, help: 'مبلغ الفرع لهذه العملية إذا اختلف عن المعتمد. لا يُستعمل للانتساب الجديد.', ex: '' },
    { id: 'optional', label: 'طلبات اختيارية', group: 'exc', multi: true, fk: ['secStruck', 'admStruck', 'reCancel'], alias: [], width: 26, help: 'الهوية، إجازة المحاماة، شارة الصدر. افصل بينها بفاصلة.', ex: '' },
    { id: 'clearance', label: 'بريء الذمة', group: 'exc', type: 'yes', fk: ['transfer'], alias: ['براءة الذمة'], width: 12, help: 'للنقل بين الفروع: نعم أو لا.', ex: '' },
    { id: 'regStatus', label: 'وضع القيد', group: 'info', alias: ['حالة القيد'], width: 14, help: 'اختياري، مثل: أحرار. إذا كتبت مرقّن أو متوفى فاكتب أيضاً «إلى سنة».', ex: '' },
    { id: 'receiptNo', label: 'رقم الإيصال', group: 'info', alias: [], width: 13, help: 'يُكتب مع تاريخ الإيصال فيظهر في التقرير أنه سدّد.', ex: '' },
    { id: 'receiptDate', label: 'تاريخ الإيصال', group: 'info', type: 'date', alias: [], width: 15, help: 'يُكتب مع رقم الإيصال.', ex: '' },
    { id: 'notes', label: 'ملاحظات', group: 'info', alias: ['ملاحظة', 'الملاحظات'], width: 34, help: 'تظهر في التقرير ولا تغيّر الحساب. اكتب الإعفاء في أعمدة الاستثناءات لا هنا.', ex: '' }
  ];
  const BY_ID = {}, LABEL = {};
  COLUMNS.forEach(c => { BY_ID[c.id] = c; LABEL[c.id] = c.label; });

  const KIND_ALIAS = {
    new: ['انتساب', 'قيد جديد', 'تسجيل جديد', 'الانتساب الجديد', 'رسوم انتساب'], annualOnly: ['سنوي', 'السنوي', 'رسم سنوي', 'الرسوم السنوية', 'الرسم السنوي'],
    traineeToMaster: ['أستذة', 'الأستذة', 'نقل إلى الأساتذة', 'نقل إلى جدول الأساتذة', 'نقل المتمرن إلى الأساتذة'],
    transfer: ['نقل من فرع إلى آخر', 'نقل بين الفروع', 'النقل بين الفروع'], secStruck: ['مشطوب أمني', 'إعادة قيد المشطوب الأمني'], admStruck: ['مشطوب إداري', 'إعادة قيد المشطوب الإداري'],
    omitted: ['مغفل', 'المغفل', 'إعادة قيد مغفل'], reCancel: ['إعادة قيد المرقن', 'إعادة قيد مرقن', 'إعادة قيد بعد الترقين'], cancelSelf: ['ترقين القيد', 'ترقين بطلب المحامي']
  };

  /* ---------- أدوات النص ---------- */
  function clean(v) { return String(v === undefined || v === null ? '' : v).replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '').replace(/\s+/g, ' ').trim(); }
  function digits(v) { return clean(v).replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[۰-۹]/g, c => '۰۱۲۳۴۵۶۷۸۹'.indexOf(c)); }
  function norm(v) {
    return digits(v).toLowerCase().replace(/[\u064B-\u0652\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ').trim();
  }
  const isNone = v => ['', '-', '—', 'لا', 'لا يوجد', 'لايوجد', 'بلا', 'بدون', 'كلا', 'no'].includes(norm(v));
  const KIND_BY_NAME = {};
  OPTIONS.forEach(k => [F.KINDS[k]].concat(KIND_ALIAS[k] || []).forEach(n => { KIND_BY_NAME[norm(n)] = k; }));
  const COLUMN_BY_NAME = {};
  COLUMNS.forEach(c => [c.label].concat(c.alias).forEach(n => { COLUMN_BY_NAME[norm(n)] = c.id; }));
  /* عنوان العمود: يُقبل مع نجمة أو نقطتين في آخره */
  function columnOf(title) { return COLUMN_BY_NAME[norm(title).replace(/[*:：]+$/, '').trim()] || null; }
  const SERIAL = ['م', 'ت', '#', 'رقم', 'الرقم', 'تسلسل', 'التسلسل', 'الرقم التسلسلي', 'مسلسل', 'no'].map(norm);

  function parseKinds(text) {
    const kinds = [], bad = [];
    /* \n مقبول فاصلاً، ويُفصل قبل التنظيف */
    String(text ?? '').split(/[+،,;؛\n]/).map(clean).filter(Boolean).forEach(t => {
      const k = KIND_BY_NAME[norm(t)];
      if (!k) bad.push(t); else if (!kinds.includes(k)) kinds.push(k);
    });
    return { kinds: OPTIONS.filter(k => kinds.includes(k)), bad };
  }
  /* تاريخ Excel (رقم) أو نص يوم/شهر/سنة أو سنة-شهر-يوم. غير ذلك = null */
  function parseDay(value, date1904) {
    if (typeof value === 'number') {
      /* رقم مثل 1996 سنة لا تاريخ: لو قُرئ تسلسلياً لصار سنة 1905 */
      if (!(value >= 2100 && value < 100000)) return null;
      return new Date((Math.floor(value) - (date1904 ? 24107 : 25569)) * 86400000).toISOString().slice(0, 10);
    }
    const raw = digits(value).replace(/[T ]\d{1,2}:\d{2}.*$/, '').replace(/\s*([./\-\\])\s*/g, '$1');
    const m = /^(\d{1,4})[./\-\\](\d{1,2})[./\-\\](\d{1,4})$/.exec(raw);
    if (!m) return null;
    const p = m[1].length === 4 ? [m[1], m[2], m[3]] : m[3].length === 4 ? [m[3], m[2], m[1]] : null;
    if (!p || p[2].length > 2) return null;
    const day = p[0] + '-' + p[1].padStart(2, '0') + '-' + p[2].padStart(2, '0');
    return F.parseDate(day) ? day : null;
  }
  function parseParty(value) {
    const out = { central: false, branch: false, year: false };
    if (isNone(value)) return out;
    const C = ['المركزيه', 'مركزيه', 'النقابه المركزيه', 'مركزيه فقط', 'المركزيه فقط'], B = ['الفرع', 'فرع', 'فرع فقط', 'الفرع فقط'], A = ['الجهتان', 'الجهتين', 'كلاهما', 'كليهما'],
      Y = ['سنويه القيد', 'سنويه سنه القيد'];
    for (const t of norm(value).split(/\s*[+،,;؛\/]\s*|\s+مع\s+|\s+و\s*(?=ال|مركز|فرع|سنوي)/).filter(Boolean)) {
      if (C.includes(t)) out.central = true; else if (B.includes(t)) out.branch = true; else if (A.includes(t)) out.central = out.branch = true;
      else if (Y.includes(t)) out.year = true; else return null;
    }
    return out.central || out.branch ? out : null;
  }
  /* { all } أو { years } أو null لغير المفهوم */
  function parseYears(value) {
    const t = norm(value);
    if (isNone(t)) return { years: [] };
    if (['الكل', 'كل السنوات', 'جميع السنوات', 'كلها'].includes(t)) return { all: true, years: [] };
    const s = t.replace(/(^|\s)من\s+/g, ' ').replace(/\s*(?:الي|حتي|لغايه|[–—-])\s*/g, '-').replace(/\s+و\s*(?=\d)/g, ' ').trim();
    const years = [];
    for (const part of s.split(/[\s،,;؛+\/]+/).filter(Boolean)) {
      const m = /^(\d{4})(?:-(\d{4}))?$/.exec(part);
      if (!m) return null;
      const a = +m[1], b = +(m[2] || m[1]);
      if (a < F.YEAR_MIN || b > F.YEAR_MAX || b < a) return null;
      for (let y = a; y <= b; y++) if (!years.includes(y)) years.push(y);
    }
    return years.length ? { years: years.sort() } : null;
  }

  /* ---------- قراءة الملف ----------
     يرمي خطأ بنص واضح إن تعذر الفهم. يعيد { sheet, rows, ignored, columns } */
  function headerOf(rows) {
    for (let i = 0; i < Math.min(rows.length, 15); i++) {
      const ids = Array.from(rows[i] || [], columnOf);
      if (ids.includes('name')) return { row: i, ids };
    }
    return null;
  }
  const filled = (row, from) => Array.from(row || []).some((v, j) => j >= (from || 0) && clean(v) !== '');
  function readBook(book) {
    const skip = [GUIDE, EXAMPLES, LISTS, OLD_GUIDE].map(norm);
    const found = book.sheets.filter(s => !skip.includes(norm(s.name))).map(s => ({ s, head: headerOf(s.rows) })).filter(x => x.head);
    if (!found.length) throw Error('لم يُعثر على عمود «الاسم». استخدم النموذج المرفق أو سمِّ عمود الأسماء «الاسم».');
    const names = found.filter(x => x.s.rows.slice(x.head.row + 1).some(r => filled(r)));
    if (names.length > 1) throw Error('توجد أسماء في أكثر من ورقة (' + names.map(x => '«' + x.s.name + '»').join('، ') + '). اجمعها في ورقة واحدة أو ارفع كل ورقة في ملف.');
    if (!names.length) throw Error('لا أسماء في ورقة «' + found[0].s.name + '». تُقرأ الأسماء من هذه الورقة، لا من ورقة الأمثلة.');
    const { s, head } = names[0], title = s.rows[head.row];
    if (s.truncated) throw Error('الورقة أطول من الحد المسموح (5,000 صف). قسّمها على أكثر من ملف.');
    head.ids.forEach((id, j) => {
      if (id && head.ids.indexOf(id) !== j) throw Error('يوجد أكثر من عمود لـ«' + LABEL[id] + '» (' + [title[head.ids.indexOf(id)], title[j]].map(clean).join('، ') + '). اعتمد عموداً واحداً في الملف.');
    });
    const below = (s.merges || []).filter(m => m.to > head.row);
    if (below.length) throw Error('خلايا مدموجة داخل الجدول (' + below.slice(0, 3).map(m => m.ref).join('، ') + '). ألغِ الدمج واكتب القيمة في كل صف، لأن Excel يحفظها في الصف الأول فقط.');
    const empty = (s.uncached || []).filter(u => u.row > head.row);
    if (empty.length) throw Error('معادلات بلا نتيجة محفوظة (' + empty.slice(0, 3).map(u => u.ref).join('، ') + '). افتح الملف في Excel واحفظه، أو الصق القيم بدل المعادلات.');

    const rows = [], unknown = new Map();
    s.rows.forEach((row, i) => {
      if (i <= head.row || !filled(row)) return;
      const cells = {};
      Array.from(row).forEach((v, j) => {
        if (clean(v) === '') return;
        const id = head.ids[j];
        if (id) { cells[id] = v; return; }
        const t = clean(title[j]);
        if (SERIAL.includes(norm(t))) return;
        const letter = columnName(j);
        if (!unknown.has(letter)) unknown.set(letter, { title: t || 'العمود ' + letter + ' (بلا عنوان)', count: 0, sample: clean(v) });
        unknown.get(letter).count++;
      });
      /* صف فيه ترقيم فقط (م، ت) ليس معاملة */
      if (!Object.keys(cells).length && !Array.from(row).some((v, j) => clean(v) !== '' && !SERIAL.includes(norm(title[j])))) return;
      rows.push({ cells, index: i + 1, date1904: !!book.date1904, hidden: (s.hidden || []).includes(i) });
    });
    if (!rows.length) throw Error('لا أسماء في ورقة «' + s.name + '».');
    return { sheet: s.name, rows, ignored: Array.from(unknown.values()), columns: head.ids.filter(Boolean) };
  }
  function columnName(i) { let s = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; }

  /* ---------- صف واحد ← مدخلات الحاسبة ----------
     opts: { kinds, scope, from, to, rate, today: 'YYYY-MM-DD', data }
     يعيد { c, r, problem, notes, confirm, exceptions } */
  function evaluate(row, opts) {
    const cells = row.cells, notes = [], confirm = [], said = [];
    const now = F.parseDate(opts.today), today = now.y;
    const text = id => clean(cells[id]), has = k => kinds.includes(k);
    const parsedOps = isNone(cells.operations) ? { kinds: OPTIONS.filter(k => opts.kinds.includes(k)), bad: [] } : parseKinds(cells.operations);
    const kinds = parsedOps.kinds;
    const c = {
      name: [text('name'), text('surname')].filter(Boolean).join(' '), fileNo: digits(cells.fileNo), kinds, kind: kinds[0], scope: opts.scope,
      yearState: {}, status: 'other', batch: { rate: null }
    };
    ['fatherName', 'motherName', 'memberNo', 'nationalId', 'phone', 'branch', 'regStatus', 'receiptNo', 'notes'].forEach(id => { if (text(id)) c[id] = text(id); });
    const done = problem => ({ c, r: null, problem, notes, confirm, exceptions: said });
    const wrong = (id, why) => done('«' + LABEL[id] + '»: «' + text(id) + '» ' + why);

    for (const id of Object.keys(cells)) if (/^#(N\/A|REF|VALUE|NAME|DIV|NUM|NULL)/i.test(text(id))) return wrong(id, 'خطأ من Excel. صحّح الخلية.');
    if (!text('name')) return done('الاسم ناقص');
    if (parsedOps.bad.length) return done('عملية غير معروفة: ' + parsedOps.bad.join('، ') + '. انسخ الاسم من ورقة «القوائم».');
    if (!kinds.length) return done('اختر عملية');
    if (c.branch && (/^\d+$/.test(digits(c.branch)) || /^(نعم|لا|معفي|مدفوع|مسدد)/.test(norm(c.branch)))) return wrong('branch', 'ليس اسم فرع. اكتب الإعفاء أو الدفع في أعمدة الاستثناءات.');

    /* خانة مملوءة لا تستعملها عمليات الصف: خطأ، لا تجاهل */
    for (const id of Object.keys(cells)) {
      const col = BY_ID[id];
      if (!col.fk || ['joinDate', 'birthDate', 'ageDirect'].includes(id) || isNone(cells[id]) || kinds.some(k => col.fk.includes(k))) continue;
      return done('«' + col.label + '» مكتوب ولا تستعمله عملية هذا الصف (' + kinds.map(k => F.KINDS[k]).join(' + ') + '). أضف العملية المناسبة أو أفرغ الخانة.');
    }

    /* الجهة */
    if (!isNone(cells.scope)) {
      const p = parseParty(cells.scope);
      if (!p || p.year) return wrong('scope', 'غير مفهوم. اكتب: الجهتان أو المركزية أو الفرع.');
      c.scope = p.central && p.branch ? 'both' : p.central ? 'central' : 'branch';
      if (c.scope !== opts.scope) said.push('جهة التحصيل: ' + F.SCOPE[c.scope]);
    }
    const useC = c.scope !== 'branch', useB = c.scope !== 'central';

    /* التواريخ */
    for (const id of ['joinDate', 'birthDate', 'eventDate', 'decisionDate', 'masterDate', 'receiptDate']) {
      if (isNone(cells[id])) continue;
      const day = parseDay(cells[id], row.date1904), y = day && +day.slice(0, 4);
      if (!day) return wrong(id, 'ليس تاريخاً كاملاً صحيحاً. اكتبه يوم/شهر/سنة، مثل 28/5/2023.');
      if (y > F.YEAR_MAX || y < (id === 'birthDate' ? 1900 : F.YEAR_MIN)) return wrong(id, 'سنته خارج المجال المقبول.');
      c[id] = day;
    }
    if (!!c.receiptNo !== !!c.receiptDate) return done('اكتب رقم الإيصال وتاريخه معاً');
    if (has('new') && !c.joinDate) return done('تاريخ الانتساب ناقص في صف المحامي');
    if (has('traineeToMaster') && !c.masterDate) return done('أدخل تاريخ النقل للأساتذة');
    if (c.birthDate && ((c.joinDate && c.birthDate >= c.joinDate) || (c.decisionDate && c.birthDate >= c.decisionDate))) return done('تحقق من تاريخ الميلاد: ليس قبل تاريخ الانتساب أو القرار');
    for (const id of ['decisionDate', 'eventDate', 'masterDate']) if (c.joinDate && c[id] && c[id] < c.joinDate) return done('«' + LABEL[id] + '» قبل تاريخ الانتساب');
    for (const id of ['joinDate', 'decisionDate', 'eventDate', 'masterDate']) if (c[id] > opts.today) notes.push('«' + LABEL[id] + '» بعد تاريخ اليوم.');
    const joined = c.joinDate ? +c.joinDate.slice(0, 4) : null;
    if (has('new') && joined < 2018) notes.push('سنة الانتساب ' + joined + ' قديمة، تأكد من التاريخ.');

    /* العمر: الميلاد مع تاريخ الانتساب يتقدم على العمر المكتوب */
    const annual = kinds.some(k => ANNUAL.includes(k));
    const born = c.birthDate && c.joinDate ? F.ageRow(c.birthDate, c.joinDate).raw : null;
    if (!isNone(cells.ageDirect)) {
      const age = digits(cells.ageDirect);
      if (!/^\d{1,3}$/.test(age) || +age < 1 || +age > 120) return wrong('ageDirect', 'غير صالح. اكتب عدداً صحيحاً من السنوات.');
      c.ageDirect = age;
      if (born !== null) {
        if (Math.abs(born - age) > 1) return done('العمر المكتوب ' + age + ' يختلف عن العمر المحسوب من الميلاد (' + born + '). صحّح أحدهما أو أفرغ خانة العمر.');
        if (born !== +age) notes.push('العمر المكتوب ' + age + '، والمعتمد ' + born + ' من تاريخ الميلاد (أي كسر يُحسب سنة).');
        c.ageDirect = String(born);
      } else if (c.birthDate && annual) return done('أدخل تاريخ الانتساب لحساب العمر من الميلاد');
      else if (has('new')) c.ageMode = 'direct';
      else if (+age > 45 && annual && !has('annualOnly')) return done('عمره عند الانتساب فوق 45: اكتب تاريخ الميلاد وتاريخ الانتساب ليُحسب السنوي المخفّض');
    } else if (c.birthDate && !c.joinDate && annual) return done('أدخل تاريخ الانتساب لحساب العمر من الميلاد');
    if (has('new') && !c.birthDate && !c.ageDirect) return done('أدخل العمر عند الانتساب أو تاريخ الميلاد');
    const age = born !== null ? born : c.ageDirect ? +c.ageDirect : null;
    if (has('new') && age < 20) notes.push('العمر عند الانتساب ' + age + ' سنة فقط، تأكد منه.');
    if (annual && age === null && useC) notes.push('لم يُذكر العمر: حُسب السنوي المركزي برسم من انتسب بعمر 45 أو أقل.');

    /* السنوات */
    const year = {};
    for (const id of ['annFrom', 'annTo', 'lastPaidYear']) {
      if (isNone(cells[id])) continue;
      const v = digits(cells[id]);
      if (!/^\d{4}$/.test(v) || +v < F.YEAR_MIN || +v > F.YEAR_MAX) return wrong(id, 'غير صالح. اكتب سنة من 4 أرقام.');
      year[id] = +v;
    }
    const REG = { 'مرقن': 'cancelled', 'مرقن القيد': 'cancelled', 'متوفي': 'deceased', 'المتوفي': 'deceased' }[norm(c.regStatus)];
    if (has('new') || has('annualOnly')) {
      if (REG && !year.annTo) return done('وضعه «' + c.regStatus + '»: اكتب في «إلى سنة» آخر سنة تُحسب عليه');
      if (REG && has('new')) c.status = REG;
    }
    if (has('new')) {
      if (year.annTo && year.annTo < joined) return done('«إلى سنة» (' + year.annTo + ') قبل سنة الانتساب');
      c.statusYear = String(has('annualOnly') ? (REG ? year.annTo : joined) : year.annTo || Math.max(joined, today));
      if (joined >= 2026) c.batch.rate = Number(opts.rate) || null;
      if (year.annTo && !has('annualOnly')) said.push('السنوي حتى سنة ' + year.annTo);
    }
    if (has('annualOnly')) {
      const common = id => { const v = digits(opts[id]); return v ? (/^\d{4}$/.test(v) ? +v : NaN) : null; };
      const cf = common('from'), ct = common('to');
      if (Number.isNaN(cf) || Number.isNaN(ct)) return done('فترة السنوي المكتوبة في الصفحة غير صالحة');
      let start = year.annFrom || null;
      if (year.lastPaidYear && has('annualOnly') && !has('omitted') && !has('cancelSelf')) {
        if (start && start !== year.lastPaidYear + 1) return done('«من سنة» (' + start + ') لا يوافق «آخر سنة مدفوعة» (' + year.lastPaidYear + ')');
        start = year.lastPaidYear + 1;
      }
      start = start || cf;
      let end = year.annTo || ct || today;
      if (!start && !year.annTo && joined > end && end === today) end = joined;
      const included = joined === end && !start;
      if (included && !has('new')) c.afterJoin = true;
      if (!start && joined && !included) start = joined + 1;
      if ((!start && !included) || !end) return done('حدّد بداية السنوي ونهايته أو أدخل تاريخ الانتساب');
      if (joined && start && start < joined) return done('بداية السنوي قبل القيد');
      if (start && end < start) return done(year.lastPaidYear ? 'لا سنوات مطلوبة: آخر سنة مدفوعة ' + year.lastPaidYear + ' ونهاية السنوي ' + end : 'نهاية السنوي (' + end + ') قبل بدايته (' + start + ')');
      if (has('new') && start > joined + 1) notes.push('لم تُحسب السنوات من ' + (joined + 1) + ' إلى ' + (start - 1) + ' لأن السنوي يبدأ من ' + start + '.');
      c.annFrom = start ? String(start) : ''; c.annTo = String(end); c.annualRange = true;
      c.annOver45 = age > 45;
    }
    if (!isNone(cells.gapYears)) {
      c.gapYears = digits(cells.gapYears);
      if (!/^\d{1,2}$/.test(c.gapYears)) return wrong('gapYears', 'غير صالح. اكتب عدداً صحيحاً.');
    }
    if (year.lastPaidYear && (has('omitted') || has('cancelSelf'))) c.lastPaidYear = String(year.lastPaidYear);

    /* مبالغ وطلبات */
    for (const id of ['printsAmount', 'branchFee']) {
      if (isNone(cells[id])) continue;
      const v = F.amountOf(typeof cells[id] === 'number' ? cells[id] : clean(cells[id]));
      if (v === null || Number.isNaN(v)) return wrong(id, 'مبلغ غير صالح. اكتب رقماً صحيحاً مثل 5,500.');
      if (!useB) return done('«' + LABEL[id] + '» مكتوب وجهة التحصيل مركزية فقط');
      if (id === 'printsAmount') { if (v) { c.branchPrints = { on: true, amount: String(v) }; said.push('مطبوعات ومفكرة: ' + F.fmt(v)); } }
      else {
        const target = kinds.filter(k => BRANCH_FEE.includes(k));
        if (target.length !== 1) return done('«رسم الفرع المعدّل» يحتاج عملية واحدة في الصف. ضع كل عملية في صف مستقل');
        c.brFee = { [target[0]]: String(v) }; said.push('رسم الفرع المعدّل: ' + F.fmt(v));
      }
    }
    if (!isNone(cells.optional)) {
      c.optional = {};
      for (const t of String(cells.optional).split(/[+،,;؛\n]/).map(norm).filter(Boolean)) {
        const k = Object.keys(EXTRAS).find(x => norm(EXTRAS[x]) === t || norm(EXTRAS[x]).replace(/^ال/, '') === t);
        if (!k) return wrong('optional', 'غير مفهوم. المتاح: ' + Object.values(EXTRAS).join('، ') + '.');
        c.optional[k] = true;
      }
      if (!useC) return done('«طلبات اختيارية» رسوم مركزية، وجهة التحصيل فرع فقط');
      said.push('طلبات: ' + Object.keys(c.optional).map(k => EXTRAS[k]).join('، '));
    }
    if (has('transfer') && clean(cells.clearance)) {
      const v = norm(cells.clearance);
      if (['نعم', 'بريء', 'بريء الذمه', 'yes', '1', 'true'].includes(v)) c.clearance = true;
      else if (!isNone(v) && v !== '0' && v !== 'false') return wrong('clearance', 'غير مفهوم. اكتب نعم أو لا.');
    }

    /* الاستثناءات: جهة كاملة */
    const reason = text('exemptReason');
    let onlyOps = kinds;
    if (!isNone(cells.onlyOps)) {
      const o = parseKinds(cells.onlyOps);
      if (o.bad.length || !o.kinds.length || o.kinds.some(k => !has(k))) return wrong('onlyOps', 'ليس من عمليات هذا الصف.');
      if (isNone(cells.exemptOf) && isNone(cells.paidOf)) return done('«الاستثناء يخص عملية» مكتوب بلا إعفاء أو دفع');
      onlyOps = o.kinds;
    }
    const target = onlyOps.filter(k => !NO_ITEMS.includes(k));
    const parts = {};
    for (const id of ['exemptOf', 'paidOf']) {
      const p = parts[id] = parseParty(cells[id]);
      if (!p) return wrong(id, 'غير مفهوم. اكتب: المركزية أو الفرع أو الجهتان، ويمكن إضافة «مع سنوية القيد».');
      if (!p.central && !p.branch) continue;
      if (!target.length) return done('«' + LABEL[id] + '»: عملية هذا الصف رسوم سنوية بلا بنود. استعمل أعمدة السنوات');
      if (p.year && !target.includes('new')) return done('«مع سنوية القيد» خاص بالانتساب الجديد. استعمل أعمدة السنوات');
      if ((p.central && !useC && !p.branch) || (p.branch && !useB && !p.central)) return done('«' + LABEL[id] + '» يذكر جهة خارج جهة التحصيل (' + F.SCOPE[c.scope] + ')');
    }
    const X = parts.exemptOf, P = parts.paidOf;
    for (const f of ['central', 'branch']) if (X[f] && P[f]) return done(PARTY[f] + ' مكتوبة معفاة ومدفوعة معاً');
    if (X.central || X.branch) { c.exempt = {}; target.forEach(k => { c.exempt[k] = { central: X.central, branch: X.branch, reason }; }); }
    if (P.central || P.branch) { c.opPaid = {}; target.forEach(k => { c.opPaid[k] = { central: P.central, branch: P.branch }; }); }

    /* الحساب الأساسي، ثم الاستثناءات التي تحتاج معرفة السنوات والبنود الفعلية */
    const calc = () => F.compute(c, { today: opts.today, data: opts.data });
    let r = calc();
    if (r.errors.length) return done(r.errors.join(' '));
    if (r.gapYears !== undefined && c.gapYears && c.eventDate && c.decisionDate && c.eventDate < c.decisionDate) {
      const real = F.compute({ ...c, gapYears: '' }, { today: opts.today, data: opts.data });
      if (real.gapYears !== r.gapYears) return done('سنوات الانقطاع المكتوبة (' + r.gapYears + ') تخالف المحسوبة من التاريخين (' + real.gapYears + '). أفرغ الخانة أو صحّح التاريخ');
    }
    const lists = { C: {}, B: {} };
    for (const [id, side, state] of [['exemptYearsC', 'C', 'exempt'], ['exemptYearsB', 'B', 'exempt'], ['paidYearsC', 'C', 'paid'], ['paidYearsB', 'B', 'paid']]) {
      const p = parseYears(cells[id]), fund = side === 'C' ? 'central' : 'branch';
      if (!p) return wrong(id, 'غير مفهوم. اكتب سنوات مثل 2024 أو 2023-2025 أو 2022، 2024.');
      const due = r.years.filter(y => y[fund] > 0).map(y => y.year);
      const wanted = p.all ? due.slice() : p.years.slice();
      const whole = state === 'exempt' ? X : P;
      if (whole.year && whole[fund] && !wanted.includes(joined)) wanted.push(joined);
      const off = wanted.filter(y => !due.includes(y)), on = wanted.filter(y => due.includes(y)).sort();
      if (wanted.length && !on.length && !(whole.year && whole[fund])) return done('«' + LABEL[id] + '»: لا رسم سنوي ' + (fund === 'central' ? 'للمركزية' : 'للفرع') + ' مطلوب في ' + (p.all ? 'هذا الصف' : wanted.join('، ')));
      if (off.length && !(whole.year && off.length === 1 && off[0] === joined)) notes.push('«' + LABEL[id] + '»: لا رسم مطلوب أصلاً في ' + off.join('، ') + '.');
      for (const y of on) {
        if (lists[side][y]) return done('سنة ' + y + ' للـ' + (fund === 'central' ? 'مركزية' : 'فرع') + ' مكتوبة معفاة ومدفوعة معاً');
        lists[side][y] = state;
        if (state === 'exempt') c.yearState[side.toLowerCase() + y] = { s: 'exempt', reason };
        else (c['paid' + side] = c['paid' + side] || []).push(y);
      }
      if (on.length) said.push((state === 'exempt' ? 'سنوي معفى ' : 'سنوي مدفوع ') + (fund === 'central' ? 'مركزية' : 'فرع') + ': ' + on.join('، '));
    }
    for (const [id, state] of [['exemptItems', 'exempt'], ['paidItems', 'paid']]) {
      if (isNone(cells[id])) continue;
      for (const t of String(cells[id]).split(/[،,;؛\n]/).map(clean).filter(Boolean)) {
        const n = norm(t), pool = r.items;
        let hit = pool.filter(i => norm(i.label) === n);
        if (!hit.length) hit = pool.filter(i => norm(i.label).includes(n));
        if (!hit.length) return done('«' + LABEL[id] + '»: لا يوجد بند باسم «' + t + '» في عملية هذا الصف' + (/سنوي/.test(n) ? '. استعمل أعمدة السنوات' : '. انسخ الاسم من ورقة «القوائم»'));
        if (hit.length > 1) return done('«' + LABEL[id] + '»: «' + t + '» يطابق أكثر من بند (' + hit.map(i => i.label + ' ' + F.FUND[i.fund]).join('، ') + ')');
        const i = hit[0];
        const was = ((c.itemState || {})[i.key] || {}).s || (i.exempt ? 'exempt' : i.state === 'paid' ? 'paid' : '');
        if (was === state) { notes.push('«' + i.label + '» مستثنى ضمن الجهة أصلاً، فلم يُحسم مرتين.'); continue; }
        if (was || i.excluded) return done('«' + i.label + '» مكتوب معفى ومدفوعاً معاً');
        c.itemState = c.itemState || {};
        c.itemState[i.key] = state === 'exempt' ? { s: 'exempt', reason } : { s: 'paid', date: '' };
        said.push((state === 'exempt' ? 'بند معفى: ' : 'بند مدفوع: ') + i.label + ' (' + F.FUND[i.fund] + ')');
      }
    }
    const who = p => (p.central && p.branch ? 'الجهتان' : p.central ? 'المركزية' : 'الفرع') + (kinds.length > 1 ? ' في ' + target.map(k => F.KINDS[k]).join(' + ') : '');
    if (P.central || P.branch) said.unshift('بنود مدفوعة سابقاً: ' + who(P));
    if (X.central || X.branch) said.unshift('معفى من بنود: ' + who(X));
    if (reason) {
      if (!r.items.some(i => i.exempt) && !Object.values(c.yearState).length && !Object.values(c.itemState || {}).some(s => s.s === 'exempt')) return done('كُتب سبب إعفاء بلا تحديد ما هو معفى. اكتبه في «معفى من» أو أعمدة السنوات أو البنود');
      said.push('السبب: ' + reason);
    }
    r = calc();
    if (r.errors.length) return done(r.errors.join(' '));
    for (const f of ['central', 'branch']) {
      if (X[f] && (f === 'central' ? useC : useB) && !r.items.some(i => i.fund === f && i.exempt)) return done('«معفى من»: لا بنود لـ' + PARTY[f] + ' في عملية هذا الصف. استعمل أعمدة السنوات');
      if (P[f] && (f === 'central' ? useC : useB) && !r.items.some(i => i.fund === f && i.state === 'paid')) return done('«مدفوع سابقاً»: لا بنود لـ' + PARTY[f] + ' في عملية هذا الصف. استعمل أعمدة السنوات');
    }
    /* سنوية سنة القيد لا يشملها إعفاء البنود ولا دفعها: يُقال ذلك صراحة */
    const first = r.years.find(y => y.year === r.joinYear);
    if (first) for (const f of ['central', 'branch']) {
      const side = f === 'central' ? 'C' : 'B';
      if (first[f] > 0 && target.includes('new') && (X[f] || P[f]) && !lists[side][first.year]) notes.push('سنوية القيد ' + first.year + ' ' + (f === 'central' ? 'للمركزية' : 'للفرع') + ' (' + F.fmt(first[f]) + ') ما زالت مطلوبة.');
    }
    /* مطابقة داخلية: المجموع = المركزية + الفرع = جمع البنود والسنوات المستحقة */
    const items = r.items.reduce((s, i) => s + (i.excluded || i.state !== 'due' ? 0 : i.amount), 0);
    const years = r.years.reduce((s, y) => s + (y.paidC || y.exemptC || y.cancelC ? 0 : y.central) + (y.paidB || y.exemptB || y.cancelB ? 0 : y.branch), 0);
    if (r.total !== items + years || r.total !== r.summary.central.due + r.summary.branch.due) return done('تعذرت مطابقة المجموع. لا تحفظ هذا الصف وأبلغ عن المشكلة');
    if (c.notes && !said.length && /معف|اعفا|مدفوع|مسدد|سدد|دفع|خصم|حسم|تخفيض|استثنا/.test(norm(c.notes))) confirm.push('الملاحظة «' + c.notes + '» تذكر استثناءً لم يدخل في الحساب.');
    if (row.hidden) notes.push('الصف مخفي في ملف Excel.');
    return { c, r, problem: '', notes: notes.concat(confirm, r.warnings), confirm, exceptions: said };
  }

  /* ---------- النموذج الفارغ ---------- */
  const PARTIES = ['المركزية', 'الفرع', 'الجهتان', 'المركزية مع سنوية القيد', 'الفرع مع سنوية القيد', 'الجهتان مع سنوية القيد'];
  function itemNames(data, today) {
    const base = { scope: 'both', birthDate: '1990-01-01', joinDate: today, decisionDate: today, eventDate: '2020-01-01', masterDate: today, gapYears: '1', status: 'active', annFrom: today.slice(0, 4), optional: { id: true, license: true, badge: true } };
    const rows = [];
    OPTIONS.filter(k => !NO_ITEMS.includes(k)).forEach(k => F.compute({ ...base, kinds: [k] }, { today, data }).items.forEach(i => rows.push([F.KINDS[k], F.FUND[i.fund], i.label])));
    return rows;
  }
  /* kinds: العمليات المختارة. يعيد أوراق XLSXIO.build */
  function template(kinds, opts) {
    const cols = COLUMNS.filter(c => !c.hidden && (!c.fk || c.fk.some(k => kinds.includes(k))));
    const STYLE = { main: 'headMain', info: 'headInfo', exc: 'headExc' };
    const order = ['main', 'info', 'exc'], list = order.flatMap(g => cols.filter(c => c.group === g));
    const names = OPTIONS.map(k => F.KINDS[k]);
    const items = itemNames(opts.data, opts.today).filter(i => kinds.some(k => F.KINDS[k] === i[0]));
    const listRows = Math.max(names.length, PARTIES.length, items.length);
    const lists = [['العمليات', 'الإعفاء والدفع', 'جهة التحصيل', 'نعم أو لا', '', 'بنود العملية', 'الجهة', 'اسم البند (للأعمدة: بنود معفاة، بنود مدفوعة)']];
    for (let i = 0; i < listRows; i++) lists.push([names[i], PARTIES[i], PARTIES[i < 3 ? i : 99], ['نعم', 'لا'][i], ''].map(v => v || '').concat(items[i] || ['', '', '']));
    const src = { operations: ['A', names.length], onlyOps: ['A', names.length], exemptOf: ['B', kinds.includes('new') ? 6 : 3], paidOf: ['B', kinds.includes('new') ? 6 : 3], scope: ['C', 3], clearance: ['D', 2] };
    const validations = list.map((c, j) => ({
      col: j, title: c.label, prompt: c.help, strict: ['exemptOf', 'paidOf', 'scope', 'clearance'].includes(c.id),
      list: src[c.id] ? "'" + LISTS + "'!$" + src[c.id][0] + '$2:$' + src[c.id][0] + '$' + (src[c.id][1] + 1) : null
    }));
    const head = list.map(c => ({ v: c.label, s: STYLE[c.group] }));
    const plain = new Set(['ageDirect', 'gapYears', 'annFrom', 'annTo', 'lastPaidYear', 'printsAmount', 'branchFee']);
    const wrap = v => ({ v, s: 'wrap' });
    const ex = examples(kinds);
    return [
      { name: SHEET, rows: [head], widths: list.map(c => c.width), colStyles: list.map(c => (plain.has(c.id) ? '' : 'text')), freeze: { rows: 1, cols: 1 }, validations, heights: { 0: 34 } },
      {
        name: GUIDE, widths: [26, 78, 26], freeze: { rows: 0, cols: 0 },
        rows: [
          [{ v: 'طريقة تعبئة نموذج العمليات الجماعية', s: 'title' }], [],
          [wrap('1'), wrap('اكتب في ورقة «' + SHEET + '» فقط، صفاً لكل شخص. لا تغيّر عناوين الأعمدة. يمكنك ترتيبها كما تشاء أو حذف ما لا تحتاجه.')],
          [wrap('2'), wrap('من ليس له استثناء اترك أعمدته الذهبية فارغة. الفارغ يعني: يُطلب منه الرسم كاملاً.')],
          [wrap('3'), wrap('التواريخ: يوم/شهر/سنة، مثل 28/5/2023. تُقبل الأرقام العربية والغربية.')],
          [wrap('4'), wrap('الانتساب الجديد يشمل سنوية سنة القيد، ويُضاف السنوي من السنة التالية حتى السنة الحالية تلقائياً.')],
          [wrap('5'), wrap('بعد الرفع راجع المعاينة. الخطأ في أي صف يمنع الحفظ حتى يُصحّح، ولا يُحفظ شيء قبل ضغط زر الحفظ.')], [],
          [{ v: 'العمود', s: 'headMain' }, { v: 'ماذا تكتب', s: 'headMain' }, { v: 'مثال', s: 'headMain' }]
        ].concat(list.map(c => [{ v: c.label, s: STYLE[c.group] }, wrap(c.help), wrap(String(c.ex === undefined ? '' : c.ex))]))
      },
      { name: EXAMPLES, rows: [[{ v: 'أمثلة للاطلاع فقط. هذه الورقة لا تُقرأ عند الرفع.', s: 'title' }], [], ['الحالة', ...list.map(c => c.label)].map((v, i) => ({ v, s: i ? STYLE[list[i - 1].group] : 'headInfo' }))].concat(ex.map(e => [wrap(e.about), ...list.map(c => (e[c.id] === undefined ? '' : e[c.id]))])), widths: [44, ...list.map(c => c.width)], freeze: { rows: 3, cols: 1 } },
      { name: LISTS, rows: lists, widths: [40, 28, 18, 12, 4, 40, 12, 48], headerRows: [0], freeze: { rows: 1, cols: 0 } }
    ];
  }
  function examples(kinds) {
    const N = 'انتساب جديد', all = [
      { k: 'new', about: 'عادي بلا استثناء', name: 'سامي أحمد', operations: N, joinDate: '28/5/2023', birthDate: '10/2/1995' },
      { k: 'new', about: 'العمر معروف وتاريخ الميلاد غير معروف', name: 'ليلى حسن', operations: N, joinDate: '15/1/2026', ageDirect: 31 },
      { k: 'new', about: 'معفى من بنود الفرع، وسنوية القيد تبقى مطلوبة', name: 'عمر خالد', operations: N, joinDate: '15/1/2026', ageDirect: 30, exemptOf: 'الفرع', exemptReason: 'قرار الفرع' },
      { k: 'new', about: 'دفع المركزية كاملة مع سنوية القيد، ويبقى الفرع', name: 'هدى سالم', operations: N, joinDate: '15/1/2026', ageDirect: 30, paidOf: 'المركزية مع سنوية القيد' },
      { k: 'new', about: 'معفى من سنوي 2024 ودفع سنوي 2025 للمركزية', name: 'ماهر علي', operations: N, joinDate: '28/5/2023', ageDirect: 30, exemptYearsC: '2024', paidYearsC: '2025', exemptReason: 'خدمة' },
      { k: 'new', about: 'معفى من بند واحد', name: 'رنا يوسف', operations: N, joinDate: '15/1/2026', ageDirect: 30, exemptItems: 'إضبارة وروب' },
      { k: 'new', about: 'توقف قيده في 2024 فلا يُحسب ما بعدها', name: 'زياد محمود', operations: N, joinDate: '1/3/2022', ageDirect: 33, annTo: 2024 },
      { k: 'annualOnly', about: 'سنوي فقط بعد آخر سنة مدفوعة', name: 'نادر سعيد', operations: 'رسوم سنوية', joinDate: '1/1/2019', ageDirect: 29, lastPaidYear: 2024 },
      { k: 'traineeToMaster', about: 'نقل متمرن، والفرع مدفوع', name: 'سمر فؤاد', operations: 'نقل المتمرن إلى جدول الأساتذة', masterDate: '5/4/2026', paidOf: 'الفرع' },
      { k: 'transfer', about: 'نقل بين الفروع', name: 'باسم رشيد', operations: 'النقل من فرع إلى آخر', clearance: 'نعم' },
      { k: 'reCancel', about: 'إعادة القيد بعد الترقين', name: 'وائل منصور', operations: 'إعادة القيد بعد الترقين', birthDate: '1/1/1985', eventDate: '1/3/2022', decisionDate: '1/6/2026' },
      { k: 'admStruck', about: 'إعادة قيد مشطوب إداري', name: 'فادي نجم', operations: 'إعادة قيد مشطوب إداري', birthDate: '1/1/1985', eventDate: '1/3/2022', decisionDate: '1/6/2026' },
      { k: 'secStruck', about: 'مشطوب أمني معفى من رسم الفرع', name: 'أيمن حداد', operations: 'إعادة قيد مشطوب أمني', birthDate: '1/1/1980', joinDate: '1/1/2010', decisionDate: '1/6/2026', exemptOf: 'الفرع' },
      { k: 'omitted', about: 'إعادة قيد مُغفَل', name: 'جمال عيسى', operations: 'إعادة قيد المُغفَل', birthDate: '1/1/1985', joinDate: '1/1/2015', decisionDate: '1/6/2026', lastPaidYear: 2022 },
      { k: 'cancelSelf', about: 'ترقين بطلب المحامي', name: 'غسان ديب', operations: 'ترقين القيد بطلب المحامي', birthDate: '1/1/1985', joinDate: '1/1/2015', eventDate: '1/6/2026', lastPaidYear: 2024 }
    ];
    return all.filter(e => kinds.includes(e.k));
  }

  return { COLUMNS, OPTIONS, SHEET, EXAMPLES, LABEL, readBook, evaluate, template, examples, norm, clean, parseKinds, parseDay, parseParty, parseYears };
});
