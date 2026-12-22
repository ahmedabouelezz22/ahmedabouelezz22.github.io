/* وحدة انتهاء العقود والإخلاء: عقود قاربت على الانتهاء، محضر تسليم، تسوية التأمين، وأرشفة العلاقة. */
(function () {
  'use strict';
  var R = window.TageerRules, Rec = window.TageerRecords;
  var esc = R.esc, money = R.money, today = R.today, fmt = R.fmtDate;
  var COND = { good: 'جيدة وخالية من التلفيات', minor: 'تحتاج أعمال صيانة بسيطة', major: 'تحتاج إصلاحات جوهرية' };

  function remainingOf(c) {
    var d = R.isDate(c.terms.endDate) ? R.daysBetween(today(), c.terms.endDate) : 0;
    if (d < 0) return { label: 'منتهٍ منذ ' + Math.abs(d) + ' يومًا', cls: 'late', sort: d };
    if (d === 0) return { label: 'ينتهي اليوم', cls: 'late', sort: 0 };
    if (d <= 60) return { label: 'ينتهي خلال ' + d + ' يومًا', cls: 'soon', sort: d };
    return { label: 'ساري — باقٍ ' + d + ' يومًا', cls: 'ok', sort: d };
  }

  function contractCard(c, i, od) {
    var r = remainingOf(c);
    return '<article class="term-card">' +
      '<div class="term-head"><b dir="ltr">' + esc(c.ref) + '</b><span class="badge ' + r.cls + '">' + esc(r.label) + '</span></div>' +
      '<p class="term-line"><span>المستأجر</span><b>' + esc(c.tenant.name) + '</b></p>' +
      '<p class="term-line"><span>العين</span><b>' + esc(c.property.city) + ' — ' + esc(c.property.address) + '</b></p>' +
      '<p class="term-line"><span>نهاية العقد</span><b>' + fmt(c.terms.endDate) + '</b></p>' +
      '<p class="term-line"><span>التأمين</span><b>' + money(R.amount(c.terms.deposit)) + ' ج.م</b></p>' +
      '<p class="term-line"><span>متأخرات مستحقة</span><b>' + (od.total ? money(od.total) + ' ج.م (' + od.count + ' دفعة)' : 'لا يوجد') + '</b></p>' +
      '<button class="btn btn-primary" type="button" data-handover="' + i + '">محضر تسليم وتسوية</button>' +
      '</article>';
  }

  function handoverForm(c, od) {
    return '<form class="panel form-grid no-print" id="handover-form" data-ref="' + esc(c.ref) + '">' +
      '<div class="full"><h2 class="form-title">محضر تسليم — العقد <span dir="ltr">' + esc(c.ref) + '</span></h2>' +
      '<p class="muted form-note">سجّل حالة العين والعدادات والتأمين، وسيُحسب صافي التسوية آليًا.</p></div>' +
      '<label>تاريخ التسليم<input name="handoverDate" type="date" value="' + today() + '" required></label>' +
      '<label>حالة العين<select name="condition">' +
        Object.keys(COND).map(function (k) { return '<option value="' + k + '">' + esc(COND[k]) + '</option>'; }).join('') +
      '</select></label>' +
      '<label>قراءة عداد الكهرباء<input name="electric" type="text" inputmode="decimal" placeholder="مثال: 12450"></label>' +
      '<label>قراءة عداد المياه<input name="water" type="text" inputmode="decimal" placeholder="مثال: 320"></label>' +
      '<label>عدد المفاتيح المسلَّمة<input name="keys" type="number" min="0" value="2"></label>' +
      '<label>التأمين المحتجز (ج.م)<input name="deposit" type="number" min="0" step="0.01" value="' + R.amount(c.terms.deposit) + '"></label>' +
      '<label>المتأخرات المستحقة (ج.م)<input name="unpaid" type="number" min="0" step="0.01" value="' + (od.total || 0) + '"></label>' +
      '<label>قيمة التلفيات والخصومات (ج.م)<input name="damages" type="number" min="0" step="0.01" value="0"></label>' +
      '<label>ملاحظات التسليم<input name="notes" type="text" placeholder="مثال: تسليم المفاتيح وإيصالات المرافق"></label>' +
      '<div class="full"><button class="btn btn-primary" type="submit">إصدار محضر التسليم</button></div>' +
    '</form>';
  }

  function documentHTML(c, f, serial) {
    var deposit = R.amount(f.deposit), unpaid = R.amount(f.unpaid), damages = R.amount(f.damages);
    var net = R.round2(deposit - unpaid - damages);
    var settle = net >= 0
      ? '<p>بعد خصم المتأخرات وقيمة التلفيات، يُرد للمستأجر مبلغ <b>' + money(net) + ' ج.م</b> من التأمين.</p>'
      : '<p>بعد خصم المتأخرات وقيمة التلفيات، يبقى مستحقًا على المستأجر مبلغ <b>' + money(Math.abs(net)) + ' ج.م</b>.</p>';
    return '<div class="sheet notice-sheet">' +
      '<header class="doc-head"><div class="doc-brand"><span class="brand-word">تأجير</span><small>منصة إدارة العلاقة الإيجارية</small></div>' +
      '<div class="doc-ref"><span>رقم المحضر</span><b dir="ltr">' + esc(serial) + '</b><span>التاريخ</span><b class="date">' + fmt(f.handoverDate) + '</b></div></header>' +
      '<h1 class="doc-title">محضر تسليم وإخلاء العين المؤجرة</h1>' +
      '<div class="doc-subtitle">صادر عن منصة «تأجير» لتسجيل بيانات العقد — رقم ' + esc(c.ref) + '</div>' +
      '<p>من: <b>' + esc(c.landlord.name) + '</b> (المؤجر) — إلى: <b>' + esc(c.tenant.name) + '</b> (المستأجر)</p>' +
      '<p>بشأن العين المؤجرة الكائنة في: ' + esc(c.property.governorate) + '، ' + esc(c.property.city) + '، ' + esc(c.property.address) + '</p>' +
      '<p>بموجب العقد رقم <b dir="ltr">' + esc(c.ref) + '</b> المبرم في ' + fmt(R.cairoDate(c.createdAt)) + '، والمنتهي في ' + fmt(c.terms.endDate) + '.</p>' +
      '<h2 class="doc-h2">حالة العين والمرافق</h2>' +
      '<table class="doc-tbl"><tbody>' +
        '<tr><td>حالة العين عند التسليم</td><td>' + esc(COND[f.condition] || f.condition) + '</td></tr>' +
        '<tr><td>قراءة عداد الكهرباء</td><td>' + esc(f.electric || '—') + '</td></tr>' +
        '<tr><td>قراءة عداد المياه</td><td>' + esc(f.water || '—') + '</td></tr>' +
        '<tr><td>عدد المفاتيح المسلَّمة</td><td>' + esc(f.keys || '0') + '</td></tr>' +
        '<tr><td>ملاحظات</td><td>' + esc(f.notes || 'لا توجد') + '</td></tr>' +
      '</tbody></table>' +
      '<h2 class="doc-h2">تسوية التأمين والمستحقات</h2>' +
      '<table class="doc-tbl"><tbody>' +
        '<tr><td>التأمين المحتجز</td><td>' + money(deposit) + ' ج.م</td></tr>' +
        '<tr><td>المتأخرات المستحقة</td><td>' + money(unpaid) + ' ج.م</td></tr>' +
        '<tr><td>قيمة التلفيات والخصومات</td><td>' + money(damages) + ' ج.م</td></tr>' +
        '<tr class="doc-total"><td>صافي التسوية</td><td>' + (net >= 0 ? 'يُرد للمستأجر ' : 'مستحق على المستأجر ') + money(Math.abs(net)) + ' ج.م</td></tr>' +
      '</tbody></table>' + settle +
      '<p>يُعد هذا المحضر سجلًا لتسليم العين بين الطرفين على المنصة، وليس حكمًا قضائيًا ولا يُغني عن الإجراءات الرسمية.</p>' +
      '<div class="doc-sign"><div class="sign-box"><b>المؤجر</b><span>' + esc(c.landlord.name) + '</span><span class="line">التوقيع</span></div>' +
      '<div class="sign-box"><b>المستأجر</b><span>' + esc(c.tenant.name) + '</span><span class="line">التوقيع</span></div>' +
      '<div class="sign-box"><b>التاريخ</b><span>' + fmt(f.handoverDate) + '</span></div></div>' +
    '</div>';
  }

  function logHTML(log) {
    return log.length ? '<div class="table-scroll"><table class="tbl"><thead><tr><th>الرقم</th><th>العقد</th><th>التاريخ</th><th>صافي التسوية</th></tr></thead><tbody>' +
      log.map(function (n) {
        var net = Number(n.net) || 0;
        return '<tr><td dir="ltr">' + esc(n.serial) + (n.device ? '<br><small class="muted" dir="rtl">على هذا الجهاز</small>' : '') + '</td><td dir="ltr">' + esc(n.ref) + '</td><td>' + fmt(n.at) + '</td><td>' +
          (net >= 0 ? 'رد ' : 'مستحق ') + money(Math.abs(net)) + ' ج.م</td></tr>';
      }).join('') + '</tbody></table></div>' : '<div class="empty"><h3>لا توجد محاضر تسليم بعد</h3><p>أول محضر تُصدره هيظهر هنا وتُؤرشف به العلاقة الإيجارية.</p></div>';
  }

  function render() {
    var app = document.getElementById('app');
    document.title = 'انتهاء العقود والإخلاء — تأجير';
    app.innerHTML = '<div class="breadcrumb no-print"><a href="#/">الرئيسية</a> / انتهاء العقود والإخلاء</div>' +
      '<section class="page-head no-print"><h1>انتهاء العقود والإخلاء</h1><p>تابع العقود القريبة على الانتهاء، وأصدر محضر تسليم العين وتسوية التأمين، وأرشف العلاقة الإيجارية.</p></section>' +
      '<div id="term-body"><div class="loading">جارٍ تحميل العقود…</div></div>';

    Rec.contracts().then(async function (list) {
      list = list.slice().sort(function (a, b) { return remainingOf(a).sort - remainingOf(b).sort; });
      var records = list.length ? await Rec.payments(list) : [];
      var dues = list.map(function (c, i) { return R.overdue(c, records[i].paid); });
      var box = document.getElementById('term-body');
      if (!box) return;
      if (!list.length) {
        box.innerHTML = '<div class="panel"><div class="empty"><h3>لا توجد عقود بعد</h3><p>أنشئ عقدًا أولًا لمتابعة انتهائه وتسليم العين.</p><a class="btn btn-primary" href="#/new">أنشئ عقدًا</a></div></div>';
        return;
      }
      var note = window.TageerApi.shared()
        ? 'السجل يراه كل من يدخل بكود المنصة. رابط مشاركة العقد لا يعرض المحاضر: سلّم الطرف الآخر نسخة منه.'
        : 'المحاضر محفوظة على هذا الجهاز فقط: سلّم الطرف الآخر نسخة مطبوعة أو PDF.';
      box.innerHTML =
        '<section class="panel no-print"><div class="panel-head"><h2>عقود تحتاج متابعة</h2><span class="muted">الأقرب انتهاءً أولًا</span></div>' +
        '<div class="term-grid">' + list.map(function (c, i) { return contractCard(c, i, dues[i]); }).join('') + '</div></section>' +
        '<div id="handover-out"></div>' +
        '<div class="panel no-print"><div class="panel-head"><h2>محاضر التسليم والأرشفة</h2></div><p class="muted small-note">' + note + '</p><div id="term-log"></div></div>';

      function paintLog() {
        return Rec.log('handovers', list).then(logHTML, Rec.failBox).then(function (html) {
          var lb = document.getElementById('term-log');
          if (lb) lb.innerHTML = html;
        });
      }
      paintLog();

      Array.prototype.forEach.call(document.querySelectorAll('[data-handover]'), function (btn) {
        btn.addEventListener('click', function () {
          var i = Number(btn.getAttribute('data-handover')), c = list[i];
          var out = document.getElementById('handover-out');
          out.innerHTML = handoverForm(c, dues[i]);
          out.scrollIntoView({ behavior: 'smooth', block: 'start' });
          var form = document.getElementById('handover-form');
          form.addEventListener('submit', async function (e) {
            e.preventDefault();
            var f = {
              handoverDate: form.handoverDate.value || today(),
              condition: form.condition.value,
              electric: form.electric.value.trim(),
              water: form.water.value.trim(),
              keys: form.keys.value,
              deposit: form.deposit.value,
              unpaid: form.unpaid.value,
              damages: form.damages.value,
              notes: form.notes.value.trim(),
            };
            var submit = form.querySelector('button[type=submit]'), saved;
            submit.disabled = true;
            try {
              saved = await Rec.issue('handovers', c, { at: f.handoverDate, deposit: f.deposit, unpaid: f.unpaid, damages: f.damages, payload: f });
            } catch (err) { window.toast('لم يصدر المحضر: ' + err.message); submit.disabled = false; return; }
            out.innerHTML = documentHTML(c, f, saved.serial) +
              '<div class="doc-toolbar no-print"><button class="btn btn-primary" id="handover-print">طباعة / حفظ PDF</button></div>';
            document.getElementById('handover-print').addEventListener('click', function () { window.print(); });
            paintLog();
            if (window.toast) window.toast('تم إصدار محضر التسليم رقم ' + saved.serial);
            out.scrollIntoView({ behavior: 'smooth', block: 'start' });
          });
        });
      });
    }).catch(function (err) {
      var box = document.getElementById('term-body');
      if (box) box.innerHTML = Rec.failBox(err);
    });
  }

  window.TageerTerminations = {
    handle: function (route) {
      if (route.name === 'module' && route.key === 'terminations') { render(); return true; }
      return false;
    },
  };
})();
