/* قواعد «تأجير» المشتركة: الأرقام والتواريخ والمدة وجدول الأقساط والتحقق من النموذج.
   مكان واحد حتى لا تختلف الوثيقة عن جدول المدفوعات عن الإنذار. */
(function () {
  'use strict';
  var STEP = { monthly: 1, bimonthly: 2, quarterly: 3, semiannual: 6, annual: 12 };
  var CYCLE_LABEL = { monthly: 'شهري', bimonthly: 'كل شهرين', quarterly: 'ربع سنوي', semiannual: 'نصف سنوي', annual: 'سنوي' };
  var MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  var DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  var MAX_AMOUNT = 999999999;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function text(v) { return typeof v === 'string' || typeof v === 'number' ? String(v).trim() : ''; }

  /* ---------------- الأرقام ---------------- */
  function latin(s) {
    return String(s == null ? '' : s)
      .replace(/[٠-٩]/g, function (d) { return d.charCodeAt(0) - 0x660; })
      .replace(/[۰-۹]/g, function (d) { return d.charCodeAt(0) - 0x6f0; });
  }
  /* «5,000» و«٥٠٠٠» و«5000.50» أرقام صحيحة، وأي صيغة ملتبسة مثل «5.000,00» تُرفض (NaN) */
  function num(v) {
    var s = latin(text(v)).replace(/٬/g, ',').replace(/٫/g, '.').replace(/\s|ج\.م\.?/g, '');
    return /^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/.test(s) ? Number(s.replace(/,/g, '')) : NaN;
  }
  function amount(v) { return num(v) || 0; }
  function round2(n) { return Math.round(n * 100) / 100; }
  function money(n) {
    var v = round2(Number(n) || 0);
    return v.toLocaleString('en-US', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 });
  }

  /* ---------------- التواريخ: نصوص YYYY-MM-DD بتوقيت القاهرة ---------------- */
  var cairo = null;
  try { cairo = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }); } catch (e) {}
  function p2(n) { return String(n).padStart(2, '0'); }
  function cairoDate(value) {
    var d = value ? new Date(value) : new Date();
    if (isNaN(d)) return '';
    if (!cairo) return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate());
    var o = {};
    cairo.formatToParts(d).forEach(function (p) { o[p.type] = p.value; });
    return o.year + '-' + o.month + '-' + o.day;
  }
  function today() { return cairoDate(); }
  function isDate(v) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v || ''))) return false;
    var d = new Date(v + 'T00:00:00Z');
    return !isNaN(d) && d.toISOString().slice(0, 10) === v;
  }
  function addDays(iso, n) { var d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function daysBetween(a, b) { return Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400000); }
  function monthLength(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
  function addMonths(iso, n) {
    var a = iso.split('-').map(Number), t = a[0] * 12 + a[1] - 1 + n, y = Math.floor(t / 12), m = t % 12 + 1;
    return y + '-' + p2(m) + '-' + p2(Math.min(a[2], monthLength(y, m)));
  }
  function fmtDate(iso) {
    var s = String(iso || '').slice(0, 10);
    if (!isDate(s)) return '—';
    var a = s.split('-');
    return Number(a[2]) + ' ' + MONTHS[a[1] - 1] + ' ' + a[0];
  }
  function dayName(iso) { return isDate(iso) ? DAYS[new Date(iso + 'T00:00:00Z').getUTCDay()] : ''; }

  /* ---------------- مدة العقد ---------------- */
  var F_ONES = ['', 'واحدة', 'اثنتان', 'ثلاث', 'أربع', 'خمس', 'ست', 'سبع', 'ثماني', 'تسع', 'عشر'];
  function yearsText(y) {
    if (y === 1) return 'سنة واحدة';
    if (y === 2) return 'سنتان';
    if (y <= 10) return F_ONES[y] + ' سنوات';
    if (y > 99) return y + ' سنة';
    var u = y % 10, one = u === 8 ? 'ثمانٍ' : F_ONES[u];
    if (y < 20) return (u === 1 ? 'إحدى' : u === 2 ? 'اثنتا' : F_ONES[u]) + ' عشرة سنة';
    return (u ? (u === 1 ? 'إحدى' : one) + ' و' : '') + window.Tafqeet.words(y - u) + ' سنة';
  }
  function countText(n, one, two, few, many) {
    if (n === 1) return one;
    if (n === 2) return two;
    var r = n % 100;
    return window.Tafqeet.words(n) + ' ' + (r >= 3 && r <= 10 ? few : r > 10 ? many : one.split(' ')[0]);
  }
  /* يوم النهاية داخل المدة: 1 يناير — 31 ديسمبر سنة، وكذلك 1 يناير — 1 يناير التالي */
  function duration(start, end) {
    if (!isDate(start) || !isDate(end) || end < start) return null;
    var next = addDays(end, 1), m = 0;
    while (addMonths(start, m + 1) <= next) m++;
    if (m && addMonths(start, m) === end) return { months: m, days: 0 };
    return { months: m, days: daysBetween(addMonths(start, m), next) };
  }
  function durationText(start, end) {
    var d = duration(start, end);
    if (!d) return 'غير محددة';
    var parts = [];
    if (d.months) parts.push(d.months % 12 === 0 ? yearsText(d.months / 12) : countText(d.months, 'شهر واحد', 'شهران', 'أشهر', 'شهرًا'));
    if (d.days) parts.push(countText(d.days, 'يوم واحد', 'يومان', 'أيام', 'يومًا'));
    return parts.join(' و');
  }

  /* ---------------- جدول الأقساط ----------------
     قيمة القسط = الأجرة الشهرية × شهور الدورة، والدورة الأخيرة بعدد الشهور المتبقية فقط.
     كسر الشهر في آخر المدة يُحسب شهرًا كاملًا. */
  function deadline(due, terms, step) {
    var day = Number(latin(terms.paymentDay)) || 0;
    if (day < 1 || day > 31) return due;
    if (step > 1) return addDays(due, day - 1);
    for (var i = 0; i < 2; i++) {
      var ym = addMonths(due.slice(0, 8) + '01', i).split('-');
      var d = ym[0] + '-' + ym[1] + '-' + p2(Math.min(day, monthLength(Number(ym[0]), Number(ym[1]))));
      if (d >= due) return d;
    }
    return due;
  }
  function schedule(c) {
    var t = (c && c.terms) || {}, step = STEP[t.cycle] || 1, rent = amount(t.rentAmount), rows = [], months = 0;
    if (!isDate(t.startDate) || !isDate(t.endDate) || t.endDate <= t.startDate) return rows;
    while (months < 1200 && addMonths(t.startDate, months) < t.endDate) months++;
    var old = t.startDate; /* تواريخ النسخ السابقة كانت تنزلق بعد الشهور القصيرة */
    for (var i = 0; i < months; i += step) {
      var due = addMonths(t.startDate, i);
      rows.push({ index: rows.length, due: due, legacyDue: old, deadline: deadline(due, t, step), amount: round2(rent * Math.min(step, months - i)) });
      old = addMonths(old, step);
    }
    return rows;
  }
  function paidAt(row, paid) { return (paid && (paid[row.due] || paid[row.legacyDue])) || ''; }
  function overdue(c, paid) {
    var t = today(), rows = schedule(c).filter(function (r) { return r.deadline < t && !paidAt(r, paid); });
    return { count: rows.length, total: round2(rows.reduce(function (s, r) { return s + r.amount; }, 0)) };
  }

  /* ---------------- التحقق من العقد (نفس قواعد الخادم) ---------------- */
  function phone(v) { return latin(text(v)).replace(/[^\d+]/g, '').replace(/^(\+|00)?20(?=1\d{9}$)/, '0'); }
  function clean(b) {
    var errors = {}, o = function (v) { return v && typeof v === 'object' ? v : {}; };
    b = o(b);
    function party(key, label) {
      var p = o(b[key]);
      var out = { name: text(p.name), nationalId: latin(text(p.nationalId)).replace(/\s/g, ''), phone: phone(p.phone), email: text(p.email), address: text(p.address) };
      if (out.name.length < 3) errors[key + '.name'] = 'اسم ' + label + ' مطلوب.';
      if (out.nationalId && !/^\d{14}$/.test(out.nationalId)) errors[key + '.nationalId'] = 'الرقم القومي يجب أن يكون 14 رقمًا.';
      if (!/^01\d{9}$/.test(out.phone)) errors[key + '.phone'] = 'اكتب رقم هاتف مصريًا من 11 رقمًا يبدأ بـ 01.';
      if (!out.address) errors[key + '.address'] = 'محل إقامة ' + label + ' مطلوب.';
      return out;
    }
    var landlord = party('landlord', 'المؤجر'), tenant = party('tenant', 'المستأجر');
    var pr = o(b.property), t = o(b.terms);
    var property = {
      governorate: text(pr.governorate), city: text(pr.city), address: text(pr.address), building: text(pr.building), floor: text(pr.floor),
      unit: text(pr.unit), type: text(pr.type) || 'other', area: num(pr.area), rooms: latin(text(pr.rooms)),
      furnished: pr.furnished === true || pr.furnished === 'yes' ? 'yes' : 'no', description: text(pr.description),
    };
    if (!property.governorate) errors['property.governorate'] = 'المحافظة مطلوبة.';
    if (!property.city) errors['property.city'] = 'المدينة أو الحي مطلوب.';
    if (!property.address) errors['property.address'] = 'عنوان العقار مطلوب.';
    if (!(property.area > 0)) errors['property.area'] = 'اكتب المساحة بالأرقام.';
    var day = latin(text(t.paymentDay)), dep = text(t.deposit);
    var terms = {
      startDate: text(t.startDate), endDate: text(t.endDate), rentAmount: num(t.rentAmount), cycle: STEP[t.cycle] ? t.cycle : 'monthly',
      paymentDay: day ? Number(day) : '', deposit: dep === '' ? 0 : num(dep), specialTerms: text(t.specialTerms),
    };
    if (!isDate(terms.startDate)) errors['terms.startDate'] = 'تاريخ البداية مطلوب.';
    if (!isDate(terms.endDate)) errors['terms.endDate'] = 'تاريخ النهاية مطلوب.';
    else if (isDate(terms.startDate) && terms.endDate <= terms.startDate) errors['terms.endDate'] = 'تاريخ النهاية يجب أن يكون بعد البداية.';
    if (!(terms.rentAmount > 0 && terms.rentAmount <= MAX_AMOUNT)) errors['terms.rentAmount'] = 'اكتب قيمة الإيجار بالأرقام، مثال: 5000 أو 5000.50';
    if (!(terms.deposit >= 0 && terms.deposit <= MAX_AMOUNT)) errors['terms.deposit'] = 'اكتب مبلغ التأمين بالأرقام، مثال: 5000';
    if (day && !(terms.paymentDay % 1 === 0 && terms.paymentDay >= 1 && terms.paymentDay <= 31)) errors['terms.paymentDay'] = 'يوم السداد رقم من 1 إلى 31.';
    if (b.contractType !== 'residential' && b.contractType !== 'nonresidential') errors.contractType = 'نوع العقد غير صالح.';
    return { errors: errors, contract: { contractType: b.contractType, landlord: landlord, tenant: tenant, property: property, terms: terms, listingId: text(b.listingId) || undefined } };
  }

  window.TageerRules = {
    STEP: STEP, CYCLE_LABEL: CYCLE_LABEL, esc: esc, latin: latin, num: num, amount: amount, round2: round2, money: money,
    today: today, cairoDate: cairoDate, isDate: isDate, addDays: addDays, addMonths: addMonths, daysBetween: daysBetween,
    fmtDate: fmtDate, dayName: dayName, durationText: durationText, schedule: schedule, paidAt: paidAt, overdue: overdue, clean: clean,
  };
})();
