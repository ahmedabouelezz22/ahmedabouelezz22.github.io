/* وحدة مركز التوثيق: فحص بنية الرقم القومي، فحص اكتمال بيانات العقود،
   وكشف تعارض العقود على نفس العين — مع بيان صريح لما يتطلب تكاملًا حكوميًا غير متاح. */
(function () {
  'use strict';
  var GOV = {
    '01': 'القاهرة', '02': 'الإسكندرية', '03': 'بورسعيد', '04': 'السويس', '11': 'دمياط', '12': 'الدقهلية',
    '13': 'الشرقية', '14': 'القليوبية', '15': 'كفر الشيخ', '16': 'الغربية', '17': 'المنوفية', '18': 'البحيرة',
    '19': 'الإسماعيلية', '21': 'الجيزة', '22': 'بني سويف', '23': 'الفيوم', '24': 'المنيا', '25': 'أسيوط',
    '26': 'سوهاج', '27': 'قنا', '28': 'أسوان', '29': 'الأقصر', '31': 'البحر الأحمر', '32': 'الوادي الجديد',
    '33': 'مطروح', '34': 'شمال سيناء', '35': 'جنوب سيناء', '88': 'خارج الجمهورية',
  };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(n) { return Number(n || 0).toLocaleString('ar-EG'); }

  /* فحص بنية الرقم القومي المصري — فحص شكل فقط، وليس تحققًا رسميًا من الهوية. */
  function inspectNid(raw) {
    var id = String(raw || '').replace(/[^0-9]/g, '');
    if (id.length !== 14) return { ok: false, reason: 'الرقم القومي يجب أن يكون 14 رقمًا (المُدخل: ' + id.length + ').' };
    var c = id[0];
    if (c !== '2' && c !== '3') return { ok: false, reason: 'خانة القرن يجب أن تكون 2 (1900s) أو 3 (2000s).' };
    var yy = Number(id.slice(1, 3)), mm = Number(id.slice(3, 5)), dd = Number(id.slice(5, 7));
    var year = (c === '2' ? 1900 : 2000) + yy;
    var d = new Date(year, mm - 1, dd);
    if (mm < 1 || mm > 12 || dd < 1 || dd > 31 || d.getFullYear() !== year || d.getMonth() !== mm - 1 || d.getDate() !== dd) {
      return { ok: false, reason: 'تاريخ الميلاد داخل الرقم غير صحيح.' };
    }
    var govCode = id.slice(7, 9);
    var gov = GOV[govCode];
    if (!gov) return { ok: false, reason: 'كود المحافظة (' + govCode + ') غير معروف.' };
    var genderDigit = Number(id[12]);
    return {
      ok: true,
      birth: dd + ' / ' + mm + ' / ' + year,
      governorate: gov,
      gender: genderDigit % 2 === 1 ? 'ذكر' : 'أنثى',
    };
  }

  function nidBox() {
    return '<section class="panel"><div class="panel-head"><h2>فحص الرقم القومي</h2><span class="muted">فحص بنية — ليس تحققًا رسميًا</span></div>' +
      '<form class="inline-form" id="nid-form"><input name="nid" inputmode="numeric" maxlength="14" placeholder="14 رقمًا" required><button class="btn btn-primary" type="submit">افحص</button></form>' +
      '<div id="nid-out"></div>' +
      '<p class="muted small-note">الفحص يستخرج تاريخ الميلاد والمحافظة والنوع من بنية الرقم ويتأكد من سلامة الشكل. التحقق الرسمي من الهوية يتطلب تكاملًا مع مصلحة الأحوال المدنية، وهو غير متاح حاليًا.</p></section>';
  }

  function checksFor(c) {
    var out = [];
    var l = inspectNid(c.landlord && c.landlord.nationalId);
    var t = inspectNid(c.tenant && c.tenant.nationalId);
    out.push({ label: 'رقم قومي للمؤجر', ok: l.ok, note: l.ok ? l.birth + ' — ' + l.governorate : l.reason });
    out.push({ label: 'رقم قومي للمستأجر', ok: t.ok, note: t.ok ? t.birth + ' — ' + t.governorate : t.reason });
    var phoneOk = function (p) { return /^01[0-2,5]\d{8}$/.test(String(p || '').replace(/\s|-/g, '')); };
    out.push({ label: 'هاتف المؤجر', ok: phoneOk(c.landlord && c.landlord.phone), note: c.landlord && c.landlord.phone });
    out.push({ label: 'هاتف المستأجر', ok: phoneOk(c.tenant && c.tenant.phone), note: c.tenant && c.tenant.phone });
    var datesOk = c.terms.startDate && c.terms.endDate && c.terms.endDate > c.terms.startDate;
    out.push({ label: 'مدة الإيجار', ok: !!datesOk, note: datesOk ? 'من ' + c.terms.startDate + ' إلى ' + c.terms.endDate : 'تاريخ النهاية قبل البداية أو ناقص' });
    var rentOk = Number(c.terms.rentAmount) > 0;
    out.push({ label: 'قيمة الإيجار', ok: rentOk, note: rentOk ? money(c.terms.rentAmount) + ' ج.م' : 'غير محددة' });
    var depOk = Number(c.terms.deposit) > 0;
    out.push({ label: 'التأمين', ok: depOk, note: depOk ? money(c.terms.deposit) + ' ج.م' : 'لم يُسجل تأمين' });
    return out;
  }

  function contractRow(c, conflicts) {
    var checks = checksFor(c);
    var bad = checks.filter(function (x) { return !x.ok; });
    var conflict = conflicts[c.ref];
    var cls = bad.length || conflict ? 'warn' : 'ok';
    var label = bad.length || conflict ? 'يحتاج مراجعة' : 'بيانات مكتملة';
    return '<tr><td dir="ltr">' + esc(c.ref) + '</td><td>' + esc(c.landlord.name) + '</td><td>' + esc(c.tenant.name) + '</td>' +
      '<td><span class="badge ' + cls + '">' + label + '</span></td>' +
      '<td>' + (bad.length ? bad.map(function (b) { return esc(b.label); }).join('، ') : '—') +
      (conflict ? '<br><small class="danger-text">تعارض إيجار: ' + esc(conflict) + '</small>' : '') + '</td></tr>';
  }

  function findConflicts(list) {
    var byKey = {}, out = {};
    list.forEach(function (c) {
      var key = [c.property.governorate, c.property.city, c.property.address].join('|').replace(/\s+/g, ' ').trim();
      (byKey[key] = byKey[key] || []).push(c);
    });
    Object.keys(byKey).forEach(function (k) {
      var group = byKey[k];
      if (group.length < 2) return;
      group.forEach(function (a) {
        group.forEach(function (b) {
          if (a.ref === b.ref) return;
          if (a.terms.startDate <= b.terms.endDate && b.terms.startDate <= a.terms.endDate) {
            out[a.ref] = (out[a.ref] ? out[a.ref] + '، ' : '') + b.ref;
          }
        });
      });
    });
    return out;
  }

  function govCards() {
    var items = [
      { t: 'التحقق من ملكية العقار', d: 'يتطلب استعلامًا من الشهر العقاري أو مصلحة الضرائب العقارية.', s: 'غير متاح' },
      { t: 'التحقق من صفة الوكيل', d: 'يتطلب فحص توكيل رسمي من الجهة المصدِّرة له.', s: 'غير متاح' },
      { t: 'تكامل تسجيل العقود رسميًا', d: 'يتطلب اتفاقية ربط مع الشهر العقاري.', s: 'غير متاح' },
      { t: 'التحقق من الرقم القومي رسميًا', d: 'يتطلب تكاملًا مع مصلحة الأحوال المدنية.', s: 'غير متاح' },
    ];
    return '<section class="panel"><div class="panel-head"><h2>التكاملات الحكومية</h2><span class="muted">لم تُفعَّل بعد</span></div>' +
      '<div class="gov-grid">' + items.map(function (i) {
        return '<article class="gov-card"><div class="term-head"><b>' + esc(i.t) + '</b><span class="badge dev">' + esc(i.s) + '</span></div>' +
          '<p>' + esc(i.d) + '</p><small class="muted">لن تُعرض نتيجة موثوقة قبل تفعيل التكامل — ولا تُدَّعى.</small></article>';
      }).join('') + '</div>' +
      '<p class="muted small-note">كل ما في هذه الصفحة فحص داخلي لبياناتك على المنصة، ولا يُعد شهادة رسمية من أي جهة.</p></section>';
  }

  function bindNid() {
    var nf = document.getElementById('nid-form');
    if (!nf) return;
    nf.addEventListener('submit', function (e) {
      e.preventDefault();
      var r = inspectNid(e.target.nid.value);
      document.getElementById('nid-out').innerHTML = r.ok
        ? '<div class="check-pass"><b>البنية سليمة</b><span>تاريخ الميلاد: ' + esc(r.birth) + '</span><span>المحافظة: ' + esc(r.governorate) + '</span><span>النوع: ' + esc(r.gender) + '</span></div>'
        : '<div class="check-fail"><b>البنية غير سليمة</b><span>' + esc(r.reason) + '</span></div>';
    });
  }

  function render() {
    var app = document.getElementById('app');
    document.title = 'مركز التوثيق — تأجير';
    app.innerHTML = '<div class="breadcrumb"><a href="#/">الرئيسية</a> / مركز التوثيق والتكاملات الحكومية</div>' +
      '<section class="page-head"><h1>مركز التوثيق والتكاملات الحكومية</h1><p>فحص بنية الأرقام القومية وبيانات العقود، وكشف تعارض العقود على نفس العين. التكاملات الحكومية غير مفعّلة.</p></section>' +
      '<div id="verify-body"><div class="loading">جارٍ فحص العقود…</div></div>';

    fetch('/api/contracts').then(function (r) { return r.json(); }).then(function (d) {
      var list = (d && d.contracts) || [];
      var box = document.getElementById('verify-body');
      var conflicts = findConflicts(list);
      var checks = list.map(function (c) { return checksFor(c); });
      var pass = checks.filter(function (cs) { return cs.every(function (x) { return x.ok; }); }).length;
      var table = list.length
        ? '<div class="table-scroll"><table class="tbl"><thead><tr><th>العقد</th><th>المؤجر</th><th>المستأجر</th><th>الحالة</th><th>ملاحظات</th></tr></thead><tbody>' +
          list.map(function (c) { return contractRow(c, conflicts); }).join('') + '</tbody></table></div>'
        : '<div class="empty"><h3>لا توجد عقود لفحصها</h3><p>أنشئ عقدًا أولًا ليظهر تقرير فحص بياناته هنا.</p></div>';
      box.innerHTML = nidBox() +
        '<div class="stats-row">' +
          '<div class="stat"><span>عقود مفحوصة</span><strong>' + list.length + '</strong><small>في السجل</small></div>' +
          '<div class="stat"><span>بيانات مكتملة</span><strong>' + pass + '</strong><small>بلا ملاحظات</small></div>' +
          '<div class="stat"><span>تحتاج مراجعة</span><strong>' + (list.length - pass) + '</strong><small>نواقص أو تعارض</small></div>' +
          '<div class="stat"><span>تعارض على نفس العين</span><strong>' + Object.keys(conflicts).length + '</strong><small>عقود متداخلة</small></div>' +
        '</div>' +
        '<section class="panel"><div class="panel-head"><h2>فحص بيانات العقود</h2><span class="muted">فحص داخلي لبياناتك</span></div>' + table + '</section>' +
        govCards();
      bindNid();
    }).catch(function () {
      var box = document.getElementById('verify-body');
      if (box) box.innerHTML = nidBox() + govCards();
      bindNid();
    });
  }

  window.TageerVerification = {
    handle: function (route) {
      if (route.name === 'module' && route.key === 'verification') { render(); return true; }
      return false;
    },
  };
})();
