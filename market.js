/* سوق «تأجير» — إعلانات عقارات + بحث وفلاتر + صفحة عقار + مفضلة + لوحة مالك.
   نسخة محلية بلا حسابات: كل البيانات في متصفح المستخدم (localStorage). */
(function () {
  'use strict';

  var LISTINGS_KEY = 'tageer.listings.v1';
  var FAV_KEY = 'tageer.favorites.v1';
  var VISITS_KEY = 'tageer.visits.v1';

  var TYPES = {
    apartment: 'شقة سكنية', villa: 'فيلا', shop: 'محل تجاري',
    office: 'مكتب إداري', warehouse: 'مخزن / مستودع', land: 'أرض',
  };
  var FURNISH = { yes: 'مفروش', no: 'غير مفروش', semi: 'نصف مفروش' };
  var PERIOD = { monthly: 'شهري', yearly: 'سنوي', quarterly: 'ربع سنوي', weekly: 'أسبوعي', daily: 'يومي' };

  function read(key, fallback) {
    try { var raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch (e) { return fallback; }
  }
  /* عند فشل الحفظ يتوقف الإجراء، فلا تظهر رسالة نجاح */
  function write(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { window.toast('لم يُحفظ: مساحة التخزين في المتصفح ممتلئة أو محظورة.'); throw e; } }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  var money = window.TageerRules.money;

  /* إعلانات توضيحية بلا أرقام هواتف: أي رقم مختلق قد يكون لشخص حقيقي */
  var SEED = [
    { id: 'L1', status: 'approved', floor: 'الخامس', year: '2019', finishing: 'سوبر لوكس', amenities: ['مصعد', 'أمن', 'انترنت'], type: 'apartment', governorate: 'القاهرة', city: 'مدينة نصر', area: 140, rooms: 3, baths: 2, price: 9000, period: 'monthly', furnished: 'no', featured: true, verified: true, phone: '', description: 'شقة مشطبة حديثًا، دور خامس، بلكونة تطل على الشارع الرئيسي، قريبة من المترو.' },
    { id: 'L2', status: 'approved', type: 'apartment', governorate: 'الجيزة', city: 'الدقي', area: 110, rooms: 2, baths: 1, price: 7500, period: 'monthly', furnished: 'semi', featured: false, verified: true, phone: '', description: 'شقة نصف مفروشة، هادئة، مناسبة لأسرة صغيرة.' },
    { id: 'L3', status: 'approved', floor: 'أرضي + أول', year: '2015', finishing: 'فاخر', amenities: ['مسبح', 'حديقة', 'موقف', 'أمن'], type: 'villa', governorate: 'الإسكندرية', city: 'سيدي جابر', area: 320, rooms: 5, baths: 4, price: 45000, period: 'monthly', furnished: 'yes', featured: true, verified: true, phone: '', description: 'فيلا مستقلة بحديقة خاصة وحمام سباحة صغير.' },
    { id: 'L4', status: 'approved', floor: 'أرضي', year: '2010', finishing: 'لوكس', amenities: ['واجهة زجاجية', 'كهرباء ثلاثي'], type: 'shop', governorate: 'القاهرة', city: 'وسط البلد', area: 60, rooms: 1, baths: 1, price: 18000, period: 'quarterly', furnished: 'no', featured: false, verified: true, phone: '', description: 'محل على شارع رئيسي، واجهة زجاجية، مناسب لمطعم أو معرض.' },
    { id: 'L5', status: 'approved', type: 'office', governorate: 'القاهرة', city: 'التجمع الخامس', area: 95, rooms: 3, baths: 2, price: 22000, period: 'monthly', furnished: 'yes', featured: false, verified: false, phone: '', description: 'مكتب إداري مفروش بالكامل في برج إداري به أمن ومصعد.' },
    { id: 'L6', status: 'approved', type: 'warehouse', governorate: 'الجيزة', city: 'أبو رواش', area: 600, rooms: 1, baths: 1, price: 30000, period: 'monthly', furnished: 'no', featured: false, verified: false, phone: '', description: 'مخزن على محور رئيسي، ارتفاع عالٍ، مدخل تريلا.' },
    { id: 'L7', status: 'approved', type: 'land', governorate: 'البحيرة', city: 'دمنهور', area: 1200, rooms: 0, baths: 0, price: 250000, period: 'yearly', furnished: 'no', featured: false, verified: false, phone: '', description: 'قطعة أرض زراعية مستوية، طريق ممهد.' },
  ];

  function listings() {
    var saved = read(LISTINGS_KEY, null);
    if (!saved || !saved.length) { try { localStorage.setItem(LISTINGS_KEY, JSON.stringify(SEED)); } catch (e) {} return SEED.slice(); }
    /* نسخ سابقة خزّنت أرقامًا مختلقة مع الإعلانات التوضيحية */
    return saved.map(function (l) { return /^L\d+$/.test(l.id) ? Object.assign({}, l, { phone: '' }) : l; });
  }
  function favorites() { return read(FAV_KEY, []); }
  function visits() { return read(VISITS_KEY, []); }
  function isFav(id) { return favorites().indexOf(id) > -1; }
  function toggleFav(id) {
    var f = favorites();
    var i = f.indexOf(id);
    if (i > -1) f.splice(i, 1); else f.push(id);
    write(FAV_KEY, f);
  }

  var state = { type: '', governorate: '', min: '', max: '', rooms: '', furnishing: '', sort: 'newest' };

  function matches(l) {
    if (state.type && l.type !== state.type) return false;
    if (state.governorate && l.governorate !== state.governorate) return false;
    if (state.min && Number(l.price) < Number(state.min)) return false;
    if (state.max && Number(l.price) > Number(state.max)) return false;
    if (state.rooms && Number(l.rooms) < Number(state.rooms)) return false;
    if (state.furnishing && l.furnished !== state.furnishing) return false;
    return true;
  }

  function card(l) {
    var fav = isFav(l.id);
    return '<article class="listing-card">' +
      (l.img ? '<div class="listing-thumb"><img src="' + esc(l.img) + '" alt="" loading="lazy"></div>'
             : '<div class="listing-thumb placeholder"><span>' + esc(TYPES[l.type] || '') + '</span></div>') +
      '<div class="listing-top">' +
        (l.featured ? '<span class="badge gold">مميز</span>' : '') +
        '<span class="badge">' + esc(TYPES[l.type] || l.type) + '</span>' +
        (l.verified ? '<span class="badge ok">موثق</span>' : '') +
        '<button class="fav-btn' + (fav ? ' is-on' : '') + '" data-fav="' + esc(l.id) + '" aria-label="حفظ">' + (fav ? '★' : '☆') + '</button>' +
      '</div>' +
      '<h3><a href="#/listing/' + esc(l.id) + '">' + esc(l.governorate) + ' — ' + esc(l.city) + '</a></h3>' +
      '<p class="listing-meta">' + esc(l.area) + ' م² · ' + (l.rooms ? esc(l.rooms) + ' غرف · ' : '') + esc(FURNISH[l.furnished] || '') + '</p>' +
      '<p class="listing-price"><strong>' + money(l.price) + '</strong> ج.م <small>/ ' + esc(PERIOD[l.period] || 'شهري') + '</small></p>' +
      '<a class="btn btn-ghost" href="#/listing/' + esc(l.id) + '">التفاصيل</a>' +
    '</article>';
  }

  function filtersBar() {
    var govs = Array.from(new Set(listings().map(function (l) { return l.governorate; })));
    var opt = function (v, label, cur) { return '<option value="' + esc(v) + '"' + (cur === v ? ' selected' : '') + '>' + esc(label) + '</option>'; };
    return '<form class="filters" id="listing-filters">' +
      '<select name="type">' + opt('', 'كل الأنواع', state.type) + Object.keys(TYPES).map(function (k) { return opt(k, TYPES[k], state.type); }).join('') + '</select>' +
      '<select name="governorate">' + opt('', 'كل المحافظات', state.governorate) + govs.map(function (g) { return opt(g, g, state.governorate); }).join('') + '</select>' +
      '<input name="min" type="number" placeholder="أقل سعر" value="' + esc(state.min) + '">' +
      '<input name="max" type="number" placeholder="أعلى سعر" value="' + esc(state.max) + '">' +
      '<select name="rooms">' + opt('', 'أي عدد غرف', state.rooms) + [1, 2, 3, 4, 5].map(function (n) { return opt(String(n), n + '+ غرف', state.rooms); }).join('') + '</select>' +
      '<select name="furnishing">' + opt('', 'التأثيث', state.furnishing) + Object.keys(FURNISH).map(function (k) { return opt(k, FURNISH[k], state.furnishing); }).join('') + '</select>' +
      '<select name="sort">' + opt('newest', 'الأحدث', state.sort) + opt('cheap', 'الأقل سعرًا', state.sort) + opt('expensive', 'الأعلى سعرًا', state.sort) + opt('area', 'الأكبر مساحة', state.sort) + '</select>' +
      '<button class="btn btn-primary" type="submit">بحث</button>' +
      '<button class="btn btn-ghost" type="button" data-reset>إعادة تعيين</button>' +
    '</form>';
  }

  function renderExplore() {
    var list = listings().filter(function (l) { return l.status !== 'pending' && l.status !== 'rented'; }).filter(matches);
    if (state.sort === 'cheap') list.sort(function (a, b) { return a.price - b.price; });
    else if (state.sort === 'expensive') list.sort(function (a, b) { return b.price - a.price; });
    else if (state.sort === 'area') list.sort(function (a, b) { return b.area - a.area; });
    else list.sort(function (a, b) { return String(b.id).localeCompare(String(a.id)); });

    var app = document.getElementById('app');
    document.title = 'استكشف العقارات — تأجير';
    app.innerHTML =
      '<section class="page-head"><h1>استكشف العقارات</h1>' +
      '<p>عقارات للإيجار من المالكين والوسطاء — ابحث بالفلاتر، احفظ ما يعجبك، وتواصل مباشرة.</p>' +
      '<div class="head-actions"><a class="btn btn-primary" href="#/add">أضف عقارك</a><a class="btn btn-ghost" href="#/favorites">المفضلة</a></div></section>' +
      filtersBar() +
      '<p class="result-count">' + list.length + ' عقارًا مطابقًا</p>' +
      (list.length ? '<div class="listing-grid">' + list.map(card).join('') + '</div>'
        : '<div class="panel"><div class="empty"><h3>لا توجد نتائج</h3><p>جرّب توسيع نطاق البحث أو إزالة بعض الفلاتر.</p><button class="btn btn-ghost" data-reset>إعادة تعيين الفلاتر</button></div></div>');

    var form = document.getElementById('listing-filters');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        state.type = form.type.value; state.governorate = form.governorate.value;
        state.min = form.min.value; state.max = form.max.value;
        state.rooms = form.rooms.value; state.furnishing = form.furnishing.value; state.sort = form.sort.value;
        renderExplore();
      });
    }
    app.querySelectorAll('[data-reset]').forEach(function (b) {
      b.addEventListener('click', function () {
        state = { type: '', governorate: '', min: '', max: '', rooms: '', furnishing: '', sort: 'newest' };
        renderExplore();
      });
    });
    bindFav();
  }

  function bindFav() {
    document.querySelectorAll('[data-fav]').forEach(function (b) {
      b.addEventListener('click', function () {
        toggleFav(b.getAttribute('data-fav'));
        var on = isFav(b.getAttribute('data-fav'));
        b.classList.toggle('is-on', on);
        b.textContent = on ? '★' : '☆';
        if (window.toast) window.toast(on ? 'أُضيف إلى المفضلة' : 'أُزيل من المفضلة');
      });
    });
  }

  function renderListing(id) {
    var l = listings().filter(function (x) { return x.id === id; })[0];
    var app = document.getElementById('app');
    if (!l) {
      document.title = 'عقار غير موجود — تأجير';
      app.innerHTML = '<div class="panel"><div class="empty"><h3>العقار غير موجود</h3><p>الرابط غير صحيح أو الإعلان أُزيل.</p><a class="btn btn-primary" href="#/explore">استكشف العقارات</a></div></div>';
      return;
    }
    document.title = l.city + ' — ' + (TYPES[l.type] || '') + ' — تأجير';
    var row = function (k, v) { return '<div class="kv"><span>' + esc(k) + '</span><b>' + esc(v || '—') + '</b></div>'; };
    app.innerHTML =
      '<div class="breadcrumb"><a href="#/explore">استكشف العقارات</a> / ' + esc(l.city) + '</div>' +
      '<section class="panel listing-detail">' +
        '<div class="listing-detail-head">' +
          '<h1>' + esc(TYPES[l.type] || l.type) + ' — ' + esc(l.governorate) + '، ' + esc(l.city) + '</h1>' +
          '<p class="listing-price big"><strong>' + money(l.price) + '</strong> ج.م <small>/ ' + esc(PERIOD[l.period] || 'شهري') + '</small></p>' +
          '<div class="badges">' + (l.featured ? '<span class="badge gold">مميز</span>' : '') + (l.verified ? '<span class="badge ok">موثق</span>' : '<span class="badge">غير موثق</span>') + '</div>' +
        '</div>' +
        '<div class="kv-grid">' +
          row('نوع العقار', TYPES[l.type]) + row('المساحة', l.area + ' م²') +
          row('عدد الغرف', l.rooms || '—') + row('عدد الحمامات', l.baths || '—') +
          row('التأثيث', FURNISH[l.furnished]) + row('دورية الدفع', PERIOD[l.period]) +
          row('الدور', l.floor) + row('سنة البناء', l.year) + row('التشطيب', l.finishing) +
          row('المرافق', (l.amenities || []).join(' · ')) +
        '</div>' +
        '<h2>وصف العقار</h2><p>' + esc(l.description || '—') + '</p>' +
        '<div class="listing-actions">' +
          '<button class="btn btn-primary" data-visit>احجز معاينة</button>' +
          '<button class="btn btn-ghost" data-fav="' + esc(l.id) + '">' + (isFav(l.id) ? '★ محفوظ' : '☆ حفظ') + '</button>' +
          '<button class="btn btn-gold" data-contract>أنشئ عقدًا من الإعلان</button>' +
          '<button class="btn btn-ghost" data-contact>تواصل مع المعلن</button>' +
        '</div>' +
        '<div id="contact-box" class="contact-box" hidden></div>' +
        '<p class="fine-print">هذا إعلان تجريبي. «تأجير» لا تتحقق من ملكية العقار في هذه النسخة، ولا تُعد طرفًا في التعاقد.</p>' +
      '</section>';
    bindFav();
    var cb = document.getElementById('contact-box');
    var cBtn = app.querySelector('[data-contact]');
    if (cBtn) cBtn.addEventListener('click', function () {
      cb.hidden = false;
      cb.innerHTML = l.phone ? '<b>رقم المعلن:</b> <span dir="ltr">' + esc(l.phone) + '</span>' : 'هذا إعلان توضيحي بلا معلن، فلا يوجد رقم للتواصل.';
    });
    var kBtn = app.querySelector('[data-contract]');
    if (kBtn) kBtn.addEventListener('click', function () { location.hash = '#/new?listing=' + encodeURIComponent(l.id); });
    var vBtn = app.querySelector('[data-visit]');
    if (vBtn) vBtn.addEventListener('click', function () {
      var box = document.createElement('form');
      box.className = 'visit-form';
      box.innerHTML = '<label>الاسم<input name="name" required></label>' +
        '<label>رقم الموبايل<input name="phone" required inputmode="tel"></label>' +
        '<label>الموعد المناسب<input name="when" type="date"></label>' +
        '<button class="btn btn-primary" type="submit">احفظ طلب المعاينة</button>';
      vBtn.replaceWith(box);
      box.addEventListener('submit', function (e) {
        e.preventDefault();
        var all = visits();
        all.unshift({ id: 'V' + Date.now(), listingId: l.id, title: TYPES[l.type] + ' — ' + l.city, name: box.name.value.trim(), phone: box.phone.value.trim(), when: box.when.value, at: new Date().toISOString() });
        write(VISITS_KEY, all);
        box.innerHTML = '<p class="ok-note">حُفظ الطلب على هذا الجهاز ويظهر في «الأملاك». لا يصل للمعلن تلقائيًا: تواصل معه لتأكيد الموعد.</p>';
        if (window.toast) window.toast('حُفظ طلب المعاينة على هذا الجهاز');
      });
    });
  }

  function renderFavorites() {
    var ids = favorites();
    var list = listings().filter(function (l) { return ids.indexOf(l.id) > -1; });
    var app = document.getElementById('app');
    document.title = 'المفضلة — تأجير';
    app.innerHTML = '<section class="page-head"><h1>المفضلة</h1><p>' + list.length + ' عقارًا محفوظًا على هذا الجهاز.</p></section>' +
      (list.length ? '<div class="listing-grid">' + list.map(card).join('') + '</div>'
        : '<div class="panel"><div class="empty"><h3>لا يوجد محفوظ بعد</h3><p>اضغط ☆ على أي عقار لحفظه هنا.</p><a class="btn btn-primary" href="#/explore">استكشف العقارات</a></div></div>');
    bindFav();
  }

  function renderAdd() {
    var app = document.getElementById('app');
    document.title = 'أضف عقارك — تأجير';
    var opt = function (v, label) { return '<option value="' + esc(v) + '">' + esc(label) + '</option>'; };
    app.innerHTML =
      '<section class="page-head"><h1>أضف عقارك</h1><p>ينشر الإعلان على هذا الجهاز فورًا (نسخة تجريبية بلا حسابات).</p></section>' +
      '<form class="panel form-grid" id="listing-form">' +
        '<label>نوع العقار<select name="type" required>' + Object.keys(TYPES).map(function (k) { return opt(k, TYPES[k]); }).join('') + '</select></label>' +
        '<label>المحافظة<input name="governorate" required></label>' +
        '<label>المدينة / الحي<input name="city" required></label>' +
        '<label>المساحة (م²)<input name="area" type="number" min="10" required></label>' +
        '<label>عدد الغرف<input name="rooms" type="number" min="0"></label>' +
        '<label>عدد الحمامات<input name="baths" type="number" min="0"></label>' +
        '<label>قيمة الإيجار (ج.م)<input name="price" type="number" min="1" required></label>' +
        '<label>دورية الدفع<select name="period">' + Object.keys(PERIOD).map(function (k) { return opt(k, PERIOD[k]); }).join('') + '</select></label>' +
        '<label>الدور<input name="floor" placeholder="الثالث"></label>' +
        '<label>سنة البناء<input name="year" type="number" min="1900" max="2035"></label>' +
        '<label>التشطيب<select name="finishing">' + ['فاخر','سوبر لوكس','لوكس','متوسط'].map(function (v) { return opt(v, v); }).join('') + '</select></label>' +
        '<label class="full">المرافق (افصل بفاصلة)<input name="amenities" placeholder="مصعد، أمن، موقف"></label>' +
        '<label class="full">رابط صورة العقار (اختياري)<input name="img" placeholder="https://..."></label>' +
        '<label>التأثيث<select name="furnished">' + Object.keys(FURNISH).map(function (k) { return opt(k, FURNISH[k]); }).join('') + '</select></label>' +
        '<label>رقم التواصل<input name="phone" required placeholder="01xxxxxxxxx"></label>' +
        '<label class="full">وصف العقار<textarea name="description" rows="4"></textarea></label>' +
        '<div class="full"><button class="btn btn-primary" type="submit">نشر الإعلان</button></div>' +
      '</form>';
    var form = document.getElementById('listing-form');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var all = listings();
      var item = {
        id: 'U' + Date.now(),
        type: form.type.value, governorate: form.governorate.value.trim(), city: form.city.value.trim(),
        area: Number(form.area.value) || 0, rooms: Number(form.rooms.value) || 0, baths: Number(form.baths.value) || 0,
        price: Number(form.price.value) || 0, period: form.period.value, furnished: form.furnished.value,
        phone: form.phone.value.trim(), description: form.description.value.trim(),
        floor: form.floor.value.trim(), year: form.year.value.trim(), finishing: form.finishing.value,
        amenities: form.amenities.value.split(/[،,]/).map(function (x) { return x.trim(); }).filter(Boolean),
        img: form.img.value.trim(),
        featured: false, verified: false, mine: true, status: 'pending',
      };
      all.unshift(item);
      write(LISTINGS_KEY, all);
      if (window.toast) window.toast('تم إرسال الإعلان للمراجعة');
      location.hash = '#/listing/' + item.id;
    });
  }

  function renderMy() {
    var mine = listings().filter(function (l) { return l.mine; });
    var favs = favorites();
    var reqs = visits();
    var app = document.getElementById('app');
    document.title = 'لوحتي — تأجير';
    app.innerHTML =
      '<section class="page-head"><h1>لوحتي</h1><p>عقاراتي وإعلاناتي ومحفوظاتي على هذا الجهاز.</p></section>' +
      '<div class="stat-grid">' +
        '<div class="stat"><span>إعلاناتي</span><strong>' + mine.length + '</strong><small>إعلانًا منشورًا</small></div>' +
        '<div class="stat"><span>المفضلة</span><strong>' + favs.length + '</strong><small>عقارًا محفوظًا</small></div>' +
        '<div class="stat"><span>العقود الموثقة</span><strong id="my-contracts">—</strong><small>من أداة العقود</small></div>' +
      '</div>' +
      '<div class="panel"><div class="panel-head"><h2>إعلاناتي</h2><a class="btn btn-primary" href="#/add">أضف عقارًا</a></div>' +
      (mine.length ? '<div class="listing-grid">' + mine.map(function (l) {
        var c = card(l);
        var statusLabel = l.status === 'pending' ? '<span class="badge warn">قيد المراجعة</span>'
          : l.status === 'rented' ? '<span class="badge gold">مؤجر' + (l.contractRef ? ' — ' + esc(l.contractRef) : '') + '</span>'
          : '<span class="badge ok">معتمد</span>';
        var approve = l.status === 'pending' ? '<button class="btn btn-ghost" data-approve="' + esc(l.id) + '">اعتماد الإعلان</button>' : '';
        return c.replace('</article>', statusLabel + approve + '</article>');
      }).join('') + '</div>'
        : '<div class="empty"><h3>لا توجد إعلانات بعد</h3><p>أضف أول عقار لتبدأ.</p><a class="btn btn-primary" href="#/add">أضف عقارًا</a></div>') +
      '</div>' +
      '<div class="panel"><div class="panel-head"><h2>طلبات المعاينة</h2></div>' +
      (reqs.length ? '<div class="table-scroll"><table class="tbl"><thead><tr><th>العقار</th><th>الاسم</th><th>الموبايل</th><th>الموعد</th></tr></thead><tbody>' +
        reqs.map(function (r) { return '<tr><td>' + esc(r.title) + '</td><td>' + esc(r.name) + '</td><td dir="ltr">' + esc(r.phone) + '</td><td>' + esc(r.when || '—') + '</td></tr>'; }).join('') +
        '</tbody></table></div>'
        : '<div class="empty"><h3>لا توجد طلبات معاينة</h3><p>الطلبات المحفوظة على هذا الجهاز من صفحة العقار تظهر هنا.</p></div>') +
      '</div>';
    bindFav();
    document.querySelectorAll('[data-approve]').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-approve');
        var all = listings().map(function (l) { return l.id === id ? Object.assign({}, l, { status: 'approved' }) : l; });
        write(LISTINGS_KEY, all);
        if (window.toast) window.toast('تم اعتماد الإعلان');
        renderMy();
      });
    });
    fetch('/api/summary').then(function (r) { return r.json(); }).then(function (d) {
      var el = document.getElementById('my-contracts');
      if (el && d && typeof d.total === 'number') el.textContent = d.total;
    }).catch(function () {});
  }

  window.TageerMarket = {
    handle: function (route) {
      if (route.name === 'explore') { renderExplore(); return true; }
      if (route.name === 'listing') { renderListing(route.id); return true; }
      if (route.name === 'favorites') { renderFavorites(); return true; }
      if (route.name === 'add') { renderAdd(); return true; }
      if (route.name === 'my') { renderMy(); return true; }
      return false;
    },
  };
})();
