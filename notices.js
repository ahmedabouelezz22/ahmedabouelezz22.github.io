/* وحدة الإنذارات والإخطارات القانونية: إنذار تأخر سداد، إخطار بعدم التجديد، إخطار بالإخلاء. */
(function () {
  'use strict';
  var KEY = 'tageer.notices.v1';
  var TYPES = {
    late: { label: 'إنذار بتأخر سداد الإيجار', verb: 'بأنكم تأخرتم في سداد الأجرة المستحقة' },
    renew: { label: 'إخطار بعدم رغبة المؤجر في تجديد العقد', verb: 'بأن المؤجر لا يرغب في تجديد العقد بعد انتهاء مدته' },
    evict: { label: 'إخطار بالإخلاء وتسليم العين المؤجرة', verb: 'بضرورة إخلاء العين المؤجرة وتسليمها خالية عند انتهاء العلاقة الإيجارية' },
  };
  var STEP = { monthly: 1, bimonthly: 2, quarterly: 3, semiannual: 6, annual: 12 };

  /* السجل المشترك: لو الخادم بيدعم الوثائق (v2) الإخطارات تتسجل عليه وكل الأطراف تشوفها.
     لو الخادم لسه النسخة القديمة، بنفضل على الجهاز ونقول ده صريح. */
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
      return fetch('/api/contracts/' + encodeURIComponent(c.ref) + '/notices')
        .then(function (r) { return r.json(); })
        .then(function (d) { return (d && d.notices) || []; })
        .catch(function () { return []; });
    })).then(function (groups) {
      return groups.reduce(function (a, b) { return a.concat(b); }, [])
        .sort(function (x, y) { return String(y.at).localeCompare(String(x.at)); });
    });
  }

  function read() { try { var r = localStorage.getItem(KEY); return r ? JSON.parse(r) : []; } catch (e) { return []; } }
  function write(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(n) { return Number(n || 0).toLocaleString('ar-EG'); }
  function today() { var d = new Date(); var p = function (n) { return String(n).padStart(2, '0'); }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
  function addMonths(iso, m) { var d = new Date(iso + 'T00:00:00'); var day = d.getDate(); d.setMonth(d.getMonth() + m); if (d.getDate() < day) d.setDate(0); var p = function (n) { return String(n).padStart(2, '0'); }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
  function localDate(iso) { var d = new Date(iso); var p = function (n) { return String(n).padStart(2, '0'); }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
  function fmt(iso) { if (!iso) return '—'; var p = String(iso).split('-'); var m = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر']; return p[2] + ' ' + (m[Number(p[1]) - 1] || p[1]) + ' ' + p[0]; }

  function overdueOf(c) {
    var step = STEP[c.terms.cycle] || 1;
    var cur = c.terms.startDate, t = today(), total = 0, count = 0;
    var guard = 0;
    while (cur <= c.terms.endDate && guard < 240) {
      if (cur < t) { total += Number(c.terms.rentAmount) || 0; count++; }
      cur = addMonths(cur, step); guard++;
    }
    return { total: total, count: count };
  }

  function renderForm(contracts) {
    var opts = contracts.map(function (c) { return '<option value="' + esc(c.ref) + '">' + esc(c.ref) + ' — ' + esc(c.tenant.name) + '</option>'; }).join('');
    var types = Object.keys(TYPES).map(function (k) { return '<option value="' + k + '">' + esc(TYPES[k].label) + '</option>'; }).join('');
    return '<form class="panel form-grid" id="notice-form">' +
      '<label>العقد<select name="ref">' + opts + '</select></label>' +
      '<label>نوع الإخطار<select name="type">' + types + '</select></label>' +
      '<label>مهلة السداد (أيام)<input name="grace" type="number" min="1" value="15"></label>' +
      '<div class="full"><button class="btn btn-primary" type="submit">إصدار الإخطار</button></div>' +
    '</form>';
  }

  function documentHTML(c, type, grace, serial) {
    var t = TYPES[type];
    var od = overdueOf(c);
    var amountLine = type === 'late'
      ? '<p>وذلك عن مبلغ <b>' + money(od.total) + ' ج.م</b> يمثل ' + od.count + ' دفعة/دفعات مستحقة غير مسددة حتى تاريخه.</p>' +
        '<p>ونمنحكم مهلة <b>' + grace + ' يومًا</b> من تاريخ استلام هذا الإخطار لسداد المبلغ، وإلا اتخذ المؤجر ما يقرره القانون من إجراءات.</p>'
      : '';
    var endLine = type === 'renew'
      ? '<p>العقد ينتهي في <b>' + fmt(c.terms.endDate) + '</b>، ونرجو ترتيب مغادرة العين أو التفاوض على تجديد كتابي قبل هذا التاريخ.</p>'
      : type === 'evict'
        ? '<p>نطلب تسليم العين المؤجرة خالية من الشواغل والأشخاص يوم <b>' + fmt(c.terms.endDate) + '</b> أو عند انتهاء العلاقة الإيجارية، مع سداد المستحق حتى تاريخ التسليم.</p>'
        : '';
    return '<div class="sheet notice-sheet">' +
      '<header class="doc-head"><div class="doc-brand"><span class="brand-word">تأجير</span><small>منصة إدارة العلاقة الإيجارية</small></div>' +
      '<div class="doc-ref"><span>رقم الإخطار</span><b dir="ltr">' + esc(serial) + '</b><span>التاريخ</span><b>' + fmt(today()) + '</b></div></header>' +
      '<h1 class="doc-title">' + esc(t.label) + '</h1>' +
      '<div class="doc-subtitle">صادر عن منصة «تأجير» لتسجيل بيانات العقد — رقم ' + esc(c.ref) + '</div>' +
      '<p>من: <b>' + esc(c.landlord.name) + '</b> (المؤجر) — إلى: <b>' + esc(c.tenant.name) + '</b> (المستأجر)</p>' +
      '<p>بشأن العين المؤجرة الكائنة في: ' + esc(c.property.governorate) + '، ' + esc(c.property.city) + '، ' + esc(c.property.address) + '</p>' +
      '<p>بموجب العقد رقم <b dir="ltr">' + esc(c.ref) + '</b> المبرم في ' + fmt(localDate(c.createdAt)) + '، والأجرة المتفق عليها ' + money(c.terms.rentAmount) + ' ج.م.</p>' +
      '<p>نُحيطكم علمًا ' + esc(t.verb) + '.</p>' + amountLine + endLine +
      '<p>هذا الإخطار صادر لتسجيل المراسلات بين الطرفين على المنصة، وليس حكمًا قضائيًا ولا يُغني عن الإجراءات القانونية الرسمية.</p>' +
      '<div class="doc-sign"><div class="sign-box"><b>المؤجر</b><span>' + esc(c.landlord.name) + '</span><span class="line">التوقيع</span></div>' +
      '<div class="sign-box"><b>التاريخ</b><span>' + fmt(today()) + '</span></div></div>' +
    '</div>';
  }

  function logHTML(log, sharedOn) {
    return log.length ? '<div class="table-scroll"><table class="tbl"><thead><tr><th>الرقم</th><th>النوع</th><th>العقد</th><th>التاريخ</th></tr></thead><tbody>' +
      log.map(function (n) { return '<tr><td dir="ltr">' + esc(n.serial) + '</td><td>' + esc(TYPES[n.type] ? TYPES[n.type].label : n.type) + '</td><td dir="ltr">' + esc(n.ref) + '</td><td>' + fmt(n.at) + '</td></tr>'; }).join('') +
      '</tbody></table></div>' : '<div class="empty"><h3>لا توجد إخطارات بعد</h3><p>أول إخطار تُصدره هيظهر هنا.</p></div>';
  }

  function render() {
    var app = document.getElementById('app');
    document.title = 'الإنذارات والإخطارات — تأجير';
    app.innerHTML = '<div class="breadcrumb"><a href="#/">الرئيسية</a> / الإنذارات والإخطارات القانونية</div>' +
      '<section class="page-head"><h1>الإنذارات والإخطارات القانونية</h1><p>أصدر إنذار تأخر سداد أو إخطارًا بعدم التجديد أو بالإخلاء من بيانات العقد، واطبعه أو احفظه PDF.</p></section>' +
      '<div id="notice-body"><div class="loading">جارٍ تحميل العقود…</div></div>';

    fetch('/api/contracts').then(function (r) { return r.json(); }).then(function (d) {
      var list = (d && d.contracts) || [];
      var box = document.getElementById('notice-body');
      if (!list.length) {
        box.innerHTML = '<div class="panel"><div class="empty"><h3>لا توجد عقود بعد</h3><p>أنشئ عقدًا أولًا لإصدار إخطار منه.</p><a class="btn btn-primary" href="#/new">أنشئ عقدًا</a></div></div>';
        return;
      }
      var log = read();
      var storeNote = '<p class="muted small-note" id="notice-store-note"></p>';
      box.innerHTML = renderForm(list) +
        '<div id="notice-out"></div>' +
        '<div class="panel"><div class="panel-head"><h2>سجل الإخطارات</h2></div>' + storeNote + '<div id="notice-log">' + logHTML(read()) + '</div></div>';

      var SERVER = false;
      serverReady().then(function (on) {
        SERVER = on;
        var note = document.getElementById('notice-store-note');
        if (!on) {
          if (note && window.TAGEER_API_BASE_RESOLVED) note.textContent = 'السجل المشترك لسه مش محدَّث للوثائق — الإخطارات محفوظة على هذا الجهاز لحد ما يتحدّث الخادم.';
          return;
        }
        if (note) note.textContent = 'الإخطارات على السجل المشترك — أي طرف يفتح عقده من رابطه يشوفها.';
        return serverLog(list).then(function (rows) {
          var box2 = document.getElementById('notice-log');
          if (box2) box2.innerHTML = logHTML(rows, true);
        });
      });

      var form = document.getElementById('notice-form');
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var ref = form.ref.value;
        var c = list.filter(function (x) { return x.ref === ref; })[0];
        if (!c) return;
        var serial = 'NTC-' + new Date().getFullYear() + '-' + String(log.length + 1).padStart(4, '0');
        var out = document.getElementById('notice-out');
        out.innerHTML = documentHTML(c, form.type.value, form.grace.value || 15, serial) +
          '<div class="doc-toolbar no-print"><button class="btn btn-primary" id="notice-print">طباعة / حفظ PDF</button></div>';
        document.getElementById('notice-print').addEventListener('click', function () { window.print(); });
        var all = read();
        all.unshift({ serial: serial, ref: ref, type: form.type.value, at: today() });
        write(all);
        var logBox = document.getElementById('notice-log');
        if (logBox) logBox.innerHTML = logHTML(all);
        if (SERVER) {
          fetch('/api/contracts/' + encodeURIComponent(ref) + '/notices', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ type: form.type.value, at: today(), payload: { grace: form.grace.value } }),
          }).then(function () { return serverLog(list); }).then(function (rows) {
            var lb = document.getElementById('notice-log');
            if (lb) lb.innerHTML = logHTML(rows, true);
          }).catch(function () {});
        }
        if (window.toast) window.toast('تم إصدار الإخطار');
        out.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }).catch(function () {
      var box = document.getElementById('notice-body');
      if (box) box.innerHTML = '<div class="panel"><p class="muted">تعذر تحميل العقود الآن.</p></div>';
    });
  }

  window.TageerNotices = {
    handle: function (route) {
      if (route.name === 'module' && route.key === 'notices') { render(); return true; }
      return false;
    },
  };
})();
