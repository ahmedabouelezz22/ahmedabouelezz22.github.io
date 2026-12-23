/* وحدة المدفوعات والتحصيل: جدول استحقاقات لكل عقد، حالة كل دفعة، وتسجيل السداد. */
(function () {
  'use strict';
  var R = window.TageerRules, Rec = window.TageerRecords;
  var esc = R.esc, money = R.money, today = R.today, fmt = R.fmtDate;

  function stateOf(row, paidMap, t) {
    if (R.paidAt(row, paidMap)) return { key: 'paid', label: 'مسددة', cls: 'ok' };
    if (row.deadline < t) return { key: 'overdue', label: 'متأخرة', cls: 'danger' };
    return { key: 'due', label: 'مستحقة', cls: 'warn' };
  }

  async function render() {
    var app = document.getElementById('app');
    document.title = 'المدفوعات والتحصيل — تأجير';
    if (!document.getElementById('pay-body')) app.innerHTML = '<div class="breadcrumb"><a href="#/">الرئيسية</a> / المدفوعات والتحصيل</div>' +
      '<section class="page-head"><h1>المدفوعات والتحصيل</h1><p>جدول استحقاقات كل عقد، وتحصيل الدفعات، ومتابعة المتأخرات.</p></section>' +
      '<div id="pay-body"><div class="loading">جارٍ تحميل العقود…</div></div>';

    return Rec.contracts().then(async function (list) {
      var records = list.length ? await Rec.payments(list) : [];
      var box = document.getElementById('pay-body');
      if (!box) return;
      if (!list.length) {
        box.innerHTML = '<div class="panel"><div class="empty"><h3>لا توجد عقود بعد</h3><p>أنشئ عقدًا أولًا ليظهر جدول استحقاقاته هنا.</p><a class="btn btn-primary" href="#/new">أنشئ عقدًا</a></div></div>';
        return;
      }
      var t = today();
      var totals = { due: 0, paid: 0, overdue: 0, count: 0 };
      var cards = list.map(function (c, ci) {
        var rows = R.schedule(c);
        var paidMap = records[ci].paid, unsynced = records[ci].unsynced;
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
          var when = R.paidAt(row, paidMap);
          var local = unsynced[row.due] || unsynced[row.legacyDue];
          var btn = function (act, label) { return '<button class="btn btn-ghost small" type="button" data-act="' + act + '" data-c="' + ci + '" data-row="' + row.index + '">' + label + '</button>'; };
          return '<tr><td>' + (row.index + 1) + '</td><td>' + fmt(row.due) + (row.deadline !== row.due ? '<br><small class="muted">آخر موعد ' + fmt(row.deadline) + '</small>' : '') + '</td><td>' + money(row.amount) + ' ج.م</td>' +
            '<td><span class="badge ' + st.cls + '">' + st.label + '</span></td>' +
            '<td>' + (st.key !== 'paid' ? btn('pay', 'تسجيل سداد')
              : '<span class="muted">' + fmt(when) + '</span> ' + (local ? '<small class="danger-text">على هذا الجهاز فقط</small> ' + btn('sync', 'رفع') + ' ' : '') + btn('undo', 'إلغاء السداد')) + '</td></tr>';
        }).join('');
        return '<details class="panel pay-contract" open>' +
          '<summary><span class="pay-title">' + esc(c.ref) + ' — ' + esc(c.tenant.name) + '</span>' +
          '<span class="pay-meta">' + esc(R.CYCLE_LABEL[c.terms.cycle] || '') + ' · الإيجار الشهري ' + money(R.amount(c.terms.rentAmount)) + ' ج.م · ' + rows.length + ' دفعة</span></summary>' +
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

      box.querySelectorAll('[data-act]').forEach(function (b) {
        b.addEventListener('click', async function () {
          var act = b.getAttribute('data-act'), ci = Number(b.getAttribute('data-c')), c = list[ci];
          var row = R.schedule(c)[Number(b.getAttribute('data-row'))];
          if (act === 'undo' && !window.confirm('إلغاء تسجيل سداد قسط ' + fmt(row.due) + '؟ سيظهر القسط غير مسدد.')) return;
          b.disabled = true;
          try {
            await Rec.setPaid(c, row, act === 'undo' ? null : act === 'sync' ? R.paidAt(row, records[ci].paid) : today());
            window.toast(act === 'undo' ? 'أُلغي تسجيل السداد' : 'تم تسجيل السداد');
          } catch (e) { window.toast('لم يُسجل: ' + e.message); b.disabled = false; return; }
          var y = window.scrollY;
          await render();
          window.scrollTo(0, y);
        });
      });
    }).catch(function (err) {
      var box = document.getElementById('pay-body');
      if (box) box.innerHTML = Rec.failBox(err);
    });
  }

  window.TageerPayments = {
    handle: function (route) {
      if (route.name === 'module' && route.key === 'payments') { render(); return true; }
      return false;
    },
  };
})();
