// Keeps the last good copy, so the timetable still opens without coverage. The network always goes first.
const CACHE = 'enkarterri-1', LIBS = /^https:\/\/(cdn\.jsdelivr\.net|fonts\.googleapis\.com|fonts\.gstatic\.com)\//;
const CORE = ['./', 'app.js', 'mundo.js', 'trenes.js', 'buses.js', 'loader.js', 'idioma.js', ...['horarios', 'via', 'terreno', 'mapa', 'edificios', 'buses', 'lejos'].map(f => `data/${f}.json`), 'data/lejos.jpg', 'favicon.svg', 'manifest.webmanifest',
  ...['build/three.module.min.js', 'examples/jsm/controls/MapControls.js', 'examples/jsm/controls/OrbitControls.js', 'examples/jsm/environments/RoomEnvironment.js'].map(f => 'https://cdn.jsdelivr.net/npm/three@0.170.0/' + f), 'https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700;800&display=swap'];
addEventListener('install', e => { skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => Promise.all(CORE.map(u => c.match(u).then(h => h || c.add(u)).catch(() => { }))))); });
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== CACHE).map(n => caches.delete(n)))).then(() => clients.claim())));
addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url); if (r.method !== 'GET') return;
  if (LIBS.test(r.url)) { e.respondWith(caches.match(r).then(h => h || fetch(r).then(q => { if (q.ok) { const k = q.clone(); caches.open(CACHE).then(c => c.put(r, k)); } return q; }))); return; }
  if (u.origin !== location.origin || u.pathname.endsWith('/live.json')) return;
  const key = r.mode === 'navigate' ? './' : u.origin + u.pathname;
  e.respondWith(fetch(r.mode === 'navigate' ? r.url : r, { cache: 'no-cache' }).then(q => { if (q.ok) { const k = q.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(key, k))); } return q; }).catch(() => caches.match(key).then(h => h || Response.error())));
});
