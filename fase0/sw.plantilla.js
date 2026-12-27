// Guarda la app completa y la abre sin internet. El audio no pasa por aquí: va a OPFS.
const VERSION = '__VERSION__';
const ARCHIVOS = __ARCHIVOS__;
const CAJA = `app-${VERSION}`;

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const caja = await caches.open(CAJA);
    // integrity: si un solo archivo llega alterado, la instalación entera falla y sigue la versión anterior.
    await Promise.all(ARCHIVOS.map(async ([ruta, integrity]) => {
      const r = await fetch(ruta, { integrity, cache: 'no-cache' });
      if (!r.ok || r.redirected) throw new Error(`No se pudo guardar ${ruta}`);
      await caja.put(ruta, r);
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const c of await caches.keys()) if (c.startsWith('app-') && c !== CAJA) await caches.delete(c);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const ruta = e.request.mode === 'navigate' ? '/' : url.pathname;
  if (!ARCHIVOS.some(([a]) => a === ruta)) return;
  e.respondWith((async () => (await (await caches.open(CAJA)).match(ruta)) ?? fetch(e.request))());
});
