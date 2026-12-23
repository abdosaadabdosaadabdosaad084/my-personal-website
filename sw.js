const CORE = 'quran-core-v303';
const AUDIO = 'quran-audio-v1';
const MEDIA = 'quran-media-v1';
const HADITH = 'quran-hadith-v1';
const SEERAH = 'quran-seerah-v1';
const PAGES = 'quran-pages-v1';
const MUSHAF = 'quran-mushaf-v1';
/* الشل بس — صغير وسريع، والملفات الكبيرة بتتخزن عند أول استخدام */
const ASSETS = [
  './', './index.html', './manifest.json',
  './icon-192.png', './icon-512.png', './icon-maskable-192.png', './icon-maskable-512.png', './apple-touch-icon.png', './favicon-32.png',
  './fonts/AmiriQuran-400-arabic.woff2',
  './fonts/Tajawal-400-arabic.woff2',
  './fonts/Tajawal-700-arabic.woff2',
  './bell.wav',
  './mushaf-glass.html', './mushaf-classic.html'
];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CORE);
    let done = 0;
    try { self.skipWaiting(); } catch (err) {}
    for (const u of ASSETS) {
      try {
        const abs = new URL(u, self.registration.scope).href;
        const ctl = new AbortController();
        const tm = setTimeout(() => ctl.abort(), 6000);
        const r = await fetch(new Request(abs, { cache: 'reload', signal: ctl.signal }));
        clearTimeout(tm);
        if (r && r.ok) await c.put(abs, r);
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
    await Promise.all(keys.filter(k => k !== CORE && k !== AUDIO && k !== MEDIA && k !== HADITH && k !== SEERAH && k !== PAGES && k !== MUSHAF).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.hostname.endsWith('everyayah.com') || url.hostname.endsWith('mp3quran.net')) { e.respondWith(rangeFirst(req, AUDIO)); return; }
  if (url.hostname === 'api.quran.com' && url.pathname.indexOf('/verses/by_page/') !== -1) { e.respondWith(cacheFirst(req, PAGES)); return; }
  if (url.pathname.indexOf('/media/') !== -1) { e.respondWith(mediaFirst(req)); return; }
  if (url.href.indexOf('quran-pages-images') !== -1) { e.respondWith(cacheFirst(req, MUSHAF)); return; }
  if (/\/hadith-(bukhari|muslim)\.json$/.test(url.pathname)) { e.respondWith(cacheFirst(req, HADITH)); return; }
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') { e.respondWith(navFallback(req)); return; }
  if (/\.mp3$/i.test(url.pathname)) { e.respondWith(rangeFirst(req, AUDIO)); return; }
  if (/\.(wav|m4a|ogg)$/i.test(url.pathname)) { e.respondWith(rangeFirst(req, CORE)); return; }
  if (/\.(html|js|json)$/i.test(url.pathname) && url.pathname.indexOf('quran-data') === -1) { e.respondWith(netFirst(req, CORE)); return; }
  e.respondWith(cacheFirst(req, CORE));
});

/* Audio elements ask with a Range header; a cached full file must be sliced by hand. */
async function rangeFirst(req, cacheName) {
  const c = await caches.open(cacheName);
  const range = req.headers.get('range');
  const hit = (await c.match(req, { ignoreSearch: true })) || (await c.match(req.url, { ignoreSearch: true }));
  if (hit) {
    if (range) return sliceResponse(hit, range);
    return hit;
  }
  try {
    const res = await fetch(req);
    if (res && res.ok && res.status === 200) c.put(req, res.clone());
    return res;
  } catch (err) {
    const again = await c.match(req, { ignoreSearch: true });
    if (again) return range ? sliceResponse(again, range) : again;
    return new Response('', { status: 503 });
  }
}

async function sliceResponse(res, rangeHeader) {
  try {
    const buf = await res.clone().arrayBuffer();
    const m = /bytes=(\d*)-(\d*)/.exec(rangeHeader || '');
    let start = 0, end = buf.byteLength - 1;
    if (m) {
      if (m[1]) start = +m[1];
      if (m[2]) end = Math.min(+m[2], end);
    }
    if (start > end) start = 0;
    const chunk = buf.slice(start, end + 1);
    return new Response(chunk, {
      status: 206,
      statusText: 'Partial Content',
      headers: {
        'Content-Type': res.headers.get('Content-Type') || 'audio/mpeg',
        'Content-Range': 'bytes ' + start + '-' + end + '/' + buf.byteLength,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(chunk.byteLength)
      }
    });
  } catch (e) {
    return res;
  }
}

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

async function netFirst(req, cacheName) {
  const c = await caches.open(cacheName);
  try {
    const r = await fetch(new Request(req.url, { cache: 'no-store' }));
    if (r && r.ok) c.put(req, r.clone());
    return r;
  } catch (err) {
    const hit = await c.match(req);
    return hit || new Response('', { status: 503 });
  }
}

async function navFallback(req) {
  const c = await caches.open(CORE);
  const idx = new URL('./index.html', self.registration.scope).href;
  const cached = (await c.match(idx, { ignoreSearch: true })) || (await c.match(idx)) || (await c.match(new URL('./', self.registration.scope).href));
  const net = fetch(new Request(req.url, { cache: 'no-store', credentials: 'same-origin' })).then(r => { if (r && r.ok) c.put(idx, r.clone()); return r; }).catch(() => null);
  if (!cached) {
    const r = await net;
    return r || new Response('offline', { status: 503 });
  }
  /* بنستنى النت لحد ٦ ثواني قبل ما نرجع للنسخة المخزنة — عشان ما يفتحش نسخة قديمة */
  const timeout = new Promise(res => setTimeout(() => res(null), 6000));
  const fresh = await Promise.race([net, timeout]);
  return fresh || cached;
}

