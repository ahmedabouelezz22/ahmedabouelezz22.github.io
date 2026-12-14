/* وحدة الإدارة المركزية والتقارير: إحصاءات حقيقية من السجل، توزيعات، سجل نشاط، وتقرير للطباعة. */
(function () {
  'use strict';
  var FEES = { residential: 100, nonresidential: 200 };
  var STEP = { monthly: 1, bimonthly: 2, quarterly: 3, semiannual: 6, annual: 12 };
  var CYCLE = { monthly: 'شهري', bimonthly: 'كل شهرين', quarterly: 'ربع سنوي', semiannual: 'نصف سنوي', annual: 'سنوي' };

  function get(k, d) { try { var r = localStorage.getItem(k); return r ? JSON.parse(r) : d; } catch (e) { return d; } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(n) { return Number(n || 0).toLocaleString('ar-EG'); }
  function today() { var d = new Date(); var p = function (n) { return String(n).padStart(2, '0'); }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
  function localDate(iso) { var d = new Date(iso); var p = function (n) { return String(n).padStart(2, '0'); }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
  function fmt(iso) { if (!iso) return '—'; var p = String(iso).slice(0, 10).split('-'); var m = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر']; return Number(p[2]) + ' ' + (m[Number(p[1]) - 1] || p[1]) + ' ' + p[0]; }
  function addMonths(iso, m) { var d = new Date(iso + 'T00:00:00'); var day = d.getDate(); d.setMonth(d.getMonth() + m); if (d.getDate() < day) d.setDate(0); var p = function (n) { return String(n).padStart(2, '0'); }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }

  function overdueOf(c) {
    var step = STEP[c.terms.cycle] || 1;
    var cur = c.terms.startDate, t = today(), total = 0, guard = 0;
    while (cur <= c.terms.endDate && guard < 240) {
      if (cur < t) total += Number(c.terms.rentAmount) || 0;
      cur = addMonths(cur, step); guard++;
    }
    return total;
  }

  function monthlyRent(c) {
    var rent = Number(c.terms.rentAmount) || 0;
    return rent / (STEP[c.terms.cycle] || 1);
  }

  function dist(rows, total) {
    if (!rows.length) return '<p class="muted">لا توجد بيانات كافية بعد.</p>';
    var max = Math.max.apply(null, rows.map(function (r) { return r[1]; }));
    return rows.map(function (r) {
      var pct = max ? Math.round((r[1] / max) * 100) : 0;
      return '<div class="dist-row"><span>' + esc(r[0]) + '</span><span class="dist-bar"><i style="width:' + pct + '%"></i></span><b>' + r[1] + '</b></div>';
    }).join('');
  }

  function activity(list) {
    var items = [];
    list.forEach(function (c) {
      items.push({ at: localDate(c.createdAt), text: 'تسجيل عقد ' + c.ref + ' — ' + c.landlord.name + ' / ' + c.tenant.name, kind: 'عقد' });
    });
    get('tageer.notices.v1', []).forEach(function (n) {
      items.push({ at: n.at, text: 'إصدار إخطار ' + n.serial + ' على العقد ' + n.ref, kind: 'إخطار' });
    });
    get('tageer.terminations.v1', []).forEach(function (n) {
      items.push({ at: n.at, text: 'محضر تسليم ' + n.serial + ' للعقد ' + n.ref, kind: 'تسليم' });
    });
    get('tageer.broker.leads.v1', []).forEach(function (l) {
      items.push({ at: l.at, text: 'إضافة عميل محتمل: ' + l.name, kind: 'وسيط' });
    });
    items.sort(function (a, b) { return a.at < b.at ? 1 : -1; });
    if (!items.length) return '<p class="muted">لا يوجد نشاط مسجل بعد.</p>';
    return '<ul class="audit-list">' + items.slice(0, 25).map(function (i) {
      return '<li><span class="when">' + fmt(i.at) + '</span><span>' + esc(i.text) + '</span><span class="badge gold" style="margin-inline-start:auto">' + esc(i.kind) + '</span></li>';
    }).join('') + '</ul>';
  }

  function render() {
    var app = document.getElementById('app');
    document.title = 'الإدارة والتقارير — تأجير';
    app.innerHTML = '<div class="breadcrumb"><a href="#/">الرئيسية</a> / الإدارة المركزية والتقارير</div>' +
      '<section class="page-head"><h1>الإدارة المركزية والتقارير</h1><p>أرقام السجل الفعلية: العقود، الرسوم، المتأخرات، الإخطارات، وتوزيع العقارات — مع تقرير قابل للطباعة.</p></section>' +
      '<div id="admin-body"><div class="loading">جارٍ تجميع التقارير…</div></div>';

    fetch('/api/contracts').then(function (r) { return r.json(); }).then(function (d) {
      var list = (d && d.contracts) || [];
      var t = today();
      var active = list.filter(function (c) { return c.terms.startDate <= t && c.terms.endDate >= t; });
      var ended = list.filter(function (c) { return c.terms.endDate < t; });
      var upcoming = list.filter(function (c) { return c.terms.startDate > t; });
      var res = list.filter(function (c) { return c.contractType === 'residential'; });
      var nonres = list.filter(function (c) { return c.contractType === 'nonresidential'; });
      var fees = res.length * FEES.residential + nonres.length * FEES.nonresidential;
      var monthly = list.reduce(function (s, c) { return s + monthlyRent(c); }, 0);
      var arrears = list.reduce(function (s, c) { return s + overdueOf(c); }, 0);
      var notices = get('tageer.notices.v1', []);
      var handovers = get('tageer.terminations.v1', []);
      var leads = get('tageer.broker.leads.v1', []);

      var govMap = {};
      list.forEach(function (c) { var g = c.property.governorate || 'غير محدد'; govMap[g] = (govMap[g] || 0) + 1; });
      var govRows = Object.keys(govMap).map(function (k) { return [k, govMap[k]]; }).sort(function (a, b) { return b[1] - a[1]; });

      var box = document.getElementById('admin-body');
      box.innerHTML =
        '<div class="stats-row">' +
          '<div class="stat"><span>العقود المسجلة</span><strong>' + list.length + '</strong><small>في السجل</small></div>' +
          '<div class="stat"><span>عقود سارية</span><strong>' + active.length + '</strong><small>داخل مدة الإيجار</small></div>' +
          '<div class="stat"><span>منتهية / لم تبدأ</span><strong>' + ended.length + ' / ' + upcoming.length + '</strong><small>حسب التواريخ</small></div>' +
          '<div class="stat"><span>الرسوم المستحقة</span><strong>' + money(fees) + '</strong><small>ج.م (عرض فقط)</small></div>' +
        '</div>' +
        '<section class="panel"><div class="panel-head"><h2>ملخص تنفيذي</h2><span class="muted">' + fmt(t) + '</span></div>' +
          '<div class="report-grid">' +
            '<article class="report-card"><h3>الإيجار الشهري الإجمالي</h3><p><b>' + money(Math.round(monthly)) + ' ج.م</b></p><small class="muted">محسوب على أساس شهري من دورة سداد كل عقد</small></article>' +
            '<article class="report-card"><h3>المتأخرات المستحقة</h3><p><b class="' + (arrears ? 'danger-text' : '') + '">' + money(arrears) + ' ج.م</b></p><small class="muted">أقساط استحقت ولم تُسدد حسب جدول العقد</small></article>' +
            '<article class="report-card"><h3>سكني / غير سكني</h3><p><b>' + res.length + ' / ' + nonres.length + '</b></p><small class="muted">رسوم ١٠٠ / ٢٠٠ ج.م للعقد</small></article>' +
            '<article class="report-card"><h3>إخطارات ومحاضر</h3><p><b>' + notices.length + ' / ' + handovers.length + '</b></p><small class="muted">إخطارات صادرة ومحاضر تسليم</small></article>' +
            '<article class="report-card"><h3>عملاء الوسطاء</h3><p><b>' + leads.length + '</b></p><small class="muted">عملاء محتملون مسجلون</small></article>' +
            '<article class="report-card"><h3>حسابات المستخدمين</h3><p><b>غير متاح</b></p><small class="muted">يتطلب حسابات حقيقية وخادمًا — مؤجل بطلب صريح</small></article>' +
          '</div>' +
        '</section>' +
        '<section class="panel"><div class="panel-head"><h2>توزيع العقود حسب المحافظة</h2></div>' + dist(govRows, list.length) + '</section>' +
        '<section class="panel"><div class="panel-head"><h2>سجل النشاط</h2><span class="muted">آخر ٢٥ حركة</span></div>' + activity(list) + '</section>' +
        '<div class="doc-toolbar no-print"><button class="btn btn-primary" id="admin-print">طباعة التقرير / PDF</button></div>';
      document.getElementById('admin-print').addEventListener('click', function () { window.print(); });
    }).catch(function () {
      var box = document.getElementById('admin-body');
      if (box) box.innerHTML = '<div class="panel"><p class="muted">تعذر تجميع التقارير الآن.</p></div>';
    });
  }

  window.TageerAdmin = {
    handle: function (route) {
      if (route.name === 'module' && route.key === 'admin') { render(); return true; }
      return false;
    },
  };
})();
