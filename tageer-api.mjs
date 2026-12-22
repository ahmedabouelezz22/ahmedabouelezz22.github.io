/* تأجير — API السجل المشترك (Node، بدون أي حزم خارجية).
   جداول: عقود + أطراف + إخطارات + محاضر + مدفوعات. نسخة احتياطية يومية في data/backups. مصادقة: كود مشترك → رمز موقّع HMAC.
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

/* بيانات شخصية: الملفات والمجلد لصاحب الخدمة وحده */
process.umask(0o077);
fs.mkdirSync(DATA, { recursive: true });
try { fs.chmodSync(DATA, 0o700); } catch {}

/* ---------- كود الدخول والسر ---------- */
function readOrCreate(file, make) {
  try { return fs.readFileSync(file, 'utf8').trim(); } catch { const v = make(); fs.writeFileSync(file, v, { mode: 0o600 }); return v; }
}
function makeCode() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 10 }, () => abc[crypto.randomInt(abc.length)]).join('');
}
const CODE = (process.env.TAGEER_CODE || readOrCreate(path.join(DATA, 'code.txt'), makeCode)).trim();
const SECRET = readOrCreate(path.join(DATA, 'secret.txt'), () => crypto.randomBytes(32).toString('hex'));
const TOKEN_TTL = 1000 * 60 * 60 * 24 * 30;
/* بصمة الكود داخل رمز الدخول: تغيير الكود ينهي كل الجلسات القديمة فورًا */
const CODE_MARK = crypto.createHmac('sha256', SECRET).update('code:' + CODE).digest('base64url').slice(0, 16);

function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const mac = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  return body + '.' + mac;
}
function verify(token) {
  if (!token || !token.includes('.')) return null;
  const [body, mac = ''] = String(token).split('.');
  if (!/^[A-Za-z0-9_-]+$/.test(mac)) return null;
  const want = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  if (mac.length !== want.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(want))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return p.exp > Date.now() ? p : null;
  } catch { return null; }
}

/* ---------- التخزين: SQLite عبر node:sqlite، وبديل JSON على نسخ Node الأقدم ---------- */
const CAIRO = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' });
const todayISO = () => CAIRO.format(new Date());
const thisYear = () => todayISO().slice(0, 4);
const DB_FILE = path.join(DATA, 'tageer.db');
const JSON_FILE = path.join(DATA, 'contracts.json');
const fail = (msg) => { console.error('✗ ' + msg); process.exit(1); };

/* ملف غير موجود = سجل جديد. ملف تالف = توقف، ولا نكتب فوقه أبدًا. */
function loadJson() {
  let raw;
  try { raw = fs.readFileSync(JSON_FILE, 'utf8'); } catch (e) {
    if (e.code === 'ENOENT') return { seq: {}, contracts: [], parties: [] };
    throw e;
  }
  const d = JSON.parse(raw);
  if (!d || !Array.isArray(d.contracts)) throw new Error('ملف السجل contracts.json غير صالح');
  d.seq = d.seq || {}; d.parties = d.parties || []; d.docs = d.docs || {};
  d.notices = d.notices || []; d.handovers = d.handovers || []; d.payments = d.payments || [];
  return d;
}

let DatabaseSync = null;
try { ({ DatabaseSync } = await import('node:sqlite')); } catch {}

function sqliteStore() {
  const db = new DatabaseSync(DB_FILE);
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
  const cols = db.prepare('PRAGMA table_info(contracts)').all().map((c) => c.name);
  if (!cols.includes('request_id')) db.exec('ALTER TABLE contracts ADD COLUMN request_id TEXT');
  if (!cols.includes('received_at')) db.exec('ALTER TABLE contracts ADD COLUMN received_at TEXT');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS contracts_request ON contracts(request_id)');
  const tx = (fn) => {
    db.exec('BEGIN IMMEDIATE');
    try { const out = fn(); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; }
  };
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
  const api = {
    kind: 'sqlite',
    tx,
    nextRef(year) {
      const row = db.prepare('SELECT n FROM seq WHERE year = ?').get(year);
      const n = (row ? row.n : 0) + 1;
      db.prepare('INSERT INTO seq (year, n) VALUES (?, ?) ON CONFLICT(year) DO UPDATE SET n = excluded.n').run(year, n);
      return 'TGR-' + year + '-' + String(n).padStart(6, '0');
    },
    insert(c) {
      const r = toRow(c);
      db.prepare(`INSERT INTO contracts (ref, created_at, contract_type, landlord_json, tenant_json, property_json, terms_json, listing_id, fee, request_id, received_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(r.ref, r.created_at, r.contract_type, r.landlord_json, r.tenant_json, r.property_json, r.terms_json, r.listing_id, r.fee, c.requestId || null, new Date().toISOString());
      for (const [role, p] of [['landlord', c.landlord], ['tenant', c.tenant]]) {
        db.prepare('INSERT OR IGNORE INTO parties (ref, role, name, national_id, phone) VALUES (?, ?, ?, ?, ?)')
          .run(c.ref, role, p.name || '', p.nationalId || '', p.phone || '');
      }
      return fromRow(db.prepare('SELECT * FROM contracts WHERE ref = ?').get(c.ref));
    },
    byRequest(id) { const r = db.prepare('SELECT * FROM contracts WHERE request_id = ?').get(id); return r ? fromRow(r) : null; },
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
      const serial = this.nextDoc('notice', 'NTC', thisYear());
      db.prepare('INSERT INTO notices (ref, serial, type, at, payload) VALUES (?, ?, ?, ?, ?)')
        .run(ref, serial, type, at, JSON.stringify(payload || {}));
      return { serial, ref, type, at };
    },
    listNotices(ref) {
      return db.prepare('SELECT serial, ref, type, at FROM notices WHERE ref = ? ORDER BY id DESC').all(ref);
    },
    addHandover(ref, at, net, payload) {
      const serial = this.nextDoc('handover', 'HND', thisYear());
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
    backup(file) { db.prepare('VACUUM INTO ?').run(file); },
    backupExt: '.db',
    /* ترحيل سجل JSON القديم مرة واحدة عند ترقية Node، حتى لا تختفي العقود */
    migrate(d) {
      const clash = [];
      tx(() => {
        for (const c of d.contracts.slice().reverse()) {
          const cur = api.get(c.ref);
          if (cur) { if (cur.createdAt !== c.createdAt) clash.push(c); continue; }
          api.insert(c);
        }
        const bad = new Set(clash.map((c) => c.ref));
        const seq = db.prepare('INSERT INTO seq (year, n) VALUES (?, ?) ON CONFLICT(year) DO UPDATE SET n = max(n, excluded.n)');
        for (const [y, n] of Object.entries(d.seq)) seq.run(y, n);
        const doc = db.prepare('INSERT INTO docseq (kind, year, n) VALUES (?, ?, ?) ON CONFLICT(kind, year) DO UPDATE SET n = max(n, excluded.n)');
        for (const [kind, rows] of [['notice', d.notices], ['handover', d.handovers]]) {
          const top = {};
          for (const r of rows) { const [, y, n] = String(r.serial).split('-'); top[y] = Math.max(top[y] || 0, Number(n) || 0, rows.length); }
          for (const y of Object.keys(top)) doc.run(kind, y, top[y]);
        }
        for (const n of d.notices.slice().reverse()) if (!bad.has(n.ref)) db.prepare('INSERT INTO notices (ref, serial, type, at, payload) VALUES (?, ?, ?, ?, ?)').run(n.ref, n.serial, n.type, n.at, JSON.stringify(n.payload || {}));
        for (const h of d.handovers.slice().reverse()) if (!bad.has(h.ref)) db.prepare('INSERT INTO handovers (ref, serial, at, net, payload) VALUES (?, ?, ?, ?, ?)').run(h.ref, h.serial, h.at, h.net, JSON.stringify(h.payload || {}));
        for (const p of d.payments) if (!bad.has(p.ref)) api.setPayment(p.ref, p.due, p.amount, p.paid_at, p.method || null);
      });
      return clash;
    },
  };
  return api;
}

function jsonStore() {
  const save = (d) => {
    const tmp = JSON_FILE + '.tmp';
    const fd = fs.openSync(tmp, 'w', 0o600);
    try { fs.writeSync(fd, JSON.stringify(d, null, 2)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, JSON_FILE);
  };
  loadJson();
  /* كل كتابة: قراءة واحدة ثم حفظ واحد. العمليات داخل tx تشترك في نفس النسخة. */
  let open = null;
  const mutate = (fn) => {
    if (open) return fn(open);
    const d = loadJson(); open = d;
    try { const out = fn(d); save(d); return out; } finally { open = null; }
  };
  const nextDoc = (d, kind, prefix) => {
    const year = thisYear(), key = kind + ':' + year;
    const seen = (kind === 'notice' ? d.notices : d.handovers).filter((r) => String(r.serial).startsWith(prefix + '-' + year)).length;
    d.docs[key] = Math.max(d.docs[key] || 0, seen) + 1;
    return prefix + '-' + year + '-' + String(d.docs[key]).padStart(4, '0');
  };
  const view = (r) => { if (!r) return null; const { requestId, receivedAt, ...c } = r; return c; };
  return {
    kind: 'json',
    tx: (fn) => mutate(() => fn()),
    nextRef: (year) => mutate((d) => { d.seq[year] = (d.seq[year] || 0) + 1; return 'TGR-' + year + '-' + String(d.seq[year]).padStart(6, '0'); }),
    insert: (c) => mutate((d) => {
      d.contracts.unshift({ ...c, receivedAt: new Date().toISOString() });
      for (const role of ['landlord', 'tenant']) d.parties.push({ ref: c.ref, role, name: c[role].name, national_id: c[role].nationalId || '', phone: c[role].phone });
      return view(c);
    }),
    byRequest: (id) => view((open || loadJson()).contracts.find((c) => c.requestId === id)),
    get: (ref) => view((open || loadJson()).contracts.find((c) => c.ref === ref)),
    list: () => loadJson().contracts.map(view).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
    parties: (ref) => loadJson().parties.filter((p) => p.ref === ref),
    addNotice: (ref, type, at, payload) => mutate((d) => {
      const serial = nextDoc(d, 'notice', 'NTC'); d.notices.unshift({ serial, ref, type, at, payload }); return { serial, ref, type, at };
    }),
    listNotices: (ref) => (loadJson().notices || []).filter((n) => n.ref === ref),
    addHandover: (ref, at, net, payload) => mutate((d) => {
      const serial = nextDoc(d, 'handover', 'HND'); d.handovers.unshift({ serial, ref, at, net, payload }); return { serial, ref, at, net };
    }),
    listHandovers: (ref) => (loadJson().handovers || []).filter((h) => h.ref === ref),
    listPayments: (ref) => (loadJson().payments || []).filter((p) => p.ref === ref),
    setPayment: (ref, due, amount, paidAt, method) => mutate((d) => {
      d.payments = d.payments.filter((p) => !(p.ref === ref && p.due === due));
      d.payments.push({ ref, due, amount, paid_at: paidAt, method });
      return { due, amount, paid_at: paidAt, method };
    }),
    backup(file) { if (fs.existsSync(JSON_FILE)) fs.copyFileSync(JSON_FILE, file); },
    backupExt: '.json',
  };
}

/* أي خطأ في فتح السجل يوقف الخدمة بوضوح: سجل فارغ مكان السجل الحقيقي أخطر من خدمة متوقفة. */
let store;
if (DatabaseSync) {
  try { store = sqliteStore(); } catch (e) { fail('تعذر فتح السجل ' + DB_FILE + ' — ' + e.message + '. لم يُكتب أي شيء. راجع النسخ في ' + path.join(DATA, 'backups')); }
  if (fs.existsSync(JSON_FILE)) {
    try {
      const old = loadJson();
      const clash = store.migrate(old);
      if (clash.length) {
        fs.writeFileSync(path.join(DATA, 'contracts.conflicts.json'), JSON.stringify(clash, null, 2));
        console.error('⚠ ' + clash.length + ' عقد له رقم مرجعي مكرر لم يُرحَّل — محفوظ في contracts.conflicts.json');
      }
      fs.renameSync(JSON_FILE, JSON_FILE + '.migrated');
      console.log('تم ترحيل ' + (old.contracts.length - clash.length) + ' عقد من contracts.json إلى SQLite');
    } catch (e) { fail('تعذر ترحيل contracts.json — ' + e.message); }
  }
} else {
  if (fs.existsSync(DB_FILE)) fail('السجل محفوظ بصيغة SQLite ونسخة Node الحالية لا تدعمها. شغّل الخدمة بـ Node 22.13 أو أحدث.');
  try { store = jsonStore(); } catch (e) { fail('تعذر قراءة ' + JSON_FILE + ' — ' + e.message + '. لم يُكتب أي شيء.'); }
}

/* نسخة احتياطية يومية على نفس السيرفر، آخر 14 نسخة */
function dailyBackup() {
  try {
    const dir = path.join(DATA, 'backups');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'tageer-' + todayISO() + store.backupExt);
    if (!fs.existsSync(file)) { store.backup(file + '.tmp'); if (fs.existsSync(file + '.tmp')) fs.renameSync(file + '.tmp', file); }
    const old = fs.readdirSync(dir).filter((f) => /^tageer-\d{4}-\d{2}-\d{2}\.(db|json)$/.test(f)).sort();
    old.slice(0, Math.max(0, old.length - 14)).forEach((f) => fs.unlinkSync(path.join(dir, f)));
  } catch (e) { console.error('⚠ فشلت النسخة الاحتياطية: ' + e.message); }
}
dailyBackup();
setInterval(dailyBackup, 6 * 60 * 60 * 1000).unref();

/* ---------- أدوات ---------- */
const FEES = { residential: 100, nonresidential: 200 };
function decorate(c) {
  const t = todayISO();
  let status = 'active';
  if (c.terms.startDate > t) status = 'upcoming'; else if (c.terms.endDate < t) status = 'ended';
  return { ...c, status, fee: c.fee || FEES[c.contractType] || 0 };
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
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
function readBody(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let n = 0; const chunks = [];
    req.on('data', (c) => { n += c.length; if (n > limit) reject(new HttpError(413, 'البيانات أكبر من المسموح. اختصر الشروط أو الوصف.')); else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { reject(new HttpError(400, 'بيانات غير صالحة.')); } });
    req.on('error', reject);
  });
}
function auth(req) {
  const h = req.headers.authorization || '';
  const t = h.startsWith('Bearer ') ? h.slice(7) : '';
  const s = verify(t);
  /* رمز المشاركة (scope: party) يفتح عقدًا واحدًا من مساره فقط، ولا يُعد دخولًا */
  return s && s.scope === 'register' && s.cm === CODE_MARK ? s : null;
}
/* عنوان العميل: لا نصدّق ترويسات العنوان إلا لو الطلب جاي من بروكسي/نفق على نفس الجهاز */
function clientIp(req) {
  const peer = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  if (peer !== '127.0.0.1' && peer !== '::1') return peer;
  const cf = String(req.headers['cf-connecting-ip'] || '').trim();
  const xff = String(req.headers['x-forwarded-for'] || '').split(',').pop().trim();
  return cf || xff || peer;
}
/* محاولات الدخول الفاشلة: 10 في الدقيقة لكل عنوان، و200 في الساعة للكل (يغطي تغيير العناوين) */
const fails = new Map();
let allFails = { n: 0, at: 0 };
function throttled(ip) {
  const now = Date.now();
  if (now - allFails.at > 3600000) allFails = { n: 0, at: now };
  const rec = fails.get(ip);
  return allFails.n >= 200 || !!(rec && now - rec.at <= 60000 && rec.n >= 10);
}
function noteFail(ip) {
  const now = Date.now();
  allFails.n += 1;
  for (const [k, r] of fails) if (now - r.at > 60000) fails.delete(k);
  const rec = fails.get(ip) || { n: 0, at: now };
  rec.n += 1; fails.set(ip, rec);
}

/* ---------- تنظيف بيانات العقد وفحصها ----------
   نفس قواعد rules.js في الموقع؛ مكررة هنا لأن الخدمة ملف واحد والخادم لا يثق بالمتصفح. */
const latin = (v) => String(v).replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x6f0);
const text = (v, max = 200) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, max) : '');
function num(v) {
  const s = latin(text(v, 40)).replace(/٬/g, ',').replace(/٫/g, '.').replace(/\s|ج\.م\.?/g, '');
  if (!/^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/.test(s)) return NaN;
  return Number(s.replace(/,/g, ''));
}
function isDate(v) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(v + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === v;
}
function phone(v) {
  const s = latin(text(v, 30)).replace(/[^\d+]/g, '');
  return s.replace(/^(\+|00)?20(?=1\d{9}$)/, '0');
}
const CYCLES = ['monthly', 'bimonthly', 'quarterly', 'semiannual', 'annual'];
const PTYPES = ['apartment', 'villa', 'shop', 'office', 'warehouse', 'land', 'other'];
const MAX_AMOUNT = 999999999;
function cleanContract(b) {
  const o = (v) => (v && typeof v === 'object' ? v : {});
  const errors = {};
  const party = (key, label) => {
    const p = o(o(b)[key]);
    const out = { name: text(p.name), nationalId: latin(text(p.nationalId, 30)).replace(/\s/g, ''), phone: phone(p.phone), email: text(p.email), address: text(p.address, 400) };
    if (out.name.length < 3) errors[key + '.name'] = 'اسم ' + label + ' مطلوب.';
    if (out.nationalId && !/^\d{14}$/.test(out.nationalId)) errors[key + '.nationalId'] = 'الرقم القومي يجب أن يكون 14 رقمًا.';
    if (!/^01\d{9}$/.test(out.phone)) errors[key + '.phone'] = 'رقم هاتف ' + label + ' غير صالح.';
    if (!out.address) errors[key + '.address'] = 'محل إقامة ' + label + ' مطلوب.';
    return out;
  };
  const pr = o(o(b).property), t = o(o(b).terms);
  const landlord = party('landlord', 'المؤجر'), tenant = party('tenant', 'المستأجر');
  const property = {
    governorate: text(pr.governorate), city: text(pr.city), address: text(pr.address, 400),
    building: text(pr.building, 60), floor: text(pr.floor, 60), unit: text(pr.unit, 60),
    type: PTYPES.includes(pr.type) ? pr.type : 'other', area: num(pr.area), rooms: latin(text(pr.rooms, 20)),
    furnished: pr.furnished === true || pr.furnished === 'yes' ? 'yes' : 'no', description: text(pr.description, 4000),
  };
  if (!property.governorate) errors['property.governorate'] = 'المحافظة مطلوبة.';
  if (!property.city) errors['property.city'] = 'المدينة أو الحي مطلوب.';
  if (!property.address) errors['property.address'] = 'عنوان العقار مطلوب.';
  if (!(property.area > 0)) errors['property.area'] = 'اكتب المساحة بالأرقام.';
  const day = latin(text(t.paymentDay, 10)), dep = text(t.deposit, 40);
  const terms = {
    startDate: text(t.startDate, 10), endDate: text(t.endDate, 10), rentAmount: num(t.rentAmount),
    cycle: CYCLES.includes(t.cycle) ? t.cycle : 'monthly', paymentDay: day ? Number(day) : '',
    deposit: dep === '' ? 0 : num(dep), specialTerms: text(t.specialTerms, 12000),
  };
  if (!isDate(terms.startDate)) errors['terms.startDate'] = 'تاريخ البداية مطلوب.';
  if (!isDate(terms.endDate)) errors['terms.endDate'] = 'تاريخ النهاية مطلوب.';
  else if (isDate(terms.startDate) && !(terms.endDate > terms.startDate)) errors['terms.endDate'] = 'تاريخ النهاية يجب أن يكون بعد البداية.';
  if (!(terms.rentAmount > 0 && terms.rentAmount <= MAX_AMOUNT)) errors['terms.rentAmount'] = 'اكتب قيمة الإيجار بالأرقام، مثال: 5000 أو 5000.50';
  if (!(terms.deposit >= 0 && terms.deposit <= MAX_AMOUNT)) errors['terms.deposit'] = 'اكتب مبلغ التأمين بالأرقام، مثال: 5000';
  if (day && !(Number.isInteger(terms.paymentDay) && terms.paymentDay >= 1 && terms.paymentDay <= 31)) errors['terms.paymentDay'] = 'يوم السداد رقم من 1 إلى 31.';
  if (!Object.hasOwn(FEES, o(b).contractType)) errors.contractType = 'نوع العقد غير صالح.';
  return { errors, contract: { contractType: o(b).contractType, landlord, tenant, property, terms, listingId: text(o(b).listingId, 60) || undefined } };
}

/* ---------- الخادم ---------- */
const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin || '';
  let url;
  try { url = new URL('http://x' + (req.url.startsWith('/') ? req.url : '/')); } catch { return send(res, 400, { ok: false, error: 'رابط غير صالح.' }, origin); }
  const p = url.pathname.replace(/\/+$/, '') || '/';

  if (req.method === 'OPTIONS') { res.writeHead(204, corsHeaders(origin)); return res.end(); }

  try {
    if (p === '/api/health') return send(res, 200, { ok: true, service: 'tageer-api', version: 3, time: new Date().toISOString() }, origin);

    if (p === '/api/login' && req.method === 'POST') {
      const ip = clientIp(req);
      if (throttled(ip)) return send(res, 429, { ok: false, error: 'محاولات كثيرة، حاول بعد دقيقة.' }, origin);
      const body = await readBody(req);
      const code = String(body.code || '').trim();
      const a = Buffer.from(code), b = Buffer.from(CODE);
      const same = a.length === b.length && crypto.timingSafeEqual(a, b);
      if (!same) noteFail(ip);
      if (!same) return send(res, 401, { ok: false, error: 'كود الدخول غير صحيح.' }, origin);
      const token = sign({ exp: Date.now() + TOKEN_TTL, scope: 'register', cm: CODE_MARK });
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
      const { errors, contract } = cleanContract(body);
      const keys = Object.keys(errors);
      if (keys.length) return send(res, 400, { ok: false, error: errors[keys[0]], errors }, origin);
      const requestId = text(body.requestId, 64) || undefined;
      /* عقد أُنشئ على جهاز أثناء انقطاع السجل: يُرفع برقمه وتاريخه المطبوعين */
      const ref = text(body.ref, 40).toUpperCase();
      if (ref && !/^TGR-\d{4}-[A-Z0-9]{5}-\d{4,8}$/.test(ref)) return send(res, 400, { ok: false, error: 'رقم العقد غير قابل للرفع.' }, origin);
      const made = new Date(text(body.createdAt, 40));
      if (ref && (isNaN(made) || made.getTime() > Date.now() + 86400000)) return send(res, 400, { ok: false, error: 'تاريخ إنشاء العقد غير صالح.' }, origin);
      const out = store.tx(() => {
        const seen = (requestId && store.byRequest(requestId)) || null;
        if (seen) return ref && seen.ref !== ref ? { status: 409, seen } : { status: 200, contract: seen };
        if (ref && store.get(ref)) return { status: 409, seen: store.get(ref) };
        return { status: 201, contract: store.insert({
          ...contract, ref: ref || store.nextRef(thisYear()), createdAt: (ref ? made : new Date()).toISOString(),
          fee: FEES[contract.contractType], requestId,
        }) };
      });
      if (out.status === 409) return send(res, 409, { ok: false, error: 'هذا العقد مسجل بالفعل برقم ' + out.seen.ref + '.' }, origin);
      return send(res, out.status, { ok: true, contract: decorate(out.contract), shared: true }, origin);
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
        if (!['late', 'renew', 'evict'].includes(b.type)) return send(res, 400, { ok: false, error: 'نوع الإخطار مطلوب.' }, origin);
        return send(res, 201, { ok: true, notice: store.tx(() => store.addNotice(ref, b.type, isDate(text(b.at)) ? b.at : todayISO(), b.payload)) }, origin);
      }
      if (kind === 'handovers') {
        if (req.method === 'GET') return send(res, 200, { ok: true, handovers: store.listHandovers(ref) }, origin);
        const b = await readBody(req);
        const parts = [b.deposit, b.unpaid, b.damages].map((v) => (text(v) === '' ? 0 : num(v)));
        if (parts.some((v) => isNaN(v))) return send(res, 400, { ok: false, error: 'مبالغ التسوية غير صالحة.' }, origin);
        const net = Math.round((parts[0] - parts[1] - parts[2]) * 100) / 100;
        return send(res, 201, { ok: true, handover: store.tx(() => store.addHandover(ref, isDate(text(b.at)) ? b.at : todayISO(), net, b.payload)) }, origin);
      }
      if (kind === 'payments') {
        if (req.method === 'GET') return send(res, 200, { ok: true, payments: store.listPayments(ref) }, origin);
        const b = await readBody(req);
        if (!isDate(text(b.due))) return send(res, 400, { ok: false, error: 'تاريخ القسط مطلوب.' }, origin);
        const paidAt = b.paid === false ? null : (isDate(text(b.paidAt)) ? b.paidAt : todayISO());
        return send(res, 200, { ok: true, payment: store.setPayment(ref, String(b.due), Number(b.amount) || 0, paidAt, text(b.method, 60) || null) }, origin);
      }
    }

    const m = p.match(/^\/api\/contracts\/([A-Za-z0-9-]{3,40})$/);
    if (m) {
      const ref = m[1].toUpperCase();
      const shareToken = url.searchParams.get('share') || '';
      if (shareToken) {
        const t = verify(shareToken);
        if (!t || t.scope !== 'party' || t.ref !== ref) return send(res, 403, { ok: false, error: 'رابط المشاركة غير صالح أو منتهي.' }, origin);
      }
      const c = store.get(ref);
      if (!c) return send(res, 404, { ok: false, error: 'لا يوجد عقد بهذا الرقم المرجعي.' }, origin);
      return send(res, 200, { ok: true, contract: decorate(c), shared: true, ...(shareToken ? { readOnly: true } : { parties: store.parties(ref) }) }, origin);
    }

    return send(res, 404, { ok: false, error: 'المسار غير موجود.' }, origin);
  } catch (err) {
    if (err instanceof HttpError) return send(res, err.status, { ok: false, error: err.message }, origin, { Connection: 'close' });
    console.error(new Date().toISOString(), req.method, p, err);
    return send(res, 500, { ok: false, error: 'خطأ في خادم السجل — لم يُحفظ الطلب.' }, origin);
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
