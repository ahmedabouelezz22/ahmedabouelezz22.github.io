/* هيكل منصة «تأجير»: الوحدات التسع، حالة كل وحدة، والصفحة الرئيسية.
   أي وحدة غير مبنية تظهر بحالة «قيد التطوير» بوضوح — لا أزرار تفتح صفحات فاضية. */
(function () {
  'use strict';

  var MODULES = [
    { key: 'market', title: 'السوق العقاري', status: 'live', href: '#/explore',
      desc: 'بحث وعرض العقارات والإعلانات بالفلاتر والتفاصيل والمفضلة.',
      items: ['استكشاف العقارات', 'صفحة العقار', 'المفضلة', 'أضف عقارك'] },
    { key: 'properties', title: 'إدارة الأملاك', status: 'partial', href: '#/my',
      desc: 'العقارات والمحافظ والمستأجرون تحت حساب واحد.',
      items: ['لوحة المالك (إعلاناتي وطلبات المعاينة) — متاحة', 'المحافظ العقارية', 'ملفات المستأجرين', 'إدارة الصيانة'] },
    { key: 'contracts', title: 'العقود والتوثيق', status: 'live', href: '#/register',
      desc: 'إنشاء العقد ببيانات الطرفين والعقار، وإصدار وثيقة عربية برقم مرجعي قابل للطباعة.',
      items: ['عقد جديد', 'سجل العقود', 'الوثيقة والطباعة PDF', 'ربط العقد بالإعلان'] },
    { key: 'payments', title: 'المدفوعات والتحصيل', status: 'live', href: '#/m/payments',
      desc: 'جدول الاستحقاقات، التحصيل، المتأخرات، والإيصالات.',
      items: ['استحقاقات العقد', 'تحصيل ومتابعة', 'متأخرات وتنبيهات', 'إيصالات'] },
    { key: 'notices', title: 'الإنذارات والإخطارات القانونية', status: 'live', href: '#/m/notices',
      desc: 'إنذار تأخر السداد، إخطار الإخلاء، وإخطارات التجديد — بنصوص قانونية جاهزة.',
      items: ['إنذار تأخر سداد', 'إخطار عدم تجديد', 'إخطار إخلاء', 'سجل الإخطارات'] },
    { key: 'terminations', title: 'انتهاء العقود والإخلاء', status: 'live', href: '#/m/terminations',
      desc: 'متابعة العقود المنتهية، محضر التسليم، والتسويات النهائية.',
      items: ['عقود قاربت على الانتهاء', 'محضر تسليم', 'تسوية التأمين', 'أرشفة العلاقة'] },
    { key: 'brokers', title: 'الوسطاء والشركات', status: 'live', href: '#/m/brokers',
      desc: 'محافظ الوسيط، العملاء المحتملون، الفريق والعمولات.',
      items: ['محفظة الوسيط', 'CRM للعملاء', 'فريق وصلاحيات', 'عمولات وتقارير'] },
    { key: 'verification', title: 'مركز التوثيق والتكاملات الحكومية', status: 'partial', href: '#/m/verification',
      desc: 'فحص بنية الأرقام القومية وبيانات العقود وكشف التعارض — التكاملات الحكومية غير مفعّلة.',
      items: ['فحص بنية الرقم القومي — متاح', 'فحص بيانات العقود وكشف التعارض — متاح', 'التحقق من الملكية والصفة — يتطلب تكاملًا حكوميًا', 'تكامل الشهر العقاري — يتطلب اتفاقية'] },
    { key: 'admin', title: 'الإدارة المركزية والتقارير', status: 'partial', href: '#/m/admin',
      desc: 'تقارير السجل والرسوم والمتأخرات وسجل النشاط — واعتماد الإعلانات من «لوحتي».',
      items: ['تقارير العقود والرسوم والمتأخرات — متاحة', 'توزيع العقود حسب المحافظة — متاح', 'سجل النشاط — متاح', 'إدارة المستخدمين — يتطلب حسابات وخادمًا'] },
  ];

  var STATUS = {
    live: { label: 'متاحة', cls: 'ok' },
    partial: { label: 'جزئية', cls: 'warn' },
    dev: { label: 'قيد التطوير', cls: 'dev' },
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function moduleCard(m) {
    var st = STATUS[m.status];
    var head = m.status === 'dev'
      ? '<div class="module-head"><h3>' + esc(m.title) + '</h3><span class="badge ' + st.cls + '">' + st.label + '</span></div>'
      : '<div class="module-head"><h3><a href="' + m.href + '">' + esc(m.title) + '</a></h3><span class="badge ' + st.cls + '">' + st.label + '</span></div>';
    return '<article class="module-card' + (m.status === 'dev' ? ' is-dev' : '') + '">' + head +
      '<p>' + esc(m.desc) + '</p>' +
      '<ul class="module-items">' + m.items.map(function (i) { return '<li>' + esc(i) + '</li>'; }).join('') + '</ul>' +
      (m.status === 'dev' ? '<span class="module-note">قيد التطوير — لم تُبنَ بعد</span>' : '') +
      '</article>';
  }

  function renderHub() {
    var app = document.getElementById('app');
    document.title = 'تأجير — منصة إدارة العلاقة الإيجارية';
    app.innerHTML =
      '<section class="hub-hero">' +
        '<p class="eyebrow">منصة قانونية وطنية لإدارة العلاقة الإيجارية</p>' +
        '<h1>من الإعلان إلى العقد إلى التحصيل — في مكان واحد</h1>' +
        '<p class="hub-lead">تأجير تجمع السوق العقاري وإدارة الأملاك والعقود والمدفوعات والإنذارات القانونية في منصة واحدة، بواجهة عربية كاملة.</p>' +
        '<div class="hub-actions">' +
          '<a class="btn btn-gold" href="#/explore">استكشف العقارات</a>' +
          '<a class="btn btn-outline" href="#/new">أنشئ عقدًا</a>' +
          '<a class="btn btn-outline" href="#/register">سجل العقود</a>' +
        '</div>' +
      '</section>' +
      '<div class="demo-banner">نسخة تجريبية — الإعلانات والعقود المعروضة هنا بيانات تجريبية على جهازك، ولا تُعد توثيقًا رسميًا.</div>' +
      '<section class="modules">' +
        '<div class="section-head"><h2>وحدات المنصة</h2><span class="muted">' + MODULES.filter(function (m) { return m.status === 'live'; }).length + ' متاحة · ' + MODULES.filter(function (m) { return m.status === 'partial'; }).length + ' جزئية · ' + MODULES.filter(function (m) { return m.status === 'dev'; }).length + ' قيد التطوير</span></div>' +
        '<div class="module-grid">' + MODULES.map(moduleCard).join('') + '</div>' +
      '</section>' +
      '<section class="panel hub-stats" id="hub-stats"><div class="loading">جارٍ تحميل الأرقام…</div></section>';

    fetch('/api/summary').then(function (r) { return r.json(); }).then(function (s) {
      var box = document.getElementById('hub-stats');
      if (!box) return;
      if (!s || !s.ok) throw new Error('summary');
      box.innerHTML = '<div class="stat-grid">' +
        '<div class="stat"><span>العقود المسجلة</span><strong>' + (s.total || 0) + '</strong><small>عقدًا في السجل</small></div>' +
        '<div class="stat"><span>عقود سارية</span><strong>' + (s.active || 0) + '</strong><small>داخل مدة الإيجار</small></div>' +
        '<div class="stat"><span>سكني / غير سكني</span><strong>' + (s.residential || 0) + ' / ' + (s.nonresidential || 0) + '</strong><small>حسب نوع العقد</small></div>' +
        '<div class="stat"><span>الرسوم المستحقة</span><strong>' + (s.fees || 0) + '</strong><small>ج.م (عرض فقط)</small></div>' +
        '</div>';
    }).catch(function () {
      var box = document.getElementById('hub-stats');
      if (box) box.innerHTML = '<p class="muted">تعذر قراءة أرقام السجل الآن.</p>';
    });
  }

  function renderModule(m) {
    var app = document.getElementById('app');
    document.title = m.title + ' — تأجير';
    var st = STATUS[m.status];
    app.innerHTML =
      '<div class="breadcrumb"><a href="#/">الرئيسية</a> / ' + esc(m.title) + '</div>' +
      '<section class="panel module-page">' +
        '<div class="module-head"><h1>' + esc(m.title) + '</h1><span class="badge ' + st.cls + '">' + st.label + '</span></div>' +
        '<p class="module-desc">' + esc(m.desc) + '</p>' +
        '<h2>ما تشمله الوحدة</h2>' +
        '<ul class="module-items big">' + m.items.map(function (i) { return '<li>' + esc(i) + '</li>'; }).join('') + '</ul>' +
        (m.status === 'dev'
          ? '<div class="dev-box"><b>قيد التطوير</b><p>هذه الوحدة لم تُبنَ بعد في النسخة الحالية. مبنى عليها في خطة التنفيذ، وستظهر هنا أول ما تجهز — مش هنعرض بيانات وهمية ولا أزرار بتفتح صفحات فاضية.</p></div>'
          : '<div class="dev-box ok-box"><b>متاحة الآن</b><p>افتح الوحدة من الزر فوق أو من القائمة.</p></div>') +
      '</section>';
  }

  window.TageerModules = {
    list: MODULES,
    handle: function (route) {
      if (route.name === 'home') { renderHub(); return true; }
      if (route.name === 'module') {
        var m = MODULES.filter(function (x) { return x.key === route.key; })[0];
        if (m) { renderModule(m); return true; }
      }
      return false;
    },
  };
})();
