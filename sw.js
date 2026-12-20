// Uygulama kabuğu önbellekte: bağlantı zayıfken de açılır. Veriler önce ağdan, olmazsa son kayıttan (app.js).
const SURUM = 'bt-bulut-6';
const KABUK = ['./', './index.html', './app.js', './ayar.js', './stil.css', './manifest.webmanifest', './ikon-180.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(SURUM).then((c) => c.addAll(KABUK)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== SURUM).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(SURUM);
    const anahtar = e.request.mode === 'navigate' ? './index.html' : e.request;
    try {
      const r = await fetch(e.request);
      if (r.ok) c.put(anahtar, r.clone());
      return r;
    } catch { return (await c.match(anahtar, { ignoreSearch: true })) || Response.error(); }
  })());
});

// Kilit ekranı hatırlatmaları (bulut sabah 08:30 / akşam 18:00 gönderir)
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data?.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Büro Takip', { body: d.body || '', icon: 'ikon-180.png', badge: 'ikon-180.png', tag: d.tag || 'bt-hatirlatma', data: { url: d.url || './' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const pencereler = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (pencereler.length) return pencereler[0].focus();
    return self.clients.openWindow(e.notification.data?.url || './');
  })());
});
