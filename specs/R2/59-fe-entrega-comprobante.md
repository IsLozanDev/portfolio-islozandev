# SPEC 59 — Facturación electrónica: entrega del comprobante aceptado por correo con el PDF y el XML adjuntos

> **Status:** Implementado
> **Depends on:** SPEC 42, SPEC 46, SPEC 52, SPEC 53
> **Date:** 2026-11-28
> **Objective:** Agregar a `libs/plataforma/comprobantes` un consumidor de `cpe.aceptado` y el endpoint `POST /v1/fe/comprobantes/{id}/entrega`, que mandan al adquirente un correo TRANSACCIONAL con la plantilla base `CPE_EMITIDO` y el PDF A4 y el XML firmado adjuntos, que TR-NOT lee de TR-ARC al enviar (TR-RF-062, parte de correo).

## Por qué existe este spec

Fila 59 de `docs/roadmap-specs.md` (R2-09: TR-RF-062, correo). Contexto: `docs/spec-context/tr-fe/fe-entrega-comprobante.md`. El 52 deja el comprobante `ACEPTADO` con el XML y el CDR en ARC, y el 53 genera el PDF a pedido. Falta que el cliente reciba su comprobante.

Lo que hay en el código hoy (revisado al redactar):

- `comprobantes`:
  - `Adquirente` ya trae `correo` y `personaId` opcionales (`domain/comprobante/adquirente.ts`), y `fe.comprobante` tiene `adquirente_correo` y `adquirente_persona_id` (`01u`).
  - `cpe.aceptado` no lleva datos del adquirente, pero sí `xml_archivo_id`, que puede ser `null` (52).
  - `ObtenerRepresentacion.ejecutar(comprobanteId, formato)` genera el PDF si su huella cambió y lo guarda en ARC (`fe.representacion`). Para A4 devuelve una URL firmada, no el `archivoId`.
  - Permisos: `plat.fe.configurar`, `consultar`, `emitir` y `pdf`. No existe `plat.fe.entregar`.
- `notificaciones`:
  - `NotificacionPort.enviar({ plantilla, destinatario, variables, canal, finalidad, claveIdempotencia })`. `destinatario` es `{ correo }` o `{ personaId }`; con `personaId` resuelve el correo principal en PER.
  - No admite adjuntos. `CorreoSaliente` y el adaptador de Resend solo mandan `from`, `to`, `subject` y `html`.
  - Las plantillas base son filas de `ntf.plantilla` con `tenant_id NULL`, sembradas por migración (`01o`, `01s`).
  - Las bajas del canal descartan también los TRANSACCIONALES (`bloqueaEnvio`, spec 46).
- ARC: `ARCHIVO_SISTEMA_PORT.leer(archivoId)` devuelve los bytes. La URL firmada dura 900 s como máximo, demasiado poco para un correo.
- Matriz de límites: `comp('fe', …)` no incluye `not`, y `comp('not', …)` no incluye `arc`.
- Última letra de migración: `02b`. Este spec propone `02d` (NOT) y `02e` (FE); el 54 toma `02c`.

## Alcance

**Entra:**

- **Adjuntos en TR-NOT.**
  - `EnviarNotificacionComando` suma `adjuntos?: AdjuntoNotificacion[]`, con `{ archivoId, nombre, mime }`.
  - Los adjuntos se guardan con el mensaje en `ntf.mensaje_adjunto`, en la misma transacción.
  - Al entregar, `EntregarMensaje` lee los bytes con `ARCHIVO_SISTEMA_PORT.leer` y se los pasa al proveedor. Si un adjunto no se puede leer, cuenta como error temporal y BullMQ reintenta.
  - `CorreoSaliente` suma `adjuntos: { nombre, mime, bytes }[]`, y el adaptador de Resend los manda en `attachments`. La forma exacta del campo se confirma con ctx7 al implementar.
  - Límite: 10 MB sumando los adjuntos de un mensaje (`AdjuntosDemasiadoGrandesError`, definitivo). El PDF A4 (`CPE_PDF`) ya tiene un tope de 5 MB.
- **Plantilla base `CPE_EMITIDO`** (CORREO, `es`). Variables: `razon_social_emisor`, `tipo`, `serie_numero`, `total`, `moneda`, `fecha_emision` y `nombre_adquirente`. Se puede personalizar con la API del 43, como las demás.
- **Consumidor automático** `EntregasFeConsumidor` de `cpe.aceptado` (`consumidor: 'fe-entregas'`):
  1. Lee el comprobante. Si no está `ACEPTADO` ni `ACEPTADO_CON_OBSERVACIONES`, termina.
  2. Resuelve el destinatario: `adquirente.correo` si viene; si no, `{ personaId }`. Sin ninguno de los dos, termina con el log `fe.entrega.sin_destinatario` (no es error).
  3. Fuera de la transacción, asegura el PDF A4 con el método nuevo `ObtenerRepresentacion.asegurarArchivo(comprobanteId, 'A4')`, que devuelve el `archivoId`.
  4. En una transacción, llama a `NotificacionPort.enviar` con `CPE_EMITIDO`, finalidad `TRANSACCIONAL`, los dos adjuntos y la clave `claveDeEntrega(eventId)`, que es un UUID determinista, y registra la entrega en `fe.entrega`.
- **Adjuntos del correo:**
  - PDF A4: `RUC-TT-SERIE-NUMERO.pdf`.
  - XML firmado: `RUC-TT-SERIE-NUMERO.xml`, desde `xml_archivo_id`.
  - Si `xml_archivo_id` es `null` (ARC falló en el 52), se manda solo el PDF con el log `fe.entrega.sin_xml`.
- **Reenvío manual** `POST /v1/fe/comprobantes/{id}/entrega`:
  - Permiso nuevo `plat.fe.entregar`, no sensible. Exige el encabezado `Idempotency-Key` (uuid).
  - Cuerpo opcional `{ correo?: string }`. Sin correo, usa el destinatario del comprobante; con correo, manda a ese y no cambia el comprobante.
  - Solo para comprobantes aceptados: si no, 409 `ComprobanteNoEntregableError`. Sin correo en el cuerpo ni en el comprobante: 422 `EntregaSinDestinatarioError`.
  - Responde 202 con `{ entregaId, mensajeId, estado }`, donde `estado` es el de NOT: `ENCOLADO`, `DESCARTADO`, etc.
  - Con OpenAPI y auditoría `fe.comprobante.entregar` (`AuditoriaPort.registrar`, como la emisión).
- **Tabla `fe.entrega`** de solo inserción: un registro por entrega, automática o manual, con el `mensaje_id` de NOT. La leerá el monitor (57).
- **Matriz de límites:** `comp('fe', …, 'not')` y `comp('not', …, 'arc')`, con `tools/boundaries-test`.
- **Composición:** el consumidor vive en el worker (`ComprobantesModule.registerEnvios`) y el endpoint en `apps/api`. Los dos reciben `NOTIFICACION_PORT` por `imports`.
- Manifiesto PLAT: `plat.fe.entregar`.
- Migraciones con inverso y prueba SQL: `db/02d_not_adjuntos.sql` y `db/02e_fe_entrega.sql`.

**No entra (specs futuros):**

- WhatsApp (TR-RF-078, spec 104). `canal` sigue siendo solo `CORREO`.
- Consulta pública de comprobantes en `<cod>-web` (TR-CA-158, R3).
- Interruptor por emisor para apagar la entrega automática. Va en su propio spec cuando un cliente lo pida.
- Botón de reenvío en la UI (spec 58) y vista de entregas en el monitor (57).
- Enlaces de descarga de larga vigencia.
- Entrega de resúmenes y comunicaciones de baja: no son comprobantes del adquirente.

## Base de código reutilizada

| Pieza | Qué se hace |
| --- | --- |
| `NotificacionPort`, `EnviarNotificacion`, `EntregarMensaje` (42) | Suman los adjuntos. El flujo de consentimiento, bajas y estados no cambia. |
| `ProveedorCorreoResend` (42) | Manda `attachments`. |
| `claveDeAviso` y `EnvioAvisos` (44) | Patrón de la clave determinista por `event_id` y de los logs sin correos. |
| `ObtenerRepresentacion` (53) | Suma `asegurarArchivo`, que comparte la generación con `ejecutar`. |
| `ARCHIVO_SISTEMA_PORT.leer` (52) | NOT lee los adjuntos en el envío. |
| `@SuscribirEvento` (11) | Consumidor idempotente por `event_id`. |
| `emitir-comprobante-auditado.ts` (51) | Patrón de auditoría del reenvío. |

## Modelo de datos

### Migración `db/02d_not_adjuntos.sql` (+ `db/rollback/…`, `db/tests/…`)

```sql
CREATE TABLE ntf.mensaje_adjunto (
  mensaje_id  uuid NOT NULL REFERENCES ntf.mensaje(id),
  orden       smallint NOT NULL CHECK (orden >= 1),
  tenant_id   uuid NOT NULL,
  archivo_id  uuid NOT NULL,
  nombre      varchar(150) NOT NULL,
  mime        varchar(100) NOT NULL,
  PRIMARY KEY (mensaje_id, orden)
);
-- Semilla: plantilla base CPE_EMITIDO (tenant_id NULL), como 01s.
```

- Solo inserción: un trigger rechaza `UPDATE` y `DELETE`. RLS `ENABLE + FORCE` por `app.tenant_id` y `REVOKE` a `anon, authenticated`, como `ntf.mensaje`.
- Inverso: borra la plantilla `CPE_EMITIDO` y la tabla. Se niega si hay personalizaciones de `CPE_EMITIDO` o mensajes con adjuntos.
- Prueba SQL: insertar y leer en el tenant propio; `UPDATE` y `DELETE` fallan; aislamiento con dos `app.tenant_id`; la plantilla base existe con sus variables.

### Migración `db/02e_fe_entrega.sql` (+ `db/rollback/…`, `db/tests/…`)

```sql
CREATE TABLE fe.entrega (
  id              uuid PRIMARY KEY,
  tenant_id       uuid NOT NULL,
  comprobante_id  uuid NOT NULL REFERENCES fe.comprobante(id),
  mensaje_id      uuid NOT NULL,
  origen          varchar(10) NOT NULL CHECK (origen IN ('AUTOMATICA','MANUAL')),
  destino_hash    varchar(80) NOT NULL,
  con_xml         boolean NOT NULL,
  solicitado_por  uuid,
  creado_en       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, mensaje_id)
);
CREATE INDEX ix_entrega_comprobante ON fe.entrega (tenant_id, comprobante_id);
```

- `destino_hash` es el mismo hash de NOT: el correo no se guarda en claro fuera de NOT (TR-RNF-026).
- `solicitado_por` es `NULL` en las automáticas.
- Solo inserción, RLS y `REVOKE`, como `fe.envio` (`01x`).
- Inverso: borra la tabla. Se niega si tiene filas.

### TR-NOT (`libs/plataforma/notificaciones/src/`)

```ts
// application/ports/notificacion.port.ts
export interface AdjuntoNotificacion { archivoId: string; nombre: string; mime: string; }
export interface EnviarNotificacionComando { /* … */ adjuntos?: readonly AdjuntoNotificacion[]; }

// application/ports/proveedor-correo.ts
export interface AdjuntoSaliente { nombre: string; mime: string; bytes: Uint8Array; }
export interface CorreoSaliente { /* … */ adjuntos: readonly AdjuntoSaliente[]; }
```

- `domain/adjunto.ts`: `MAXIMO_BYTES_ADJUNTOS = 10 * 1024 * 1024` y `MAXIMO_ADJUNTOS = 5`.
- `domain/errores.ts`: `AdjuntosDemasiadoGrandesError` y `DemasiadosAdjuntosError`. Este último se valida al registrar el mensaje.
- `domain/mensaje.ts`: el mensaje lleva sus adjuntos, y `instantanea()` los incluye.
- `application/ports/repositorios.ts`: `RepositorioMensajes.insertar` guarda los adjuntos y `obtener` los trae.
- `application/ports/lector-adjuntos.ts`: `LectorAdjuntos.leer(archivoId)`, implementado sobre `ARCHIVO_SISTEMA_PORT` en `infrastructure/arc/lector-adjuntos.arc.ts`.
- `domain/plantillas-fe.ts`: `CODIGO_CPE_EMITIDO = 'CPE_EMITIDO'`.

### FE (`libs/plataforma/comprobantes/src/`)

- `domain/permisos-fe.ts`: `entregar: 'plat.fe.entregar'`.
- `domain/entrega/entrega.ts`: `Entrega { id, comprobanteId, mensajeId, origen, destinoHash, conXml, solicitadoPor, creadoEn }` y `ORIGENES_ENTREGA`.
- `domain/entrega/clave-entrega.ts`: `claveDeEntrega(eventId)`, UUID v5 con un espacio de nombres propio de FE.
- `domain/entrega/nombre-adjunto.ts`: `nombreAdjunto(comprobante, extension)`, que comparte la regla `RUC-TT-SERIE-NUMERO` del 52.
- `domain/errores.ts`: `ComprobanteNoEntregableError` (409) y `EntregaSinDestinatarioError` (422).
- `application/entregar-comprobante.ts` (`EntregarComprobante`): `automatica(evento)` y `manual(comprobanteId, { correo?, claveIdempotencia })`. Los dos caminos comparten la resolución del destinatario, los adjuntos y el registro.
- `application/ports/repositorio-entregas.ts`: `registrar(entrega)`.
- `application/representacion/obtener-representacion.ts`: `asegurarArchivo(comprobanteId, formato) → archivoId`.
- `infrastructure/typeorm/`: `EntregaEntidad` y `RepositorioEntregasTypeOrm`.
- `interface/entregas-fe.consumidor.ts` y la ruta `POST comprobantes/:id/entrega` en `comprobantes.controller.ts`, con su DTO y OpenAPI.
- Logs: comprobante, serie-número, origen, estado de NOT y `destino_hash`. Nunca el correo ni el nombre del adquirente.

## Plan de implementación

1. **Adjuntos en NOT.** Migración `02d` (tabla, sin la plantilla todavía) con inverso y prueba SQL. Puerto, dominio, repositorio, `LectorAdjuntos`, `EntregarMensaje` y Resend `attachments` (confirmar con ctx7). Matriz `comp('not', …, 'arc')`. Pruebas:
   - un mensaje con dos adjuntos los guarda y el proveedor recibe sus bytes;
   - más de 10 MB → `FALLIDO` definitivo;
   - lector caído → reintento;
   - sin adjuntos, el flujo actual no cambia.
2. **Plantilla `CPE_EMITIDO`.** Semilla en `02d`, el código en `plantillas-fe.ts` y sus valores de ejemplo para la vista previa del 47.
3. **Entrega en FE.** Migración `02e`, `Entrega`, `claveDeEntrega`, `asegurarArchivo`, `EntregarComprobante.automatica`, repositorio y consumidor. Matriz `comp('fe', …, 'not')`. Integración:
   - TR-CA-157;
   - sin correo y con `personaId`;
   - sin destinatario;
   - evento repetido;
   - baja del canal;
   - sin XML;
   - aislamiento.
4. **Reenvío manual.** `EntregarComprobante.manual`, la ruta, el DTO, OpenAPI, el permiso en el manifiesto y la auditoría. Pruebas HTTP: 202, 409, 422 y 403 sin permiso, y la misma `Idempotency-Key` no manda dos correos.
5. **Composición.** `registerEnvios` y el módulo de la API con `NOTIFICACION_PORT`; el worker registra el consumidor.
6. **Humo en dev.** Se pide autorización antes de crear datos. Con la API y el worker locales, un comprobante aceptado del humo del 52 con correo de prueba: llega un correo por Resend con el PDF y el XML adjuntos. Si no hay dominio de Resend verificado en dev, se dice así en el cierre.
7. **Cierre.** `code-simplifier` sobre los archivos tocados; `pnpm db:up:remoto`; `npx nx run-many -t lint test -p comprobantes notificaciones archivos api worker migrar boundaries-test`.

## Criterios de aceptación

- [ ] TR-CA-157: F001-00000100 aceptada con `adquirente.correo = contabilidad@andina.pe` → al consumirse `cpe.aceptado`, NOT registra un mensaje `CPE_EMITIDO` TRANSACCIONAL con el PDF A4 y el XML firmado adjuntos, y Resend lo recibe con los dos archivos.
- [ ] `ACEPTADO_CON_OBSERVACIONES` también se entrega.
- [ ] Sin `adquirente.correo` y con `personaId`: se envía al correo principal de la persona en PER.
- [ ] Sin correo ni `personaId`: no se registra mensaje ni entrega, queda el log `fe.entrega.sin_destinatario` y el evento se da por consumido sin error.
- [ ] El mismo `cpe.aceptado` entregado dos veces genera un solo mensaje y una sola fila en `fe.entrega` (TR-RNF-008).
- [ ] Un destinatario con baja del canal CORREO queda `DESCARTADO` en NOT y la entrega se registra con ese estado (TR-RN-025).
- [ ] Con `xml_archivo_id` nulo se manda solo el PDF, con `con_xml = false` y el log `fe.entrega.sin_xml`.
- [ ] `POST /v1/fe/comprobantes/{id}/entrega`:
  - 202 con `{ entregaId, mensajeId, estado }`;
  - con `correo` en el cuerpo manda a ese correo sin cambiar el comprobante;
  - 409 para un comprobante no aceptado y 422 sin destinatario;
  - 403 sin `plat.fe.entregar`;
  - la misma `Idempotency-Key` no duplica el mensaje;
  - queda auditado como `fe.comprobante.entregar`.
- [ ] Adjuntos de más de 10 MB en total dejan el mensaje `FALLIDO` por error definitivo. Un adjunto que no se pudo leer se reintenta.
- [ ] Un mensaje sin adjuntos se envía igual que antes del spec (las pruebas del 42 al 47 siguen verdes).
- [ ] `ntf.mensaje_adjunto` y `fe.entrega` no admiten `UPDATE` ni `DELETE`, y aíslan por tenant (prueba SQL).
- [ ] TR-RNF-026: ningún log, error ni evento nuevo lleva el correo, el nombre del adquirente ni los bytes de los adjuntos.
- [ ] La matriz permite `fe → not` y `not → arc`, y `boundaries-test` lo comprueba.
- [ ] Migraciones `02d_not_adjuntos` y `02e_fe_entrega` reversibles y probadas en CI contra PostgreSQL 16.
- [ ] Cobertura de dominio de `comprobantes` y `notificaciones` ≥ 70 %.
- [ ] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`; persistencia con TypeORM, sin SQL crudo nuevo fuera de las migraciones.
- [ ] `npx nx run-many -t lint test -p comprobantes notificaciones archivos api worker migrar boundaries-test` verde; `nx affected` verde en el CI del PR.

## Decisiones

- **Sí:** el consumidor vive en `comprobantes` y llama a `NotificacionPort`. Decisión del usuario. FE sabe a quién y qué mandar, y NOT sigue siendo genérico. La alternativa del patrón del 44 (NOT suscrito a `cpe.aceptado`) acoplaba NOT a FE.
- **Sí:** PDF y XML adjuntos, referenciados por `archivoId` y leídos de ARC al enviar. Decisión del usuario. Cumple TR-CA-157 y evita los enlaces de larga vigencia, que se desvían de TR-RN-027. Los bytes no viajan en la cola ni se copian en `ntf`.
- **No:** guardar los bytes de los adjuntos en `ntf.mensaje`. Duplicaría archivos que ya están en ARC.
- **No:** enlace de larga vigencia a un endpoint público. Suma superficie de ataque y exige límite de tasa (TR-RNF-015).
- **Sí:** entrega siempre automática si hay destinatario. Decisión del usuario. Sin columna en `fe.emisor` ni cambio en la UI del 62.
- **Sí:** reenvío manual con correo opcional y permiso propio `plat.fe.entregar`, no sensible. Decisión del usuario. El cliente puede dar un correo nuevo en el mostrador. El correo del cuerpo no cambia el comprobante, porque un aceptado no se modifica (TR-RN-022).
- **Sí:** `adquirente.correo` primero y `personaId` como respaldo. NOT ya resuelve el correo principal de la persona.
- **Sí:** tabla `fe.entrega` con el `mensaje_id`, en vez de una referencia en `ntf.mensaje`. El monitor (57) pregunta desde FE, y NOT no gana columnas de otro componente.
- **Sí:** finalidad `TRANSACCIONAL`. Un comprobante no es publicidad: no pide consentimiento, pero respeta las bajas del canal (TR-RN-025).
- **Sí:** el pie de preferencias del spec 46 sigue su regla actual (`llevaPiePreferencias`), sin excepción para `CPE_EMITIDO`.
- **Sí:** tope de 10 MB y 5 adjuntos por mensaje. El PDF ya tiene un tope de 5 MB y el XML pesa unos KB; el tope protege a NOT de usos futuros.
- **Sí:** las notas de crédito y débito del 54 se entregan igual, porque también publican `cpe.aceptado`. No hace falta código propio.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Forma del campo `attachments` de Resend distinta de lo asumido | Se confirma con ctx7 al implementar; está encapsulada en el adaptador. |
| El PDF se genera en el worker por primera vez (pdfkit y el logo desde ARC) | `asegurarArchivo` reutiliza el generador del 53, y el worker ya compone ARC. Si el logo falla, el 53 genera sin logo. |
| Generar el PDF dentro de la transacción del evento la alarga | El PDF se asegura antes de la transacción que registra el mensaje y la entrega. Si la transacción falla, el PDF ya guardado se reutiliza por su huella. |
| Dominio de Resend sin verificar en dev | El humo lo dice así en el cierre; las pruebas usan el proveedor de prueba de NOT. |
| Letras de migración y versión del manifiesto con el 54 en paralelo | `02c` es del 54 y `02d`/`02e` de este spec. El manifiesto sube un menor en cada PR; el segundo se rebasa. |

## Ejecución en paralelo (worktree)

- Va en el frente A, en un worktree propio (`spec-59-fe-entrega-comprobante`), en paralelo con el 54 (frente B). El 56 sigue en el mismo frente después de este.
- Archivos compartidos con el 54:
  - `comprobantes.controller.ts` y `permisos-fe.ts`: rutas y claves distintas;
  - `plat.manifiesto.json`: un permiso cada uno;
  - `eslint.config.mjs`: solo este spec cambia la matriz;
  - letras de migración: `02c` en el 54, `02d` y `02e` aquí.
- El segundo PR se rebasa sobre el primero.

## Lo que **no** entra en este spec

- WhatsApp y consulta pública de comprobantes.
- Interruptor por emisor de la entrega automática.
- Botón de reenvío y vista de entregas (specs 57 y 58).
- Enlaces de descarga de larga vigencia.

Cada uno, si llega, va en su propio spec.
