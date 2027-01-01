const CORE = 'quran-core-v404b';
const HADITH = 'quran-hadith-v1';
const AUDIO = 'quran-audio-v1';
const MEDIA = 'quran-media-v1';
const ASSETS = [
 './', './index.html', './manifest.json',
 './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png', './favicon-32.png',
 './fonts/AmiriQuran-400-arabic.woff2',
 './fonts/Tajawal-400-arabic.woff2',
 './fonts/Tajawal-700-arabic.woff2',
 './quran-data.json', './quran-data-v2.json',
 './mushaf.html'
];

self.addEventListener('install', e => {
 e.waitUntil((async () => {
 const c = await caches.open(CORE);
 let done = 0;
 for (const u of ASSETS) {
 try {
 const r = await fetch(new Request(u, { cache: 'reload' }));
 if (r && r.ok) await c.put(u, r);
 } catch (err) { /* keep installing even if one asset fails */ }
 done++;
 try {
 const cls = await self.clients.matchAll({ includeUncontrolled: true, type: 'window' });
 cls.forEach(cl => cl.postMessage({ type: 'precache', done, total: ASSETS.length }));
 } catch (err) {}
 }
 await self.skipWaiting();
 })());
});

self.addEventListener('activate', e => {
 e.waitUntil((async () => {
 const keys = await caches.keys();
 await Promise.all(keys.filter(k => k !== CORE && k !== AUDIO && k !== MEDIA && k !== HADITH).map(k => caches.delete(k)));
 await self.clients.claim();
 })());
});

self.addEventListener('fetch', e => {
 const req = e.request;
 if (req.method !== 'GET') return;
 const url = new URL(req.url);

 if (url.hostname.endsWith('everyayah.com')) { e.respondWith(cacheFirst(req, AUDIO)); return; }
 if (url.pathname.indexOf('/media/') !== -1) { e.respondWith(mediaFirst(req)); return; }
 if (url.origin !== self.location.origin) return;

 if (req.mode === 'navigate') { e.respondWith(navFallback(req)); return; }
 e.respondWith(cacheFirst(req, CORE));
});

async function mediaFirst(req) {
 const c = await caches.open(MEDIA);
 const hit = await c.match(req.url, { ignoreSearch: true });
 if (hit) return hit;
 try { return await fetch(req); } catch (err) { return new Response('', { status: 503 }); }
}

async function cacheFirst(req, cacheName) {
 const c = await caches.open(cacheName);
 const hit = await c.match(req);
 if (hit) return hit;
 try {
 const res = await fetch(req);
 if (res && res.ok) c.put(req, res.clone());
 return res;
 } catch (err) {
 const hit2 = await c.match(req);
 if (hit2) return hit2;
 return new Response('{"error":"offline"}', { status: 503, headers: { 'Content-Type': 'application/json' } });
 }
}

async function shellOk(res) {
 try {
 if (!res || !res.ok) return false;
 const t = await res.clone().text();
 return t.length > 150000 && t.indexOf('id="jserr"') !== -1 && t.indexOf('playAyah') !== -1 && t.lastIndexOf('</html>') !== -1;
 } catch (e) { return false; }
}

async function navFallback(req) {
 const c = await caches.open(CORE);
 /* ١) الشبكة الأول بمهلة قصيرة: أي نشر جديد يوصل من أول فتحة، ومفيش نسخة قديمة تخدم */
 try {
 const fresh = await Promise.race([
 fetch(req),
 new Promise(function (res) { setTimeout(function () { res(null); }, 3500); })
 ]);
 if (fresh && fresh.ok) {
 try { c.put('./index.html', fresh.clone()); } catch (e) {}
 return fresh;
 }
 } catch (err) {}
 /* ٢) مفيش نت أو بطيء → الكاش، بس لو سليم */
 try {
 const exact = await c.match(req, { ignoreSearch: true });
 if (exact && await shellOk(exact)) return exact;
 } catch (err) {}
 const hit = (await c.match('./index.html')) || (await c.match('./'));
 if (hit && await shellOk(hit)) {
 /* ٢) نحدّث كاش الصفحة الرئيسية بس لما الطلب يكون فعلاً ليها — مش أي تنقّل */
 try {
 const p = new URL(req.url).pathname;
 if (p === '/' || p.endsWith('/index.html')) {
 fetch(req).then(r => { if (r && r.ok) c.put('./index.html', r.clone()); }).catch(() => {});
 }
 } catch (err) {}
 return hit;
 }
 try { return await fetch(req); } catch (err) { return new Response('offline', { status: 503 }); }
}

// v332

// b335

// c337

// d338

// e339
// f340 network-first shell
