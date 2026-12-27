# Reproductor de alabanzas

Aplicación web gratuita para escuchar alabanzas cristianas, con descargas y uso completo sin internet. Se diseña primero para el celular y también para escritorio.

**Estado:** el reproductor funciona con los MP3 que cada uno añade; el catálogo público aún no se ha publicado. La prueba de audio de la fase 0 está en `/prueba/`.

## Principios

- Lo descargado funciona sin internet, sin cuentas y sin tope de descargas.
- Cada archivo se comprueba con SHA-256, y el catálogo va firmado.
- Ninguna versión se publica con una prueba fallida.
- Sin anuncios, sin rastreo y sin fines comerciales.

## Qué no va en este repositorio

Es público, así que aquí no se guardan audios, claves ni datos personales. Los audios se alojan aparte y las claves van en los secretos de GitHub y Cloudflare.

## Trabajar con el código

Hace falta Node 22.

```sh
npm ci
npm run dev         # desarrollo
npm run verificar   # tipos, pruebas unitarias y construcción
npx playwright install chromium
npm run e2e         # la app completa en el navegador
```

| Carpeta | Contenido |
| --- | --- |
| `src/nucleo` | Hash, descarga reanudable, firma y lectura de MP3. Se reutiliza en las fases siguientes |
| `src/app` | La app: pantallas, navegación, tema y actualización |
| `src/sw.plantilla.js` | Guarda la app en el dispositivo, con el hash de cada archivo |
| `web` | Páginas de entrada, iconos, cabeceras y archivos públicos |
| `herramientas/publicar.ts` | Prepara y firma el catálogo. No sube nada |
| `herramientas/armar-almacen.ts` | Arma el contenido de la rama privada `himnos` con `almacen/plantilla` |
| `herramientas/claves.html` | Crea las claves de firma en el navegador, sin red |
| `fase0` | App de prueba. Usa tonos sintéticos creados con `herramientas/generar-tonos.ts` |
| `pruebas` | Pruebas unitarias y de navegador |

## Publicación en Cloudflare

1. Cada cambio en `main` pasa por todas las pruebas en GitHub, incluidas las de navegador.
2. Solo si todas pasan, GitHub mueve la rama `produccion` a ese cambio.
3. Cloudflare publica `produccion`. Construcción: `npm run verificar`. Publicación: `npx wrangler deploy`.

No se sube nada directamente a `produccion`.
