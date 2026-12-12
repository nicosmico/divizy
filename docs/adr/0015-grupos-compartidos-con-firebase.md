# Grupos compartidos con Firebase, sin registro y con dos links

**Estado:** vigente. Reemplaza la decisión 234 («sin backend») de `docs/PLAN.md` (decisión 243).

## Contexto

Quien recibe un grupo quiere anotar gastos en él, y hoy solo puede mirar una captura o hacer una copia que se separa (ADR 0013). El dueño del producto quiere grupos que se editen entre todos, **sin cuentas ni registro** y **sin costo**: Firebase en el plan gratuito Spark, sin Cloud Functions ni servidor propio. Así, todo el control de acceso tiene que vivir en las reglas de seguridad de Firestore.

## Decisión

### Producto

- **Solo se sube lo que se comparte.** Un grupo es local hasta que alguien elige invitar a editar. En ese momento se convierte en **Shared group**: es el mismo grupo, no una copia. Antes de subirlo se pide confirmar. Los grupos que nunca se comparten no salen del teléfono. Un Shared group no vuelve a ser local: quien quiera seguir solo hace una copia editable.
- **Dos links:** el **Edit link** (ver y editar todo) y el **Read-only link** (ver el grupo siempre al día). Cada uno lleva un código aleatorio de 16 caracteres base64url (96 bits), por ejemplo `divizy.web.app/g/V1StGXR8_Z5jdHi6`. Los links de captura por hash (ADR 0006) se mantienen para los grupos locales.
- **Todos los que editan tienen los mismos permisos.** «Eliminar grupo» pasa a ser **Leave group**: solo lo quita de la lista de ese teléfono. Cualquiera que edita puede cambiar cualquiera de los dos links. El código viejo deja de servir para entrar, y quienes ya estaban adentro siguen.
- **Viewer sigue siendo del dispositivo** (ADR 0007): nadie reclama a un miembro y no prueba identidad. Si quien abre el Edit link no está en la lista, «¿Quién eres?» ofrece «No estoy en la lista, agregarme», que lleva a Miembros. Al guardar desde ahí, ese miembro queda como Viewer.
- **Sin conexión solo se agrega** (Pending expense). Agregar gastos y pagos funciona sin señal y se sube después. Editar, borrar, eliminar miembros y cambiar ajustes piden conexión, así nunca se pisa el cambio de otro. Si al subir, un gasto ya no es válido (por ejemplo, nombra a un miembro que otro eliminó), no se corrige solo: queda «no se pudo guardar» para revisarlo.
- **Historial de cambios mínimo** desde la primera versión: qué, cuándo y qué Viewer tenía elegido ese teléfono.
- **Sin cuota de Firebase** se actúa igual que sin conexión, con un aviso que no menciona cuotas.

### Acceso (reglas de Firestore)

- Cada navegador entra con **Firebase Anonymous Auth**: un `uid` firmado, sin datos personales.
- `invites/{code}` → `{ groupId, role: 'edit' | 'view' }`. Se permite `get` por id y se prohíbe `list`.
- Entrar es crear la ficha `groups/{g}/members/{uid}` con `{ code, role }`. La regla de creación exige:
  1. `uid == request.auth.uid`;
  2. que `invites/{code}` exista;
  3. que su `groupId` sea `g`;
  4. que `role` sea igual al `role` del invite. El rol sale del code: el cliente no lo elige.
- El `role` de una ficha no se actualiza nunca (no se puede pasar de view a edit; para eso se borra la propia ficha y se entra con el otro link). Solo su propio `uid` lee, borra o renueva su ficha, así nadie ve el code con que entró otro.
- Leer el grupo exige que exista `members/{request.auth.uid}`. Escribir exige `members/{request.auth.uid}.role == 'edit'`.
- El `role` se copia en la ficha para que borrar un invite al cambiar el link no saque a quienes ya entraron, y para ahorrar un `get` por escritura.
- Si un teléfono pierde la sesión (se borraron los datos del navegador, cambió de navegador o Safari borró por inactividad), al reabrir el link entra con un `uid` nuevo. Los datos siguen en la nube.

## Considered Options

- **El link como llave (la dirección del documento es el secreto).** Es lo más simple, pero el Read-only link tendría que llevar a la misma dirección, y conocerla permitiría escribir: sería solo lectura «de palabra». Descartado.
- **Una segunda copia del grupo solo para leer.** Duplica las escrituras y no hay forma de proteger esa copia sin guardar el secreto de edición donde quien mira lo puede leer. Descartado.
- **Editar sin conexión con «gana el último» o con resolución de conflictos.** El primero pisa cambios en silencio; el segundo pone una pantalla difícil delante de quien solo quería dividir una cuenta. Descartado a favor de «sin conexión solo se agrega».
- **Cuentas (Google, correo).** El dueño del producto no quiere registro.

## Consequences

- La bienvenida y Preguntas frecuentes (`#datos`) dejan de poder decir sin matices que los grupos se quedan en el teléfono.
- Quien tiene el Edit link puede borrar todo; es un riesgo aceptado, como un grupo de WhatsApp con todos como admin.

### Datos y concurrencia

- **Un documento por grupo** (`groups/{g}`), con gastos y pagos guardados por id, así dos gastos agregados sin conexión desde teléfonos distintos se suman sin pisarse. Abrirlo cuesta una lectura. El historial de cambios va en una subcolección aparte, porque solo crece.
- **Datos inválidos escritos a mano.** Las reglas revisan tipos y tamaños, pero no el dominio (que las partes sumen, que el pagador exista). Un gasto que no pasa la validación del dominio al leer no se cuenta en los saldos, y un aviso permite verlo y eliminarlo. No se blinda más, porque quien tiene el Edit link ya puede borrarlo todo.
- **Dos ediciones del mismo gasto.** Gana la primera que se guarda. Guardar es una transacción que verifica que el gasto no cambió desde que se abrió el formulario (su `revision`, un contador que sube en cada edición, así no depende del reloj de cada teléfono). Si cambió, no se escribe nada: el formulario se recarga con la versión actual y dice «Ana cambió este gasto mientras lo editabas. Tus cambios no se guardaron.». Con el tiempo real, el aviso aparece apenas el otro guarda. No se mezclan campos, porque mezclar un monto con una división por montos daría partes que no suman.
- **Borrado:** la idea era borrar un Shared group que nadie abre en 12 meses con una política TTL de Firestore sobre `expireAt`. **La TTL no está disponible en Spark:** crearla responde «Project divizy has billing disabled» (probado el 2026-12-11). En su lugar, un GitHub Action mensual (cron) borra con el Admin SDK los grupos con `expireAt` vencido (con sus subcolecciones, vía `recursiveDelete`) y los `invites` y `changes` vencidos. Corre con una cuenta de servicio propia y cuesta pocas lecturas y borrados dentro de la cuota gratis. No se pasa a Blaze para no exponer una tarjeta a cobros por abuso.
- **App Check:** registrarlo con reCAPTCHA Enterprise pide crear una clave en Google Cloud. Se deja para antes del lanzamiento (issue #47); mientras, el abuso lo limitan las reglas y la cuota. _(Hecho después del lanzamiento: decisión 248 en `docs/PLAN.md`.)_
- **Peso de la app:** Firebase se carga solo al abrir un Shared group. La bienvenida dirá «Tus grupos se quedan en tu teléfono, salvo los que invitas a editar».
