// Offline support: keeps the app and the last track list available with no signal.
// Map tiles are not cached.
const V = 'at-v5';
const SHELL = ['./', 'index.html', 'privacy.html', 'style.css', 'app.js', 'config.js', 'data/tracks.json', 'manifest.webmanifest', 'icons/icon-192.png',
  'vendor/leaflet/leaflet.css', 'vendor/leaflet/leaflet.js', 'vendor/leaflet.markercluster.js', 'vendor/MarkerCluster.css'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // live data and tiles go straight to the network
  // Network first for our own files (so updates show quickly), cache as fallback
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});
