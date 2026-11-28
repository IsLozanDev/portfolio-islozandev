# SPEC 54 — Facturación electrónica: nota de crédito y nota de débito sobre un comprobante aceptado, con saldo, serie de nota y UBL propio

> **Status:** Implementado
> **Depends on:** SPEC 51, SPEC 51b, SPEC 51c, SPEC 52, SPEC 53, SPEC 48, SPEC 10
> **Date:** 2026-11-28
> **Objective:** Agregar a `libs/plataforma/comprobantes` la emisión de notas de crédito (tipo 07) y de débito (tipo 08) sobre una factura o boleta aceptada, con los endpoints `POST /v1/fe/comprobantes/{id}/notas-credito` y `.../notas-debito`: validan el saldo con bloqueo de la fila de origen, numeran en la serie de nota de la sucursal, generan y firman el `CreditNote` o el `DebitNote` UBL 2.1 y los mandan por el envío del 52 (TR-RF-055 y TR-RF-056).

## Por qué existe este spec

Fila 54 de `docs/roadmap-specs.md` (R2-07: TR-RF-055 y, por decisión del usuario, TR-RF-056). Contexto: `docs/spec-context/tr-fe/fe-notas-resumen-baja.md`, parte A. Un comprobante aceptado no se modifica (TR-RN-022): la única forma de anularlo, descontarlo o aumentarlo es una nota. La caja de SazónPOS (CC-09) anula ventas con una NC tipo 01.

Lo que hay en el código hoy (revisado al redactar):

- `comprobantes`:
  - `CODIGO_SUNAT_POR_TIPO = { FACTURA: '01', BOLETA: '03' }`, con el comentario «Notas: spec 54»;
  - `exigirSerieDelTipo` exige `^[FB][A-Z0-9]{3}$` y la letra del tipo;
  - el agregado no tiene comprobante de origen ni saldo;
  - `calcularLinea` redondea por línea, `calcularTotales` suma y `Decimal` rechaza negativos.
- Emisión (`EmitirComprobante`):
  - idempotencia por `Idempotency-Key` con huella;
  - serie activa de la sucursal por `SeriesActivasPort.deSucursal(sucursalId, tipo)`, con `SerieAmbiguaError` si hay varias;
  - el número se pide al final;
  - auditoría con `AuditoriaPort.registrar` (`fe.comprobante.emitir`).
- UBL: `generarInvoiceUbl` y `generar-xml-firmado.ts`, fijos en `Invoice`. El nombre `RUC-TT-SERIE-NUMERO` ya depende del tipo. No existe nada de `CreditNote` ni de `DebitNote`.
- `DocumentoElectronico.tipo` y los esquemas de `cpe.emitido`, `cpe.aceptado` y `cpe.rechazado` solo aceptan 01 y 03.
- PDF (53): `TITULO_POR_TIPO` y `NOMBRE_DOCUMENTO_POR_TIPO` solo tienen factura y boleta.
- Base: `fe.comprobante.tipo CHECK IN ('01','03')`, `ck_comprobante_serie` (01→F, 03→B) y el trigger `fe.proteger_comprobante` (`01x`). No hay columna `saldo`.
- Correlativos: `TIPOS_DOCUMENTO` ya trae `NOTA_CREDITO` y `NOTA_DEBITO`, y la UI del 60 deja crear sus series. `SembrarSeriesIniciales` solo crea B001 y F001.
- Catálogos: `TIPO_NOTA_CREDITO` (cat. 09) y `TIPO_NOTA_DEBITO` (cat. 10) están definidos en `01f`, sin ítems; se cargan con el importador del 19b.
- `@Permiso` exige aal2 cuando el manifiesto marca el permiso como sensible. Manifiesto PLAT en `1.33.0`.
- Última letra de migración: `02b`. Este spec toma `02c`.

## Alcance

**Entra:**

- **Tipos de nota soportados:**

  | Nota | Tipos | Forma |
  | --- | --- | --- |
  | Crédito (cat. 09) | 01 anulación, 02 anulación por error en el RUC, 06 devolución total | Total: copia las líneas del origen. Exige que el origen no tenga otras notas de crédito vivas. |
  | Crédito | 03 corrección por error en la descripción | Una o más líneas con la descripción corregida y monto 0. |
  | Crédito | 04 descuento global, 05 descuento por ítem, 07 devolución por ítem, 09 disminución en el valor | Parcial: líneas enviadas por el llamador. |
  | Débito (cat. 10) | 01 intereses por mora, 02 aumento en el valor, 03 penalidades | Líneas enviadas por el llamador, con monto mayor que 0. |

  Los demás tipos del cat. 09 (08, 10, 11, 12 y 13) responden 422 `TipoNotaNoSoportadoError`.
- **Validaciones de la nota:**
  - el origen es una factura o una boleta del tenant en `ACEPTADO` o `ACEPTADO_CON_OBSERVACIONES`; si no, 409 «Solo se emiten notas sobre comprobantes aceptados» (TR-CA-145);
  - no hay notas sobre notas;
  - `motivo` de 5 a 250 caracteres;
  - misma moneda que el origen, y el adquirente se copia del origen;
  - el tipo de nota existe en el catálogo (`CATALOGO_PORT.validarItem`).
- **Saldo.** `saldo = total del origen − Σ notas de crédito + Σ notas de débito`, contando las notas en cualquier estado salvo `RECHAZADO`:
  - se calcula en la transacción de la nota, después de bloquear la fila del origen con `setLock('pessimistic_write')`, así que dos notas parciales no se pisan;
  - una NC por encima del saldo responde 422 «El monto supera el saldo disponible del comprobante (S/ 18,00)» (TR-CA-143);
  - el saldo no se guarda: no se abre el trigger del origen.
- **Serie y número.**
  - La nota usa la serie activa de `NOTA_CREDITO` o `NOTA_DEBITO` de la sucursal del origen que empieza con la misma letra que la serie del origen: F para factura y B para boleta (TR-RN-017).
  - El cuerpo puede traer `serie`. Si hay varias y no viene, sale `SerieAmbiguaError`, como en la emisión.
  - Si no hay ninguna, 422 `SerieNotaNoConfiguradaError` («Configure una serie de nota de crédito que empiece con F en la sucursal»).
  - La semilla no cambia.
- **Modo de envío heredado.** La nota toma el `modoEnvio` del origen: las de factura y de boleta `INDIVIDUAL` las envía el 52 con `sendBill`, y las de boleta `RESUMEN` quedan en `PENDIENTE_ENVIO` para el resumen del 55.
- **UBL 2.1:**
  - `generarCreditNoteUbl` y `generarDebitNoteUbl`, con `DiscrepancyResponse` (referencia, tipo de nota, motivo) y `BillingReference` (serie-número y tipo del origen);
  - las líneas son `CreditNoteLine`/`CreditedQuantity` y `DebitNoteLine`/`DebitedQuantity`, y el total de la ND va en `RequestedMonetaryTotal`;
  - `generarXmlFirmado` elige el generador por tipo y la firma no cambia;
  - la estructura exacta se confirma con las guías vigentes de SUNAT al implementar.
- **Endpoints:**
  - `POST /v1/fe/comprobantes/{id}/notas-credito` con `@Permiso('plat.fe.nota_credito')`, que es sensible y exige aal2 (TR-RN-009);
  - `POST /v1/fe/comprobantes/{id}/notas-debito` con `@Permiso('plat.fe.nota_debito')`, no sensible;
  - los dos exigen `Idempotency-Key` y responden 201 con la vista del comprobante nota;
  - cuerpo: `{ tipoNota, motivo, serie?, lineas? }`, donde `lineas` tiene la forma de la emisión y es obligatorio salvo en las NC 01, 02 y 06;
  - OpenAPI con los errores.
- **`ComprobantePort`** suma `emitirNotaCredito` y `emitirNotaDebito` para los productos (CC-09), con la misma validación.
- **Eventos:**
  - la nota publica `cpe.emitido` con `tipo` 07 u 08, para que el 52 la envíe sin cambios;
  - publica también `cpe.nota_emitida` (SRS) con `{ comprobante_id, tipo, serie, numero, total, moneda, tipo_nota, comprobante_origen_id, serie_origen, numero_origen, origen_producto, origen_id }`, sin datos del adquirente;
  - los esquemas de `cpe.emitido`, `cpe.aceptado` y `cpe.rechazado` aceptan 07 y 08.
- **Auditoría** en la transacción: `fe.comprobante.nota_credito` y `fe.comprobante.nota_debito`, con el origen y el motivo.
- **`GET /v1/fe/comprobantes/{id}`** de una nota suma `tipoNota`, `motivo` y el origen (`id`, serie-número). El de un origen suma su `saldo` calculado.
- **PDF (53):** títulos «NOTA DE CRÉDITO ELECTRÓNICA» y «NOTA DE DÉBITO ELECTRÓNICA», el bloque «Documento que modifica: F001-00000100», el tipo de nota y el motivo, en A4 y ticket.
- Manifiesto PLAT: `plat.fe.nota_credito` (sensible) y `plat.fe.nota_debito`.
- Migración con inverso y prueba SQL: `db/02c_fe_notas.sql`.
- **Humo en la beta real:** una NC tipo 01 y una ND tipo 01 sobre una factura aceptada del humo del 52, enviadas por el worker local a la beta de SUNAT.

**No entra (specs futuros):**

- Comunicación de baja y resumen diario, incluidas las notas de boletas `RESUMEN` (spec 55).
- NC por reembolso de TR-PAG (`reembolso.confirmado`, R3).
- Tipos de NC 08, 10, 11, 12 y 13 (bonificación, otros, exportación, IVAP y ajuste de cuotas).
- UI para emitir notas desde el monitor (spec 58).
- Siembra automática de series de nota.
- Columna `saldo` guardada, o una vista de saldos para listados (si el 57 la necesita, va allí).

## Base de código reutilizada

| Pieza | Qué se hace |
| --- | --- |
| `Comprobante`, `calcularLinea`, `calcularTotales`, `Decimal` (51) | La nota es un `Comprobante` con origen; el cálculo de líneas y del IGV no cambia (TR-RN-021). |
| `EmitirComprobante`, `emitir-comprobante-auditado.ts` (51) | Comparten la idempotencia, el pedido del número al final, el reintento por `EmisionConcurrenteError` y la auditoría. |
| `SeriesActivasPort` (51), `CORRELATIVO_PORT` (10) | Serie de nota de la sucursal con la letra del origen. |
| `generarInvoiceUbl`, `firmarXml`, `generar-xml-firmado.ts` (51b) | Bloques comunes (emisor, adquirente, impuestos, línea) extraídos para los tres documentos. |
| `EnviarComprobante`, `cpe.emitido` (52) | Envía la nota sin cambios en el procesador. |
| `armar-representacion.ts` (53) | Títulos y bloque de referencia. |
| `CATALOGO_PORT.validarItem` (19a) | Valida el tipo de nota en el cat. 09 o 10. |

## Modelo de datos

### Migración `db/02c_fe_notas.sql` (+ `db/rollback/…`, `db/tests/…`)

```sql
ALTER TABLE fe.comprobante
  DROP CONSTRAINT <check de tipo>,
  ADD CONSTRAINT ck_comprobante_tipo CHECK (tipo IN ('01','03','07','08')),
  ADD COLUMN comprobante_origen_id uuid REFERENCES fe.comprobante(id),
  ADD COLUMN tipo_nota   char(2),
  ADD COLUMN motivo_nota varchar(250),
  ADD CONSTRAINT ck_comprobante_nota CHECK (
    (tipo IN ('07','08')) = (comprobante_origen_id IS NOT NULL AND tipo_nota IS NOT NULL AND motivo_nota IS NOT NULL)
  ),
  ADD CONSTRAINT ck_comprobante_motivo CHECK (motivo_nota IS NULL OR char_length(motivo_nota) BETWEEN 5 AND 250);
-- ck_comprobante_serie: 01 → F, 03 → B, y 07/08 → F o B.
CREATE INDEX ix_comprobante_origen ON fe.comprobante (tenant_id, comprobante_origen_id) WHERE comprobante_origen_id IS NOT NULL;
```

- Las columnas nuevas no entran en las mutables de `fe.proteger_comprobante`: se escriben solo al insertar.
- La letra de la serie de la nota igual a la del origen la valida el dominio; la base solo exige F o B.
- Inverso: quita las columnas, el índice y los `CHECK`, y restaura los de `01u`. Se niega si hay notas.
- Prueba SQL:
  - una nota sin origen falla y una factura con origen falla;
  - un motivo de 4 caracteres falla;
  - cambiar `comprobante_origen_id` o `tipo_nota` después de insertar falla;
  - aislamiento con dos `app.tenant_id`.

### Dominio (`libs/plataforma/comprobantes/src/domain/`)

- `comprobante/tipo-comprobante.ts`:
  - `CODIGO_SUNAT_POR_TIPO` suma `NOTA_CREDITO: '07'` y `NOTA_DEBITO: '08'`;
  - `esNota(tipo)`;
  - `exigirSerieDeNota(serie, serieOrigen)`.
- `nota/tipo-nota.ts`:
  - `TIPOS_NOTA_CREDITO_SOPORTADOS` y `TIPOS_NOTA_DEBITO_SOPORTADOS`;
  - `TIPOS_NC_TOTALES = ['01','02','06']` y `TIPO_NC_CORRECCION = '03'`;
  - `formaDeNota(tipo, tipoNota)`: `TOTAL`, `CORRECCION`, `PARCIAL` o `DEBITO`.
- `nota/referencia-nota.ts`: `ReferenciaNota { comprobanteOrigenId, tipoOrigen, serieOrigen, numeroOrigen, tipoNota, motivo }`.
- `nota/saldo.ts`: `calcularSaldo(totalOrigen, notas)` y `exigirDentroDelSaldo(monto, saldo)`, que lanza `MontoSuperaSaldoError` con el saldo formateado.
- `comprobante/comprobante.ts`:
  - `Comprobante.emitirNota(datos, referencia, origen)`, que copia el adquirente, la moneda, la sucursal y el `modoEnvio` del origen y levanta `cpe.emitido` y `cpe.nota_emitida`;
  - `exigirOrigenDeNota(origen)` exige estado aceptado y tipo 01 o 03.
- `errores.ts`:
  - `OrigenNoAceptadoError` (409);
  - `NotaSobreNotaError` (422);
  - `TipoNotaNoSoportadoError` (422);
  - `MontoSuperaSaldoError` (422);
  - `NotaTotalConNotasPreviasError` (422);
  - `SerieNotaNoConfiguradaError` (422);
  - `MonedaDistintaError` (422).
- `eventos-fe.ts`: `notaEmitida: 'cpe.nota_emitida'`.
- `documento-electronico.ts`: `tipo` suma 07 y 08, y `referencia?: { tipo, serieNumero, tipoNota, motivo }`.
- `permisos-fe.ts`: `notaCredito: 'plat.fe.nota_credito'` y `notaDebito: 'plat.fe.nota_debito'`.

### Aplicación, infraestructura e interfaz

- `application/emitir-nota.ts` (`EmitirNota.ejecutar(solicitud)`), en una transacción:
  1. Resuelve la idempotencia, igual que la emisión.
  2. Bloquea y lee el origen.
  3. Valida el tipo de nota en el catálogo.
  4. Arma las líneas según `formaDeNota`.
  5. Calcula el saldo.
  6. Elige la serie, pide el número, inserta y publica.
  7. Audita.

  Lo envuelve el mismo reintento por `EmisionConcurrenteError` de `emitir-comprobante-auditado.ts`.
- `application/solicitud-nota.ts`: mapeo y validación del cuerpo.
- `application/ports/repositorio-comprobantes.ts`:
  - `porIdParaNota(id)`, con bloqueo pesimista sobre el `EntityManager` de la transacción;
  - `notasDe(origenId)`, que devuelve tipo, total y estado.
- `application/ports/comprobante.port.ts`: `emitirNotaCredito` y `emitirNotaDebito`.
- `infrastructure/sunat/ubl/`:
  - `bloques-ubl.ts`, con lo común extraído de `invoice-ubl.ts`;
  - `credit-note-ubl.ts` y `debit-note-ubl.ts`.
- `infrastructure/sunat/generar-xml-firmado.ts`: generador por tipo.
- `infrastructure/typeorm/`: columnas nuevas en la entidad y su mapeo. `notasDe` con `QueryBuilder`; sin SQL crudo.
- `infrastructure/event-schemas.ts`: `tipo` con 07 y 08, y el esquema de `cpe.nota_emitida`.
- `domain/representacion/armar-representacion.ts`: títulos de nota y bloque de referencia.
- `interface/comprobantes.controller.ts` y `comprobantes.dto.ts`: las dos rutas, el `GET` ampliado y OpenAPI.

## Plan de implementación

1. **Migración `02c`** con inverso y prueba SQL.
2. **Dominio.** Tipos de nota, forma, referencia, saldo, `emitirNota`, errores y eventos. Pruebas:
   - TR-CA-142, 143, 144 y 145;
   - NC total con notas previas → error;
   - NC parcial acumulada sobre una nota previa;
   - ND suma al saldo;
   - tipo 08 → no soportado;
   - nota sobre nota → error;
   - serie de nota con otra letra → error.
3. **UBL.** Extraer `bloques-ubl.ts` (las pruebas del 51b siguen verdes), `CreditNote` y `DebitNote` (confirmar la estructura con las guías vigentes de SUNAT), y firmado por tipo. Pruebas de forma del XML y de la firma.
4. **Caso de uso y persistencia.** `EmitirNota`, repositorio con bloqueo, serie de nota, `ComprobantePort` y esquemas. Integración contra PGlite:
   - dos NC parciales concurrentes no superan el saldo;
   - la misma `Idempotency-Key` devuelve la misma nota;
   - sin serie de nota → 422;
   - nota de boleta `RESUMEN` queda sin encolar;
   - aislamiento.
5. **HTTP y manifiesto.** Rutas, DTO, OpenAPI, `GET` ampliado, permisos en el manifiesto (`plat.fe.nota_credito` sensible) y auditoría. Pruebas HTTP: 201, 403 sin permiso, 401 step-up sin aal2 en la NC, ND sin aal2 aceptada, y 409 y 422.
6. **PDF.** Títulos y bloque de referencia en A4 y ticket, con sus pruebas.
7. **Humo en la beta real.** Se pide autorización antes de crear datos en dev (comprobantes sin borrado). Se importan los cat. 09 y 10 en dev si no están. Se crean las series de NC y ND F001 en la sucursal del humo, y se emiten una NC tipo 01 y una ND tipo 01 sobre una factura aceptada del humo del 52, con un script temporal que usa `ComprobantePort`, como en el 52. Las dos deben quedar `ACEPTADO` con su CDR en ARC. Si la beta está caída ese día, se dice así en el cierre.
8. **Cierre.** `code-simplifier` sobre los archivos tocados; `pnpm db:up:remoto`; `npx nx run-many -t lint test -p comprobantes api worker migrar`.

## Criterios de aceptación

- [ ] TR-CA-142: F001-00000100 por S/ 118,00 aceptada, NC tipo 01 → nota por 118,00 en la serie de NC F### de la sucursal, con saldo del origen 0,00.
- [ ] TR-CA-143: con saldo de 18,00, una NC por 50,00 → 422 «El monto supera el saldo disponible del comprobante (S/ 18,00)».
- [ ] TR-CA-144: F001-00000080, ND tipo 01 por intereses de 25,00 → nota vinculada, con el IGV calculado como en la emisión.
- [ ] TR-CA-145: una nota sobre una factura `RECHAZADA` → 409 «Solo se emiten notas sobre comprobantes aceptados».
- [ ] Dos NC parciales concurrentes sobre el mismo origen no pasan juntas del saldo: la segunda espera el bloqueo y valida con el saldo ya reducido.
- [ ] Una NC tipo 01, 02 o 06 copia las líneas del origen y falla si el origen ya tiene una NC viva.
- [ ] Una NC tipo 03 lleva monto 0 y no cambia el saldo.
- [ ] Los tipos de NC 08, 10, 11, 12 y 13 responden 422 `TipoNotaNoSoportadoError`.
- [ ] La nota toma la serie activa de nota de la sucursal con la letra del origen (TR-RN-017). Sin ninguna, 422 `SerieNotaNoConfiguradaError`.
- [ ] Una nota de boleta `RESUMEN` queda `PENDIENTE_ENVIO` y el 52 no la envía; una de factura se envía y queda `ACEPTADO` con su CDR.
- [ ] El XML de la NC es un `CreditNote` UBL 2.1 y el de la ND un `DebitNote`, con `DiscrepancyResponse` y `BillingReference`, firmados con el certificado del emisor.
- [ ] `POST …/notas-credito` exige `plat.fe.nota_credito` y aal2 (401 step-up sin MFA reciente). `POST …/notas-debito` exige `plat.fe.nota_debito` sin aal2.
- [ ] La misma `Idempotency-Key` con el mismo cuerpo devuelve la misma nota; con otro cuerpo, 409.
- [ ] Se publican `cpe.emitido` y `cpe.nota_emitida`, con esquema registrado y sin datos del adquirente. `cpe.aceptado` y `cpe.rechazado` aceptan 07 y 08.
- [ ] Cada nota queda auditada como `fe.comprobante.nota_credito` o `fe.comprobante.nota_debito`, con el origen y el motivo.
- [ ] El `GET` de una nota trae el tipo de nota, el motivo y el origen. El de un origen trae su saldo.
- [ ] El PDF de una nota lleva su título, «Documento que modifica», el tipo de nota y el motivo, en A4 y ticket.
- [ ] TR-RN-022 en la base: `comprobante_origen_id`, `tipo_nota` y `motivo_nota` no cambian después de insertar, y una nota sin origen no se inserta (prueba SQL).
- [ ] Humo: una NC y una ND emitidas sobre una factura aceptada quedan `ACEPTADO` en la beta real de SUNAT, con XML y CDR en Storage de dev.
- [ ] Migración `02c_fe_notas` reversible y probada en CI contra PostgreSQL 16.
- [ ] Cobertura de dominio de `comprobantes` ≥ 70 %.
- [ ] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`; persistencia con TypeORM y bloqueo pesimista del `QueryBuilder`, sin SQL crudo fuera de la migración.
- [ ] `npx nx run-many -t lint test -p comprobantes api worker migrar` verde; `nx affected` verde en el CI del PR.

## Decisiones

- **Sí:** la nota de débito entra junto con la de crédito. Decisión del usuario. Comparten agregado, serie, UBL y envío. Si el spec pasa de 10 h, la ND sale primero a un spec propio.
- **Sí:** saldo calculado en la transacción, con bloqueo pesimista de la fila del origen. Decisión del usuario. No abre el trigger de un aceptado (TR-RN-022), y el bloqueo evita la carrera de TR-CA-143.
- **No:** columna `saldo` en el origen. Exigiría una excepción en el trigger de un comprobante aceptado.
- **Sí:** las notas en `PENDIENTE_ENVIO` cuentan para el saldo y las `RECHAZADO` no. Una nota pendiente ya reservó su número y su monto; una rechazada no existe para SUNAT.
- **Sí:** solo la NC es sensible (aal2) y la ND no. Decisión del usuario. La NC anula o reduce dinero (TR-RN-009). Los productos emiten por `ComprobantePort`, sin el guard HTTP.
- **Sí:** los tipos comunes: NC 01, 02, 03, 04, 05, 06, 07 y 09, y ND 01, 02 y 03. Decisión del usuario. Exportación, IVAP y cuotas piden campos UBL que hoy no existen.
- **Sí:** la nota hereda el modo de envío del origen. Decisión del usuario. Las notas de boletas `RESUMEN` se informan en el resumen (55), coherente con cómo el 52 descarta `RESUMEN`.
- **Sí:** sin serie de nota sale un 422 claro, y la semilla no cambia. Decisión del usuario. El administrador la crea en la UI del 60, que ya trae la casilla para crear las series de notas junto a la boleta o la factura.
- **Sí:** las NC totales (01, 02, 06) copian las líneas del origen y exigen que no haya otras NC vivas. Una anulación total sobre un saldo parcial dejaría el saldo negativo.
- **Sí:** la nota publica `cpe.emitido`, además de `cpe.nota_emitida`. El envío del 52 funciona sin cambios, y la entrega del 59 manda la nota al adquirente porque también recibe `cpe.aceptado`.
- **Sí:** los bloques comunes del UBL se extraen a `bloques-ubl.ts` antes de sumar `CreditNote` y `DebitNote`. Así no se duplican emisor, adquirente, impuestos ni líneas.
- **Sí:** el PDF de las notas entra aquí. El 59 adjunta el PDF de cualquier comprobante aceptado, y sin títulos propios una nota saldría como factura.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Estimado de 7-8 h; con UBL de dos documentos y el humo, 9-10 h | Corte natural: la ND sale a un 54b. El humo no se recorta. |
| Estructura de `CreditNote`/`DebitNote` distinta de lo asumido por SUNAT | Se confirma con las guías vigentes; el humo en la beta lo valida. |
| Los cat. 09 y 10 están vacíos en dev | El humo los importa con el importador del 19b antes de emitir. |
| Choque con el 59 y el 56 en el controlador, `eventos-fe.ts`, `event-schemas.ts` y el manifiesto | Entradas distintas; el segundo PR se rebasa. El manifiesto sube un menor en cada PR. |
| El bloqueo pesimista de la fila del origen choca con la RLS o el trigger | `SELECT … FOR UPDATE` no dispara el trigger de `UPDATE`. Se prueba en la integración contra PGlite y en dev. |

## Ejecución en paralelo (worktree)

- Va en el frente B, en un worktree propio (`spec-54-fe-notas-credito-debito`), en paralelo con el 59 y luego con el 56 (frente A).
- Archivos compartidos:
  - `comprobantes.controller.ts`, `permisos-fe.ts`, `eventos-fe.ts` y `event-schemas.ts`: entradas distintas;
  - `plat.manifiesto.json`: dos permisos aquí, uno en el 59 y un parámetro en el 56;
  - letras de migración: `02c` aquí, `02d`/`02e` en el 59 y `02f`/`02g` en el 56.
- Solo este spec toca el UBL y `armar-representacion.ts`.
- El segundo PR se rebasa sobre el primero.

## Lo que **no** entra en este spec

- Comunicación de baja y resumen diario (spec 55).
- NC por reembolso (R3).
- Tipos de NC de exportación, IVAP, cuotas, bonificación y otros.
- UI para emitir notas (spec 58).
- Siembra de series de nota y saldo guardado.

Cada uno, si llega, va en su propio spec.
