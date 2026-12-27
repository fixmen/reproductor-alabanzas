# Himnos del reproductor

Repositorio **privado**. Lleva los audios originales y la lista firmada que lee la app.

| Archivo | Qué es |
|---|---|
| `himnos/` | Los MP3 originales. No se modifican |
| `letras/` | La letra de cada himno, en un `.txt` con el mismo nombre que su `id`. Es opcional |
| `lista.json` | Título, intérprete, permiso y quién escuchó cada himno |
| `lista-pendientes.json` | Fichas de himnos sin aprobar todavía. No se publican; para publicarlos se pasan a `lista.json` |
| `claves-publicas.txt` | Las mismas claves públicas que lleva la app |
| `publicar.mjs` | Herramienta que prepara y firma. Se genera desde el repositorio de la app |

**Añadir un himno:** subir el MP3 a `himnos/` y agregar su ficha en `lista.json`.
**Retirarlo:** borrar su ficha. Deja de ofrecerse; quien ya lo descargó lo conserva.

Al guardar en `main`, GitHub revisa todo, firma el catálogo y deja lo que se sirve en la rama `publicado`. Si algo falla, no cambia nada.

La clave privada solo está en el secreto `CLAVE_FIRMA`.
