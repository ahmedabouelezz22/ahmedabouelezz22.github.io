/* طبقة البيانات: كل طلب /api/ من الصفحات يمر من هنا.
   - remote: السجل المشترك متاح (config.js) والبيانات عليه.
   - local:  لا يوجد عنوان سجل، أو السجل لا يرد. البيانات على هذا الجهاز، مع تنبيه ظاهر في الحالة الثانية.
   العقود التي تُنشأ على الجهاز تحمل رمز الجهاز في رقمها، فلا تتكرر الأرقام وتُرفع إلى السجل كما طُبعت. */
(function () {
  'use strict';
  var R = window.TageerRules;
  var KEY = 'tageer.contracts.v1', TOKEN_KEY = 'tageer.api.token.v1', DEVICE_KEY = 'tageer.device.v1';
  var DEVICE_REF = /^TGR-\d{4}-[A-Z0-9]{5}-\d{4,8}$/;
  var FEES = { residential: 100, nonresidential: 200 };
  var realFetch = window.fetch.bind(window);

  function getItem(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
  function setItem(k, v) { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); return true; } catch (e) { return false; } }
  function emit(name, detail) { window.dispatchEvent(new CustomEvent('tageer:' + name, { detail: detail })); }
  function json(status, body) {
    return new Response(JSON.stringify(body), { status: status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
  }

  var BASE = String(window.TAGEER_API_BASE || getItem('tageer.api.base')).replace(/\/+$/, '');

  /* ---------------- تخزين الجهاز ---------------- */
  /* بيانات تالفة لا تُعامل كسجل فارغ حتى لا يُكتب فوقها */
  function read() {
    var raw = getItem(KEY);
    if (!raw) return { seq: {}, contracts: [] };
    var db = JSON.parse(raw);
    if (!db || !Array.isArray(db.contracts)) throw new Error('corrupt');
    db.seq = db.seq || {};
    return db;
  }
  function write(db) { return setItem(KEY, JSON.stringify(db)); }
  function contracts() { try { return read().contracts; } catch (e) { return []; } }
  function deviceId() {
    var id = getItem(DEVICE_KEY);
    if (/^[A-Z0-9]{5}$/.test(id)) return id;
    var abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', bytes = crypto.getRandomValues(new Uint8Array(5));
    id = Array.prototype.map.call(bytes, function (b) { return abc[b % 32]; }).join('');
    setItem(DEVICE_KEY, id);
    return id;
  }

  function decorate(c) {
    var o = function (v) { return v && typeof v === 'object' ? v : {}; };
    var t = R.today(), terms = o(c.terms), status = 'active';
    if (t < terms.startDate) status = 'upcoming';
    else if (t > terms.endDate) status = 'ended';
    return Object.assign({}, c, { landlord: o(c.landlord), tenant: o(c.tenant), property: o(c.property), terms: terms, status: status, fee: c.fee || FEES[c.contractType] || 0, local: true });
  }
  function matches(c, q) {
    if (!q) return true;
    var hay = [c.ref, c.landlord.name, c.tenant.name, c.property.address, c.property.city, c.property.governorate, c.property.building]
      .filter(Boolean).join(' ').toLowerCase();
    return R.latin(q).toLowerCase().split(/\s+/).filter(Boolean).every(function (t) { return R.latin(hay).indexOf(t) > -1; });
  }
  function localList(q) {
    return read().contracts.map(decorate).filter(function (c) { return matches(c, q); })
      .sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; });
  }

  function local(clean, method, query, init) {
    if (clean === '/api/session') return json(200, { ok: true, authed: true, local: true });
    if (clean === '/api/login' || clean === '/api/logout') return json(200, { ok: true, local: true });
    if (/\/share$/.test(clean)) return json(503, { ok: false, error: 'رابط المشاركة يحتاج السجل المشترك، وهو غير متاح الآن. أرسل العقد للطرف كملف PDF.' });
    var db;
    try { db = read(); } catch (e) {
      return json(500, { ok: false, error: 'بيانات العقود المحفوظة على هذا الجهاز تالفة. لم يُحذف منها شيء؛ لا تمسح بيانات المتصفح.' });
    }
    if (clean === '/api/summary') {
      var list = localList('');
      var count = function (k, v) { return list.filter(function (c) { return c[k] === v; }).length; };
      return json(200, {
        ok: true, total: list.length, active: count('status', 'active'), residential: count('contractType', 'residential'),
        nonresidential: count('contractType', 'nonresidential'), fees: list.reduce(function (s, c) { return s + c.fee; }, 0),
        feesTable: FEES, recent: list.slice(0, 5), local: true,
      });
    }
    if (clean === '/api/contracts' && method === 'GET') {
      var found = localList(query.q || '');
      return json(200, { ok: true, count: found.length, contracts: found, local: true });
    }
    if (clean === '/api/contracts' && method === 'POST') {
      var body = {};
      try { body = JSON.parse((init && init.body) || '{}'); } catch (e) {}
      var res = R.clean(body), keys = Object.keys(res.errors);
      if (keys.length) return json(400, { ok: false, error: res.errors[keys[0]], errors: res.errors });
      var seen = body.requestId && db.contracts.filter(function (c) { return c.requestId === body.requestId; })[0];
      if (seen) return json(200, { ok: true, contract: decorate(seen), local: true });
      var year = R.today().slice(0, 4), dev = deviceId(), slot = year + '-' + dev, seq = Number(db.seq[slot] || 0) + 1;
      var contract = Object.assign({ ref: 'TGR-' + slot + '-' + String(seq).padStart(4, '0'), createdAt: new Date().toISOString(), fee: FEES[res.contract.contractType], requestId: body.requestId }, res.contract);
      db.seq[slot] = seq;
      db.contracts.push(contract);
      if (!write(db)) return json(507, { ok: false, error: 'لم يُحفظ العقد: مساحة التخزين في المتصفح ممتلئة أو محظورة (وضع التصفح الخاص).' });
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
      return json(201, { ok: true, contract: decorate(contract), local: true });
    }
    var m = clean.match(/^\/api\/contracts\/([A-Za-z0-9-]{3,40})$/);
    var hit = m && db.contracts.filter(function (c) { return c.ref === m[1].toUpperCase(); })[0];
    if (hit) return json(200, { ok: true, contract: decorate(hit), local: true });
    return json(404, { ok: false, error: m ? 'لا يوجد عقد بهذا الرقم المرجعي.' : 'المسار غير موجود.' });
  }

  /* ---------------- السجل المشترك ---------------- */
  function timed(url, opts, ms) {
    var ctl = new AbortController(), timer = setTimeout(function () { ctl.abort(); }, ms);
    return realFetch(url, Object.assign({}, opts, { signal: ctl.signal })).finally(function () { clearTimeout(timer); });
  }
  function remote(path, init, method) {
    var headers = { 'Content-Type': 'application/json' }, token = getItem(TOKEN_KEY);
    if (token && path.indexOf('share=') < 0) headers.Authorization = 'Bearer ' + token;
    return timed(BASE + path, { method: method, headers: headers, body: init && init.body }, 15000).then(function (r) {
      if (r.status === 502 || r.status === 503 || r.status === 504 || r.status >= 520) throw new Error('gateway');
      if (r.status === 401 && path !== '/api/login') {
        setItem(TOKEN_KEY, '');
        if (path !== '/api/session') emit('unauthorized');
      }
      return r;
    });
  }

  var mode = BASE ? '' : 'local', probing = null, probedAt = 0, stayLocal = false;
  function setMode(m) {
    probedAt = Date.now();
    if (mode === m) return m;
    mode = m;
    emit('mode', { mode: m, fallback: !!BASE && m === 'local' && !stayLocal });
    return m;
  }
  function resolveMode() {
    if (!BASE || stayLocal) return Promise.resolve('local');
    if (mode === 'remote' || (mode === 'local' && Date.now() - probedAt < 60000)) return Promise.resolve(mode);
    if (!probing) {
      probing = timed(BASE + '/api/health', {}, 5000).then(function (r) { return r.json(); })
        .then(function (d) { return setMode(d && d.ok ? 'remote' : 'local'); }, function () { return setMode('local'); })
        .finally(function () { probing = null; });
    }
    return probing;
  }

  function mergeLocal(res, query) {
    if (!res.ok) return res;
    return res.json().then(function (d) {
      var mine = [];
      try { mine = localList(query.q || ''); } catch (e) {}
      d.contracts = mine.concat(d.contracts || []);
      d.count = d.contracts.length;
      return json(200, d);
    });
  }

  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.indexOf('/api/') !== 0) return realFetch(input, init);
    var method = ((init && init.method) || 'GET').toUpperCase(), clean = url.split('?')[0], query = {};
    new URLSearchParams(url.split('?')[1] || '').forEach(function (v, k) { query[k] = v; });

    if (query.share) {
      var noShare = function () { return json(503, { ok: false, error: 'تعذر فتح رابط المشاركة: السجل المشترك غير متاح الآن. حاول لاحقًا أو اطلب نسخة PDF من الطرف الآخر.' }); };
      return BASE ? remote(url, init, method).catch(noShare) : Promise.resolve(noShare());
    }
    if (query.local) return Promise.resolve(local(clean, method, query, init));

    return resolveMode().then(function (m) {
      if (m === 'local') return local(clean, method, query, init);
      if (clean === '/api/logout') { setItem(TOKEN_KEY, ''); return json(200, { ok: true }); }
      if (clean === '/api/session' && !getItem(TOKEN_KEY)) return json(401, { ok: false, authed: false });
      return remote(url, init, method).then(function (r) {
        if (clean === '/api/login' && r.ok) return r.clone().json().then(function (d) { if (d.token) setItem(TOKEN_KEY, d.token); return r; });
        if (clean === '/api/contracts' && method === 'GET') return mergeLocal(r, query);
        if (r.status === 404 && method === 'GET') { var mine = local(clean, method, query, init); return mine.ok ? mine : r; }
        return r;
      }, function () {
        if (method === 'GET' && !/\/(payments|notices|handovers)$/.test(clean)) { setMode('local'); return local(clean, method, query, init); }
        mode = ''; /* نعيد فحص السجل مع الطلب التالي */
        return json(503, { ok: false, offline: true, error: method === 'GET' ? 'انقطع الاتصال بالسجل المشترك.' : 'انقطع الاتصال قبل تأكيد الحفظ. أعد المحاولة؛ لن يتكرر العقد.' });
      });
    });
  };

  window.TageerApi = {
    configured: !!BASE,
    shared: function () { return mode === 'remote'; },
    fallback: function () { return !!BASE && mode === 'local' && !stayLocal; },
    hasToken: function () { return !!getItem(TOKEN_KEY); },
    recheck: function () { if (mode === 'local') mode = ''; return resolveMode(); },
    stayLocal: function () { stayLocal = true; setMode('local'); },
    deviceId: deviceId,
    localContracts: contracts,
    /* العقود التي يمكن رفعها: أرقامها تحمل رمز الجهاز. الأرقام القديمة (TGR-2026-000001) تتكرر بين الأجهزة فتبقى هنا. */
    pending: function () { return contracts().filter(function (c) { return DEVICE_REF.test(c.ref); }); },
    addLocal: function (list) {
      var db = read(), added = 0, skipped = 0;
      list.forEach(function (c) {
        if (!c || !/^TGR-[A-Z0-9-]{6,30}$/.test(c.ref) || !c.terms || db.contracts.some(function (x) { return x.ref === c.ref; })) { skipped++; return; }
        db.contracts.push(c); added++;
        var m = c.ref.match(/^TGR-(.+)-(\d+)$/);
        if (m) db.seq[m[1]] = Math.max(Number(db.seq[m[1]] || 0), Number(m[2]));
      });
      if (added && !write(db)) throw new Error('لم تُحفظ النسخة: مساحة التخزين ممتلئة.');
      return { added: added, skipped: skipped };
    },
    removeLocal: function (ref) { var db = read(); db.contracts = db.contracts.filter(function (c) { return c.ref !== ref; }); return write(db); },
  };
})();
