// Keeps the last good copy, so the timetable still opens without coverage. The network always goes first.
const CACHE = 'enkarterri-25', LIBS = /^https:\/\/(cdn\.jsdelivr\.net|fonts\.googleapis\.com|fonts\.gstatic\.com)\//;
const CORE = ['./', 'app.js', 'mundo.js', 'sitios.js', 'bocas.js', 'pintor.js', 'gestos.js', 'mapa-v.webp', 'mapa-h.webp', 'mapa-vn.webp', 'mapa-hn.webp', 'tunel.js', 'trenes.js', 'buses.js', 'idioma.js', ...['horarios', 'via', 'terreno', 'mapa', 'buses', 'lejos'].map(f => `data/${f}.json`), 'data/lejos.jpg', 'data/alzado.gz', 'data/puentes.json', 'favicon.svg', 'manifest.webmanifest',
  ...['build/three.module.min.js', 'examples/jsm/controls/MapControls.js', 'examples/jsm/controls/OrbitControls.js', 'examples/jsm/environments/RoomEnvironment.js'].map(f => 'https://cdn.jsdelivr.net/npm/three@0.170.0/' + f), 'https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700;800&display=swap'];
addEventListener('install', e => { skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => Promise.all(CORE.map(u => c.match(u).then(h => h || c.add(u)).catch(() => { }))))); });
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== CACHE).map(n => caches.delete(n)))).then(() => clients.claim())));
addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url); if (r.method !== 'GET') return;
  if (LIBS.test(r.url)) { e.respondWith(caches.match(r).then(h => h || fetch(r).then(q => { if (q.ok) { const k = q.clone(); caches.open(CACHE).then(c => c.put(r, k)); } return q; }))); return; }
  if (u.origin !== location.origin || u.pathname.endsWith('/live.json')) return;
  const key = r.mode === 'navigate' && !u.pathname.includes('/horarios/') ? './' : u.origin + u.pathname;
  e.respondWith(fetch(r.mode === 'navigate' ? r.url : r, { cache: 'no-cache' }).then(q => { if (q.ok) { const k = q.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(key, k))); } return q; }).catch(() => caches.match(key).then(h => h || Response.error())));
});
// notices of saved trips
addEventListener('push', e => { let m = {}; try { m = e.data.json(); } catch { } e.waitUntil(registration.showNotification(m.title || 'Transporte Enkarterri', { body: m.body || '', tag: m.tag, renotify: !!m.tag, icon: 'icono-180.png', badge: 'insignia-96.png', data: { url: m.url || './' } })); });
addEventListener('notificationclick', e => { e.notification.close(); const u = new URL(e.notification.data?.url || './', registration.scope).href; e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(L => L.length ? L[0].focus().then(w => w.navigate ? w.navigate(u) : 0) : clients.openWindow(u))); });
