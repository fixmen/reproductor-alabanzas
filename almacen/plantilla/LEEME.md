# Himnos del reproductor

Rama `himnos`, separada del código: no comparte historial con `main`. Lleva los audios originales y la lista que lee la app. **El repositorio debe seguir siendo privado mientras exista esta rama.**

| Archivo | Qué es |
|---|---|
| `himnos/` | Los MP3 originales. No se modifican |
| `letras/` | La letra de cada himno, en un `.txt` con el mismo nombre que su `id`. Es opcional |
| `lista.json` | Título, intérprete, permiso y quién escuchó cada himno |
| `claves-publicas.txt` | Las mismas claves públicas que lleva la app en `main` |
| `publicar.mjs` | Herramienta que prepara y firma. Se genera con `herramientas/armar-almacen.ts`, en `main` |

**Añadir un himno:** subir el MP3 a `himnos/` y agregar su ficha en `lista.json`.
**Retirarlo:** borrar su ficha. Deja de ofrecerse; quien ya lo descargó lo conserva.

Al guardar en esta rama, GitHub revisa todo, firma el catálogo y deja lo que se sirve en la rama `publicado`. Si algo falla, no cambia nada.

La clave privada solo está en el secreto `CLAVE_FIRMA`.
