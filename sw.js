const CACHE = 'aap-v55';
const ASSETS = ['./', './index.html', './style.css?v=55', './data.js?v=55', './holidays.js?v=55', './evidence.js?v=55', './jal.css?v=55', './jal-quality.js?v=55', './jal-discover.js?v=55', './jal-ui.js?v=55', './rtw-engine.js?v=55', './rtw-search.js?v=55', './rtw-ui.js?v=55', './app.js?v=55', './manifest.webmanifest', './icon.svg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('aap-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return r; }).catch(() => caches.match(e.request)));
});
