'use strict';

const Rules = window.TageerRules;
const Records = window.TageerRecords;

/* ================================================================ ثوابت */

const CYCLE = {
  monthly: { label: 'شهري', months: 1, adv: 'شهريًا' },
  bimonthly: { label: 'كل شهرين', months: 2, adv: 'كل شهرين' },
  quarterly: { label: 'ربع سنوي', months: 3, adv: 'كل ثلاثة أشهر' },
  semiannual: { label: 'نصف سنوي', months: 6, adv: 'كل ستة أشهر' },
  annual: { label: 'سنوي', months: 12, adv: 'سنويًا' },
};

const PTYPE = {
  apartment: 'شقة سكنية',
  villa: 'فيلا أو منزل',
  shop: 'محل تجاري',
  office: 'مكتب إداري',
  warehouse: 'مخزن',
  land: 'أرض',
  other: 'أخرى',
};

const GOVERNORATES = [
  'القاهرة', 'الجيزة', 'الإسكندرية', 'القليوبية', 'الشرقية', 'الدقهلية', 'الغربية', 'المنوفية',
  'البحيرة', 'كفر الشيخ', 'دمياط', 'بورسعيد', 'الإسماعيلية', 'السويس', 'شمال سيناء', 'جنوب سيناء',
  'بني سويف', 'الفيوم', 'المنيا', 'أسيوط', 'سوهاج', 'قنا', 'الأقصر', 'أسوان', 'البحر الأحمر',
  'الوادي الجديد', 'مطروح',
];

const FEES = { residential: 100, nonresidential: 200 };
const TYPE_LABEL = { residential: 'سكني', nonresidential: 'غير سكني' };
const STATUS_LABEL = { active: 'ساري', upcoming: 'لم يبدأ', ended: 'منتهي' };

/* ================================================================ أدوات */

const app = document.getElementById('app');

const esc = Rules.esc;
const fmtDate = Rules.fmtDate;

function money(n) {
  return '<span class="num">' + moneyText(n).replace(' ج.م', '') + '</span> ج.م';
}

function moneyText(n) {
  return Rules.money(Rules.amount(n)) + ' ج.م';
}

/* عقد محفوظ على هذا الجهاز بينما السجل المشترك يعمل: رابطه يُقرأ من الجهاز */
function contractHref(c) {
  return '#/contract/' + encodeURIComponent(c.ref) + (c.local && window.TageerApi.configured ? '?local=1' : '');
}
function localPill(c) {
  return c.local && window.TageerApi.configured ? '<span class="pill upcoming">على هذا الجهاز فقط</span>' : '';
}

function contractCard(c) {
  return `<a class="reg-card" href="${contractHref(c)}">
    <div class="rc-top">
      <span class="ref">${esc(c.ref)}</span>
      <span class="pill ${c.contractType === 'residential' ? 'res' : 'nonres'}">${TYPE_LABEL[c.contractType]}</span>
      <span class="pill ${c.status}">${STATUS_LABEL[c.status]}</span>${localPill(c)}
    </div>
    <div class="rc-name">${esc(c.tenant.name)}<small>مستأجر</small></div>
    <div class="rc-line">المؤجر: ${esc(c.landlord.name)}</div>
    <div class="rc-line">${esc(c.property.city)} — ${esc(c.property.address)}</div>
    <div class="rc-foot">
      <span class="date">${fmtDate(c.terms.startDate)} — ${fmtDate(c.terms.endDate)}</span>
      <span>${money(c.terms.rentAmount)} / ${CYCLE[c.terms.cycle] ? CYCLE[c.terms.cycle].label : 'شهري'}</span>
    </div>
  </a>`;
}

function refTag(ref) {
  return '<span class="ref">' + esc(ref) + '</span>';
}

function fmtDateNum(iso) {
  return Rules.isDate(iso) ? iso.split('-').reverse().map(Number).join(' / ') : '—';
}

/* شريط أسفل الشاشة: السجل المشترك معرَّف لكنه لا يرد، والعمل على هذا الجهاز */
function paintMode() {
  const on = window.TageerApi.fallback();
  document.getElementById('offline-bar').hidden = !on;
  document.body.classList.toggle('is-offline', on);
  logoutBtn.hidden = !(window.TageerApi.shared() && window.TageerApi.hasToken());
}

async function api(path, opts) {
  try {
    const res = await fetch(path, opts);
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data: data || {} };
  } catch (err) {
    return { status: 0, data: { ok: false, error: 'تعذر الاتصال بالسجل. حاول مرة أخرى.' } };
  }
}

let toastTimer = null;
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-on'), 3600);
}

/* ================================================================ التوجيه */

function currentRoute() {
  const raw = (location.hash || '').replace(/^#/, '').split('?')[0] || '/';
  const parts = raw.split('/').filter(Boolean);
  if (parts.length === 0) return { name: 'home' };
  if (parts[0] === 'new') return { name: 'new' };
  if (parts[0] === 'register') return { name: 'register' };
  if (parts[0] === 'guide') return { name: 'guide' };
  if (parts[0] === 'contract' && parts[1]) return { name: 'contract', ref: decodeURIComponent(parts[1]) };
  if (parts[0] === 'm' && parts[1]) return { name: 'module', key: decodeURIComponent(parts[1]) };
  if (parts[0] === 'explore') return { name: 'explore' };
  if (parts[0] === 'listing' && parts[1]) return { name: 'listing', id: decodeURIComponent(parts[1]) };
  if (parts[0] === 'favorites') return { name: 'favorites' };
  if (parts[0] === 'add') return { name: 'add' };
  if (parts[0] === 'my') return { name: 'my' };
  return { name: 'missing' };
}

function setNav(name, key) {
  const map = { home: '/', new: '/register', register: '/register', contract: '/register', explore: '/explore', my: '/my', favorites: '/explore', add: '/explore', listing: '/explore' };
  if (name === 'module' && key) map.module = '/m/' + key;
  document.querySelectorAll('#nav a').forEach((a) => {
    a.classList.toggle('is-active', a.dataset.nav === map[name]);
  });
  const nav = document.getElementById('nav');
  const active = nav && nav.querySelector('a.is-active');
  if (nav && active && nav.scrollWidth > nav.clientWidth) {
    try { active.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); } catch (e) {}
  }
}

async function render() {
  const route = currentRoute();
  setNav(route.name, route.key);
  window.scrollTo(0, 0);
  if (window.TageerGuide && window.TageerGuide.handle(route)) return;
  if (window.TageerAdmin && window.TageerAdmin.handle(route)) return;
  if (window.TageerVerification && window.TageerVerification.handle(route)) return;
  if (window.TageerBrokers && window.TageerBrokers.handle(route)) return;
  if (window.TageerTerminations && window.TageerTerminations.handle(route)) return;
  if (window.TageerNotices && window.TageerNotices.handle(route)) return;
  if (window.TageerPayments && window.TageerPayments.handle(route)) return;
  if (window.TageerModules && window.TageerModules.handle(route)) return;
  if (window.TageerMarket && window.TageerMarket.handle(route)) return;
  if (route.name === 'home') return renderHome();
  if (route.name === 'new') return renderNew();
  if (route.name === 'register') return renderRegister();
  if (route.name === 'contract') return renderContract(route.ref);
  document.title = 'الصفحة غير موجودة — تأجير';
  app.innerHTML =
    '<div class="panel"><div class="empty"><div class="icon">؟</div><h3>الصفحة غير موجودة</h3><p>الرابط الذي فتحته غير صحيح.</p><a class="btn btn-primary" href="#/">الصفحة الرئيسية</a></div></div>';
}

/* ============================================================ بوابة الدخول */

const gate = document.getElementById('auth-gate');
const gateForm = document.getElementById('auth-form');
const gateError = document.getElementById('auth-error');
const logoutBtn = document.getElementById('logout-btn');

function showGate(message) {
  if (!gate) return;
  document.body.classList.add('is-locked');
  gate.hidden = false;
  if (logoutBtn) logoutBtn.hidden = true;
  document.getElementById('auth-local').hidden = !window.TageerApi.localContracts().length;
  if (message) {
    gateError.textContent = message;
    gateError.hidden = false;
  }
  const input = document.getElementById('auth-code');
  if (input && !message) setTimeout(() => input.focus(), 60);
}

function hideGate() {
  if (!gate) return;
  gate.hidden = true;
  gateError.hidden = true;
  document.body.classList.remove('is-locked');
  paintMode();
}

if (gateForm) {
  gateForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const input = document.getElementById('auth-code');
    const button = document.getElementById('auth-submit');
    const code = (input.value || '').trim();
    if (!code) return;
    button.disabled = true;
    const { status, data } = await api('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    });
    button.disabled = false;
    if (status === 200 && data && data.ok) {
      input.value = '';
      hideGate();
      /* انتهت الجلسة أثناء كتابة عقد: نُبقي ما كُتب */
      if (!document.getElementById('contract-form')) render();
      return;
    }
    gateError.textContent = (data && data.error) || 'تعذر الدخول. تأكد من الكود ومن الاتصال.';
    gateError.hidden = false;
    input.select();
  });
}

document.getElementById('auth-local').addEventListener('click', () => {
  window.TageerApi.stayLocal();
  hideGate();
  render();
});

if (logoutBtn) {
  logoutBtn.addEventListener('click', async () => {
    await api('/api/logout', { method: 'POST' });
    document.getElementById('app').innerHTML = '';
    showGate('تم تسجيل الخروج.');
  });
}

async function boot() {
  /* دليل الاستخدام متاح قبل الدخول */
  if (currentRoute().name === 'guide') { hideGate(); render(); return; }
  /* رابط مشاركة لعقد واحد: الطرف يفتحه بدون كود */
  if (currentRoute().name === 'contract' && shareTokenOf()) { hideGate(); render(); return; }
  const { data } = await api('/api/session');
  if (data && data.authed) {
    hideGate();
    render();
    return;
  }
  showGate();
}

function shareTokenOf() {
  return new URLSearchParams(location.hash.split('?')[1] || '').get('t');
}

window.addEventListener('hashchange', () => (gate.hidden ? render() : boot()));
window.addEventListener('tageer:mode', paintMode);
window.addEventListener('tageer:unauthorized', () => showGate('انتهت الجلسة. ادخل بالكود للمتابعة.'));
window.addEventListener('DOMContentLoaded', boot);

/* ================================================================ الرئيسية */

async function renderHome() {
  document.title = 'تأجير — منصة توثيق عقود الإيجار';
  app.innerHTML = '<div class="loading">جارٍ تحميل البيانات…</div>';
  const { data } = await api('/api/summary');
  const s = data && data.ok ? data : { total: 0, active: 0, residential: 0, nonresidential: 0, fees: 0, recent: [] };
  const recent = Array.isArray(s.recent) ? s.recent : [];

  const recentHTML = recent.length
    ? `<div class="table-scroll has-cards"><table class="tbl">
        <thead><tr><th>الرقم المرجعي</th><th>النوع</th><th>المؤجر</th><th>المستأجر</th><th>العقار</th><th>المدة</th><th>الحالة</th></tr></thead>
        <tbody>${recent
          .map(
            (c) => `<tr>
              <td><a class="row-link" href="${contractHref(c)}">${refTag(c.ref)}</a>${localPill(c)}</td>
              <td><span class="pill ${c.contractType === 'residential' ? 'res' : 'nonres'}">${TYPE_LABEL[c.contractType]}</span></td>
              <td>${esc(c.landlord.name)}</td>
              <td>${esc(c.tenant.name)}</td>
              <td><div class="party"><span>${esc(c.property.city)}</span><small>${esc(c.property.address)}</small></div></td>
              <td><span class="date">${fmtDate(c.terms.startDate)}</span> — <span class="date">${fmtDate(c.terms.endDate)}</span></td>
              <td><span class="pill ${c.status}">${STATUS_LABEL[c.status]}</span></td>
            </tr>`
          )
          .join('')}
        </tbody>
      </table></div><div class="reg-cards">${recent.map(contractCard).join('')}</div>`
    : `<div class="empty">
        <div class="icon">◻</div>
        <h3>لا توجد عقود موثقة بعد</h3>
        <p>ابدأ بإنشاء أول عقد إيجار، وسيظهر هنا في السجل برقمه المرجعي.</p>
        <a class="btn btn-primary" href="#/new">إنشاء عقد جديد</a>
      </div>`;

  app.innerHTML = `
  <section class="hero">
    <div class="hero-copy">
      <h1>وثّق عقد الإيجار في دقائق</h1>
      <p>«تأجير» تسجّل بيانات عقد الإيجار بين المؤجر والمستأجر، وتصدر وثيقة عربية منظمة برقم مرجعي فريد، جاهزة للطباعة والحفظ بصيغة PDF ومشاركتها مع الطرفين.</p>
      <div class="hero-actions">
        <a class="btn btn-light" href="#/new">إنشاء عقد جديد</a>
        <a class="btn btn-outline-light" href="#/register">استعراض سجل العقود</a>
      </div>
    </div>
    <aside class="fee-panel">
      <h2>رسوم التوثيق</h2>
      <div class="hint">رسم ثابت لكل عقد، حسب نوعه</div>
      <div class="fee-row">
        <div class="label"><b>عقد إيجار سكني</b><small>شقة، فيلا، منزل</small></div>
        <div class="amount">100 <small>ج.م</small></div>
      </div>
      <div class="fee-row">
        <div class="label"><b>عقد إيجار غير سكني</b><small>محل، مكتب، مخزن، أرض</small></div>
        <div class="amount">200 <small>ج.م</small></div>
      </div>
      <div class="fee-note">التحصيل الإلكتروني غير مُفعّل في هذه النسخة: الرسوم معروضة فقط، ولا يتم تحصيل أي مبالغ.</div>
    </aside>
  </section>

  <section class="stats">
    <div class="stat"><span>إجمالي العقود الموثقة</span><strong>${s.total}</strong><small>عقدًا في السجل</small></div>
    <div class="stat"><span>عقود سارية</span><strong>${s.active}</strong><small>داخل مدة الإيجار</small></div>
    <div class="stat"><span>سكني / غير سكني</span><strong>${s.residential} / ${s.nonresidential}</strong><small>حسب نوع العقد</small></div>
    <div class="stat"><span>إجمالي الرسوم المستحقة</span><strong>${Number(s.fees || 0).toLocaleString('en-US')}</strong><small>جنيهًا مصريًا</small></div>
  </section>

  <div class="install-hint">
    <strong>على الموبايل:</strong>
    <span>التطبيق يعمل على أندرويد وآيفون من نفس الرابط. افتحه من متصفح الجهاز ثم اختر «إضافة إلى الشاشة الرئيسية» ليعمل كتطبيق مستقل.</span>
  </div>

  <section class="panel">
    <div class="panel-head">
      <div>
        <h2>أحدث العقود</h2>
        <div class="sub">آخر خمسة عقود أُنشئت على المنصة</div>
      </div>
      <a class="btn btn-ghost btn-sm" href="#/register">السجل الكامل</a>
    </div>
    ${recentHTML}
  </section>`;
}

/* ============================================================ عقد جديد */

function field(opts) {
  const key = opts.key;
  const id = 'f-' + key.replace(/\./g, '-');
  const label =
    opts.label +
    (opts.req ? '<span class="req">*</span>' : '') +
    (opts.opt ? ' <span class="opt">(اختياري)</span>' : '');
  const common = `id="${id}" name="${key}" ${opts.attrs || ''}`;
  let control;
  if (opts.type === 'select') {
    control = `<select ${common}>${opts.options
      .map((o) => `<option value="${esc(o.value)}"${o.value === opts.value ? ' selected' : ''}>${esc(o.text)}</option>`)
      .join('')}</select>`;
  } else if (opts.type === 'textarea') {
    control = `<textarea ${common} rows="${opts.rows || 3}" placeholder="${esc(opts.ph || '')}">${esc(opts.value || '')}</textarea>`;
  } else {
    control = `<input ${common} type="${opts.type || 'text'}" value="${esc(opts.value || '')}" placeholder="${esc(
      opts.ph || ''
    )}" ${opts.list ? `list="${opts.list}"` : ''}>`;
  }
  return `<div class="field${opts.span === 2 ? ' span-2' : ''}" data-field="${key}">
    <label for="${id}">${label}</label>
    ${control}
    ${opts.hint ? `<div class="help">${opts.hint}</div>` : ''}
  </div>`;
}

function partyFields(prefix, title, step) {
  return `
  <section class="card">
    <div class="card-head"><span class="step">${step}</span><h2>${title}</h2></div>
    <div class="card-body">
      <div class="grid">
        ${field({ key: prefix + '.name', label: 'الاسم بالكامل', req: true, ph: 'الاسم كما في بطاقة الرقم القومي' })}
        ${field({ key: prefix + '.nationalId', label: 'الرقم القومي', opt: true, ph: '14 رقمًا', attrs: 'inputmode="numeric" maxlength="20"' })}
        ${field({ key: prefix + '.phone', label: 'رقم الهاتف', req: true, ph: '01xxxxxxxxx', attrs: 'inputmode="tel"' })}
        ${field({ key: prefix + '.email', label: 'البريد الإلكتروني', opt: true, ph: 'name@example.com', attrs: 'dir="ltr"' })}
        ${field({ key: prefix + '.address', label: 'محل الإقامة', req: true, span: 2, ph: 'المحافظة، المدينة، الشارع، رقم العقار' })}
      </div>
    </div>
  </section>`;
}

function renderNew() {
  document.title = 'عقد جديد — تأجير';
  const today = Rules.today();
  const inYear = Rules.addDays(Rules.addMonths(today, 12), -1);

  app.innerHTML = `
  <div class="toolbar">
    <div class="left">
      <div>
        <div class="crumbs"><a href="#/">الرئيسية</a> / عقد جديد</div>
        <h1>إنشاء عقد إيجار</h1>
      </div>
    </div>
    <a class="btn btn-ghost btn-sm" href="#/register">سجل العقود</a>
  </div>

  <form class="form-layout" id="contract-form" novalidate>
    <div class="form-stack">
      <section class="card">
        <div class="card-head"><span class="step">١</span><h2>نوع العقد</h2></div>
        <div class="card-body">
          <div class="type-choice">
            <label class="type-card is-checked" data-type-card="residential">
              <input type="radio" name="contractType" value="residential" checked>
              <span class="t">عقد إيجار سكني</span>
              <span class="d">شقة أو فيلا أو منزل للسكن</span>
              <span class="f">رسوم التوثيق: 100 ج.م</span>
            </label>
            <label class="type-card" data-type-card="nonresidential">
              <input type="radio" name="contractType" value="nonresidential">
              <span class="t">عقد إيجار غير سكني</span>
              <span class="d">محل تجاري أو مكتب أو مخزن أو أرض</span>
              <span class="f">رسوم التوثيق: 200 ج.م</span>
            </label>
          </div>
        </div>
      </section>

      ${partyFields('landlord', 'بيانات المؤجر (الطرف الأول)', '٢')}
      ${partyFields('tenant', 'بيانات المستأجر (الطرف الثاني)', '٣')}

      <section class="card">
        <div class="card-head"><span class="step">٤</span><h2>العقار المؤجر</h2></div>
        <div class="card-body">
          <div class="grid">
            ${field({
              key: 'property.governorate',
              label: 'المحافظة',
              req: true,
              list: 'gov-list',
              ph: 'القاهرة',
            })}
            ${field({ key: 'property.city', label: 'المدينة أو الحي', req: true, ph: 'مصر الجديدة' })}
            ${field({ key: 'property.address', label: 'عنوان العقار', req: true, span: 2, ph: 'اسم الشارع والعلامة المميزة' })}
            ${field({ key: 'property.building', label: 'رقم العقار', opt: true, ph: '12' })}
            ${field({ key: 'property.floor', label: 'الدور', opt: true, ph: 'الثالث' })}
            ${field({ key: 'property.unit', label: 'رقم الوحدة', opt: true, ph: '5' })}
            ${field({
              key: 'property.type',
              label: 'نوع العقار',
              req: true,
              type: 'select',
              value: 'apartment',
              options: Object.keys(PTYPE).map((k) => ({ value: k, text: PTYPE[k] })),
            })}
            ${field({ key: 'property.area', label: 'المساحة (متر مربع)', req: true, ph: '120', attrs: 'inputmode="decimal"' })}
            ${field({ key: 'property.rooms', label: 'عدد الغرف', opt: true, ph: '3', attrs: 'inputmode="numeric"' })}
            <div class="field">
              <label>الفرش</label>
              <label class="checkline"><input type="checkbox" name="property.furnished"> العقار مؤثث</label>
            </div>
            ${field({
              key: 'property.description',
              label: 'وصف إضافي للعين',
              opt: true,
              type: 'textarea',
              span: 2,
              ph: 'أي تفاصيل تساعد على تحديد العين المؤجرة: التشطيب، المرافق، الملحقات…',
            })}
          </div>
          <datalist id="gov-list">${GOVERNORATES.map((g) => `<option value="${g}"></option>`).join('')}</datalist>
        </div>
      </section>

      <section class="card">
        <div class="card-head"><span class="step">٥</span><h2>المدة والأجرة</h2></div>
        <div class="card-body">
          <div class="grid">
            ${field({ key: 'terms.startDate', label: 'تاريخ بداية الإيجار', req: true, type: 'date', value: today })}
            ${field({ key: 'terms.endDate', label: 'تاريخ نهاية الإيجار', req: true, type: 'date', value: inYear })}
            ${field({ key: 'terms.rentAmount', label: 'قيمة الإيجار الشهرية (ج.م)', req: true, ph: '5000', attrs: 'inputmode="decimal"' })}
            ${field({
              key: 'terms.cycle',
              label: 'دورة السداد',
              req: true,
              type: 'select',
              value: 'monthly',
              options: Object.keys(CYCLE).map((k) => ({ value: k, text: CYCLE[k].label })),
            })}
            ${field({
              key: 'terms.paymentDay',
              label: 'أقصى يوم للسداد في الدورة',
              opt: true,
              ph: '5',
              hint: 'اتركه فارغًا ليكون السداد في بداية كل دورة.',
              attrs: 'inputmode="numeric"',
            })}
            ${field({
              key: 'terms.deposit',
              label: 'مبلغ التأمين (ج.م)',
              opt: true,
              ph: '5000',
              hint: 'مبلغ يُرد للمستأجر عند انتهاء العقد وتسليم العين.',
              attrs: 'inputmode="decimal"',
            })}
            ${field({
              key: 'terms.specialTerms',
              label: 'شروط خاصة',
              opt: true,
              type: 'textarea',
              span: 2,
              rows: 4,
              ph: 'أي اتفاق إضافي بين الطرفين: أعمال تشطيب، تجديد تلقائي، شرط بيع أو إدارة…',
            })}
          </div>
        </div>
      </section>
    </div>

    <aside class="side">
      <div class="side-card">
        <h3>ملخص العقد</h3>
        <div class="sum-row"><span>نوع العقد</span><b id="sum-type">سكني</b></div>
        <div class="sum-row"><span>الأجرة الشهرية</span><b id="sum-rent">—</b></div>
        <div class="sum-row"><span>المستحق كل دورة</span><b id="sum-inst">—</b></div>
        <div class="sum-row"><span>مدة العقد</span><b id="sum-dur">—</b></div>
        <div class="sum-total"><span>رسوم التوثيق</span><b id="sum-fee">100 ج.م</b></div>
      </div>
      <div class="tafqeet" id="sum-tafqeet">أدخل قيمة الإيجار لعرضها بالحروف داخل العقد.</div>
      <button class="btn btn-primary" type="submit" id="submit-btn">إنشاء العقد وإصدار الرقم المرجعي</button>
      <div class="side-note">بعد الإنشاء ستظهر وثيقة العقد كاملة برقمها المرجعي، ويمكنك طباعتها أو حفظها PDF. الرسوم معروضة فقط ولا تُحصّل في هذه النسخة.</div>
    </aside>
  </form>`;

  const form = document.getElementById('contract-form');
  const updateSide = () => {
    const type = form.querySelector('input[name="contractType"]:checked').value;
    const rent = Rules.amount(form.elements['terms.rentAmount'].value);
    const cycle = form.elements['terms.cycle'].value;
    const start = form.elements['terms.startDate'].value;
    const end = form.elements['terms.endDate'].value;
    document.getElementById('sum-type').textContent = TYPE_LABEL[type];
    document.getElementById('sum-rent').innerHTML = rent > 0 ? money(rent) : '—';
    document.getElementById('sum-inst').innerHTML = rent > 0 ? money(rent * CYCLE[cycle].months) : '—';
    document.getElementById('sum-dur').textContent = end > start ? Rules.durationText(start, end) : '—';
    document.getElementById('sum-fee').textContent = FEES[type] + ' ج.م';
    document.getElementById('sum-tafqeet').textContent =
      rent > 0 ? 'قيمة الإيجار بالحروف: ' + Tafqeet.amount(rent) : 'أدخل قيمة الإيجار لعرضها بالحروف داخل العقد.';
  };

  form.querySelectorAll('input[name="contractType"]').forEach((input) => {
    input.addEventListener('change', () => {
      form.querySelectorAll('.type-card').forEach((c) => c.classList.toggle('is-checked', c.dataset.typeCard === input.value));
      updateSide();
    });
  });
  /* إنشاء عقد من إعلان: تعبئة بيانات العقار والمعلن من الإعلان */
  const listingId = new URLSearchParams((location.hash.split('?')[1] || '')).get('listing');
  let listing = null;
  if (listingId) {
    try {
      const all = JSON.parse(localStorage.getItem('tageer.listings.v1') || '[]');
      listing = all.find((l) => l.id === listingId) || null;
    } catch (e) { listing = null; }
  }
  if (listing) { try {
    const put = (name, value) => {
      const el = form.elements[name];
      if (!el || value == null || value === '') return;
      if (el.length && !el.tagName) {
        const target = Array.from(el).find((r) => r.value === String(value));
        if (target) { target.checked = true; target.dispatchEvent(new Event('change', { bubbles: true })); }
        return;
      }
      el.value = String(value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const cycleMap = { monthly: 'monthly', quarterly: 'quarterly', yearly: 'annual' };
    /* خانة الإيجار شهرية: سعر الإعلان يُحوَّل إن قبل القسمة بلا كسور، وإلا تُترك فارغة */
    const per = { monthly: 1, quarterly: 3, yearly: 12 }[listing.period || 'monthly'];
    const piasters = Math.round(Number(listing.price) * 100);
    const monthly = per && piasters % per === 0 ? piasters / per / 100 : '';
    const PERIOD = { quarterly: 'ربع سنوي', yearly: 'سنوي', weekly: 'أسبوعي', daily: 'يومي' };
    put('contractType', ['shop', 'office', 'warehouse', 'land'].includes(listing.type) ? 'nonresidential' : 'residential');
    put('landlord.phone', listing.phone);
    put('property.governorate', listing.governorate);
    put('property.city', listing.city);
    put('property.floor', listing.floor);
    put('property.description', listing.description);
    put('property.type', PTYPE[listing.type] ? listing.type : 'apartment');
    put('property.area', listing.area);
    put('property.rooms', listing.rooms);
    put('terms.rentAmount', monthly);
    put('terms.cycle', cycleMap[listing.period] || 'monthly');
    if (listing.furnished && listing.furnished !== 'no') {
      const cb = form.elements['property.furnished'];
      if (cb) { cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true })); }
    }
    const note = document.createElement('div');
    note.className = 'from-listing-note';
    note.innerHTML = 'هذا العقد مرتبط بالإعلان <b dir="ltr">' + esc(listing.id) + '</b> — ' + (PTYPE[listing.type] || '') + ' في ' + esc(listing.city) + '. راجع البيانات وأكمل عنوان العقار واسم المؤجر والبيانات الناقصة.' +
      (PERIOD[listing.period] ? '<br>سعر الإعلان ' + PERIOD[listing.period] + ': ' + moneyText(listing.price) + '. ' + (monthly ? 'حُوِّل إلى ' + moneyText(monthly) + ' شهريًا؛ راجعه.' : 'اكتب الإيجار الشهري المتفق عليه.') : '');
    form.insertBefore(note, form.firstChild);
  } catch (e) { console.error(e); } }

  form.addEventListener('input', updateSide);
  form.addEventListener('change', updateSide);
  updateSide();

  /* إعادة المحاولة بنفس البيانات تعيد نفس العقد، ولا تُنشئ عقدًا ثانيًا */
  let attempt = { body: '', id: '' };
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    clearErrors(form);
    const payload = collectForm(form);
    if (listingId) payload.listingId = listingId;
    const { errors } = Rules.clean(payload);
    if (Object.keys(errors).length) return showErrors(form, errors);
    const body = JSON.stringify(payload);
    if (attempt.body !== body) attempt = { body, id: Date.now().toString(36) + Math.random().toString(36).slice(2, 10) };
    payload.requestId = attempt.id;
    const btn = document.getElementById('submit-btn');
    btn.disabled = true;
    btn.textContent = 'جارٍ إنشاء العقد…';
    const { status, data } = await api('/api/contracts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    btn.disabled = false;
    btn.textContent = 'إنشاء العقد وإصدار الرقم المرجعي';
    if ((status === 201 || status === 200) && data.ok) {
      if (listingId) markListingRented(listingId, data.contract.ref);
      toast('تم إنشاء العقد. الرقم المرجعي: ' + data.contract.ref);
      location.hash = '#/contract/' + encodeURIComponent(data.contract.ref) + '?' + (data.contract.local && window.TageerApi.configured ? 'local=1&' : '') + 'created=1';
      return;
    }
    if (status === 401) return;
    showErrors(form, (!Array.isArray(data.errors) && data.errors) || { _: data.error || 'تعذر إنشاء العقد. حاول مرة أخرى.' });
  });
}

/* تحويل الإعلان إلى «مؤجر» بعد التعاقد عليه */
function markListingRented(listingId, ref) {
  try {
    const key = 'tageer.listings.v1';
    const all = JSON.parse(localStorage.getItem(key) || '[]');
    const i = all.findIndex((l) => l.id === listingId);
    if (i < 0) return;
    all[i] = Object.assign({}, all[i], { status: 'rented', rentedAt: new Date().toISOString(), contractRef: ref });
    localStorage.setItem(key, JSON.stringify(all));
  } catch (e) {}
}

function collectForm(form) {
  const out = {};
  const set = (path, value) => {
    const parts = path.split('.');
    let cur = out;
    for (let i = 0; i < parts.length - 1; i++) {
      cur[parts[i]] = cur[parts[i]] || {};
      cur = cur[parts[i]];
    }
    cur[parts[parts.length - 1]] = value;
  };
  Array.from(form.elements).forEach((el) => {
    if (!el.name) return;
    if (el.type === 'checkbox') return set(el.name, el.checked);
    if (el.type === 'radio') return el.checked ? set(el.name, el.value) : null;
    return set(el.name, el.value);
  });
  return out;
}

function clearErrors(form) {
  form.querySelectorAll('.field.invalid').forEach((f) => f.classList.remove('invalid'));
  form.querySelectorAll('.field .err').forEach((e) => e.remove());
}

function showErrors(form, errors) {
  const keys = Object.keys(errors || {});
  let first = null;
  keys.forEach((key) => {
    if (key === '_') return;
    const wrap = form.querySelector('[data-field="' + key + '"]');
    if (!wrap) return;
    wrap.classList.add('invalid');
    const div = document.createElement('div');
    div.className = 'err';
    div.textContent = errors[key];
    wrap.appendChild(div);
    if (!first) first = wrap;
  });
  toast((errors && errors._) || (first ? 'راجع الحقول المحددة بالأحمر.' : errors[keys[0]]));
  if (first) {
    first.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const input = first.querySelector('input, select, textarea');
    if (input) input.focus({ preventScroll: true });
  }
}

/* ================================================================ السجل */

let registerState = { q: '', type: 'all' };
let searchTimer = null;

async function renderRegister() {
  document.title = 'سجل العقود — تأجير';
  app.innerHTML = `
  <div class="toolbar">
    <div class="left">
      <div>
        <div class="crumbs"><a href="#/">الرئيسية</a> / سجل العقود</div>
        <h1>سجل العقود</h1>
      </div>
    </div>
    <a class="btn btn-primary btn-sm" href="#/new">عقد جديد</a>
  </div>
  <div id="device-box"></div>
  <section class="panel">
    <div class="panel-head">
      <div class="searchbar">
        <input type="search" id="q" placeholder="ابحث بالرقم المرجعي أو اسم أحد الطرفين أو العقار" value="${esc(registerState.q)}" aria-label="بحث">
        <div class="chips" id="chips">
          <button class="chip${registerState.type === 'all' ? ' is-on' : ''}" data-type="all" type="button">الكل</button>
          <button class="chip${registerState.type === 'residential' ? ' is-on' : ''}" data-type="residential" type="button">سكني</button>
          <button class="chip${registerState.type === 'nonresidential' ? ' is-on' : ''}" data-type="nonresidential" type="button">غير سكني</button>
        </div>
      </div>
      <div class="sub" id="count-line">…</div>
    </div>
    <div id="register-body"><div class="loading">جارٍ تحميل السجل…</div></div>
  </section>`;

  const input = document.getElementById('q');
  input.addEventListener('input', () => {
    registerState.q = input.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(loadRegisterBody, 220);
  });
  document.getElementById('chips').addEventListener('click', (ev) => {
    const btn = ev.target.closest('.chip');
    if (!btn) return;
    registerState.type = btn.dataset.type;
    document.querySelectorAll('#chips .chip').forEach((c) => c.classList.toggle('is-on', c === btn));
    loadRegisterBody();
  });
  loadRegisterBody();
}

/* عقود هذا الجهاز: رفعها إلى السجل إن كان متاحًا، ونسخة احتياطية منها */
function paintDeviceBox() {
  const box = document.getElementById('device-box');
  if (!box) return;
  const count = window.TageerApi.localContracts().length;
  const shared = window.TageerApi.shared();
  const pending = shared ? window.TageerApi.pending().length : 0;
  if (shared && !count) { box.innerHTML = ''; return; }
  const lead = !shared
    ? 'العقود تُحفظ على هذا الجهاز وفي هذا المتصفح فقط. مسح بيانات المتصفح يحذفها، فاحتفظ بنسخة احتياطية.'
    : pending
      ? 'على هذا الجهاز ' + pending + ' من العقود لم تُرفع إلى السجل المشترك بعد.'
      : 'على هذا الجهاز عقود بأرقام قديمة قد تتكرر بين الأجهزة، فلا تُرفع إلى السجل. احتفظ بنسخة احتياطية منها.';
  box.innerHTML = `<section class="panel device-box"><p>${lead}</p><div class="device-actions">
    ${pending ? '<button class="btn btn-primary btn-sm" id="dev-upload" type="button">رفع العقود إلى السجل</button>' : ''}
    ${count ? '<button class="btn btn-ghost btn-sm" id="dev-export" type="button">تنزيل نسخة احتياطية</button>' : ''}
    <label class="btn btn-ghost btn-sm">استعادة نسخة<input id="dev-import" type="file" accept="application/json,.json" hidden></label>
  </div></section>`;
  const on = (id, type, fn) => { const el = document.getElementById(id); if (el) el.addEventListener(type, fn); };
  on('dev-export', 'click', () => toast('نُزّلت نسخة من ' + Records.exportBackup() + ' عقد. الملف يحوي بيانات الأطراف، فاحفظه في مكان آمن.'));
  on('dev-import', 'change', async (ev) => {
    try {
      const res = await Records.importBackup(ev.target.files[0]);
      toast('أُضيف ' + res.added + ' عقد' + (res.skipped ? '، وتُرك ' + res.skipped + ' موجود من قبل أو غير صالح.' : '.'));
      loadRegisterBody();
    } catch (e) { toast(e.message); ev.target.value = ''; }
  });
  on('dev-upload', 'click', async (ev) => {
    ev.target.disabled = true;
    const res = await Records.upload();
    toast(res.errors.length ? 'رُفع ' + res.done + '، وتعذر رفع: ' + res.errors[0] : 'رُفع ' + res.done + ' عقد إلى السجل المشترك.');
    loadRegisterBody();
  });
}

async function loadRegisterBody() {
  const body = document.getElementById('register-body');
  const countLine = document.getElementById('count-line');
  if (!body) return;
  const asked = registerState.q;
  const { data } = await api('/api/contracts?q=' + encodeURIComponent(asked));
  if (asked !== registerState.q) return;
  paintDeviceBox();
  if (!data || !data.ok) {
    body.innerHTML = '<div class="empty"><h3>تعذر تحميل السجل</h3><p>' + esc((data && data.error) || 'تأكد أن الخادم يعمل.') + '</p></div>';
    return;
  }
  let list = data.contracts || [];
  if (registerState.type !== 'all') list = list.filter((c) => c.contractType === registerState.type);

  if (countLine) {
    countLine.textContent = list.length
      ? 'عدد العقود: ' + list.length + (registerState.q ? ' — نتائج البحث عن «' + registerState.q + '»' : '')
      : '';
  }

  if (!list.length) {
    body.innerHTML = registerState.q || registerState.type !== 'all'
      ? `<div class="empty"><div class="icon">⌕</div><h3>لا توجد عقود مطابقة</h3><p>جرّب رقمًا مرجعيًا آخر، أو اسمًا مختلفًا، أو أزل التصفية.</p></div>`
      : `<div class="empty"><div class="icon">◻</div><h3>السجل فارغ</h3><p>لم يُنشأ أي عقد بعد على هذه النسخة من المنصة.</p><a class="btn btn-primary" href="#/new">إنشاء عقد جديد</a></div>`;
    return;
  }

  body.innerHTML = `<div class="table-scroll has-cards"><table class="tbl">
    <thead><tr>
      <th>الرقم المرجعي</th><th>النوع</th><th>المؤجر</th><th>المستأجر</th><th>العقار</th>
      <th>من — إلى</th><th>الأجرة الشهرية</th><th>الحالة</th><th>الرسوم</th>
    </tr></thead>
    <tbody>${list
      .map(
        (c) => `<tr>
          <td><a class="row-link" href="${contractHref(c)}">${refTag(c.ref)}</a>${localPill(c)}</td>
          <td><span class="pill ${c.contractType === 'residential' ? 'res' : 'nonres'}">${TYPE_LABEL[c.contractType]}</span></td>
          <td>${esc(c.landlord.name)}</td>
          <td>${esc(c.tenant.name)}</td>
          <td><div class="party"><span>${esc(c.property.city)} — ${esc(PTYPE[c.property.type] || '')}</span><small>${esc(c.property.address)}</small></div></td>
          <td><span class="date">${fmtDate(c.terms.startDate)}</span><br><small class="date">${fmtDate(c.terms.endDate)}</small></td>
          <td>${money(c.terms.rentAmount)}</td>
          <td><span class="pill ${c.status}">${STATUS_LABEL[c.status]}</span></td>
          <td>${money(c.fee)}</td>
        </tr>`
      )
      .join('')}</tbody>
  </table></div><div class="reg-cards">${list.map(contractCard).join('')}</div>`;
}

/* =============================================================== الوثيقة */

async function renderContract(ref) {
  app.innerHTML = '<div class="loading">جارٍ تحميل العقد…</div>';
  const shareToken = shareTokenOf();
  const isLocal = new URLSearchParams(location.hash.split('?')[1] || '').get('local');
  const qs = shareToken ? '?share=' + encodeURIComponent(shareToken) : isLocal ? '?local=1' : '';
  const { status, data } = await api('/api/contracts/' + encodeURIComponent(ref) + qs);
  if (!data || !data.ok) {
    document.title = 'عقد غير موجود — تأجير';
    app.innerHTML = `<div class="panel"><div class="empty"><div class="icon">؟</div>
      <h3>${status === 404 ? 'لا يوجد عقد بهذا الرقم المرجعي' : 'تعذر تحميل العقد'}</h3>
      <p>${esc(data && (data.error || '')) || 'تأكد من الرقم المرجعي أو ارجع إلى السجل.'}</p>
      <a class="btn btn-primary" href="#/register">الرجوع إلى السجل</a></div></div>`;
    return;
  }
  const c = data.contract;
  document.title = 'عقد ' + c.ref + ' — تأجير';

  app.innerHTML = `
  <div class="toolbar">
    <div class="left">
      <div>
        <div class="crumbs"><a href="#/register">سجل العقود</a> / ${esc(c.ref)}</div>
        <h1>وثيقة العقد ${refTag(c.ref)}</h1>
      </div>
    </div>
    <div class="left">
      <button class="btn btn-primary" id="print-btn" type="button">طباعة / حفظ PDF</button>
      <button class="btn btn-ghost" id="copy-btn" type="button">نسخ الرقم المرجعي</button>
      <button class="btn btn-ghost" id="share-btn" type="button" hidden>رابط مشاركة للطرف</button>
      <a class="btn btn-ghost" href="#/register">السجل</a>
    </div>
  </div>
  <div class="print-hint">
    <span>في نافذة الطباعة اختر الوجهة «حفظ كملف PDF» ثم اضغط «حفظ». حجم الورق A4.</span>
  </div>
  <div class="sheet-scroll">
    <article class="sheet" id="sheet">${docHTML(c)}</article>
  </div>`;

  /* رابط قراءة فقط للطرف: لعقود السجل المشترك وحدها */
  const shareBtn = document.getElementById('share-btn');
  shareBtn.hidden = !window.TageerApi.shared() || !!shareToken || !!c.local;
  shareBtn.addEventListener('click', async () => {
    const { data: d } = await api('/api/contracts/' + encodeURIComponent(c.ref) + '/share', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    if (!d.ok) return toast(d.error || 'تعذر إنشاء رابط المشاركة.');
    const url = location.origin + location.pathname + '#/contract/' + c.ref + '?t=' + d.token;
    try { await navigator.clipboard.writeText(url); toast('تم نسخ رابط العقد. يفتح بدون كود لكل من يصله، لمدة 90 يومًا.'); }
    catch (e) { window.prompt('رابط العقد للطرف:', url); }
  });

  document.getElementById('print-btn').addEventListener('click', () => window.print());
  document.getElementById('copy-btn').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(c.ref);
      toast('تم نسخ الرقم المرجعي: ' + c.ref);
    } catch (err) {
      toast('الرقم المرجعي: ' + c.ref);
    }
  });

  if (/created=1/.test(location.hash)) {
    history.replaceState(null, '', location.pathname + contractHref(c));
  }
}

function docHTML(c) {
  const t = c.terms;
  const p = c.property;
  const L = c.landlord;
  const T = c.tenant;
  const typeLabel = TYPE_LABEL[c.contractType];
  const cycle = CYCLE[t.cycle] || CYCLE.monthly;
  const installment = Rules.round2(Rules.amount(t.rentAmount) * cycle.months);
  const createdISO = Rules.cairoDate(c.createdAt);
  const purpose = c.contractType === 'residential' ? 'السكني' : 'غير السكني';
  const paymentPhrase = t.paymentDay
    ? 'في موعد أقصاه يوم ' + esc(Rules.latin(t.paymentDay)) + ' من كل دورة'
    : 'في بداية كل دورة';

  const partyRows = (o) => {
    const rows = [];
    rows.push(['الاسم', esc(o.name)]);
    if (o.nationalId) rows.push(['الرقم القومي', '<span class="num">' + esc(o.nationalId) + '</span>']);
    rows.push(['محل الإقامة', esc(o.address)]);
    rows.push(['رقم الهاتف', '<span class="num" dir="ltr">' + esc(o.phone) + '</span>']);
    if (o.email) rows.push(['البريد الإلكتروني', '<span dir="ltr">' + esc(o.email) + '</span>']);
    return rows.map((r) => `<tr><th>${r[0]}</th><td>${r[1]}</td></tr>`).join('');
  };

  const propertyRows = [];
  propertyRows.push(['المحافظة', esc(p.governorate)]);
  propertyRows.push(['المدينة / الحي', esc(p.city)]);
  propertyRows.push(['العنوان', esc(p.address)]);
  if (p.building) propertyRows.push(['رقم العقار', esc(p.building)]);
  if (p.floor) propertyRows.push(['الدور', esc(p.floor)]);
  if (p.unit) propertyRows.push(['رقم الوحدة', esc(p.unit)]);
  propertyRows.push(['نوع العقار', PTYPE[p.type] || esc(p.type)]);
  propertyRows.push(['المساحة', '<span class="num">' + Rules.money(Rules.amount(p.area)) + '</span> متر مربع']);
  if (p.rooms) propertyRows.push(['عدد الغرف', '<span class="num">' + esc(p.rooms) + '</span>']);
  propertyRows.push(['الفرش', p.furnished === true || p.furnished === 'yes' ? 'مؤثث' : 'غير مؤثث']);

  return `
  <header class="doc-head">
    <div class="doc-brand">
      <svg viewBox="0 0 40 40" aria-hidden="true">
        <rect x="0" y="0" width="40" height="40" rx="11" fill="#0d5c54"/>
        <path d="M13 10.5h9.5L29 17v12.5a2 2 0 0 1-2 2H13a2 2 0 0 1-2-2V12.5a2 2 0 0 1 2-2z" fill="#ffffff"/>
        <path d="M22.5 10.5V17H29" fill="#cfe9e4"/>
        <path d="M15.5 21.5h8M15.5 25.5h5.5" stroke="#0d5c54" stroke-width="1.7" stroke-linecap="round"/>
      </svg>
      <div class="txt"><b>تأجير</b><small>منصة توثيق عقود الإيجار</small></div>
    </div>
    <div class="doc-ref">
      <span>الرقم المرجعي للعقد</span>
      <b>${esc(c.ref)}</b>
      <i>تاريخ الإصدار: ${fmtDate(createdISO)}</i>
    </div>
  </header>

  <h1 class="doc-title">عقد إيجار ${esc(typeLabel)}</h1>
  <div class="doc-subtitle">صادرة عن منصة «تأجير» لتسجيل بيانات العقد — رقم ${esc(c.ref)}</div>

  <p class="doc-lead">إنه في يوم ${Rules.dayName(createdISO)} الموافق ${fmtDateNum(createdISO)}م، تحرر هذا العقد بين كل من:</p>

  <div class="party-block">
    <h3>الطرف الأول — المؤجر</h3>
    <div class="kv-wrap"><table class="kv">${partyRows(L)}</table></div>
  </div>

  <div class="party-block">
    <h3>الطرف الثاني — المستأجر</h3>
    <div class="kv-wrap"><table class="kv">${partyRows(T)}</table></div>
  </div>

  <p class="doc-lead">وقد اتفق الطرفان على ما يلي:</p>

  <div class="clause">
    <h3>البند الأول — أطراف العقد</h3>
    <p>يُقر الطرفان بأنهما أتمّا أهليتهما القانونية للتعاقد، وأن جميع البيانات المدونة في هذا العقد صحيحة وعلى مسؤوليتهما، وأنهما قبلا ما ورد فيه قبولًا نهائيًا.</p>
  </div>

  <div class="clause">
    <h3>البند الثاني — العين المؤجرة</h3>
    <p>يؤجر الطرف الأول إلى الطرف الثاني العين المبينة بياناتها فيما يلي:</p>
    <div class="kv-wrap"><table class="kv">${propertyRows.map((r) => `<tr><th>${r[0]}</th><td>${r[1]}</td></tr>`).join('')}</table></div>
    ${p.description ? `<p class="as-typed">وصف إضافي: ${esc(p.description)}</p>` : ''}
    <p>وقد عاين الطرف الثاني العين المؤجرة معاينة تامة نافية للجهالة وقبلها على حالتها.</p>
  </div>

  <div class="clause">
    <h3>البند الثالث — الغرض من الإيجار</h3>
    <p>تُخصص العين المؤجرة للاستعمال ${purpose}، ولا يجوز تغيير هذا الغرض أو استعمال العين في غير ما خُصصت له إلا بموافقة كتابية من الطرف الأول.</p>
  </div>

  <div class="clause">
    <h3>البند الرابع — مدة الإيجار</h3>
    <p>مدة الإيجار ${Rules.durationText(t.startDate, t.endDate)}، تبدأ من ${fmtDate(t.startDate)} وتنتهي في ${fmtDate(t.endDate)}. ويلتزم الطرف الثاني بإخلاء العين في نهاية المدة ما لم يتفق الطرفان كتابةً على التجديد.</p>
  </div>

  <div class="clause">
    <h3>البند الخامس — الأجرة ومواعيد سدادها</h3>
    <p>الأجرة الشهرية المتفق عليها ${moneyText(t.rentAmount)} (${Tafqeet.amount(Rules.amount(t.rentAmount))})، ${
    cycle.months === 1
      ? 'وتُسدد شهريًا ' + paymentPhrase.replace('كل دورة', 'كل شهر')
      : 'وتُسدد ' + cycle.adv + ' بمبلغ ' + moneyText(installment) + ' عن كل دورة، وذلك ' + paymentPhrase
  }.</p>
    <p>ويُعد التأخير في سداد الأجرة عن الموعد المتفق عليه إخلالًا بهذا العقد، ويتفق الطرفان على طريقة السداد المناسبة بينهما.</p>
  </div>

  <div class="clause">
    <h3>البند السادس — مبلغ التأمين</h3>
    ${
      Rules.amount(t.deposit) > 0
        ? `<p>سدد الطرف الثاني للطرف الأول مبلغ تأمين وقدره ${moneyText(t.deposit)} (${Tafqeet.amount(Rules.amount(t.deposit))})، ويُرد هذا المبلغ إلى الطرف الثاني عند انتهاء العقد وتسليم العين خالية من الأضرار وبعد سداد ما قد يستحق عليه من مبالغ.</p>`
        : '<p>لم يُتفق على مبلغ تأمين في هذا العقد.</p>'
    }
  </div>

  <div class="clause">
    <h3>البند السابع — التزامات الطرف الثاني (المستأجر)</h3>
    <ol>
      <li>سداد الأجرة في المواعيد المتفق عليها.</li>
      <li>استعمال العين في الغرض المخصص لها وعدم تغييره.</li>
      <li>عدم تأجير العين من الباطن أو التنازل عنها للغير دون موافقة كتابية من الطرف الأول.</li>
      <li>الحفاظ على العين وعدم إجراء تعديلات جوهرية عليها دون موافقة كتابية.</li>
      <li>سداد مقابل المرافق والخدمات (الكهرباء والمياه والغاز وغيرها) عن مدة الإيجار.</li>
      <li>إجراء أعمال الصيانة البسيطة والمعتادة، وإخطار الطرف الأول بأي تلف أو عيب يحتاج إلى إصلاح.</li>
      <li>تمكين الطرف الأول من معاينة العين في الأوقات المناسبة بعد إخطاره.</li>
    </ol>
  </div>

  <div class="clause">
    <h3>البند الثامن — التزامات الطرف الأول (المؤجر)</h3>
    <ol>
      <li>تسليم العين صالحة للانتفاع بالغرض المتفق عليه في تاريخ بدء الإيجار.</li>
      <li>سداد الضرائب والرسوم المقررة على العين طوال مدة الإيجار.</li>
      <li>إجراء الإصلاحات الجسيمة التي لا تُعد من واجبات المستأجر.</li>
      <li>عدم التعرض للطرف الثاني في انتفاعه بالعين.</li>
    </ol>
  </div>

  <div class="clause">
    <h3>البند التاسع — شروط خاصة</h3>
    <p class="as-typed">${t.specialTerms ? esc(t.specialTerms) : 'لا توجد شروط خاصة إضافية في هذا العقد.'}</p>
  </div>

  <div class="clause">
    <h3>البند العاشر — أحكام عامة</h3>
    <ol>
      <li>لا يُعدل هذا العقد إلا باتفاق كتابي موقّع من الطرفين.</li>
      <li>تُعد الإخطارات بين الطرفين صحيحة إذا أُرسلت إلى أرقام الهواتف أو العناوين المدونة في هذا العقد.</li>
      <li>يخضع هذا العقد لأحكام القانون المدني المصري والقوانين المنظمة لإيجار الأماكن السارية، ويختص بنظر أي نزاع ينشأ عنه المحكمة المختصة.</li>
      <li>حُرر هذا العقد من نسختين بيد كل طرف نسخة للعمل بموجبها عند اللزوم.</li>
    </ol>
  </div>

  <div class="clause">
    <h3>البند الحادي عشر — توثيق المنصة</h3>
    <p>أُصدر هذا العقد عبر منصة «تأجير» لتوثيق عقود الإيجار، ودُونت بياناته كما أدخلها الطرفان. وتوثيق المنصة لا يُغني عن التسجيل الرسمي للعقد لدى مصلحة الشهر العقاري، ولا تُعد المنصة طرفًا في العقد ولا جهة استشارية قانونية.</p>
  </div>

  <div class="doc-end">
  <div class="signatures">
    <div class="sign-box"><b>الطرف الأول — المؤجر</b><span>${esc(L.name)}</span><span class="line">التوقيع</span></div>
    <div class="sign-box"><b>الطرف الثاني — المستأجر</b><span>${esc(T.name)}</span><span class="line">التوقيع</span></div>
    <div class="sign-box"><b>شاهد</b><span>الاسم والتوقيع</span><span class="line">التوقيع</span></div>
  </div>

  <footer class="doc-foot">
    <div class="row">
      <span>الرقم المرجعي: <b dir="ltr" style="font-family:ui-monospace,Menlo,Consolas,monospace">${esc(c.ref)}</b></span>
      <span>تاريخ الإصدار: ${fmtDateNum(createdISO)}</span>
      <span>رسوم التوثيق: ${esc(c.fee)} ج.م (عقد ${typeLabel})</span>
    </div>
    <div class="disclaimer">هذه الوثيقة صادرة عن منصة «تأجير» وتسجّل بيانات العقد كما أدخلها الطرفان. التحصيل الإلكتروني للرسوم غير مُفعّل في هذه النسخة، والرسوم المبينة هي المستحقة عن التوثيق.</div>
  </footer>
  </div>`;
}

/* عودة الشبكة: نعيد فحص السجل فورًا بدل انتظار الطلب التالي */
window.addEventListener('online', () => window.TageerApi.recheck());

/* تسجيل عامل الخدمة: يعمل على https أو على localhost فقط (شرط المتصفحات) */
if ('serviceWorker' in navigator) {
  const secureContext = location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname);
  if (secureContext) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    });
  }
}
