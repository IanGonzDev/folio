// Guarda la app y las imágenes ya vistas para que el binder abra sin conexión.
const V = 'binder-v1';
const SHELL = ['./', 'index.html', 'app.css', 'app.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== 'binder-img').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

const fresh = async req => {
  const c = await caches.open(V);
  try { const r = await fetch(req); if (r.ok) c.put(req, r.clone()); return r; }
  catch { return (await c.match(req, { ignoreSearch: true })) || Response.error(); }
};
const stored = async req => {
  const c = await caches.open('binder-img');
  const hit = await c.match(req);
  if (hit) return hit;
  const r = await fetch(req);
  if (r.ok || r.type === 'opaque') c.put(req, r.clone());
  return r;
};

self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.hostname === 'cards.scryfall.io') return e.respondWith(stored(e.request));
  if (u.origin === location.origin) return e.respondWith(fresh(e.request));
});
