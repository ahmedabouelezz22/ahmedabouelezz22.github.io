/* عامل الخدمة: يخزّن واجهة التطبيق وخطوطه للعمل بلا اتصال.
   طلبات الـ API لا تُخزَّن أبدًا حتى لا تُعرض بيانات قديمة كأنها حقيقية. */
const CACHE = 'tageer-shell-v7';
const SHELL = [
  'index.html',
  'app.css',
  'print.css',
  'tafqeet.js',
  'rules.js',
  'config.js',
  'local-api.js',
  'records.js',
  'modules.js',
  'market.js',
  'payments.js',
  'notices.js',
  'terminations.js',
  'brokers.js',
  'verification.js',
  'admin.js',
  'guide.js',
  'app.js',
  'manifest.webmanifest',
  'icon-192.png',
  'icon-512.png',
  'NotoSansArabic-Regular.ttf',
  'NotoSansArabic-Bold.ttf',
  'NotoNaskhArabic-Regular.ttf',
  'NotoNaskhArabic-Bold.ttf',
  'NotoKufiArabic-Bold.ttf',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      /* فشل أي ملف يُفشل التثبيت كله: تبقى النسخة السابقة العاملة ويعيد المتصفح المحاولة لاحقًا */
      .then((cache) => cache.addAll(SHELL.map((file) => new Request(file, { cache: 'no-cache' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('tageer-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function networkFirst(request, key) {
  return fetch(request, { cache: 'no-cache' })
    .then((response) => {
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const copy = response.clone();
      caches.open(CACHE).then((cache) => cache.put(key, copy)).catch(() => {});
      return response;
    })
    .catch(() => caches.match(key).then((hit) => hit || Response.error()));
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // صفحة التطبيق نفسها فقط: فتح أي ملف آخر على الموقع لا يحل محلها في النسخة المحفوظة
  if (request.mode === 'navigate') {
    const root = new URL('./', self.location).pathname;
    if (url.pathname !== root && url.pathname !== root + 'index.html') return;
    event.respondWith(networkFirst(request, 'index.html'));
    return;
  }

  // الأصول: الشبكة أولًا حتى لا تعلق نسخة قديمة، والكاش بديل عند الانقطاع
  if (/\.(js|css|webmanifest)$/.test(url.pathname)) {
    event.respondWith(networkFirst(request, request));
    return;
  }

  event.respondWith(
    caches.match(request).then((hit) => {
      if (hit) return hit;
      return fetch(request).then((response) => {
        if (response && response.status >= 500) return caches.match(request).then((c) => c || response);
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return response;
      });
    })
  );
});
