/* وحدة الإنذارات والإخطارات القانونية: إنذار تأخر سداد، إخطار بعدم التجديد، إخطار بالإخلاء. */
(function () {
  'use strict';
  var R = window.TageerRules, Rec = window.TageerRecords;
  var esc = R.esc, money = R.money, today = R.today, fmt = R.fmtDate;
  var TYPES = {
    late: { label: 'إنذار بتأخر سداد الإيجار', verb: 'بأنكم تأخرتم في سداد الأجرة المستحقة' },
    renew: { label: 'إخطار بعدم رغبة المؤجر في تجديد العقد', verb: 'بأن المؤجر لا يرغب في تجديد العقد بعد انتهاء مدته' },
    evict: { label: 'إخطار بالإخلاء وتسليم العين المؤجرة', verb: 'بضرورة إخلاء العين المؤجرة وتسليمها خالية عند انتهاء العلاقة الإيجارية' },
  };
  function renderForm(contracts) {
    var opts = contracts.map(function (c, i) { return '<option value="' + i + '">' + esc(c.ref) + ' — ' + esc(c.tenant.name) + '</option>'; }).join('');
    var types = Object.keys(TYPES).map(function (k) { return '<option value="' + k + '">' + esc(TYPES[k].label) + '</option>'; }).join('');
    return '<form class="panel form-grid no-print" id="notice-form">' +
      '<label>العقد<select name="ref">' + opts + '</select></label>' +
      '<label>نوع الإخطار<select name="type">' + types + '</select></label>' +
      '<label>مهلة السداد (أيام)<input name="grace" type="number" min="1" max="365" step="1" value="15" required></label>' +
      '<div class="full"><button class="btn btn-primary" type="submit">إصدار الإخطار</button></div>' +
    '</form>';
  }

  function countText(n, one, two, few, many) {
    if (n === 1) return one;
    if (n === 2) return two;
    return n + ' ' + (n % 100 >= 3 && n % 100 <= 10 ? few : many);
  }

  function documentHTML(c, type, grace, serial, od, at) {
    var t = TYPES[type];
    var amountLine = type === 'late'
      ? '<p>وذلك عن مبلغ <b>' + money(od.total) + ' ج.م</b> قيمة ' + countText(od.count, 'دفعة واحدة مستحقة وغير مسددة', 'دفعتين مستحقتين وغير مسددتين', 'دفعات مستحقة وغير مسددة', 'دفعة مستحقة وغير مسددة') + ' حتى تاريخه.</p>' +
        '<p>ونمنحكم مهلة <b>' + countText(grace, 'يوم واحد', 'يومين', 'أيام', 'يومًا') + '</b> من تاريخ استلام هذا الإخطار لسداد المبلغ، وإلا اتخذ المؤجر ما يقرره القانون من إجراءات.</p>'
      : '';
    var endLine = type === 'renew'
      ? '<p>العقد ينتهي في <b>' + fmt(c.terms.endDate) + '</b>، ونرجو ترتيب مغادرة العين أو التفاوض على تجديد كتابي قبل هذا التاريخ.</p>'
      : type === 'evict'
        ? '<p>نطلب تسليم العين المؤجرة خالية من الشواغل والأشخاص يوم <b>' + fmt(c.terms.endDate) + '</b> أو عند انتهاء العلاقة الإيجارية، مع سداد المستحق حتى تاريخ التسليم.</p>'
        : '';
    return '<div class="sheet notice-sheet">' +
      '<header class="doc-head"><div class="doc-brand"><span class="brand-word">تأجير</span><small>منصة إدارة العلاقة الإيجارية</small></div>' +
      '<div class="doc-ref"><span>رقم الإخطار</span><b dir="ltr">' + esc(serial) + '</b><span>التاريخ</span><b class="date">' + fmt(at) + '</b></div></header>' +
      '<h1 class="doc-title">' + esc(t.label) + '</h1>' +
      '<div class="doc-subtitle">صادر عن منصة «تأجير» لتسجيل بيانات العقد — رقم ' + esc(c.ref) + '</div>' +
      '<p>من: <b>' + esc(c.landlord.name) + '</b> (المؤجر) — إلى: <b>' + esc(c.tenant.name) + '</b> (المستأجر)</p>' +
      '<p>بشأن العين المؤجرة الكائنة في: ' + esc(c.property.governorate) + '، ' + esc(c.property.city) + '، ' + esc(c.property.address) + '</p>' +
      '<p>بموجب العقد رقم <b dir="ltr">' + esc(c.ref) + '</b> المبرم في ' + fmt(R.cairoDate(c.createdAt)) + '، والأجرة الشهرية المتفق عليها ' + money(R.amount(c.terms.rentAmount)) + ' ج.م.</p>' +
      '<p>نُحيطكم علمًا ' + esc(t.verb) + '.</p>' + amountLine + endLine +
      '<p>هذا الإخطار صادر لتسجيل المراسلات بين الطرفين على المنصة، وليس حكمًا قضائيًا ولا يُغني عن الإجراءات القانونية الرسمية.</p>' +
      '<div class="doc-sign"><div class="sign-box"><b>المؤجر</b><span>' + esc(c.landlord.name) + '</span><span class="line">التوقيع</span></div>' +
      '<div class="sign-box"><b>التاريخ</b><span>' + fmt(at) + '</span></div></div>' +
    '</div>';
  }

  function logHTML(log) {
    return log.length ? '<div class="table-scroll"><table class="tbl"><thead><tr><th>الرقم</th><th>النوع</th><th>العقد</th><th>التاريخ</th></tr></thead><tbody>' +
      log.map(function (n) { return '<tr><td dir="ltr">' + esc(n.serial) + (n.device ? '<br><small class="muted" dir="rtl">على هذا الجهاز</small>' : '') + '</td><td>' + esc(TYPES[n.type] ? TYPES[n.type].label : n.type) + '</td><td dir="ltr">' + esc(n.ref) + '</td><td>' + fmt(n.at) + '</td></tr>'; }).join('') +
      '</tbody></table></div>' : '<div class="empty"><h3>لا توجد إخطارات بعد</h3><p>أول إخطار تُصدره هيظهر هنا.</p></div>';
  }

  function render() {
    var app = document.getElementById('app');
    document.title = 'الإنذارات والإخطارات — تأجير';
    app.innerHTML = '<div class="breadcrumb no-print"><a href="#/">الرئيسية</a> / الإنذارات والإخطارات القانونية</div>' +
      '<section class="page-head no-print"><h1>الإنذارات والإخطارات القانونية</h1><p>أصدر إنذار تأخر سداد أو إخطارًا بعدم التجديد أو بالإخلاء من بيانات العقد، واطبعه أو احفظه PDF.</p></section>' +
      '<div id="notice-body"><div class="loading">جارٍ تحميل العقود…</div></div>';

    Rec.contracts().then(function (list) {
      var box = document.getElementById('notice-body');
      if (!box) return;
      if (!list.length) {
        box.innerHTML = '<div class="panel"><div class="empty"><h3>لا توجد عقود بعد</h3><p>أنشئ عقدًا أولًا لإصدار إخطار منه.</p><a class="btn btn-primary" href="#/new">أنشئ عقدًا</a></div></div>';
        return;
      }
      var note = window.TageerApi.shared()
        ? 'السجل يراه كل من يدخل بكود المنصة. رابط مشاركة العقد لا يعرض الإخطارات: سلّم الطرف الآخر نسخة منه.'
        : 'الإخطارات محفوظة على هذا الجهاز فقط: سلّم الطرف الآخر نسخة مطبوعة أو PDF.';
      box.innerHTML = renderForm(list) +
        '<div id="notice-out"></div>' +
        '<div class="panel no-print"><div class="panel-head"><h2>سجل الإخطارات</h2></div><p class="muted small-note">' + note + '</p><div id="notice-log"></div></div>';

      function paintLog() {
        return Rec.log('notices', list).then(logHTML, Rec.failBox).then(function (html) {
          var lb = document.getElementById('notice-log');
          if (lb) lb.innerHTML = html;
        });
      }
      paintLog();

      var form = document.getElementById('notice-form');
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        var c = list[Number(form.ref.value)], type = form.type.value, grace = Number(form.grace.value) || 15, at = today();
        var btn = form.querySelector('button[type=submit]');
        btn.disabled = true;
        try {
          var od = { count: 0, total: 0 };
          if (type === 'late') {
            od = R.overdue(c, (await Rec.payments([c]))[0].paid);
            if (!od.count) { window.toast('لا توجد أقساط متأخرة على هذا العقد، فلا يصدر إنذار تأخر سداد.'); return; }
          }
          var saved = await Rec.issue('notices', c, { type: type, at: at, payload: { grace: grace, total: od.total, count: od.count } });
          var out = document.getElementById('notice-out');
          out.innerHTML = documentHTML(c, type, grace, saved.serial, od, at) +
            '<div class="doc-toolbar no-print"><button class="btn btn-primary" id="notice-print">طباعة / حفظ PDF</button></div>';
          document.getElementById('notice-print').addEventListener('click', function () { window.print(); });
          paintLog();
          window.toast('تم إصدار الإخطار رقم ' + saved.serial);
          out.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } catch (err) {
          window.toast('لم يصدر الإخطار: ' + err.message);
        } finally { btn.disabled = false; }
      });
    }).catch(function (err) {
      var box = document.getElementById('notice-body');
      if (box) box.innerHTML = Rec.failBox(err);
    });
  }

  window.TageerNotices = {
    handle: function (route) {
      if (route.name === 'module' && route.key === 'notices') { render(); return true; }
      return false;
    },
  };
})();
