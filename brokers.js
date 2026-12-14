/* وحدة الوسطاء والشركات: بطاقة المكتب، العملاء المحتملون (CRM)، الفريق، والعمولات. */
(function () {
  'use strict';
  var OFFICE = 'tageer.broker.office.v1';
  var LEADS = 'tageer.broker.leads.v1';
  var TEAM = 'tageer.broker.team.v1';
  var RATE = 'tageer.broker.rate.v1';
  var STAGES = {
    new: 'جديد', contacted: 'تم التواصل', visit: 'معاينة', deal: 'تم التعاقد', lost: 'مغلق',
  };
  var NEED = { rent: 'إيجار', buy: 'بيع' };

  function get(k, d) { try { var r = localStorage.getItem(k); return r ? JSON.parse(r) : d; } catch (e) { return d; } }
  function set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(n) { return Number(n || 0).toLocaleString('ar-EG'); }
  function today() { var d = new Date(); var p = function (n) { return String(n).padStart(2, '0'); }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }
  var STEP = { monthly: 1, bimonthly: 2, quarterly: 3, semiannual: 6, annual: 12 };

  function annualRent(c) {
    var rent = Number(c.terms.rentAmount) || 0;
    var step = STEP[c.terms.cycle] || 1;
    return rent * (12 / step);
  }

  function officeCard() {
    var o = get(OFFICE, {});
    return '<section class="panel"><div class="panel-head"><h2>بطاقة المكتب / الوسيط</h2><span class="muted">تظهر على تقارير العمولات</span></div>' +
      '<form class="form-grid" id="office-form">' +
        '<label>اسم المكتب أو الشركة<input name="name" value="' + esc(o.name || '') + '" placeholder="مثال: مكتب النيل للعقارات"></label>' +
        '<label>المسؤول<input name="agent" value="' + esc(o.agent || '') + '" placeholder="الاسم بالكامل"></label>' +
        '<label>الهاتف<input name="phone" type="tel" value="' + esc(o.phone || '') + '" placeholder="01xxxxxxxxx"></label>' +
        '<label>المنطقة الرئيسية<input name="area" value="' + esc(o.area || '') + '" placeholder="مثال: القاهرة الجديدة"></label>' +
        '<div class="full"><button class="btn btn-primary" type="submit">حفظ البطاقة</button></div>' +
      '</form></section>';
  }

  function leadForm() {
    return '<form class="panel form-grid" id="lead-form">' +
      '<div class="full"><h2 class="form-title">عميل محتمل جديد</h2><p class="muted form-note">سجّل طلب العميل وتابعه حتى التعاقد.</p></div>' +
      '<label>اسم العميل<input name="name" required placeholder="الاسم بالكامل"></label>' +
      '<label>الهاتف<input name="phone" type="tel" required placeholder="01xxxxxxxxx"></label>' +
      '<label>نوع الطلب<select name="need">' + Object.keys(NEED).map(function (k) { return '<option value="' + k + '">' + esc(NEED[k]) + '</option>'; }).join('') + '</select></label>' +
      '<label>المنطقة المطلوبة<input name="area" placeholder="مثال: مدينة نصر"></label>' +
      '<label>الميزانية الشهرية (ج.م)<input name="budget" type="number" min="0" placeholder="8000"></label>' +
      '<label>ملاحظات<input name="notes" placeholder="مثال: 3 غرف، تفضيل دور أرضي"></label>' +
      '<div class="full"><button class="btn btn-primary" type="submit">إضافة العميل</button></div>' +
    '</form>';
  }

  function leadsTable(leads) {
    if (!leads.length) return '<div class="empty"><h3>لا يوجد عملاء بعد</h3><p>أول عميل تضيفه هيظهر هنا مع مرحلة متابعته.</p></div>';
    return '<div class="table-scroll"><table class="tbl"><thead><tr><th>العميل</th><th>الهاتف</th><th>الطلب</th><th>المنطقة</th><th>الميزانية</th><th>المرحلة</th><th></th></tr></thead><tbody>' +
      leads.map(function (l, i) {
        var opts = Object.keys(STAGES).map(function (k) { return '<option value="' + k + '"' + (l.stage === k ? ' selected' : '') + '>' + esc(STAGES[k]) + '</option>'; }).join('');
        return '<tr><td>' + esc(l.name) + (l.notes ? '<br><small class="muted">' + esc(l.notes) + '</small>' : '') + '</td>' +
          '<td dir="ltr">' + esc(l.phone) + '</td><td>' + esc(NEED[l.need] || l.need) + '</td><td>' + esc(l.area || '—') + '</td>' +
          '<td>' + (l.budget ? money(l.budget) + ' ج.م' : '—') + '</td>' +
          '<td><select data-stage="' + i + '" class="stage-select">' + opts + '</select></td>' +
          '<td><button class="btn small" data-del="' + i + '" type="button">حذف</button></td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  function commissions(list, rate) {
    if (!list.length) return '<div class="empty"><h3>لا توجد عقود بعد</h3><p>العمولات تُحسب من العقود المسجلة على المنصة.</p></div>';
    var total = 0;
    var rows = list.map(function (c) {
      var annual = annualRent(c);
      var com = annual * (Number(rate) || 0) / 100;
      total += com;
      return '<tr><td dir="ltr">' + esc(c.ref) + '</td><td>' + esc(c.landlord.name) + '</td><td>' + esc(c.tenant.name) + '</td>' +
        '<td>' + money(annual) + ' ج.م</td><td>' + money(Math.round(com)) + ' ج.م</td></tr>';
    }).join('');
    return '<div class="table-scroll"><table class="tbl"><thead><tr><th>العقد</th><th>المؤجر</th><th>المستأجر</th><th>الإيجار السنوي</th><th>العمولة</th></tr></thead><tbody>' +
      rows + '<tr class="doc-total"><td colspan="4">إجمالي العمولات المستحقة</td><td>' + money(Math.round(total)) + ' ج.م</td></tr>' +
      '</tbody></table></div>';
  }

  function teamList(team) {
    if (!team.length) return '<p class="muted">لم تُضف أعضاء فريق بعد. الفريق يظهر هنا بالاسم والدور.</p>';
    return '<ul class="team-list">' + team.map(function (m, i) {
      return '<li><b>' + esc(m.name) + '</b><span>' + esc(m.role) + '</span><button class="btn small" data-team-del="' + i + '" type="button">إزالة</button></li>';
    }).join('') + '</ul>';
  }

  function render() {
    var app = document.getElementById('app');
    document.title = 'الوسطاء والشركات — تأجير';
    app.innerHTML = '<div class="breadcrumb"><a href="#/">الرئيسية</a> / الوسطاء والشركات</div>' +
      '<section class="page-head"><h1>الوسطاء والشركات</h1><p>بطاقة المكتب، متابعة العملاء المحتملين، الفريق، والعمولات المحسوبة من العقود المسجلة.</p></section>' +
      '<div id="broker-body"><div class="loading">جارٍ التحميل…</div></div>';

    fetch('/api/contracts').then(function (r) { return r.json(); }).then(function (d) {
      var list = (d && d.contracts) || [];
      var leads = get(LEADS, []), team = get(TEAM, []), rate = get(RATE, 2.5);
      var box = document.getElementById('broker-body');
      box.innerHTML =
        officeCard() +
        '<div class="stats-row" id="broker-stats"></div>' +
        leadForm() +
        '<section class="panel"><div class="panel-head"><h2>العملاء المحتملون</h2><span class="muted" id="leads-count"></span></div><div id="leads-box">' + leadsTable(leads) + '</div></section>' +
        '<section class="panel"><div class="panel-head"><h2>العمولات</h2>' +
          '<label class="rate-field">نسبة العمولة %<input id="rate-input" type="number" min="0" max="100" step="0.5" value="' + Number(rate) + '"></label></div>' +
          '<div id="comm-box">' + commissions(list, rate) + '</div>' +
          '<p class="muted small-note">العمولة تُحسب على الإيجار السنوي للعقد، وهي تقديرية للعرض فقط ولا تُحصَّل عبر المنصة.</p></section>' +
        '<section class="panel"><div class="panel-head"><h2>الفريق</h2></div>' +
          '<form class="inline-form" id="team-form"><input name="name" placeholder="اسم العضو" required><input name="role" placeholder="الدور (مثال: وسيط)"><button class="btn btn-primary" type="submit">إضافة</button></form>' +
          '<div id="team-box">' + teamList(team) + '</div></section>';

      function paintStats() {
        var byStage = {}; Object.keys(STAGES).forEach(function (k) { byStage[k] = 0; });
        leads.forEach(function (l) { byStage[l.stage] = (byStage[l.stage] || 0) + 1; });
        document.getElementById('broker-stats').innerHTML =
          '<div class="stat"><span>عملاء محتملون</span><strong>' + leads.length + '</strong><small>إجمالي المسجلين</small></div>' +
          '<div class="stat"><span>في مرحلة المعاينة</span><strong>' + (byStage.visit || 0) + '</strong><small>بانتظار قرار</small></div>' +
          '<div class="stat"><span>تم التعاقد</span><strong>' + (byStage.deal || 0) + '</strong><small>صفقات مكتملة</small></div>' +
          '<div class="stat"><span>أعضاء الفريق</span><strong>' + team.length + '</strong><small>مسجلون</small></div>';
        document.getElementById('leads-count').textContent = leads.length + ' عميل';
      }
      paintStats();

      function paintLeads() {
        document.getElementById('leads-box').innerHTML = leadsTable(leads);
        Array.prototype.forEach.call(document.querySelectorAll('[data-stage]'), function (sel) {
          sel.addEventListener('change', function () {
            var i = Number(sel.getAttribute('data-stage'));
            leads[i].stage = sel.value;
            set(LEADS, leads); paintStats();
            if (window.toast) window.toast('تم تحديث مرحلة العميل');
          });
        });
        Array.prototype.forEach.call(document.querySelectorAll('[data-del]'), function (b) {
          b.addEventListener('click', function () {
            leads.splice(Number(b.getAttribute('data-del')), 1);
            set(LEADS, leads); paintLeads(); paintStats();
          });
        });
      }
      paintLeads();

      document.getElementById('office-form').addEventListener('submit', function (e) {
        e.preventDefault();
        var f = e.target;
        set(OFFICE, { name: f.name.value.trim(), agent: f.agent.value.trim(), phone: f.phone.value.trim(), area: f.area.value.trim() });
        if (window.toast) window.toast('تم حفظ بطاقة المكتب');
      });

      document.getElementById('lead-form').addEventListener('submit', function (e) {
        e.preventDefault();
        var f = e.target;
        leads.unshift({ name: f.name.value.trim(), phone: f.phone.value.trim(), need: f.need.value, area: f.area.value.trim(), budget: f.budget.value, notes: f.notes.value.trim(), stage: 'new', at: today() });
        set(LEADS, leads); f.reset(); paintLeads(); paintStats();
        if (window.toast) window.toast('تم إضافة العميل');
      });

      document.getElementById('rate-input').addEventListener('change', function (e) {
        rate = e.target.value; set(RATE, rate);
        document.getElementById('comm-box').innerHTML = commissions(list, rate);
      });

      document.getElementById('team-form').addEventListener('submit', function (e) {
        e.preventDefault();
        var f = e.target;
        team.push({ name: f.name.value.trim(), role: f.role.value.trim() || 'وسيط' });
        set(TEAM, team); f.reset();
        document.getElementById('team-box').innerHTML = teamList(team);
        Array.prototype.forEach.call(document.querySelectorAll('[data-team-del]'), function (b) {
          b.addEventListener('click', function () {
            team.splice(Number(b.getAttribute('data-team-del')), 1); set(TEAM, team);
            document.getElementById('team-box').innerHTML = teamList(team); paintStats();
          });
        });
        paintStats();
      });
      Array.prototype.forEach.call(document.querySelectorAll('[data-team-del]'), function (b) {
        b.addEventListener('click', function () {
          team.splice(Number(b.getAttribute('data-team-del')), 1); set(TEAM, team);
          document.getElementById('team-box').innerHTML = teamList(team); paintStats();
        });
      });
    }).catch(function () {
      var box = document.getElementById('broker-body');
      if (box) box.innerHTML = '<div class="panel"><p class="muted">تعذر تحميل بيانات العقود الآن.</p></div>';
    });
  }

  window.TageerBrokers = {
    handle: function (route) {
      if (route.name === 'module' && route.key === 'brokers') { render(); return true; }
      return false;
    },
  };
})();
