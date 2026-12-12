# Sin links de captura: compartir es siempre un link del grupo compartido

**Estado:** vigente. Reemplaza la [ADR 0006](./0006-compartir-por-link-en-solo-lectura.md) (decisión 246 de `docs/PLAN.md`).

## Contexto

Antes de los grupos compartidos (ADR 0015), «Compartir resumen» agregaba un link a una **captura**: una copia fija del grupo, comprimida en el hash de la URL, que se abría en `/shared`, se podía guardar en «Compartidos conmigo» y nunca cambiaba. Con los grupos compartidos, el link para ver muestra el grupo siempre al día. Tener los dos confunde: dos tipos de link de solo lectura, uno que se queda viejo y otro que no.

## Decisión

El dueño del producto decidió eliminar las capturas por completo. No hay casos reales que cuidar, así que se borran también sin período de transición.

- «Compartir resumen» pregunta «¿Qué podrán hacer con el link?», con «Solo ver» (link para ver) o «Ver y editar» (link para editar). Un grupo propio se sube antes con «Subir grupo». Quien abrió el grupo con el link para ver comparte ese mismo link.
- Con los grupos compartidos apagados (`VITE_SHARED_GROUPS`), el resumen va sin link.
- Se borran `/shared` y `/shared/:id`, «Compartidos conmigo», guardar y eliminar capturas, el codec del link y su forma compacta, `SnapshotRepository` y la elección de Viewer por captura. Un link viejo cae en «No encontramos esta página».
- El documento local sube a la versión 5: la migración `v4 → v5` borra la lista `snapshots`, también las capturas dañadas, sin respaldo (eran copias de grupos ajenos).
- Se quitan de la lista permitida de PostHog `share_link_created` y `shared_link_opened`.
- `Snapshot`, `createSnapshot` y `copySnapshotAsGroup` siguen en el dominio, solo como paso intermedio de «Hacer una copia editable» (ADR 0013), que ahora parte de un grupo compartido abierto con el link para ver o de uno dañado.

## Consecuencias

- Compartir siempre pasa por internet: no hay forma de mostrar un grupo a otro teléfono sin subirlo. La promesa de privacidad cambia de «tus datos no salen de tu teléfono» a «salvo los grupos que compartes».
- Mientras el flag esté apagado en producción, el resumen sale sin link.
