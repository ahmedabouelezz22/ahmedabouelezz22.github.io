/* سجلات العقد: المدفوعات والإخطارات ومحاضر التسليم، والنسخة الاحتياطية للجهاز ورفع عقوده إلى السجل.
   القاعدة: لا يُعلن نجاح أي حفظ قبل أن يتم فعلًا، وتعذّر القراءة لا يُعرض كأنه «لا توجد بيانات». */
(function () {
  'use strict';
  var R = window.TageerRules, Api = window.TageerApi;
  var PAY = 'tageer.payments.v1';
  var KINDS = {
    notices: { key: 'tageer.notices.v1', prefix: 'NTC', one: 'notice' },
    handovers: { key: 'tageer.terminations.v1', prefix: 'HND', one: 'handover' },
  };
  var FULL = 'لم يُحفظ: مساحة التخزين في المتصفح ممتلئة أو محظورة.';

  function read(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { throw new Error(FULL); } }

  async function call(path, body) {
    var r = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
    var d = await r.json().catch(function () { return {}; });
    if (!r.ok || !d.ok) throw new Error(d.error || 'تعذر الاتصال بالسجل.');
    return d;
  }
  function contracts() { return call('/api/contracts').then(function (d) { return d.contracts || []; }); }
  function sub(c, kind) { return '/api/contracts/' + encodeURIComponent(c.ref) + '/' + kind; }
  function shared(c) { return Api.shared() && !c.local; }

  /* ---------------- المدفوعات ---------------- */
  /* يعيد لكل عقد (بترتيب القائمة) { paid: {تاريخ القسط: تاريخ السداد}, unsynced: {…} } */
  function payments(list) {
    var mine = read(PAY, {}), localRefs = {};
    Api.localContracts().forEach(function (c) { localRefs[c.ref] = true; });
    return Promise.all(list.map(async function (c) {
      if (!shared(c)) return { paid: Object.assign({}, mine[c.ref]), unsynced: {} };
      var d = await call(sub(c, 'payments')), paid = {}, unsynced = {};
      d.payments.forEach(function (p) { if (p.paid_at) paid[p.due] = p.paid_at; });
      if (!localRefs[c.ref]) Object.keys(mine[c.ref] || {}).forEach(function (due) { if (!paid[due]) { paid[due] = mine[c.ref][due]; unsynced[due] = true; } });
      return { paid: paid, unsynced: unsynced };
    }));
  }
  /* paidOn = تاريخ السداد، أو null لإلغاء تسجيل السداد */
  async function setPaid(c, row, paidOn) {
    if (shared(c)) {
      await call(sub(c, 'payments'), { due: row.due, amount: row.amount, paid: !!paidOn, paidAt: paidOn || undefined });
      if (!paidOn && row.legacyDue !== row.due) await call(sub(c, 'payments'), { due: row.legacyDue, amount: row.amount, paid: false });
    }
    var all = read(PAY, {}), m = all[c.ref] || {};
    if (shared(c) && !m[row.due] && !m[row.legacyDue]) return;
    delete m[row.due]; delete m[row.legacyDue];
    if (paidOn && !shared(c)) m[row.due] = paidOn;
    all[c.ref] = m;
    write(PAY, all);
  }

  /* ---------------- الإخطارات والمحاضر ---------------- */
  async function issue(kind, c, rec) {
    var k = KINDS[kind];
    if (shared(c)) return (await call(sub(c, kind), rec))[k.one];
    var all = read(k.key, []), head = k.prefix + '-' + R.today().slice(0, 4) + '-' + Api.deviceId() + '-';
    var last = all.reduce(function (n, x) { return String(x.serial).indexOf(head) === 0 ? Math.max(n, Number(x.serial.slice(head.length)) || 0) : n; }, 0);
    var saved = Object.assign({ serial: head + String(last + 1).padStart(4, '0'), ref: c.ref }, rec);
    if (kind === 'handovers') saved.net = netOf(rec);
    all.unshift(saved);
    write(k.key, all);
    return saved;
  }
  function netOf(n) { return R.round2(R.amount(n.deposit) - R.amount(n.unpaid) - R.amount(n.damages)); }
  async function log(kind, list) {
    var remote = list.filter(shared);
    var groups = await Promise.all(remote.map(function (c) { return call(sub(c, kind)); }));
    var rows = groups.reduce(function (a, d) { return a.concat(d[kind]); }, []);
    read(KINDS[kind].key, []).forEach(function (n) { rows.push(Object.assign({}, n, { net: n.net == null ? netOf(n) : n.net, device: Api.shared() })); });
    return rows.sort(function (a, b) { return String(b.at).localeCompare(String(a.at)) || String(b.serial).localeCompare(String(a.serial)); });
  }

  /* ---------------- رفع عقود الجهاز إلى السجل ---------------- */
  async function upload() {
    var done = 0, errors = [];
    for (var c of Api.pending()) {
      try {
        await call('/api/contracts', Object.assign({}, c, { requestId: c.requestId || c.ref }));
        var mine = read(PAY, {}), due = mine[c.ref] || {}, rows = R.schedule(c);
        for (var d of Object.keys(due)) {
          var row = rows.filter(function (r) { return r.due === d || r.legacyDue === d; })[0];
          await call(sub(c, 'payments'), { due: row ? row.due : d, amount: row ? row.amount : 0, paid: true, paidAt: due[d] });
        }
        /* لا يُحذف من الجهاز إلا بعد وصول العقد ومدفوعاته كاملة */
        if (!Api.removeLocal(c.ref)) throw new Error(FULL);
        delete mine[c.ref]; write(PAY, mine);
        done++;
      } catch (e) { errors.push(c.ref + ': ' + e.message); }
    }
    return { done: done, errors: errors };
  }

  /* ---------------- نسخة احتياطية من هذا الجهاز ---------------- */
  function exportBackup() {
    var data = { app: 'tageer', version: 1, exportedAt: new Date().toISOString(), contracts: Api.localContracts(), payments: read(PAY, {}), notices: read(KINDS.notices.key, []), handovers: read(KINDS.handovers.key, []) };
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
    a.download = 'tageer-backup-' + R.today() + '.json';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000);
    return data.contracts.length;
  }
  /* الاستعادة تضيف الناقص فقط، ولا تستبدل عقدًا موجودًا */
  async function importBackup(file) {
    var d;
    try { d = JSON.parse(await file.text()); } catch (e) { d = null; }
    if (!d || d.app !== 'tageer' || !Array.isArray(d.contracts)) throw new Error('هذا الملف ليس نسخة احتياطية من «تأجير».');
    var had = {};
    Api.localContracts().forEach(function (c) { had[c.ref] = true; });
    var res = Api.addLocal(d.contracts), pay = read(PAY, {});
    d.contracts.forEach(function (c) { if (c && !had[c.ref] && d.payments && d.payments[c.ref]) pay[c.ref] = d.payments[c.ref]; });
    write(PAY, pay);
    Object.keys(KINDS).forEach(function (k) {
      var all = read(KINDS[k].key, []), extra = (Array.isArray(d[k]) ? d[k] : []).filter(function (n) { return n && !all.some(function (x) { return x.serial === n.serial && x.ref === n.ref; }); });
      if (extra.length) write(KINDS[k].key, all.concat(extra));
    });
    return res;
  }

  /* رسالة تعذّر موحدة: تختلف بوضوح عن «لا توجد عقود» */
  function failBox(err) {
    return '<div class="panel"><div class="empty"><h3>تعذر تحميل البيانات</h3><p>' + R.esc((err && err.message) || '') + '</p><button class="btn btn-ghost" type="button" onclick="render()">إعادة المحاولة</button></div></div>';
  }

  window.TageerRecords = {
    contracts: contracts, payments: payments, setPaid: setPaid, issue: issue, log: log,
    upload: upload, exportBackup: exportBackup, importBackup: importBackup, failBox: failBox,
  };
})();
