// GOAT Note service worker: makes the app open offline and receives shared files.
// When you change a library, icon or this list, raise the number in CACHE.
const CACHE = 'goatnote-app-v1';
const SHARED = 'goatnote-shared';
const FILES = [
  './index.html', './manual.html', './manifest.webmanifest',
  './pdf.min.js', './pdf.worker.min.js', './mathjax-tex-svg.js', './jszip.min.js', './docx-preview.min.js',
  './icon-192.png', './icon-512.png', './icon-maskable.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('goatnote-app-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function receiveShare(request) {
  const form = await request.formData();
  const cache = await caches.open(SHARED);
  let i = 0;
  for (const file of form.getAll('files')) {
    if (!(file instanceof File)) continue;
    await cache.put(`./shared-file-${Date.now()}-${i++}`, new Response(file, {
      headers: { 'Content-Type': file.type || 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name) }
    }));
  }
  return Response.redirect('./index.html?shared=1', 303);
}

// Pages: newest version when online, saved copy when offline or slow
async function page(request, event) {
  const path = new URL(request.url).pathname;
  const key = path.endsWith('/manual.html') ? './manual.html' : /\/(index\.html)?$/.test(path) ? './index.html' : null;
  if (!key) return fetch(request);
  const cache = await caches.open(CACHE);
  const saved = await cache.match(key);
  const fresh = fetch(request).then(async (res) => {
    if (res.ok) await cache.put(key, res.clone());
    return res;
  });
  event.waitUntil(fresh.catch(() => {}));
  if (!saved) return fresh;
  const slow = new Promise(resolve => setTimeout(() => resolve(saved), 3000));
  return Promise.race([fresh.catch(() => saved), slow]);
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return;
  if (e.request.method === 'POST' && url.pathname.endsWith('/share')) {
    e.respondWith(receiveShare(e.request));
  } else if (e.request.mode === 'navigate') {
    e.respondWith(page(e.request, e));
  } else if (e.request.method === 'GET') {
    e.respondWith(caches.open(CACHE).then(c => c.match(e.request)).then(hit => hit || fetch(e.request)));
  }
});
