/* وحدة انتهاء العقود والإخلاء: عقود قاربت على الانتهاء، محضر تسليم، تسوية التأمين، وأرشفة العلاقة. */
(function () {
  'use strict';
  var KEY = 'tageer.terminations.v1';
  var STEP = { monthly: 1, bimonthly: 2, quarterly: 3, semiannual: 6, annual: 12 };
  var COND = { good: 'جيدة وخالية من التلفيات', minor: 'تحتاج أعمال صيانة بسيطة', major: 'تحتاج إصلاحات جوهرية' };

  function read() { try { var r = localStorage.getItem(KEY); return r ? JSON.parse(r) : []; } catch (e) { return []; } }

  /* السجل المشترك: محاضر التسليم على الخادم لو بيدعمها (v2) */
  function serverReady() {
    if (window.__tageerApiV2 !== undefined) return Promise.resolve(window.__tageerApiV2);
    if (!window.TAGEER_API_BASE_RESOLVED) { window.__tageerApiV2 = false; return Promise.resolve(false); }
    return fetch('/api/health').then(function (r) { return r.json(); }).then(function (d) {
      window.__tageerApiV2 = !!(d && d.version >= 2);
      return window.__tageerApiV2;
    }).catch(function () { window.__tageerApiV2 = false; return false; });
  }
  function serverLog(list) {
    return Promise.all(list.map(function (c) {
      return fetch('/api/contracts/' + encodeURIComponent(c.ref) + '/handovers')
        .then(function (r) { return r.json(); })
        .then(function (d) { return (d && d.handovers) || []; })
        .catch(function () { return []; });
    })).then(function (groups) {
      return groups.reduce(function (a, b) { return a.concat(b); }, [])
        .sort(function (x, y) { return String(y.at).localeCompare(String(x.at)); });
    });
  }
  function write(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(n) { return Number(n || 0).toLocaleString('ar-EG'); }
  function today() { var d = new Date(); var p = function (n) { return String(n).padStart(2, '0'); }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
  function addMonths(iso, m) { var d = new Date(iso + 'T00:00:00'); var day = d.getDate(); d.setMonth(d.getMonth() + m); if (d.getDate() < day) d.setDate(0); var p = function (n) { return String(n).padStart(2, '0'); }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
  function localDate(iso) { var d = new Date(iso); var p = function (n) { return String(n).padStart(2, '0'); }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
  function fmt(iso) { if (!iso) return '—'; var p = String(iso).split('-'); var m = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر']; return Number(p[2]) + ' ' + (m[Number(p[1]) - 1] || p[1]) + ' ' + p[0]; }
  function daysBetween(a, b) { return Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000); }

  /* المتأخرات: أقساط استحقت قبل اليوم ولم تُسدد. */
  function overdueOf(c) {
    var step = STEP[c.terms.cycle] || 1;
    var cur = c.terms.startDate, t = today(), total = 0, count = 0, guard = 0;
    while (cur <= c.terms.endDate && guard < 240) {
      if (cur < t) { total += Number(c.terms.rentAmount) || 0; count++; }
      cur = addMonths(cur, step); guard++;
    }
    return { total: total, count: count };
  }

  function remainingOf(c) {
    var d = daysBetween(today(), c.terms.endDate);
    if (d < 0) return { label: 'منتهٍ منذ ' + Math.abs(d) + ' يومًا', cls: 'late', sort: d };
    if (d === 0) return { label: 'ينتهي اليوم', cls: 'late', sort: 0 };
    if (d <= 60) return { label: 'ينتهي خلال ' + d + ' يومًا', cls: 'soon', sort: d };
    return { label: 'ساري — باقٍ ' + d + ' يومًا', cls: 'ok', sort: d };
  }

  function contractCard(c) {
    var r = remainingOf(c);
    var od = overdueOf(c);
    return '<article class="term-card">' +
      '<div class="term-head"><b dir="ltr">' + esc(c.ref) + '</b><span class="badge ' + r.cls + '">' + esc(r.label) + '</span></div>' +
      '<p class="term-line"><span>المستأجر</span><b>' + esc(c.tenant.name) + '</b></p>' +
      '<p class="term-line"><span>العين</span><b>' + esc(c.property.city) + ' — ' + esc(c.property.address) + '</b></p>' +
      '<p class="term-line"><span>نهاية العقد</span><b>' + fmt(c.terms.endDate) + '</b></p>' +
      '<p class="term-line"><span>التأمين</span><b>' + money(c.terms.deposit) + ' ج.م</b></p>' +
      '<p class="term-line"><span>متأخرات مستحقة</span><b>' + (od.total ? money(od.total) + ' ج.م (' + od.count + ' دفعة)' : 'لا يوجد') + '</b></p>' +
      '<button class="btn btn-primary" type="button" data-handover="' + esc(c.ref) + '">محضر تسليم وتسوية</button>' +
      '</article>';
  }

  function handoverForm(c) {
    var od = overdueOf(c);
    return '<form class="panel form-grid" id="handover-form" data-ref="' + esc(c.ref) + '">' +
      '<div class="full"><h2 class="form-title">محضر تسليم — العقد <span dir="ltr">' + esc(c.ref) + '</span></h2>' +
      '<p class="muted form-note">سجّل حالة العين والعدادات والتأمين، وسيُحسب صافي التسوية آليًا.</p></div>' +
      '<label>تاريخ التسليم<input name="handoverDate" type="date" value="' + today() + '" required></label>' +
      '<label>حالة العين<select name="condition">' +
        Object.keys(COND).map(function (k) { return '<option value="' + k + '">' + esc(COND[k]) + '</option>'; }).join('') +
      '</select></label>' +
      '<label>قراءة عداد الكهرباء<input name="electric" type="text" inputmode="decimal" placeholder="مثال: 12450"></label>' +
      '<label>قراءة عداد المياه<input name="water" type="text" inputmode="decimal" placeholder="مثال: 320"></label>' +
      '<label>عدد المفاتيح المسلَّمة<input name="keys" type="number" min="0" value="2"></label>' +
      '<label>التأمين المحتجز (ج.م)<input name="deposit" type="number" min="0" value="' + (Number(c.terms.deposit) || 0) + '"></label>' +
      '<label>المتأخرات المستحقة (ج.م)<input name="unpaid" type="number" min="0" value="' + (od.total || 0) + '"></label>' +
      '<label>قيمة التلفيات والخصومات (ج.م)<input name="damages" type="number" min="0" value="0"></label>' +
      '<label>ملاحظات التسليم<input name="notes" type="text" placeholder="مثال: تسليم المفاتيح وإيصالات المرافق"></label>' +
      '<div class="full"><button class="btn btn-primary" type="submit">إصدار محضر التسليم</button></div>' +
    '</form>';
  }

  function documentHTML(c, f, serial) {
    var deposit = Number(f.deposit) || 0, unpaid = Number(f.unpaid) || 0, damages = Number(f.damages) || 0;
    var net = deposit - unpaid - damages;
    var settle = net >= 0
      ? '<p>بعد خصم المتأخرات وقيمة التلفيات، يُرد للمستأجر مبلغ <b>' + money(net) + ' ج.م</b> من التأمين.</p>'
      : '<p>بعد خصم المتأخرات وقيمة التلفيات، يبقى مستحقًا على المستأجر مبلغ <b>' + money(Math.abs(net)) + ' ج.م</b>.</p>';
    return '<div class="sheet notice-sheet">' +
      '<header class="doc-head"><div class="doc-brand"><span class="brand-word">تأجير</span><small>منصة إدارة العلاقة الإيجارية</small></div>' +
      '<div class="doc-ref"><span>رقم المحضر</span><b dir="ltr">' + esc(serial) + '</b><span>التاريخ</span><b>' + fmt(f.handoverDate) + '</b></div></header>' +
      '<h1 class="doc-title">محضر تسليم وإخلاء العين المؤجرة</h1>' +
      '<div class="doc-subtitle">صادر عن منصة «تأجير» لتسجيل بيانات العقد — رقم ' + esc(c.ref) + '</div>' +
      '<p>من: <b>' + esc(c.landlord.name) + '</b> (المؤجر) — إلى: <b>' + esc(c.tenant.name) + '</b> (المستأجر)</p>' +
      '<p>بشأن العين المؤجرة الكائنة في: ' + esc(c.property.governorate) + '، ' + esc(c.property.city) + '، ' + esc(c.property.address) + '</p>' +
      '<p>بموجب العقد رقم <b dir="ltr">' + esc(c.ref) + '</b> المبرم في ' + fmt(localDate(c.createdAt)) + '، والمنتهي في ' + fmt(c.terms.endDate) + '.</p>' +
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
        var net = Number(n.deposit || 0) - Number(n.unpaid || 0) - Number(n.damages || 0);
        return '<tr><td dir="ltr">' + esc(n.serial) + '</td><td dir="ltr">' + esc(n.ref) + '</td><td>' + fmt(n.at) + '</td><td>' +
          (net >= 0 ? 'رد ' : 'مستحق ') + money(Math.abs(net)) + ' ج.م</td></tr>';
      }).join('') + '</tbody></table></div>' : '<div class="empty"><h3>لا توجد محاضر تسليم بعد</h3><p>أول محضر تُصدره هيظهر هنا وتُؤرشف به العلاقة الإيجارية.</p></div>';
  }

  function render() {
    var app = document.getElementById('app');
    document.title = 'انتهاء العقود والإخلاء — تأجير';
    app.innerHTML = '<div class="breadcrumb"><a href="#/">الرئيسية</a> / انتهاء العقود والإخلاء</div>' +
      '<section class="page-head"><h1>انتهاء العقود والإخلاء</h1><p>تابع العقود القاربة على الانتهاء، وأصدر محضر تسليم العين وتسوية التأمين، وأرشف العلاقة الإيجارية.</p></section>' +
      '<div id="term-body"><div class="loading">جارٍ تحميل العقود…</div></div>';

    fetch('/api/contracts').then(function (r) { return r.json(); }).then(function (d) {
      var list = (d && d.contracts) || [];
      var box = document.getElementById('term-body');
      if (!list.length) {
        box.innerHTML = '<div class="panel"><div class="empty"><h3>لا توجد عقود بعد</h3><p>أنشئ عقدًا أولًا لمتابعة انتهائه وتسليم العين.</p><a class="btn btn-primary" href="#/new">أنشئ عقدًا</a></div></div>';
        return;
      }
      var sorted = list.slice().sort(function (a, b) { return remainingOf(a).sort - remainingOf(b).sort; });
      box.innerHTML =
        '<section class="panel"><div class="panel-head"><h2>عقود تحتاج متابعة</h2><span class="muted">الأقرب انتهاءً أولًا</span></div>' +
        '<div class="term-grid">' + sorted.map(contractCard).join('') + '</div></section>' +
        '<div id="handover-out"></div>' +
        '<div class="panel"><div class="panel-head"><h2>محاضر التسليم والأرشفة</h2></div><p class="muted small-note" id="term-store-note"></p><div id="term-log">' + logHTML(read()) + '</div></div>';

      var SERVER = false;
      serverReady().then(function (on) {
        SERVER = on;
        var note = document.getElementById('term-store-note');
        if (!on) {
          if (note && window.TAGEER_API_BASE_RESOLVED) note.textContent = 'السجل المشترك لسه مش محدَّث للمحاضر — المحاضر محفوظة على هذا الجهاز لحد ما يتحدّث الخادم.';
          return;
        }
        if (note) note.textContent = 'المحاضر على السجل المشترك — الطرف التاني يشوفها من رابط عقده.';
        return serverLog(list).then(function (rows) {
          var lb = document.getElementById('term-log');
          if (lb) lb.innerHTML = logHTML(rows);
        });
      });

      Array.prototype.forEach.call(document.querySelectorAll('[data-handover]'), function (btn) {
        btn.addEventListener('click', function () {
          var ref = btn.getAttribute('data-handover');
          var c = list.filter(function (x) { return x.ref === ref; })[0];
          if (!c) return;
          var out = document.getElementById('handover-out');
          out.innerHTML = handoverForm(c);
          out.scrollIntoView({ behavior: 'smooth', block: 'start' });
          var form = document.getElementById('handover-form');
          form.addEventListener('submit', function (e) {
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
            var all = read();
            var serial = 'HND-' + new Date().getFullYear() + '-' + String(all.length + 1).padStart(4, '0');
            out.innerHTML = documentHTML(c, f, serial) +
              '<div class="doc-toolbar no-print"><button class="btn btn-primary" id="handover-print">طباعة / حفظ PDF</button></div>';
            document.getElementById('handover-print').addEventListener('click', function () { window.print(); });
            all.unshift({ serial: serial, ref: c.ref, at: f.handoverDate, deposit: f.deposit, unpaid: f.unpaid, damages: f.damages, condition: f.condition });
            write(all);
            if (SERVER) {
              fetch('/api/contracts/' + encodeURIComponent(c.ref) + '/handovers', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ at: f.handoverDate, deposit: f.deposit, unpaid: f.unpaid, damages: f.damages, payload: f }),
              }).then(function () { return serverLog(list); }).then(function (rows) {
                var lb = document.getElementById('term-log');
                if (lb) lb.innerHTML = logHTML(rows);
              }).catch(function () {});
            }
            var logBox = document.getElementById('term-log');
            if (logBox) logBox.innerHTML = logHTML(all);
            if (window.toast) window.toast('تم إصدار محضر التسليم وأرشفة العلاقة');
            out.scrollIntoView({ behavior: 'smooth', block: 'start' });
          });
        });
      });
    }).catch(function () {
      var box = document.getElementById('term-body');
      if (box) box.innerHTML = '<div class="panel"><p class="muted">تعذر تحميل العقود الآن.</p></div>';
    });
  }

  window.TageerTerminations = {
    handle: function (route) {
      if (route.name === 'module' && route.key === 'terminations') { render(); return true; }
      return false;
    },
  };
})();
