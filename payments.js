/* وحدة المدفوعات والتحصيل: جدول استحقاقات لكل عقد، حالة كل دفعة، وتسجيل السداد. */
(function () {
  'use strict';
  var KEY = 'tageer.payments.v1';
  var STEP = { monthly: 1, bimonthly: 2, quarterly: 3, semiannual: 6, annual: 12 };
  var CYCLE_LABEL = { monthly: 'شهري', bimonthly: 'كل شهرين', quarterly: 'ربع سنوي', semiannual: 'نصف سنوي', annual: 'سنوي' };

  function read() { try { var r = localStorage.getItem(KEY); return r ? JSON.parse(r) : {}; } catch (e) { return {}; } }

  var SERVER_ON = false;
  /* السجل المشترك: الأقساط المدفوعة على الخادم لو بيدعمها (v2) */
  function serverReady() {
    if (window.__tageerApiV2 !== undefined) return Promise.resolve(window.__tageerApiV2);
    if (!window.TAGEER_API_BASE_RESOLVED) { window.__tageerApiV2 = false; return Promise.resolve(false); }
    return fetch('/api/health').then(function (r) { return r.json(); }).then(function (d) {
      window.__tageerApiV2 = !!(d && d.version >= 2);
      return window.__tageerApiV2;
    }).catch(function () { window.__tageerApiV2 = false; return false; });
  }
  function serverPaid(list) {
    return Promise.all(list.map(function (c) {
      return fetch('/api/contracts/' + encodeURIComponent(c.ref) + '/payments')
        .then(function (r) { return r.json(); })
        .then(function (d) { return (d && d.payments) || []; })
        .catch(function () { return []; });
    })).then(function (groups) {
      var out = {};
      list.forEach(function (c, i) {
        out[c.ref] = {};
        groups[i].forEach(function (pmt) { if (pmt.paid_at) out[c.ref][pmt.due] = pmt.paid_at; });
      });
      return out;
    });
  }
  function write(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(n) { return Number(n || 0).toLocaleString('ar-EG'); }
  function today() { var d = new Date(); var p = function (n) { return String(n).padStart(2, '0'); }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
  function addMonths(iso, m) {
    var d = new Date(iso + 'T00:00:00');
    var day = d.getDate();
    d.setMonth(d.getMonth() + m);
    if (d.getDate() < day) d.setDate(0);
    var p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function fmt(iso) {
    if (!iso) return '—';
    var parts = String(iso).split('-');
    var months = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
    var mi = Number(parts[1]) - 1;
    return parts[2] + ' ' + (months[mi] || parts[1]) + ' ' + parts[0];
  }

  function schedule(c) {
    var step = STEP[c.terms.cycle] || 1;
    var rows = [];
    var cur = c.terms.startDate;
    var guard = 0;
    while (cur <= c.terms.endDate && guard < 240) {
      rows.push({ index: rows.length, due: cur, amount: Number(c.terms.rentAmount) || 0 });
      cur = addMonths(cur, step);
      guard++;
    }
    return rows;
  }

  function stateOf(row, paidMap, t) {
    if (paidMap[row.due]) return { key: 'paid', label: 'مسددة', cls: 'ok' };
    if (row.due < t) return { key: 'overdue', label: 'متأخرة', cls: 'danger' };
    return { key: 'due', label: 'مستحقة', cls: 'warn' };
  }

  async function render() {
    var app = document.getElementById('app');
    document.title = 'المدفوعات والتحصيل — تأجير';
    app.innerHTML = '<div class="breadcrumb"><a href="#/">الرئيسية</a> / المدفوعات والتحصيل</div>' +
      '<section class="page-head"><h1>المدفوعات والتحصيل</h1><p>جدول استحقاقات كل عقد، وتحصيل الدفعات، ومتابعة المتأخرات.</p></section>' +
      '<div id="pay-body"><div class="loading">جارٍ تحميل العقود…</div></div>';

    fetch('/api/contracts').then(function (r) { return r.json(); }).then(async function (d) {
      var list = (d && d.contracts) || [];
      var box = document.getElementById('pay-body');
      if (!list.length) {
        box.innerHTML = '<div class="panel"><div class="empty"><h3>لا توجد عقود بعد</h3><p>أنشئ عقدًا أولًا ليظهر جدول استحقاقاته هنا.</p><a class="btn btn-primary" href="#/new">أنشئ عقدًا</a></div></div>';
        return;
      }
      var db = read();
      SERVER_ON = await serverReady();
      var serverMap = SERVER_ON ? await serverPaid(list) : null;
      var t = today();
      var totals = { due: 0, paid: 0, overdue: 0, count: 0 };
      var cards = list.map(function (c) {
        var rows = schedule(c);
        var paidMap = Object.assign({}, db[c.ref] || {}, (serverMap && serverMap[c.ref]) || {});
        var paid = 0, overdue = 0, due = 0;
        rows.forEach(function (row) {
          var st = stateOf(row, paidMap, t);
          if (st.key === 'paid') paid += row.amount;
          else if (st.key === 'overdue') overdue += row.amount;
          else due += row.amount;
        });
        totals.paid += paid; totals.overdue += overdue; totals.due += due; totals.count += rows.length;
        var body = rows.map(function (row) {
          var st = stateOf(row, paidMap, t);
          return '<tr><td>' + (row.index + 1) + '</td><td>' + fmt(row.due) + '</td><td>' + money(row.amount) + ' ج.م</td>' +
            '<td><span class="badge ' + st.cls + '">' + st.label + '</span></td>' +
            '<td>' + (st.key === 'paid'
              ? '<span class="muted">' + esc(paidMap[row.index]) + '</span>'
              : '<button class="btn btn-ghost small" data-pay="' + esc(c.ref) + '" data-index="' + row.index + '" data-due="' + esc(row.due) + '" data-amount="' + row.amount + '">تسجيل سداد</button>') + '</td></tr>';
        }).join('');
        return '<details class="panel pay-contract" open>' +
          '<summary><span class="pay-title">' + esc(c.ref) + ' — ' + esc(c.tenant.name) + '</span>' +
          '<span class="pay-meta">' + esc(CYCLE_LABEL[c.terms.cycle] || '') + ' · ' + money(c.terms.rentAmount) + ' ج.م · ' + rows.length + ' دفعة</span></summary>' +
          '<div class="pay-totals"><span>مسدد: <b>' + money(paid) + '</b></span><span>مستحق: <b>' + money(due) + '</b></span><span class="danger-text">متأخر: <b>' + money(overdue) + '</b></span></div>' +
          '<div class="table-scroll"><table class="tbl"><thead><tr><th>#</th><th>تاريخ الاستحقاق</th><th>القيمة</th><th>الحالة</th><th>إجراء</th></tr></thead><tbody>' + body + '</tbody></table></div>' +
        '</details>';
      }).join('');

      box.innerHTML =
        '<div class="stat-grid">' +
          '<div class="stat"><span>إجمالي المسدد</span><strong>' + money(totals.paid) + '</strong><small>ج.م</small></div>' +
          '<div class="stat"><span>إجمالي المستحق</span><strong>' + money(totals.due) + '</strong><small>ج.م</small></div>' +
          '<div class="stat"><span>المتأخرات</span><strong class="danger-text">' + money(totals.overdue) + '</strong><small>ج.م</small></div>' +
          '<div class="stat"><span>عدد الدفعات</span><strong>' + totals.count + '</strong><small>على كل العقود</small></div>' +
        '</div>' + cards;

      box.querySelectorAll('[data-pay]').forEach(function (b) {
        b.addEventListener('click', function () {
          var ref = b.getAttribute('data-pay');
          var due = b.getAttribute('data-due');
          var amount = Number(b.getAttribute('data-amount')) || 0;
          var db2 = read();
          db2[ref] = db2[ref] || {};
          db2[ref][due] = today();
          write(db2);
          if (SERVER_ON) {
            fetch('/api/contracts/' + encodeURIComponent(ref) + '/payments', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ due: due, amount: amount, paid: true }),
            }).catch(function () {});
          }
          if (window.toast) window.toast('تم تسجيل السداد');
          render();
        });
      });
    }).catch(function () {
      var box = document.getElementById('pay-body');
      if (box) box.innerHTML = '<div class="panel"><p class="muted">تعذر تحميل العقود الآن.</p></div>';
    });
  }

  window.TageerPayments = {
    handle: function (route) {
      if (route.name === 'module' && route.key === 'payments') { render(); return true; }
      return false;
    },
  };
})();
