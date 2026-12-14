/* تأجير — API السجل المشترك (Node، بدون أي حزم خارجية).
   جداول: عقود + أطراف + جلسات. مصادقة: كود مشترك → رمز موقّع HMAC.
   التشغيل:  TAGEER_CODE=xxxx node api.mjs   (PORT افتراضي 8099) */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DATA = process.env.TAGEER_DATA || path.join(HERE, 'data');
const PORT = Number(process.env.PORT || 8099);
const HOST = process.env.HOST || '0.0.0.0';
const ORIGINS = (process.env.TAGEER_ORIGINS || 'https://ahmedabouelezz22.github.io,http://127.0.0.1:8089,http://localhost:8089,http://127.0.0.1:3000')
  .split(',').map(s => s.trim()).filter(Boolean);

fs.mkdirSync(DATA, { recursive: true });

/* ---------- كود الدخول والسر ---------- */
function readOrCreate(file, make) {
  try { return fs.readFileSync(file, 'utf8').trim(); } catch { const v = make(); fs.writeFileSync(file, v, { mode: 0o600 }); return v; }
}
const CODE = (process.env.TAGEER_CODE || readOrCreate(path.join(DATA, 'code.txt'), () => String(crypto.randomInt(100000, 999999)))).trim();
const SECRET = readOrCreate(path.join(DATA, 'secret.txt'), () => crypto.randomBytes(32).toString('hex'));
const TOKEN_TTL = 1000 * 60 * 60 * 24 * 30;

function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const mac = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  return body + '.' + mac;
}
function verify(token) {
  if (!token || !token.includes('.')) return null;
  const [body, mac] = token.split('.');
  const want = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  if (mac.length !== want.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(want))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return p.exp > Date.now() ? p : null;
  } catch { return null; }
}

/* ---------- التخزين: SQLite عبر node:sqlite، وبديل JSON ---------- */
let store;
try {
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(path.join(DATA, 'tageer.db'));
  db.exec(`CREATE TABLE IF NOT EXISTS contracts (
      ref TEXT PRIMARY KEY, created_at TEXT NOT NULL, contract_type TEXT NOT NULL,
      landlord_json TEXT NOT NULL, tenant_json TEXT NOT NULL, property_json TEXT NOT NULL,
      terms_json TEXT NOT NULL, listing_id TEXT, fee INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS parties (
      id INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT NOT NULL, role TEXT NOT NULL,
      name TEXT NOT NULL, national_id TEXT, phone TEXT, UNIQUE(ref, role, name));
    CREATE INDEX IF NOT EXISTS parties_ref ON parties(ref);
    CREATE TABLE IF NOT EXISTS seq (year TEXT PRIMARY KEY, n INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS notices (
      id INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT NOT NULL, serial TEXT NOT NULL,
      type TEXT NOT NULL, at TEXT NOT NULL, payload TEXT);
    CREATE TABLE IF NOT EXISTS handovers (
      id INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT NOT NULL, serial TEXT NOT NULL,
      at TEXT NOT NULL, net INTEGER, payload TEXT);
    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT NOT NULL, due TEXT NOT NULL,
      amount INTEGER, paid_at TEXT, method TEXT, UNIQUE(ref, due));
    CREATE TABLE IF NOT EXISTS docseq (kind TEXT, year TEXT, n INTEGER NOT NULL, PRIMARY KEY (kind, year));
    CREATE INDEX IF NOT EXISTS notices_ref ON notices(ref);
    CREATE INDEX IF NOT EXISTS handovers_ref ON handovers(ref);`);
  const toRow = (c) => ({
    ref: c.ref, created_at: c.createdAt, contract_type: c.contractType,
    landlord_json: JSON.stringify(c.landlord), tenant_json: JSON.stringify(c.tenant),
    property_json: JSON.stringify(c.property), terms_json: JSON.stringify(c.terms),
    listing_id: c.listingId || null, fee: c.fee || 0,
  });
  const fromRow = (r) => ({
    ref: r.ref, createdAt: r.created_at, contractType: r.contract_type,
    landlord: JSON.parse(r.landlord_json), tenant: JSON.parse(r.tenant_json),
    property: JSON.parse(r.property_json), terms: JSON.parse(r.terms_json),
    listingId: r.listing_id || undefined, fee: r.fee,
  });
  store = {
    kind: 'sqlite',
    nextRef(year) {
      const row = db.prepare('SELECT n FROM seq WHERE year = ?').get(year);
      const n = (row ? row.n : 0) + 1;
      db.prepare('INSERT INTO seq (year, n) VALUES (?, ?) ON CONFLICT(year) DO UPDATE SET n = excluded.n').run(year, n);
      return 'TGR-' + year + '-' + String(n).padStart(6, '0');
    },
    insert(c) {
      const r = toRow(c);
      db.prepare(`INSERT INTO contracts (ref, created_at, contract_type, landlord_json, tenant_json, property_json, terms_json, listing_id, fee)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(r.ref, r.created_at, r.contract_type, r.landlord_json, r.tenant_json, r.property_json, r.terms_json, r.listing_id, r.fee);
      for (const [role, p] of [['landlord', c.landlord], ['tenant', c.tenant]]) {
        db.prepare('INSERT OR IGNORE INTO parties (ref, role, name, national_id, phone) VALUES (?, ?, ?, ?, ?)')
          .run(c.ref, role, p.name || '', p.nationalId || '', p.phone || '');
      }
      return fromRow(db.prepare('SELECT * FROM contracts WHERE ref = ?').get(c.ref));
    },
    get(ref) { const r = db.prepare('SELECT * FROM contracts WHERE ref = ?').get(ref); return r ? fromRow(r) : null; },
    list() { return db.prepare('SELECT * FROM contracts ORDER BY created_at DESC').all().map(fromRow); },
    parties(ref) { return db.prepare('SELECT role, name, national_id, phone FROM parties WHERE ref = ?').all(ref); },
    nextDoc(kind, prefix, year) {
      const row = db.prepare('SELECT n FROM docseq WHERE kind = ? AND year = ?').get(kind, year);
      const n = (row ? row.n : 0) + 1;
      db.prepare('INSERT INTO docseq (kind, year, n) VALUES (?, ?, ?) ON CONFLICT(kind, year) DO UPDATE SET n = excluded.n').run(kind, year, n);
      return prefix + '-' + year + '-' + String(n).padStart(4, '0');
    },
    addNotice(ref, type, at, payload) {
      const serial = this.nextDoc('notice', 'NTC', String(new Date().getFullYear()));
      db.prepare('INSERT INTO notices (ref, serial, type, at, payload) VALUES (?, ?, ?, ?, ?)')
        .run(ref, serial, type, at, JSON.stringify(payload || {}));
      return { serial, ref, type, at };
    },
    listNotices(ref) {
      return db.prepare('SELECT serial, ref, type, at FROM notices WHERE ref = ? ORDER BY id DESC').all(ref);
    },
    addHandover(ref, at, net, payload) {
      const serial = this.nextDoc('handover', 'HND', String(new Date().getFullYear()));
      db.prepare('INSERT INTO handovers (ref, serial, at, net, payload) VALUES (?, ?, ?, ?, ?)')
        .run(ref, serial, at, net, JSON.stringify(payload || {}));
      return { serial, ref, at, net };
    },
    listHandovers(ref) {
      return db.prepare('SELECT serial, ref, at, net FROM handovers WHERE ref = ? ORDER BY id DESC').all(ref);
    },
    listPayments(ref) {
      return db.prepare('SELECT due, amount, paid_at, method FROM payments WHERE ref = ? ORDER BY due').all(ref);
    },
    setPayment(ref, due, amount, paidAt, method) {
      db.prepare(`INSERT INTO payments (ref, due, amount, paid_at, method) VALUES (?, ?, ?, ?, ?)
                  ON CONFLICT(ref, due) DO UPDATE SET amount = excluded.amount, paid_at = excluded.paid_at, method = excluded.method`)
        .run(ref, due, amount, paidAt, method);
      return { due, amount, paid_at: paidAt, method };
    },
    counts() {
      return {
        notices: db.prepare('SELECT count(*) AS n FROM notices').get().n,
        handovers: db.prepare('SELECT count(*) AS n FROM handovers').get().n,
        payments: db.prepare('SELECT count(*) AS n FROM payments').get().n,
      };
    },
  };
} catch (e) {
  const FILE = path.join(DATA, 'contracts.json');
  const load = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return { seq: {}, contracts: [], parties: [] }; } };
  const save = (d) => fs.writeFileSync(FILE + '.tmp', JSON.stringify(d, null, 2), { mode: 0o600 }) || fs.renameSync(FILE + '.tmp', FILE);
  store = {
    kind: 'json',
    nextRef(year) { const d = load(); d.seq[year] = (d.seq[year] || 0) + 1; const n = d.seq[year]; save(d); return 'TGR-' + year + '-' + String(n).padStart(6, '0'); },
    insert(c) {
      const d = load(); d.contracts.unshift(c);
      d.parties.push({ ref: c.ref, role: 'landlord', name: c.landlord.name, national_id: c.landlord.nationalId, phone: c.landlord.phone });
      d.parties.push({ ref: c.ref, role: 'tenant', name: c.tenant.name, national_id: c.tenant.nationalId, phone: c.tenant.phone });
      save(d); return c;
    },
    get(ref) { return load().contracts.find(c => c.ref === ref) || null; },
    list() { return load().contracts; },
    parties(ref) { return load().parties.filter(p => p.ref === ref); },
    nextDoc(kind, prefix, year) {
      const d = load(); d.docs = d.docs || {};
      const key = kind + ':' + year; d.docs[key] = (d.docs[key] || 0) + 1; const n = d.docs[key]; save(d);
      return prefix + '-' + year + '-' + String(n).padStart(4, '0');
    },
    addNotice(ref, type, at, payload) {
      const d = load(); d.notices = d.notices || [];
      const serial = this.nextDoc('notice', 'NTC', String(new Date().getFullYear()));
      const rec = { serial, ref, type, at, payload }; d.notices.unshift(rec); save(d); return { serial, ref, type, at };
    },
    listNotices(ref) { return (load().notices || []).filter(n => n.ref === ref); },
    addHandover(ref, at, net, payload) {
      const d = load(); d.handovers = d.handovers || [];
      const serial = this.nextDoc('handover', 'HND', String(new Date().getFullYear()));
      const rec = { serial, ref, at, net, payload }; d.handovers.unshift(rec); save(d); return { serial, ref, at, net };
    },
    listHandovers(ref) { return (load().handovers || []).filter(h => h.ref === ref); },
    listPayments(ref) { return (load().payments || []).filter(p => p.ref === ref); },
    setPayment(ref, due, amount, paidAt, method) {
      const d = load(); d.payments = d.payments || [];
      d.payments = d.payments.filter(p => !(p.ref === ref && p.due === due));
      d.payments.push({ ref, due, amount, paid_at: paidAt, method }); save(d);
      return { due, amount, paid_at: paidAt, method };
    },
    counts() { const d = load(); return { notices: (d.notices || []).length, handovers: (d.handovers || []).length, payments: (d.payments || []).length }; },
  };
}

/* ---------- أدوات ---------- */
const FEES = { residential: 100, nonresidential: 200 };
const todayISO = () => new Date().toISOString().slice(0, 10);
function decorate(c) {
  const t = todayISO();
  let status = 'active';
  if (c.terms.startDate > t) status = 'upcoming'; else if (c.terms.endDate < t) status = 'ended';
  return { ...c, status, fee: FEES[c.contractType] || 0 };
}
function corsHeaders(origin) {
  const allow = ORIGINS.includes('*') || ORIGINS.includes(origin);
  return {
    'Access-Control-Allow-Origin': allow ? origin : ORIGINS[0],
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
}
function send(res, status, body, origin, extra = {}) {
  const data = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...corsHeaders(origin), ...extra });
  res.end(data);
}
function readBody(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    req.on('data', (c) => { n += c.length; if (n > limit) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { reject(new Error('bad json')); } });
    req.on('error', reject);
  });
}
function auth(req) {
  const h = req.headers.authorization || '';
  const t = h.startsWith('Bearer ') ? h.slice(7) : '';
  return verify(t);
}
const attempts = new Map();
function throttled(ip) {
  const now = Date.now(); const rec = attempts.get(ip) || { n: 0, at: now };
  if (now - rec.at > 60000) { rec.n = 0; rec.at = now; }
  rec.n += 1; attempts.set(ip, rec);
  return rec.n > 12;
}
function validContract(b) {
  const errs = [];
  if (!b || typeof b !== 'object') return ['جسم الطلب غير صالح'];
  if (!['residential', 'nonresidential'].includes(b.contractType)) errs.push('نوع العقد غير صالح');
  for (const k of ['landlord', 'tenant']) {
    const p = b[k] || {};
    if (!p.name || String(p.name).trim().length < 3) errs.push('اسم ' + (k === 'landlord' ? 'المؤجر' : 'المستأجر') + ' مطلوب');
    if (!p.nationalId || !/^\d{14}$/.test(String(p.nationalId))) errs.push('الرقم القومي لـ' + (k === 'landlord' ? 'المؤجر' : 'المستأجر') + ' يجب أن يكون 14 رقمًا');
    if (!p.phone || !/^01[0-9]{9}$/.test(String(p.phone).replace(/\D/g, ''))) errs.push('هاتف ' + (k === 'landlord' ? 'المؤجر' : 'المستأجر') + ' غير صالح');
  }
  const pr = b.property || {};
  for (const k of ['governorate', 'city', 'address']) if (!pr[k] || !String(pr[k]).trim()) errs.push('بيانات العقار ناقصة (' + k + ')');
  const t = b.terms || {};
  if (!t.startDate || !t.endDate) errs.push('تاريخ البداية والنهاية مطلوبان');
  else if (!(t.endDate > t.startDate)) errs.push('تاريخ النهاية يجب أن يكون بعد البداية');
  if (!(Number(t.rentAmount) > 0)) errs.push('قيمة الإيجار مطلوبة');
  if (t.deposit != null && Number(t.deposit) < 0) errs.push('التأمين غير صالح');
  return errs;
}

/* ---------- الخادم ---------- */
const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin || '';
  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').toString().split(',')[0].trim();
  const url = new URL(req.url, 'http://x');
  const p = url.pathname.replace(/\/+$/, '') || '/';

  if (req.method === 'OPTIONS') { res.writeHead(204, corsHeaders(origin)); return res.end(); }

  try {
    if (p === '/api/health') return send(res, 200, { ok: true, service: 'tageer-api', version: 2, store: store.kind, contracts: store.list().length, ...store.counts(), time: new Date().toISOString() }, origin);

    if (p === '/api/login' && req.method === 'POST') {
      if (throttled(ip)) return send(res, 429, { ok: false, error: 'محاولات كثيرة، حاول بعد دقيقة.' }, origin);
      const body = await readBody(req);
      const code = String(body.code || '').trim();
      const a = Buffer.from(code), b = Buffer.from(CODE);
      const same = a.length === b.length && crypto.timingSafeEqual(a, b);
      if (!same) return send(res, 401, { ok: false, error: 'كود الدخول غير صحيح.' }, origin);
      const token = sign({ exp: Date.now() + TOKEN_TTL, scope: 'register' });
      return send(res, 200, { ok: true, token, expiresIn: TOKEN_TTL / 1000 }, origin);
    }

    if (p === '/api/session' && req.method === 'GET') {
      const s = auth(req);
      return send(res, s ? 200 : 401, s ? { ok: true, authed: true } : { ok: false, authed: false }, origin);
    }

    const guarded = p.startsWith('/api/');
    if (guarded && !auth(req)) {
      /* استثناء واحد: قراءة عقد واحد برابط مشاركة موقّع للطرف (بيتحقق منه في المسار) */
      const shareRead = req.method === 'GET'
        && /^\/api\/contracts\/[A-Za-z0-9-]{3,40}$/.test(p)
        && !!url.searchParams.get('share');
      if (!shareRead) return send(res, 401, { ok: false, error: 'الجلسة غير صالحة أو منتهية.' }, origin);
    }

    if (p === '/api/summary') {
      const list = store.list().map(decorate);
      return send(res, 200, {
        ok: true, total: list.length,
        active: list.filter(c => c.status === 'active').length,
        residential: list.filter(c => c.contractType === 'residential').length,
        nonresidential: list.filter(c => c.contractType === 'nonresidential').length,
        fees: list.reduce((s, c) => s + c.fee, 0),
        feesTable: FEES, recent: list.slice(0, 5), shared: true,
      }, origin);
    }

    if (p === '/api/contracts' && req.method === 'GET') {
      const q = (url.searchParams.get('q') || '').toLowerCase().trim();
      let list = store.list().map(decorate);
      if (q) list = list.filter(c => [c.ref, c.landlord.name, c.tenant.name, c.property.address, c.property.city, c.property.governorate]
        .filter(Boolean).join(' ').toLowerCase().includes(q));
      return send(res, 200, { ok: true, count: list.length, contracts: list, shared: true }, origin);
    }

    if (p === '/api/contracts' && req.method === 'POST') {
      const body = await readBody(req);
      const errs = validContract(body);
      if (errs.length) return send(res, 400, { ok: false, error: errs[0], errors: errs }, origin);
      const year = String(new Date().getFullYear());
      const contract = {
        ref: store.nextRef(year), createdAt: new Date().toISOString(),
        contractType: body.contractType, fee: FEES[body.contractType] || 0,
        landlord: body.landlord, tenant: body.tenant, property: body.property, terms: body.terms,
        listingId: body.listingId || undefined,
      };
      const saved = store.insert(contract);
      return send(res, 201, { ok: true, contract: decorate(saved), shared: true }, origin);
    }

    /* ---- وثائق العقد على السجل المشترك ---- */
    const sub = p.match(/^\/api\/contracts\/([A-Za-z0-9-]{3,40})\/(notices|handovers|payments|share)$/);
    if (sub) {
      const ref = sub[1].toUpperCase();
      const kind = sub[2];
      const c = store.get(ref);
      if (!c) return send(res, 404, { ok: false, error: 'لا يوجد عقد بهذا الرقم المرجعي.' }, origin);
      if (kind === 'share' && req.method === 'POST') {
        const token = sign({ exp: Date.now() + 1000 * 60 * 60 * 24 * 90, scope: 'party', ref });
        return send(res, 200, { ok: true, token, url: '/#/contract/' + ref + '?t=' + token }, origin);
      }
      if (kind === 'notices') {
        if (req.method === 'GET') return send(res, 200, { ok: true, notices: store.listNotices(ref) }, origin);
        const b = await readBody(req);
        if (!b.type) return send(res, 400, { ok: false, error: 'نوع الإخطار مطلوب.' }, origin);
        return send(res, 201, { ok: true, notice: store.addNotice(ref, String(b.type), b.at || todayISO(), b.payload) }, origin);
      }
      if (kind === 'handovers') {
        if (req.method === 'GET') return send(res, 200, { ok: true, handovers: store.listHandovers(ref) }, origin);
        const b = await readBody(req);
        const net = (Number(b.deposit) || 0) - (Number(b.unpaid) || 0) - (Number(b.damages) || 0);
        return send(res, 201, { ok: true, handover: store.addHandover(ref, b.at || todayISO(), net, b.payload) }, origin);
      }
      if (kind === 'payments') {
        if (req.method === 'GET') return send(res, 200, { ok: true, payments: store.listPayments(ref) }, origin);
        const b = await readBody(req);
        if (!b.due) return send(res, 400, { ok: false, error: 'تاريخ القسط مطلوب.' }, origin);
        const paidAt = b.paid === false ? null : (b.paidAt || todayISO());
        return send(res, 200, { ok: true, payment: store.setPayment(ref, String(b.due), Number(b.amount) || 0, paidAt, b.method || null) }, origin);
      }
    }

    const m = p.match(/^\/api\/contracts\/([A-Za-z0-9-]{3,40})$/);
    if (m) {
      const ref = m[1].toUpperCase();
      const c = store.get(ref);
      if (!c) return send(res, 404, { ok: false, error: 'لا يوجد عقد بهذا الرقم المرجعي.' }, origin);
      const shareToken = url.searchParams.get('share') || '';
      if (shareToken) {
        const t = verify(shareToken);
        if (!t || t.scope !== 'party' || t.ref !== ref) return send(res, 403, { ok: false, error: 'رابط المشاركة غير صالح أو منتهي.' }, origin);
        return send(res, 200, { ok: true, contract: decorate(c), parties: store.parties(ref), shared: true, readOnly: true }, origin);
      }
      return send(res, 200, { ok: true, contract: decorate(c), parties: store.parties(ref), shared: true }, origin);
    }

    return send(res, 404, { ok: false, error: 'المسار غير موجود.' }, origin);
  } catch (err) {
    return send(res, 400, { ok: false, error: err.message === 'bad json' ? 'بيانات غير صالحة.' : 'تعذر تنفيذ الطلب.' }, origin);
  }
});

const certFile = process.env.TLS_CERT, keyFile = process.env.TLS_KEY;
if (certFile && keyFile && fs.existsSync(certFile) && fs.existsSync(keyFile)) {
  const https = await import('node:https');
  const secure = https.createServer({ cert: fs.readFileSync(certFile), key: fs.readFileSync(keyFile) }, server.listeners('request')[0]);
  secure.listen(PORT, HOST, () => console.log(`tageer-api (https) على ${HOST}:${PORT} — مخزن: ${store.kind}`));
} else {
  server.listen(PORT, HOST, () => console.log(`tageer-api على ${HOST}:${PORT} — مخزن: ${store.kind}`));
}
console.log('كود الدخول محفوظ في ' + path.join(DATA, 'code.txt'));
