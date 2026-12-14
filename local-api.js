/* طبقة API للنسخة الثابتة على GitHub Pages.
   - لو window.TAGEER_API_BASE متعرّف: البيانات تُخزَّن على سيرفر «تأجير» المشترك (سجل واحد لكل الأطراف).
   - لو الخادم مش متاح: رجوع للتخزين المحلي على الجهاز مع تنبيه واضح (window.TAGEER_LOCAL_FALLBACK). */
(function () {
  'use strict';
  var KEY = 'tageer.contracts.v1';
  var TOKEN_KEY = 'tageer.api.token.v1';
  var FEES = { residential: 100, nonresidential: 200 };
  /* عنوان السجل المشترك: مكان واحد يتغيّر — config.js، أو localStorage، أو ?api= في الرابط */
  var BASE = String(
    window.TAGEER_API_BASE ||
    (function () { try { return localStorage.getItem('tageer.api.base') || ''; } catch (e) { return ''; } })() ||
    (new URLSearchParams(location.search).get('api') || '')
  ).replace(/\/+$/, '');
  window.TAGEER_API_BASE_RESOLVED = BASE;

  function read() {
    try {
      var raw = localStorage.getItem(KEY);
      var db = raw ? JSON.parse(raw) : { seq: {}, contracts: [] };
      if (!db || !Array.isArray(db.contracts)) return { seq: {}, contracts: [] };
      return db;
    } catch (e) { return { seq: {}, contracts: [] }; }
  }
  function write(db) { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) {} }
  function today() { var d = new Date(); var p = function (n) { return String(n).padStart(2, '0'); }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); }

  function decorate(c) {
    var t = today(), status = 'active';
    if (c.terms && t < c.terms.startDate) status = 'upcoming';
    else if (c.terms && t > c.terms.endDate) status = 'ended';
    return Object.assign({}, c, { status: status, fee: FEES[c.contractType] || 0 });
  }
  function matches(c, q) {
    if (!q) return true;
    var hay = [c.ref, c.landlord && c.landlord.name, c.tenant && c.tenant.name,
      c.property && c.property.address, c.property && c.property.city,
      c.property && c.property.governorate, c.property && c.property.building]
      .filter(Boolean).join(' ').toLowerCase();
    return q.toLowerCase().split(/\s+/).filter(Boolean).every(function (t) { return hay.indexOf(t) > -1; });
  }
  function json(status, body) {
    return new Response(JSON.stringify(body), { status: status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
  }

  /* ---------------- الوضع المشترك: الخادم ---------------- */
  function token() { try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; } }
  function setToken(t) { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch (e) {} }

  function remote(path, init, method) {
    var headers = { 'Content-Type': 'application/json' };
    if (token()) headers.Authorization = 'Bearer ' + token();
    return realFetch(BASE + path, { method: method, headers: headers, body: init && init.body })
      .then(function (r) {
        if (r.status === 401 && path !== '/api/login') setToken('');
        return r;
      })
      .catch(function () { throw new Error('offline'); });
  }

  /* ---------------- الوضع المحلي ---------------- */
  function local(clean, method, query, init) {
    var db = read();
    if (clean === '/api/session') return Promise.resolve(json(200, { ok: true, authed: true, configured: true, local: true }));
    if (clean === '/api/login' || clean === '/api/logout') return Promise.resolve(json(200, { ok: true }));
    if (clean === '/api/summary') {
      var list = db.contracts.map(decorate);
      return Promise.resolve(json(200, {
        ok: true, total: list.length,
        active: list.filter(function (c) { return c.status === 'active'; }).length,
        residential: list.filter(function (c) { return c.contractType === 'residential'; }).length,
        nonresidential: list.filter(function (c) { return c.contractType === 'nonresidential'; }).length,
        fees: list.reduce(function (s, c) { return s + (c.fee || 0); }, 0),
        feesTable: FEES, recent: list.slice(0, 5), local: true,
      }));
    }
    if (clean === '/api/contracts' && method === 'GET') {
      var found = db.contracts.map(decorate).filter(function (c) { return matches(c, query.q || ''); })
        .sort(function (a, b) { return a.createdAt < b.createdAt ? 1 : -1; });
      return Promise.resolve(json(200, { ok: true, count: found.length, contracts: found, local: true }));
    }
    if (clean === '/api/contracts' && method === 'POST') {
      var body = {};
      try { body = JSON.parse((init && init.body) || '{}'); } catch (e) {}
      var now = new Date(), year = String(now.getFullYear());
      var seq = Number(db.seq[year] || 0) + 1; db.seq[year] = seq;
      var contract = {
        ref: 'TGR-' + year + '-' + String(seq).padStart(6, '0'), createdAt: now.toISOString(),
        contractType: body.contractType, fee: FEES[body.contractType] || 0,
        landlord: body.landlord, tenant: body.tenant, property: body.property, terms: body.terms,
        listingId: body.listingId,
      };
      db.contracts.push(contract); write(db);
      return Promise.resolve(json(201, { ok: true, contract: decorate(contract), local: true }));
    }
    var m = clean.match(/^\/api\/contracts\/([A-Za-z0-9-]{3,40})$/);
    if (m) {
      var ref = m[1].toUpperCase();
      var hit = db.contracts.filter(function (c) { return c.ref === ref; })[0];
      if (!hit) return Promise.resolve(json(404, { ok: false, error: 'لا يوجد عقد بهذا الرقم المرجعي.' }));
      return Promise.resolve(json(200, { ok: true, contract: decorate(hit) }));
    }
    return Promise.resolve(json(404, { ok: false, error: 'المسار غير موجود.' }));
  }

  var realFetch = window.fetch.bind(window);

  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    var path = url.replace(/^https?:\/\/[^/]+/, '');
    if (path.indexOf('/api/') !== 0) return realFetch(input, init);

    var method = ((init && init.method) || 'GET').toUpperCase();
    var clean = path.split('?')[0];
    var query = {};
    (path.split('?')[1] || '').split('&').filter(Boolean).forEach(function (pair) {
      var kv = pair.split('=');
      query[decodeURIComponent(kv[0])] = decodeURIComponent((kv[1] || '').replace(/\+/g, ' '));
    });

    if (BASE) {
      if (clean === '/api/login') {
        return remote(path, init, method).then(function (r) {
          return r.clone().json().then(function (d) {
            if (d && d.ok && d.token) setToken(d.token);
            return r;
          });
        });
      }
      if (clean === '/api/logout') { setToken(''); return Promise.resolve(json(200, { ok: true })); }
      if (clean === '/api/session' && !token()) return Promise.resolve(json(401, { ok: false, authed: false }));
      /* الخادم مشترك: لو وقع مفيش كتابة محلية — نمنع أي حفظ ونعرض تنبيه،
         عشان محدش يفتكر عقد اتحفظ وهو مش على السجل. */
      return remote(path, init, method).catch(function () {
        return json(503, { ok: false, offline: true, error: 'لا يوجد اتصال بخادم السجل — لم يُحفظ أي شيء.' });
      });
    }
    return local(clean, method, query, init);
  };
})();
