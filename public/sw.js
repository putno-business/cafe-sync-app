// Halaman: jaringan dulu (maks 4 detik), lalu salinan. Berkas _next/static ber-hash: salinan dulu.
const CACHE = 'cafesync-insight-v1';
const BASE = ['/icon-192.png', '/icon-512.png', '/manifest.webmanifest'];

// Simpan halaman hanya setelah semua berkasnya tersimpan, supaya versi offline tidak pernah setengah jadi.
async function saveApp(cache, res) {
  const html = await res.clone().text();
  const grab = t => [...new Set(t.match(/\/_next\/static\/[^"'\\\s)]+/g) || [])];
  const get = async u => {
    const hit = await cache.match(u);
    if (hit) return hit;
    const r = await fetch(u);
    if (!r.ok) throw new Error(u);
    await cache.put(u, r.clone());
    return r;
  };
  const files = grab(html);
  for (const u of files) {
    const r = await get(u);
    if (u.split('?')[0].endsWith('.css')) for (const f of grab(await r.text())) { files.push(f); await get(f); }
  }
  await cache.put('/', res);
  const keep = new Set(files.map(u => new URL(u, location.origin).href));
  for (const k of await cache.keys()) if (k.url.includes('/_next/static/') && !keep.has(k.url)) await cache.delete(k);
}

self.addEventListener('install', e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await cache.addAll(BASE);
  const res = await fetch('/', { cache: 'no-store' });
  if (!res.ok) throw new Error('halaman');
  await saveApp(cache, res);
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  if (e.request.mode === 'navigate' && url.pathname === '/') {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const net = fetch(e.request).then(res => {
        if (res.ok) e.waitUntil(saveApp(cache, res.clone()).catch(() => {}));
        return res;
      });
      net.catch(() => {});
      const old = await cache.match('/');
      if (!old) return net;
      const slow = new Promise(r => setTimeout(() => r(old), 4000));
      return Promise.race([net.then(r => (r.ok ? r : old), () => old), slow]);
    })());
    return;
  }
  if (url.pathname.startsWith('/_next/static/') || BASE.includes(url.pathname))
    e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
});
