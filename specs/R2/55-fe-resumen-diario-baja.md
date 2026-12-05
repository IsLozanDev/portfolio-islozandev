# SPEC 55 — Facturación electrónica: resumen diario de boletas y comunicación de baja, con ticket asíncrono de SUNAT

> **Status:** Implementado
> **Depends on:** SPEC 54, SPEC 52, SPEC 51b, SPEC 51c, SPEC 56b, SPEC 09, SPEC 44, SPEC 33
> **Date:** 2026-12-05
> **Objective:** Agregar a `libs/plataforma/comprobantes` el resumen diario (RC) que informa a SUNAT las boletas y sus notas en modo `RESUMEN` a la hora configurada, y la baja de comprobantes aceptados con `POST /v1/fe/comprobantes/{id}/baja` (comunicación de baja RA para facturas, ítem `ANULAR` del resumen para boletas), los dos por `sendSummary` y la consulta del ticket (TR-RF-057 y TR-RF-058).

## Por qué existe este spec

Fila 55 de `docs/roadmap-specs.md` (R2-07: TR-RF-057 y TR-RF-058). Contexto: `docs/spec-context/tr-fe/fe-notas-resumen-baja.md`, parte B. Hoy una boleta emitida en modo `RESUMEN` se queda en `PENDIENTE_ENVIO` para siempre, y un comprobante aceptado con un error solo se corrige con una nota: no hay baja. El emisor va por SUNAT directo (51c), así que el resumen lo arma la plataforma, no un PSE.

Lo que hay en el código hoy (revisado al redactar):

- `PseOsePort` solo tiene `enviarComprobante` y `consultarCdr`. `PseSunat` conoce `urn:sendBill` y `urn:getStatusCdr`. No existe nada de `sendSummary`, `getStatus`, `SummaryDocuments` ni `VoidedDocuments`.
- Adaptadores en `infrastructure/pse/`: `sunat`, `nubefact`, `simulador`, con `pse-con-circuito.ts` y el circuito en Redis del 56b.
- `EnviarComprobante` descarta los comprobantes con `modoEnvio === 'RESUMEN'`. Las notas heredan el modo del origen (54).
- `ESTADOS_COMPROBANTE` ya trae `ANULADO`, pero ningún método del agregado llega a él: `registrarRespuesta` solo sale de `PENDIENTE_ENVIO`.
- El trigger `fe.proteger_comprobante` (`02h`) trata `ACEPTADO`, `ACEPTADO_CON_OBSERVACIONES` y `RECHAZADO` como definitivos: no deja pasar a `ANULADO`.
- El PDF (53) ya pone la marca de agua `ANULADO`.
- El barrido del CDR faltante (56b) toma todo aceptado con `cdr_archivo_id` nulo (`ix_comprobante_sin_cdr`).
- Worker: `apps/worker/src/envios-fe/` con `tarea-envios-fe.ts` y `tarea-reintentos-fe.ts` (programadores de BullMQ idempotentes por clave).
- Parámetros FE en el manifiesto: `plat.fe.dias_aviso_certificado`, `plat.fe.boleta_monto_identificacion` y `plat.fe.plazo_envio_dias`. Puerto `PlazoEnvio` como patrón de lectura por empresa.
- `hora-lima.ts`: `ZONA_HORARIA_EMISION = 'America/Lima'`.
- Manifiesto PLAT en `1.35.0`. Última letra de migración: `02i`. Este spec toma `02j` y `02k`; si otro spec las tomó antes, las siguientes libres.

## Alcance

**Entra:**

- **Puerto `PseOsePort`**, tres operaciones nuevas:
  - `enviarResumen(credenciales, resumen)` y `enviarBaja(credenciales, baja)`: firman, comprimen y mandan por `sendSummary`. Devuelven `RespuestaEnvioAsincrono` con resultado `TICKET`, `RECHAZADO`, `ERROR_TECNICO`, `CREDENCIAL_INVALIDA` o `NO_SOPORTADO`.
  - `consultarTicket(credenciales, ticket)`: `getStatus`. Devuelve `RespuestaPse` con `ACEPTADO`, `RECHAZADO`, `EN_PROCESO` o `ERROR_TECNICO`, y el CDR.
  - `PseSunat` las implementa. El simulador las implementa de forma determinista. Nubefact responde `NO_SOPORTADO`.
  - Pasan por `pse-con-circuito.ts` y el circuito del 56b, igual que el envío.
- **Documentos SUNAT:** `generarSummaryDocuments` y `generarVoidedDocuments` en `infrastructure/sunat/ubl/`, firmados con `firmarXml` del 51b. Nombres de archivo `RUC-RC-AAAAMMDD-n` y `RUC-RA-AAAAMMDD-n`. La estructura exacta se confirma con las guías vigentes de SUNAT al implementar.
- **Resumen diario (TR-RF-057):**
  - Candidatos: boletas (03) y notas de boleta (07 y 08 con serie B) con `modo_envio = 'RESUMEN'` y estado `PENDIENTE_ENVIO` que no están en ningún resumen, más las solicitudes de baja de boletas pendientes.
  - Un resumen por emisor y por fecha de emisión. Con más de 500 ítems se parte en varios (`-1`, `-2`, …).
  - Acción por ítem: `ADICIONAR` para lo nuevo y `ANULAR` para la baja de una boleta ya informada. `MODIFICAR` queda en el modelo y no se genera.
  - Al armar el resumen, cada comprobante `ADICIONAR` se firma con `generarXmlFirmado`, su XML se guarda en ARC y se anota su `hash`.
  - Identificador `RC-AAAAMMDD-n`, con la fecha de generación en Lima y `n` propio de FE: `MAX(n)+1` por emisor y fecha, con la fila del emisor bloqueada.
- **Hora del resumen:** parámetro `plat.fe.resumen_hora` (`HH:mm`, hora de Lima, por defecto `23:00`, alcance máximo `EMPRESA`). El worker barre cada `FE_RESUMEN_CADA_MS` (15 min por defecto) y arma el resumen de los emisores cuya hora ya pasó hoy y que tienen candidatos con `fecha_emision` de hoy o anterior.
- **Ciclo del envío asíncrono**, igual para el resumen y la baja:
  - `PENDIENTE` → `sendSummary` → `ENVIADO` con el ticket.
  - Un minuto después se consulta el ticket una vez. Si sigue `EN_PROCESO`, lo retoma el barrido.
  - `ACEPTADO` o `RECHAZADO` según el CDR, que se guarda en ARC.
  - `ERROR_TECNICO` al enviar deja el documento en `PENDIENTE`; el barrido siguiente lo reenvía con el mismo identificador y el mismo XML.
- **Efecto en los comprobantes:**
  - Resumen `ACEPTADO`: cada ítem `ADICIONAR` pasa a `ACEPTADO` con `registrarRespuesta` y publica `cpe.aceptado`. Su `cdr_archivo_id` es el CDR del resumen.
  - Resumen `ACEPTADO`: cada ítem `ANULAR` pasa a `ANULADO` y publica `cpe.anulado`.
  - Resumen `RECHAZADO` (TR-CA-147): los comprobantes siguen en `PENDIENTE_ENVIO` y no entran solos a otro resumen. Se publica `fe.resumen.rechazado` con el código y la descripción de SUNAT. El reenvío manual va al monitor (57 y 58).
- **Baja (TR-RF-058):** `POST /v1/fe/comprobantes/{id}/baja` con `@Permiso('plat.fe.baja')`, sensible (aal2, TR-RN-009). Cuerpo `{ motivo }` de 5 a 100 caracteres. Responde 202 con la solicitud.
  - El comprobante está en `ACEPTADO` o `ACEPTADO_CON_OBSERVACIONES`; si no, 409 `ComprobanteNoAceptadoError`.
  - Está dentro de `plat.fe.plazo_baja_dias` (por defecto 7, alcance máximo `EMPRESA`) desde la fecha de emisión; si no, 422 «El plazo para dar de baja venció. Emita una nota de crédito tipo 01» (TR-CA-149).
  - No tiene notas vivas (cualquier estado salvo `RECHAZADO`); si las tiene, 422 `ComprobanteConNotasError` (TR-RN-022).
  - No tiene otra solicitud viva; si la tiene, 409 `BajaEnCursoError`.
  - Factura y notas de factura (serie F): comunicación de baja `RA-AAAAMMDD-n`, una por solicitud, que se envía al instante por la cola.
  - Boleta y notas de boleta (serie B): la solicitud queda pendiente y entra al siguiente resumen con `ANULAR`.
  - Al aceptarse, el comprobante pasa a `ANULADO`. Si SUNAT la rechaza, el comprobante sigue aceptado y se publica `fe.baja.rechazada`.
  - Auditoría en la transacción: `fe.comprobante.baja`, con el motivo.
- **`ComprobantePort.solicitarBaja`** para los productos (CC-09), con la misma validación.
- **`GET /v1/fe/comprobantes/{id}`** suma `baja` (`estado`, `motivo`, `solicitada_en`) cuando existe.
- **Eventos:** `cpe.anulado`, `fe.resumen.aceptado`, `fe.resumen.rechazado` y `fe.baja.rechazada`, con esquema registrado y sin datos del adquirente. Interno: `fe.baja.solicitada`, que el worker consume para encolar el envío.
- **Avisos por correo (TR-CA-147):** consumidor en `notificaciones` de `fe.resumen.rechazado` y `fe.baja.rechazada`, con una plantilla cada uno, a los propietarios del tenant, como el aviso del 56.
- **Barrido del CDR faltante (56b):** no toma los comprobantes de modo `RESUMEN`.
- **Worker:** `apps/worker/src/envios-fe/tarea-resumenes-fe.ts`, con el barrido y la cola `fe-resumenes`.
- **Manifiesto PLAT:** permiso `plat.fe.baja` (sensible) y parámetros `plat.fe.resumen_hora` y `plat.fe.plazo_baja_dias`.
- **Migraciones** con inverso y prueba SQL: `db/02j_fe_resumen_baja.sql` y `db/02k_not_aviso_resumen_baja.sql`.
- **Humo en la beta real de SUNAT:** un resumen con dos boletas y una NC de boleta, la baja de una de esas boletas por el resumen siguiente y la baja de una factura aceptada.

**No entra (specs futuros):**

- Monitor y reenvío manual de un resumen rechazado, y exclusión de la boleta mala (specs 57 y 58).
- UI para pedir la baja (spec 58).
- Acción `MODIFICAR` en el resumen.
- Resumen o baja por Nubefact u otro PSE.
- Casilla «no entregado al cliente» (va con la UI del 58).
- Anulación de ventas de SazónPOS: usa NC tipo 01 (CC-09).
- Alerta por plazo de envío de las boletas en resumen (el calendario del 56 solo cubre el envío individual).

## Base de código reutilizada

| Pieza | Qué se hace |
| --- | --- |
| `PseSunat`, `sobre-sol.ts`, `zip-sunat.ts`, `lectura-cdr.ts`, `lectura-fault.ts` (51c, 56b) | Mismo sobre SOAP, ZIP y lectura de CDR; se suman las acciones `urn:sendSummary` y `urn:getStatus`. |
| `firmarXml`, `generar-xml-firmado.ts`, `bloques-ubl.ts` (51b, 54) | Firma de RC y RA, y XML firmado de cada boleta del resumen. |
| `Comprobante.registrarRespuesta`, `cpe.aceptado` (52) | Estado final de las boletas del resumen; el 59 las entrega sin cambios. |
| `ArchivosCpe` (52) | Guarda XML y CDR del resumen y de la baja en ARC. |
| `pse-con-circuito.ts`, `CircuitoEnvio` (56b) | Las tres operaciones nuevas respetan el circuito. |
| `TareaReintentosFe` (56), `fe.reintentos_debidos` (`02f`) | Patrón del barrido entre tenants y del programador idempotente. |
| `PlazoEnvio` (56) | Patrón de lectura de parámetros por empresa. |
| Consumidor y plantilla de `cpe.envio_por_vencer` (56, `02g`) | Patrón de los dos avisos nuevos. |
| `AuditoriaPort` (20a), `@Permiso` sensible (06) | Auditoría y aal2 de la baja. |

## Modelo de datos

### Migración `db/02j_fe_resumen_baja.sql` (+ `db/rollback/…`, `db/tests/…`)

```sql
CREATE TABLE fe.resumen_diario (
  id                uuid PRIMARY KEY,
  tenant_id         uuid NOT NULL,
  empresa_id        uuid NOT NULL,
  emisor_id         uuid NOT NULL REFERENCES fe.emisor(id),
  fecha_emision     date NOT NULL,           -- la de los comprobantes
  fecha_generacion  date NOT NULL,           -- la del identificador, en Lima
  correlativo       integer NOT NULL CHECK (correlativo > 0),
  identificador     varchar(20) NOT NULL,    -- RC-AAAAMMDD-n
  estado            varchar(10) NOT NULL CHECK (estado IN ('PENDIENTE','ENVIADO','ACEPTADO','RECHAZADO')),
  ticket            varchar(50),
  xml_archivo_id    uuid,
  cdr_archivo_id    uuid,
  codigo_respuesta      varchar(10),
  descripcion_respuesta varchar(500),
  enviado_en        timestamptz,
  respondido_en     timestamptz,
  creado_en         timestamptz NOT NULL,
  version           integer NOT NULL DEFAULT 1,
  UNIQUE (tenant_id, emisor_id, fecha_generacion, correlativo)
);

CREATE TABLE fe.resumen_item (
  resumen_id      uuid NOT NULL REFERENCES fe.resumen_diario(id),
  comprobante_id  uuid NOT NULL REFERENCES fe.comprobante(id),
  tenant_id       uuid NOT NULL,
  accion          varchar(10) NOT NULL CHECK (accion IN ('ADICIONAR','MODIFICAR','ANULAR')),
  PRIMARY KEY (resumen_id, comprobante_id),
  UNIQUE (comprobante_id, accion)            -- un comprobante entra una sola vez por acción
);

CREATE TABLE fe.comunicacion_baja (
  -- mismas columnas de envío que fe.resumen_diario; identificador RA-AAAAMMDD-n
);

CREATE TABLE fe.solicitud_baja (
  id              uuid PRIMARY KEY,
  tenant_id       uuid NOT NULL,
  comprobante_id  uuid NOT NULL REFERENCES fe.comprobante(id),
  motivo          varchar(100) NOT NULL CHECK (char_length(motivo) BETWEEN 5 AND 100),
  via             varchar(7) NOT NULL CHECK (via IN ('BAJA','RESUMEN')),
  estado          varchar(10) NOT NULL CHECK (estado IN ('SOLICITADA','ENVIADA','ACEPTADA','RECHAZADA')),
  comunicacion_baja_id uuid REFERENCES fe.comunicacion_baja(id),
  resumen_id      uuid REFERENCES fe.resumen_diario(id),
  solicitado_por  uuid,
  solicitado_en   timestamptz NOT NULL,
  version         integer NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX ux_solicitud_baja_viva ON fe.solicitud_baja (comprobante_id) WHERE estado <> 'RECHAZADA';
```

- RLS por `tenant_id` en las cuatro tablas, `REVOKE ALL … FROM PUBLIC` y sin acceso para `anon` ni `authenticated`.
- `fe.proteger_comprobante` cambia en dos puntos:
  - deja pasar de `ACEPTADO` o `ACEPTADO_CON_OBSERVACIONES` a `ANULADO` si solo cambian `estado`, `version` y `modificado_en`;
  - `ANULADO` entra en los estados definitivos.
- `ix_comprobante_sin_cdr` se recrea con `AND modo_envio = 'INDIVIDUAL'`.
- Función `fe.emisores_con_resumen_pendiente()`: barrido entre tenants, dueño `org_lector`, como `fe.reintentos_debidos`. Devuelve `(tenant_id, emisor_id, empresa_id)` de los emisores con candidatos, con solicitudes de baja pendientes o con documentos `PENDIENTE` o `ENVIADO`. El worker relee con la RLS.
- Inverso: quita las tablas, la función y el índice, y restaura el trigger y el índice de `02h`. Se niega si hay resúmenes, bajas o comprobantes `ANULADO`.
- Prueba SQL:
  - un comprobante `ACEPTADO` pasa a `ANULADO` y un `ANULADO` no cambia más;
  - pasar a `ANULADO` cambiando otra columna falla;
  - un comprobante no entra dos veces con `ADICIONAR`;
  - dos solicitudes de baja vivas sobre el mismo comprobante fallan;
  - aislamiento con dos `app.tenant_id`.

### Migración `db/02k_not_aviso_resumen_baja.sql`

Plantillas de correo `fe.resumen_rechazado` y `fe.baja_rechazada` en `not`, con el mismo formato que `02g`. Inverso: las quita.

### Dominio (`libs/plataforma/comprobantes/src/domain/`)

- `resumen/resumen-diario.ts`: agregado `ResumenDiario` con `crear`, `registrarEnvio(ticket)`, `registrarRespuesta(respuesta)` y `MAXIMO_ITEMS_POR_RESUMEN = 500`.
- `resumen/item-resumen.ts`: `ACCIONES_RESUMEN` y los datos que lleva cada línea (tipo, serie-número, documento del adquirente, totales, referencia de la nota).
- `resumen/hora-resumen.ts`: `yaPasoLaHora(horaConfigurada, ahora)` y `fechaEnLima(ahora)`.
- `baja/solicitud-baja.ts`: agregado `SolicitudBaja`, `viaDeBaja(serie)` (`BAJA` para F, `RESUMEN` para B) y `exigirDentroDelPlazo(fechaEmision, dias, hoy)`.
- `baja/comunicacion-baja.ts`: agregado `ComunicacionBaja`, con el mismo ciclo de envío que el resumen.
- `envio-asincrono.ts`: `ESTADOS_ENVIO_ASINCRONO` y las transiciones comunes a `ResumenDiario` y `ComunicacionBaja`.
- `comprobante/comprobante.ts`: `anular(ahora)`, solo desde un estado aceptado, que levanta `cpe.anulado`.
- `respuesta-pse.ts`: `RespuestaEnvioAsincrono`.
- `errores.ts`: `ComprobanteNoAceptadoError` (409), `PlazoBajaVencidoError` (422), `ComprobanteConNotasError` (422) y `BajaEnCursoError` (409).
- `eventos-fe.ts`: `comprobanteAnulado`, `resumenAceptado`, `resumenRechazado`, `bajaRechazada` y `bajaSolicitada`.
- `permisos-fe.ts`: `baja: 'plat.fe.baja'`.

### Aplicación, infraestructura e interfaz

- `application/generar-resumenes-debidos.ts`: por emisor, lee la hora, bloquea el emisor, agrupa candidatos por fecha, parte en lotes de 500 y crea los resúmenes.
- `application/enviar-documento-asincrono.ts`: firma, guarda el XML, envía y registra el ticket. Sirve para el resumen y la baja.
- `application/consultar-ticket.ts`: consulta, guarda el CDR y aplica el resultado a los comprobantes en una transacción.
- `application/barrer-resumenes.ts`: orquesta el barrido (generar, enviar `PENDIENTE`, consultar `ENVIADO`).
- `application/solicitar-baja.ts`: `SolicitarBaja.ejecutar`, con las validaciones, la solicitud, el evento y la auditoría en una transacción.
- `application/ports/`: `repositorio-resumenes.ts`, `repositorio-bajas.ts`, `hora-resumen.ts`, `plazo-baja.ts`, `emisores-con-resumen-pendiente.ts` y `cola-resumenes-fe.ts`.
- `infrastructure/pse/sunat/`: `sobre-send-summary.ts`, `sobre-get-status.ts` y las tres operaciones en `pse.sunat.ts`.
- `infrastructure/sunat/ubl/`: `summary-documents.ts` y `voided-documents.ts`.
- `infrastructure/typeorm/`: entidades y repositorios de las cuatro tablas. SQL crudo solo para llamar a `fe.emisores_con_resumen_pendiente()` (función de base de datos) y para el `MAX(n)+1` del correlativo si el `QueryBuilder` no lo expresa bajo el bloqueo.
- `infrastructure/event-schemas.ts`: esquemas de los cinco eventos.
- `interface/comprobantes.controller.ts` y `comprobantes.dto.ts`: la ruta de baja, el `GET` ampliado y OpenAPI.
- `libs/plataforma/notificaciones`: consumidor de `fe.resumen.rechazado` y `fe.baja.rechazada`.
- `apps/worker/src/envios-fe/`: `tarea-resumenes-fe.ts` y su registro en `envios-fe.module.ts`. Variable `FE_RESUMEN_CADA_MS`.

## Plan de implementación

1. **Migración `02j`** con inverso y prueba SQL.
2. **Dominio.** `ResumenDiario`, `ComunicacionBaja`, `SolicitudBaja`, `anular`, hora y plazo, errores y eventos. Pruebas:
   - TR-CA-149 (fuera de plazo sugiere la NC tipo 01);
   - baja de una factura con NC viva → error;
   - baja de un comprobante `RECHAZADO` → error;
   - 501 candidatos → dos resúmenes;
   - la hora aún no llega → no se genera;
   - `anular` desde `PENDIENTE_ENVIO` → error.
3. **Documentos SUNAT.** `SummaryDocuments` y `VoidedDocuments` (confirmar la estructura con las guías vigentes), con pruebas de forma del XML y de la firma.
4. **Puerto y adaptadores.** `enviarResumen`, `enviarBaja` y `consultarTicket` en `PseSunat`, el simulador y Nubefact. Pruebas con respuestas SOAP grabadas: ticket, fault, `getStatus` con 0, 98 y 99.
5. **Resumen: casos de uso y persistencia.** Generar, enviar, consultar y aplicar. Integración contra PGlite:
   - TR-CA-146 con el simulador (320 boletas → un resumen aceptado y las 320 `ACEPTADO`);
   - TR-CA-147 (resumen rechazado, boletas pendientes y evento);
   - dos barridos seguidos no duplican el resumen;
   - sin candidatos no se crea nada;
   - `EN_PROCESO` se vuelve a consultar;
   - `ERROR_TECNICO` reenvía el mismo identificador;
   - aislamiento.
6. **Baja: caso de uso, HTTP y manifiesto.** `SolicitarBaja`, la ruta, el `GET`, `ComprobantePort`, el permiso y los dos parámetros. Pruebas HTTP: 202, 403 sin permiso, 401 step-up sin aal2, 409 y 422. Integración: TR-CA-148 con el simulador y la baja de una boleta que entra al resumen siguiente con `ANULAR`.
7. **Worker.** `tarea-resumenes-fe.ts`, la cola `fe-resumenes` y el consumo de `fe.baja.solicitada`.
8. **Avisos.** Migración `02k`, consumidor en `notificaciones` y sus pruebas.
9. **Humo en la beta real.** Se pide autorización antes de crear datos en dev (comprobantes sin borrado). Con el worker local: dos boletas `RESUMEN` y una NC de boleta quedan `ACEPTADO` por un resumen; la baja de una de las boletas queda `ANULADO` por el resumen siguiente; la baja de una factura aceptada queda `ANULADO`. Si la beta está caída ese día, se dice así en el cierre.
10. **Cierre.** `code-simplifier` sobre los archivos tocados; `pnpm db:up:remoto`; `npx nx run-many -t lint test -p comprobantes notificaciones api worker migrar`.

## Criterios de aceptación

- [ ] TR-CA-146: 320 boletas en modo `RESUMEN` de un día, con la hora configurada ya pasada → un resumen `ACEPTADO` y las 320 en `ACEPTADO`, cada una con su `cpe.aceptado`.
- [ ] TR-CA-147: SUNAT rechaza el resumen → queda `RECHAZADO` con el código y la descripción, sus boletas siguen en `PENDIENTE_ENVIO`, no entran solas a otro resumen y se publica `fe.resumen.rechazado`, que llega por correo a los propietarios.
- [ ] TR-CA-148: F001-00000102 emitida ayer, baja con motivo → comunicación RA enviada y, al aceptarse, el comprobante queda `ANULADO` con `cpe.anulado`.
- [ ] TR-CA-149: baja fuera de `plat.fe.plazo_baja_dias` → 422 que sugiere la nota de crédito tipo 01.
- [ ] La baja de una boleta aceptada entra al siguiente resumen con `ANULAR` y la boleta queda `ANULADO` al aceptarse.
- [ ] La baja de un comprobante con una nota viva → 422 `ComprobanteConNotasError`. La de uno no aceptado → 409.
- [ ] `POST …/baja` exige `plat.fe.baja` y aal2 (401 step-up sin MFA reciente), y motivo de 5 a 100 caracteres.
- [ ] Una segunda baja sobre el mismo comprobante con una solicitud viva → 409 `BajaEnCursoError`.
- [ ] Una baja rechazada por SUNAT deja el comprobante aceptado y publica `fe.baja.rechazada`.
- [ ] Antes de la hora de `plat.fe.resumen_hora` no se genera el resumen del día. Con la hora cambiada para una empresa, se respeta la de la empresa.
- [ ] Dos barridos seguidos, o dos workers a la vez, no generan dos resúmenes con el mismo comprobante.
- [ ] Sin candidatos no se crea ni se envía ningún resumen.
- [ ] 501 candidatos de una fecha → dos resúmenes con correlativos distintos.
- [ ] Un ticket `EN_PROCESO` se vuelve a consultar en el barrido siguiente. Un `ERROR_TECNICO` al enviar reenvía el mismo identificador.
- [ ] Las notas de boletas `RESUMEN` del 54 entran al resumen y quedan `ACEPTADO`.
- [ ] Cada comprobante informado por resumen tiene su XML firmado en ARC y su `hash`.
- [ ] El XML del resumen es un `SummaryDocuments` y el de la baja un `VoidedDocuments`, firmados con el certificado del emisor.
- [ ] Con Nubefact, `enviarResumen` y `enviarBaja` responden `NO_SOPORTADO` y el documento no se reintenta sin fin.
- [ ] El barrido del CDR faltante no consulta comprobantes de modo `RESUMEN`.
- [ ] La baja queda auditada como `fe.comprobante.baja`, con el motivo.
- [ ] TR-RN-022 en la base: un aceptado solo cambia a `ANULADO`, y un `ANULADO` no cambia (prueba SQL).
- [ ] Los eventos nuevos tienen esquema registrado y no llevan datos del adquirente.
- [ ] Humo: un resumen con dos boletas y una NC, la baja de una boleta y la baja de una factura quedan aceptados en la beta real de SUNAT, con XML y CDR en Storage de dev.
- [ ] Migraciones `02j` y `02k` reversibles y probadas en CI contra PostgreSQL 16.
- [ ] Cobertura de dominio de `comprobantes` ≥ 70 %.
- [ ] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`; persistencia con TypeORM, con SQL crudo solo en los dos casos declarados.
- [ ] `npx nx run-many -t lint test -p comprobantes notificaciones api worker migrar` verde; `nx affected` verde en el CI del PR.

## Decisiones

- **Sí:** resumen y baja en un solo spec. Decisión del usuario. Pasa el tope de 10 h (estimado real 13-15 h). Comparten `sendSummary`, el ticket y el barrido.
- **No:** partir en 55 y 55b. Era la recomendación; el usuario prefirió un solo spec.
- **Sí:** hora por parámetro `plat.fe.resumen_hora` y barrido cada 15 min. Decisión del usuario. Cumple «configurable por empresa» y sobrevive a una caída del worker a las 23:00.
- **No:** cron único por variable de entorno. No es configurable por empresa.
- **Sí:** un resumen rechazado deja las boletas en `PENDIENTE_ENVIO`, sin reenvío automático. Decisión del usuario. SUNAT rechaza el resumen entero; castigar a las boletas buenas obligaría a reemitirlas, y reintentar solo repite el rechazo cada día.
- **Sí:** correlativo de RC y RA propio de FE. Decisión del usuario. No toca el `CHECK` de tipos de SEQ por un identificador técnico, ni aparece como serie en la UI del 60.
- **Sí:** una comunicación de baja por solicitud, enviada al instante. La baja es poco frecuente y así el encargado ve el resultado en minutos.
- **Sí:** la baja de una boleta va por el resumen con `ANULAR`, también si la boleta se envió en modo `INDIVIDUAL`. Es la vía que da SUNAT para las boletas.
- **Sí:** plazo de baja por parámetro `plat.fe.plazo_baja_dias` (7 por defecto). El SRS pide verificar el plazo vigente; TR-CA-149 se prueba con el parámetro.
- **No:** validar «no entregado al cliente». La plataforma no lo sabe; lo declara el encargado en la UI del 58 y queda auditado.
- **Sí:** el CDR del resumen es el CDR de sus boletas (`cdr_archivo_id` compartido). SUNAT no emite un CDR por boleta en el resumen.
- **Sí:** el XML de cada boleta se firma y se guarda al armar el resumen. El emisor debe conservarlo y el 59 lo adjunta.
- **Sí:** el trigger abre una sola transición nueva, de aceptado a `ANULADO`, sin columnas nuevas en `fe.comprobante`. El motivo y la fecha viven en `fe.solicitud_baja`.
- **Sí:** un minuto después del envío se consulta el ticket una vez, y el barrido es la red de seguridad. Evita esperar 15 min en el caso normal sin sumar un calendario de reintentos.
- **Sí:** los avisos por correo entran aquí. TR-CA-147 pide la alerta y el patrón del 56 ya existe.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Estimado real de 13-15 h en un solo spec | Corte natural si se alarga: los pasos 6 a 8 de la baja de facturas (RA) salen a un 55b. El resumen y el humo no se recortan. |
| Estructura de `SummaryDocuments` o `VoidedDocuments` distinta de lo asumido | Se confirma con las guías vigentes; el humo en la beta lo valida. |
| La beta de SUNAT tarda o no procesa tickets | El ticket se consulta por barrido; si la beta no responde ese día, se dice en el cierre y el humo queda pendiente. |
| Límite de 500 ítems por resumen o plazo de baja distintos en la norma vigente | Constante con nombre y parámetro CFG; se verifican al implementar. |
| Abrir el trigger de un aceptado debilita TR-RN-022 | Solo `estado`, `version` y `modificado_en`, solo hacia `ANULADO`, con prueba SQL. |
| Firmar 500 boletas en un barrido tarda | Se firma en el worker, por lotes, fuera de la transacción del envío. |
| Dos workers generan el mismo resumen | Bloqueo de la fila del emisor y `UNIQUE (comprobante_id, accion)`. |

## Lo que **no** entra en este spec

- Monitor, reenvío manual y exclusión de boletas de un resumen rechazado (specs 57 y 58).
- UI de la baja (spec 58).
- Acción `MODIFICAR`.
- Resumen y baja por un PSE.
- Alerta de plazo para boletas en resumen.

Cada uno, si llega, va en su propio spec.
