// Guarda la app completa y la abre sin internet. El audio no pasa por aquí: va a OPFS.
const VERSION = '__VERSION__';
const ARCHIVOS = __ARCHIVOS__;
const CAJA = `app-${VERSION}`;
const RUTAS = new Set(ARCHIVOS.map(([ruta]) => ruta));

async function huella(respuesta) {
  const b = new Uint8Array(await crypto.subtle.digest('SHA-256', await respuesta.arrayBuffer()));
  return `sha256-${btoa(String.fromCharCode(...b))}`;
}

/** Baja un archivo y solo lo guarda si coincide con su hash. */
async function traer(caja, ruta, integrity) {
  const r = await fetch(ruta, { integrity, cache: 'no-cache', credentials: 'omit' });
  if (!r.ok || r.redirected) throw new Error(`No se pudo guardar ${ruta}`);
  await caja.put(ruta, r);
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const caja = await caches.open(CAJA);
    try {
      await Promise.all(ARCHIVOS.map(async ([ruta, integrity]) => {
        // Lo que no cambió se copia de la versión anterior, sin gastar datos.
        const previo = await caches.match(ruta);
        if (previo && (await huella(previo.clone())) === integrity) await caja.put(ruta, previo);
        else await traer(caja, ruta, integrity);
      }));
    } catch (x) {
      await caches.delete(CAJA);
      throw x; // Falla la instalación entera: sigue la versión anterior.
    }
    // La página de la fase 0 no sabe pedir el cambio: si la copia anterior es suya, se releva sola.
    const otras = (await caches.keys()).filter((c) => c.startsWith('app-') && c !== CAJA);
    const deFase0 = await Promise.all(otras.map(async (c) => !(await (await caches.open(c)).match('/tema.js'))));
    if (deFase0.includes(true)) await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const c of await caches.keys()) if (c.startsWith('app-') && c !== CAJA) await caches.delete(c);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => {
  if (e.data === 'activar') self.skipWaiting();
  else if (e.data === 'comprobar') {
    e.waitUntil((async () => {
      const caja = await caches.open(CAJA);
      let reparados = 0;
      const malos = [];
      for (const [ruta, integrity] of ARCHIVOS) {
        const r = await caja.match(ruta);
        if (r && (await huella(r)) === integrity) continue;
        try { await traer(caja, ruta, integrity); reparados++; } catch { malos.push(ruta); }
      }
      e.ports[0].postMessage({ version: VERSION, total: ARCHIVOS.length, reparados, malos });
    })());
  }
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const navega = e.request.mode === 'navigate';
  const ruta = !navega ? url.pathname : url.pathname.startsWith('/prueba') ? '/prueba/' : '/';
  if (!RUTAS.has(ruta)) return;
  e.respondWith((async () => (await (await caches.open(CAJA)).match(ruta)) ?? fetch(e.request))());
});
