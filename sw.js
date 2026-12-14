/* عامل الخدمة: يخزّن واجهة التطبيق وخطوطه للعمل بلا اتصال.
   طلبات الـ API لا تُخزَّن أبدًا حتى لا تُعرض بيانات قديمة كأنها حقيقية. */
const CACHE = 'tageer-shell-v6';
const SHELL = [
  'index.html',
  'app.css',
  'print.css',
  'market.js',
  'modules.js',
  'app.js',
  'tafqeet.js',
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
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const offlineResponse = () =>
    new Response(JSON.stringify({ ok: false, offline: true, error: 'لا يوجد اتصال بالخادم.' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });

  if (url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(request)
        .then((response) => (response && response.status >= 500 ? offlineResponse() : response))
        .catch(offlineResponse)
    );
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (!response || response.status >= 500) throw new Error('origin down');
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put('index.html', copy)).catch(() => {});
          return response;
        })
        .catch(() => caches.match('index.html').then((hit) => hit || caches.match('index.html')))
    );
    return;
  }

  // الأصول (JS/CSS/HTML): الشبكة أولًا حتى لا تعلق نسخة قديمة، والكاش بديل عند الانقطاع
  const isAsset = /\.(js|css|webmanifest)$/.test(url.pathname) || url.pathname === 'index.html' || url.pathname === '/';
  if (isAsset) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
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
