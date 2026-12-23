/* وحدة الإدارة المركزية والتقارير: إحصاءات حقيقية من السجل، توزيعات، سجل نشاط، وتقرير للطباعة. */
(function () {
  'use strict';
  var R = window.TageerRules, Rec = window.TageerRecords;
  var esc = R.esc, money = R.money, today = R.today, fmt = R.fmtDate;

  function get(k, d) { try { var r = localStorage.getItem(k); return r ? JSON.parse(r) : d; } catch (e) { return d; } }
  function dist(rows, total) {
    if (!rows.length) return '<p class="muted">لا توجد بيانات كافية بعد.</p>';
    var max = Math.max.apply(null, rows.map(function (r) { return r[1]; }));
    return rows.map(function (r) {
      var pct = max ? Math.round((r[1] / max) * 100) : 0;
      return '<div class="dist-row"><span>' + esc(r[0]) + '</span><span class="dist-bar"><i style="width:' + pct + '%"></i></span><b>' + r[1] + '</b></div>';
    }).join('');
  }

  function activity(list, notices, handovers) {
    var items = [];
    list.forEach(function (c) {
      items.push({ at: R.cairoDate(c.createdAt), text: 'تسجيل عقد ' + c.ref + ' — ' + c.landlord.name + ' / ' + c.tenant.name, kind: 'عقد' });
    });
    notices.forEach(function (n) {
      items.push({ at: n.at, text: 'إصدار إخطار ' + n.serial + ' على العقد ' + n.ref, kind: 'إخطار' });
    });
    handovers.forEach(function (n) {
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

    Rec.contracts().then(async function (list) {
      var data = await Promise.all([Rec.payments(list), Rec.log('notices', list), Rec.log('handovers', list)]);
      var records = data[0], notices = data[1], handovers = data[2];
      var t = today();
      var active = list.filter(function (c) { return c.terms.startDate <= t && c.terms.endDate >= t; });
      var ended = list.filter(function (c) { return c.terms.endDate < t; });
      var upcoming = list.filter(function (c) { return c.terms.startDate > t; });
      var res = list.filter(function (c) { return c.contractType === 'residential'; });
      var nonres = list.filter(function (c) { return c.contractType === 'nonresidential'; });
      var fees = list.reduce(function (s, c) { return s + c.fee; }, 0);
      var monthly = active.reduce(function (s, c) { return s + R.amount(c.terms.rentAmount); }, 0);
      var arrears = list.reduce(function (s, c, i) { return s + R.overdue(c, records[i].paid).total; }, 0);
      var leads = get('tageer.broker.leads.v1', []);

      var govMap = {};
      list.forEach(function (c) { var g = c.property.governorate || 'غير محدد'; govMap[g] = (govMap[g] || 0) + 1; });
      var govRows = Object.keys(govMap).map(function (k) { return [k, govMap[k]]; }).sort(function (a, b) { return b[1] - a[1]; });

      var box = document.getElementById('admin-body');
      if (!box) return;
      box.innerHTML =
        '<div class="stats-row">' +
          '<div class="stat"><span>العقود المسجلة</span><strong>' + list.length + '</strong><small>في السجل</small></div>' +
          '<div class="stat"><span>عقود سارية</span><strong>' + active.length + '</strong><small>داخل مدة الإيجار</small></div>' +
          '<div class="stat"><span>منتهية / لم تبدأ</span><strong>' + ended.length + ' / ' + upcoming.length + '</strong><small>حسب التواريخ</small></div>' +
          '<div class="stat"><span>الرسوم المستحقة</span><strong>' + money(fees) + '</strong><small>ج.م (عرض فقط)</small></div>' +
        '</div>' +
        '<section class="panel"><div class="panel-head"><h2>ملخص تنفيذي</h2><span class="muted">' + fmt(t) + '</span></div>' +
          '<div class="report-grid">' +
            '<article class="report-card"><h3>الإيجار الشهري الإجمالي</h3><p><b>' + money(monthly) + ' ج.م</b></p><small class="muted">مجموع الأجرة الشهرية للعقود السارية</small></article>' +
            '<article class="report-card"><h3>المتأخرات المستحقة</h3><p><b class="' + (arrears ? 'danger-text' : '') + '">' + money(arrears) + ' ج.م</b></p><small class="muted">أقساط استحقت ولم تُسدد حسب جدول العقد</small></article>' +
            '<article class="report-card"><h3>سكني / غير سكني</h3><p><b>' + res.length + ' / ' + nonres.length + '</b></p><small class="muted">رسوم ١٠٠ / ٢٠٠ ج.م للعقد</small></article>' +
            '<article class="report-card"><h3>إخطارات ومحاضر</h3><p><b>' + notices.length + ' / ' + handovers.length + '</b></p><small class="muted">إخطارات صادرة ومحاضر تسليم</small></article>' +
            '<article class="report-card"><h3>عملاء الوسطاء</h3><p><b>' + leads.length + '</b></p><small class="muted">عملاء محتملون مسجلون</small></article>' +
            '<article class="report-card"><h3>حسابات المستخدمين</h3><p><b>غير متاح</b></p><small class="muted">يتطلب حسابات حقيقية وخادمًا — مؤجل بطلب صريح</small></article>' +
          '</div>' +
        '</section>' +
        '<section class="panel"><div class="panel-head"><h2>توزيع العقود حسب المحافظة</h2></div>' + dist(govRows, list.length) + '</section>' +
        '<section class="panel"><div class="panel-head"><h2>سجل النشاط</h2><span class="muted">آخر ٢٥ حركة</span></div>' + activity(list, notices, handovers) + '</section>' +
        '<div class="doc-toolbar no-print"><button class="btn btn-primary" id="admin-print">طباعة التقرير / PDF</button></div>';
      document.getElementById('admin-print').addEventListener('click', function () { window.print(); });
    }).catch(function (err) {
      var box = document.getElementById('admin-body');
      if (box) box.innerHTML = Rec.failBox(err);
    });
  }

  window.TageerAdmin = {
    handle: function (route) {
      if (route.name === 'module' && route.key === 'admin') { render(); return true; }
      return false;
    },
  };
})();
