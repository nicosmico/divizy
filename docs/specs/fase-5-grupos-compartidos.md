# Spec · Fase 5: grupos compartidos

Estado: **lista para implementar**. Decisiones: [ADR 0015](../adr/0015-grupos-compartidos-con-firebase.md) y decisión 243 de [`PLAN.md`](../PLAN.md). Vocabulario: [`CONTEXT.md`](../../CONTEXT.md) (Shared group, Edit link, Read-only link, Pending expense, Leave group, Change).

## Problema

Hoy un grupo vive en un solo teléfono. Quien recibe un link ve una captura fija o hace una copia que se separa. En un viaje, cada persona anota en su teléfono y después alguien tiene que juntar todo a mano. Queremos que varias personas editen el mismo grupo, en tiempo real, **sin registrarse y sin costo**.

## Objetivos

- Que cualquiera con el link para editar pueda anotar gastos y ver los saldos al día desde su teléfono.
- Que se pueda mostrar un grupo, siempre al día, sin dar permiso para editar.
- No cambiar nada para quien nunca comparte: sus grupos siguen solo en su teléfono y la app no pesa más.
- Que los números cuadren igual que hoy: el dominio no cambia sus reglas de dinero.

## Fuera de alcance

Cuentas o registro, notificaciones push, foto de la boleta, permisos distintos entre quienes editan, resolver conflictos campo por campo, editar o borrar sin conexión, volver un grupo compartido a local, y respaldo o exportación (Fase 6).

## Historias de usuario

1. Como **Ana**, en un grupo local toco «Invitar a editar», confirmo y obtengo un link para editar y uno para ver, que comparto por WhatsApp.
2. Como **Beto**, abro el link para editar, elijo quién soy y veo el grupo. Si no estoy en la lista, toco «No estoy en la lista, agregarme», me agrego en Miembros y quedo marcado como «tú».
3. Como **Carla**, abro el link para ver y veo Gastos y Saldos siempre al día, sin poder editar.
4. Como **Beto**, sin señal en la montaña, agrego un gasto. Se sube solo cuando vuelve la señal.
5. Como **Beto**, sin señal, intento editar un gasto existente y la app me dice que necesito conexión.
6. Como **Ana**, si se filtró el link para editar, lo cambio. Quienes ya estaban siguen adentro.
7. Como **Beto**, abro el historial de cambios y veo «Ana eliminó Supermercado $10.000 · hace 2 h».
8. Como **Beto**, salgo de un grupo compartido y desaparece de mi lista, pero sigue para los demás.
9. Como **Ana**, si Beto cambió el gasto que yo estaba editando, al guardar veo «Beto cambió este gasto mientras lo editabas. Tus cambios no se guardaron.» y el formulario se recarga con su versión.

## Comportamiento

### Convertir un grupo local

- **Entrada:** «Invitar a editar», en el menú del grupo y junto a «Compartir resumen» en Saldos.
- **Confirmación:** «Las personas con el link podrán ver y editar los nombres, gastos y pagos. El grupo se guardará en internet.»
- **Al confirmar**, se sube el grupo con el mismo `id`, miembros (con sus caras), gastos, pagos, moneda y ajustes. Luego se crean los dos invites y la ficha de quien lo subió (`edit`), y el grupo local pasa a ser una referencia a ese Shared group, en el mismo lugar de Mis grupos y con el ícono Lucide `Users`. Si la subida falla, el grupo sigue local y no cambia nada.
- **Viewer:** la elección «quién eres» del teléfono se conserva.

### Links

- **Formato:** `https://divizy.web.app/g/<código>`, con un código de 16 caracteres base64url generado con `nanoid(16)`. Un mismo formato para los dos tipos: el rol lo dice el invite.
- **«Compartir link para editar» y «Compartir link para ver»** usan Web Share o copian, igual que hoy el resumen. El resumen de texto sigue llevando el link de captura en los grupos locales; en los compartidos lleva el link para ver.
- **«Cambiar link para editar» / «Cambiar link para ver»** (solo quien edita) borran el invite y crean otro. Antes se confirma con «El link anterior dejará de servir para entrar. Quienes ya están en el grupo siguen.»
- **Abrir `/g/<código>`:** sesión anónima → `get invites/<código>` → crear la ficha si no existe → abrir el grupo. Errores:
  - El invite no existe: «Este link ya no sirve. Pídele uno nuevo a alguien del grupo.»
  - Sin conexión en la primera apertura: «Necesitas conexión para abrir este grupo por primera vez.»
- **Si el teléfono ya tiene ficha** con otro rol: con un link para editar, quien era `view` borra su propia ficha y crea una `edit` (el rol de una ficha nunca se actualiza). Un link para ver no le baja el rol a quien ya edita.

### Dentro de un grupo compartido

- Es la misma pantalla de hoy (pestañas Gastos, Saldos y Miembros) y se actualiza en tiempo real.
- **Con link para ver:** el modo solo lectura de las capturas (`useReadOnly()`), sin Miembros ni opciones del grupo. «Hacer una copia editable» crea un grupo local, como con una captura.
- **Leave group:** en el menú, «Salir del grupo» reemplaza a «Eliminar grupo». Confirma, borra la ficha propia y la referencia local, y deja intacto el grupo para los demás.
- **Historial de cambios:** una entrada del menú abre la lista, del más nuevo al más viejo y de a 50 por página, con «[Viewer o "Alguien"] [verbo] [qué] [monto] · [cuándo]». Se registran: crear, editar y eliminar gastos y pagos; agregar, renombrar y eliminar miembros; cambiar el nombre, la moneda o «Registrar pagos»; y cambiar links.

### Sin conexión

- La conexión se considera caída si `navigator.onLine` es `false`, si el último snapshot vino de la caché (`metadata.fromCache`) después del timeout, o si Firestore devolvió `unavailable` o `resource-exhausted`.
- **Aviso fijo:** «Sin conexión: los gastos que agregues se subirán cuando vuelva la señal.» Con `resource-exhausted`, el aviso es «Divizy no puede guardar en internet ahora; tus gastos nuevos se subirán más tarde.».
- **Agregar gasto y Agregar pago** funcionan y quedan como Pending expense, con un ícono de reloj en la fila hasta que Firestore confirma la escritura (`hasPendingWrites`).
- **Requieren conexión** editar, eliminar, deshacer, miembros, ajustes del grupo, links, salir del grupo y «Marcar como pagado» (que crea un pago, pero desde una transferencia sugerida que puede haber cambiado). Mientras no hay conexión, el botón está deshabilitado y explica «Necesitas conexión para editar».
- **Al volver la señal**, un pendiente que ya no pasa la validación del dominio contra el grupo actual (por ejemplo, porque nombra a un miembro eliminado) no se cuenta y aparece en un aviso: «1 gasto no se pudo guardar: Carla ya no está en el grupo», con Revisar, que abre el formulario con lo inválido quitado y la división recalculada, y Descartar.

### Concurrencia

- Las operaciones con conexión corren en una transacción de Firestore: leer el grupo, aplicar la función del dominio y escribir solo las diferencias (`diffGroup`).
- Al editar o eliminar un gasto o pago, la transacción compara la `revision` de la entidad con la del momento en que se abrió el formulario. Si cambió, no escribe y el formulario se recarga con «[Viewer o "Alguien"] cambió este gasto mientras lo editabas. Tus cambios no se guardaron.». Con el formulario abierto, el aviso aparece apenas llega el snapshot.
- El deshacer de hoy (comparación por `updatedAt`) se mantiene y usa la misma transacción.

### Datos inválidos

Al leer, cada gasto o pago que no pasa `getGroupIssues` (por ejemplo, partes que no suman o un pagador inexistente) se aparta: no entra en saldos, totales ni resumen. Un aviso dice «1 gasto tiene datos inválidos y no se está contando», con Ver (solo lectura) y Eliminar. Si lo inválido es el grupo mismo (nombre, moneda o miembros), se muestra «Este grupo tiene datos dañados» con «Hacer una copia editable» de lo que sí sirve.

### Retención

Cada apertura actualiza, como máximo una vez al día por teléfono, `expireAt = ahora + 12 meses` en el grupo y en la ficha propia. Un `change` nace con `expireAt = ahora + 12 meses` y no se renueva. **La TTL de Firestore no está disponible en Spark** (pide facturación). En su lugar, un GitHub Action mensual borra con el Admin SDK lo vencido: grupos (con sus subcolecciones, vía `recursiveDelete`), `invites` y `changes`. Usa una cuenta de servicio propia con Cloud Datastore User, guardada como secreto del repo. Preguntas frecuentes explica que un grupo compartido sin abrir en 12 meses se borra.

## Modelo de datos (Firestore)

```
invites/{code}                    { groupId, role: 'edit'|'view', createdAt, expireAt }
groups/{g}                        { schemaVersion: 1, name, currency, recordPayments,
                                    members: Member[],                    // en orden (decide el resto)
                                    expenses: { [id]: Expense },          // por id: dos altas sin conexión no se pisan
                                    payments: { [id]: Payment },
                                    createdAt, updatedAt, expireAt }
groups/{g}/private/links          { editCode, viewCode }               // legible solo con role edit
groups/{g}/members/{uid}          { code, role, createdAt, expireAt }
groups/{g}/changes/{id}           { at, viewerMemberId|null, kind, summary, expireAt }
```

- `Expense` y `Payment` suman `revision` (opcional, ausente = 0, sube en cada edición). Se eligió un contador y no una hora para no depender del reloj de cada teléfono. El documento local sigue en v4.
- Los códigos de los links van en `private/links` y no en `groups/{g}`, porque quien solo mira puede leer el grupo y eso le daría el link para editar.
- El documento debe quedar bajo 1 MiB. Se mide en un test con un grupo de 2.000 gastos de 8 miembros. Si un grupo supera 900 KB, se avisa al agregar.

## Reglas de seguridad

Las de la ADR 0015, más estas:

- `invites/{code}`: se permite `get`. `list` está prohibido. `create` y `delete` exigen `role == 'edit'` en el grupo del invite. No se permite `update`.
- `members/{uid}`: `create` según la ADR. `delete` solo para la propia ficha. `update` solo de `expireAt` en la propia ficha. `get` solo para la propia ficha.
- `groups/{g}`:
  - `create` por un usuario autenticado, en un batch con su ficha `edit` y los dos invites (`getAfter`).
  - `update` exige `role == 'edit'`, con dos excepciones: `expireAt` lo puede actualizar cualquier miembro, y `schemaVersion` no cambia.
  - Las reglas revisan tipos y tamaños del grupo: nombre de 1 a 80 caracteres, ≤ 50 miembros, ≤ 3.000 gastos y ≤ 3.000 pagos, y ningún campo desconocido. No revisan cada gasto (montos, textos), porque las reglas no pueden recorrer un mapa: eso lo cubre la validación al leer (`partitionValidEntities`).
  - No se permite `delete` desde el cliente (lo borra el borrado mensual).
- `changes`: `create` exige `role == 'edit'` y no se permite `update` ni `delete`.
- **App Check obligatorio** en Firestore, con reCAPTCHA Enterprise o v3.

Cada fila de la traza de la ADR es un test de reglas (`@firebase/rules-unit-testing` con el emulador, en CI).

## Arquitectura

- **Dominio** (`src/domain`, sin Firebase):
  - `diffGroup(prev, next)` → parches `{ path, value | delete }`, con la propiedad de que aplicar los parches sobre `prev` da `next`;
  - `toSharedDoc` / `fromSharedDoc`;
  - `partitionValidEntities(group)` → `{ group, invalid }`;
  - `Change` y `describeChange`;
  - y la `revision` que suben las operaciones que editan gastos (editar y eliminar un miembro).
- **Datos** (`src/data/shared/`): puerto `SharedGroupGateway` (`create`, `join`, `subscribe`, `transact`, `addOffline`, `rotateLink`, `leave`, `listChanges`) e implementación `FirestoreSharedGroupGateway`, cargada con `import()` solo al abrir o crear un grupo compartido. También `InMemorySharedGroupGateway` para tests de componentes, con una suite de contrato que corre contra ambas (la de Firestore, con el emulador).
- **Referencias locales:** `SharedGroupRefRepository` (`divizy.shared`, propia clave) con `{ groupId, code, role }` por grupo. Mis grupos mezcla locales y referencias.
- **UI:** `useGroupOperation` elige el camino (local o compartido) según el grupo. Las pestañas no cambian. Hay una feature nueva, `src/features/shared/`, con la ruta `/g/:code`, el diálogo «Invitar a editar», los links, el historial, los avisos de conexión e inválidos y «Salir del grupo».
- **Configuración:** la config web de Firebase va en `src/lib/firebase-config.ts` (es pública). `VITE_SHARED_GROUPS` (bandera de build) esconde «Invitar a editar» hasta el último issue; `/g/:code` funciona siempre que la bandera esté en `true`.
- **Presupuesto de peso:** el chunk de Firebase queda fuera del inicial. `bundle-budget.json` suma la entrada `shared.js`, y el JS inicial no puede crecer más de 1 kB.

## Medición (ADR 0012, solo la lista)

`shared_group_created`, `shared_link_opened` (`role`), `shared_link_rotated` (`role`), `shared_group_left`, `pending_expense_synced`, `pending_expense_rejected`, `edit_conflict_shown`, `invalid_expense_shown`. Ninguno lleva ids, códigos, nombres ni montos.

## Plan de pruebas

- **Dominio:** tablas de casos y propiedades con fast-check para `diffGroup` (aplicar(prev, diff) = next), `toSharedDoc ∘ fromSharedDoc` = identidad y `partitionValidEntities` (los saldos de lo válido suman 0).
- **Reglas:** la traza completa de la ADR 0015, más leer `private/links` con `view` (❌), actualizar `expireAt` siendo `view` (✅) y borrar el grupo (❌).
- **Contrato del gateway** contra el emulador y contra memoria.
- **Componentes:** convertir, abrir un link (los tres errores), modo solo lectura, aviso sin conexión, botones deshabilitados, pendiente rechazado, conflicto de edición, gasto inválido, historial y salir.
- **E2E** con el emulador: dos contextos de navegador (Ana y Beto) editando en tiempo real; Beto `offline` (`context.setOffline`) agrega un gasto y se sube al volver; Carla con el link para ver no ve botones de edición.
- **Antes de cada PR:** `npm run lint && npm run typecheck && npm test && npm run build`, más las reglas en el emulador.

## Configuración que no está en el código

Hecho el 2026-12-11 (issue #34): Firestore `(default)` en `southamerica-west1` (Santiago), edición Standard, modo producción; proveedor Anónimo en Auth, sin limpieza automática de cuentas anónimas (borraría la membresía); app web «Divizy web» registrada (config en el repo); y roles Firebase Rules Admin y Cloud Datastore Index Admin para la cuenta de servicio de CI, que publica reglas e índices al hacer merge (`firebase deploy --only firestore`). Pendiente: App Check (issue #47). No disponible en Spark: políticas TTL (las reemplaza el borrado mensual de #46).

## Riesgos

- **TTL en Spark:** no está disponible; la reemplaza el borrado mensual desde GitHub Actions. Si el cron falla, lo vencido se borra en la corrida siguiente.
- **iOS borra el almacenamiento** de sitios no instalados tras días sin uso: se pierden la sesión y las referencias. Para mitigarlo, el link sigue sirviendo y la invitación a instalar se muestra antes en grupos compartidos.
- **Abuso:** queda limitado por App Check, los tamaños que fijan las reglas y la cuota. En el peor caso, la app actúa como sin conexión.
