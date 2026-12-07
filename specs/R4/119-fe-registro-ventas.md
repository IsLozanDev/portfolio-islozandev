# SPEC 119 — Facturación electrónica: exportación del registro de ventas del periodo en TXT de reemplazo SIRE (RVIE) y en XLSX

> **Status:** Aprobado
> **Depends on:** SPEC 51, SPEC 54, SPEC 55, SPEC 57
> **Date:** 2026-12-07
> **Objective:** Exportar, para una empresa y un periodo `AAAA-MM`, el registro de ventas electrónico con los comprobantes aceptados, anulados y las notas, en el TXT de reemplazo de la propuesta RVIE de SIRE o en XLSX con detalle y totales, de forma síncrona y auditada, y guardar el tipo de cambio de los comprobantes en USD desde la emisión (TR-RF-064, TR-RN-047).

## Por qué existe este spec

Fila 119 de `docs/roadmap-specs.md` (R4, adelantada a la ola 4, frente B). Contexto en `docs/spec-context/tr-fe/fe-pendientes-posteriores.md`. El SRS lo marca Could/R3 y pide «verificar la estructura vigente» de SIRE.

SIRE es el Sistema Integrado de Registros Electrónicos de SUNAT; RVIE, el Registro de Ventas e Ingresos Electrónico. SUNAT arma una propuesta con los comprobantes que recibió y el contribuyente puede aceptarla o reemplazarla con un TXT. Este spec genera ese TXT de reemplazo; no lo envía a SUNAT.

La roadmap lo hace depender del 80 (motor de reportes). No se usa: el 80 solo ejecuta en JSON paginado y no genera archivos. Depende en cambio del 54 (notas), el 55 (anulación) y el 57 (patrón de exportación del monitor).

Estimado: 8-9 h (1 h verificar la estructura RVIE, 1,5 h tipo de cambio en la emisión, 1 h dominio de la línea RVIE, 1,5 h lectura, 1,5 h escritores, 1 h API y auditoría, 1 h cierre). Si pasa de 10 h, el tipo de cambio en la emisión sale a su propio spec y el registro exporta los USD sin tipo de cambio, marcados.

Lo que hay en el código hoy (revisado al redactar):

- `fe.comprobante` (`db/01u_fe_comprobante.sql`, ampliada en `db/02c_fe_notas.sql`): `empresa_id`, `emisor_id`, `tipo` (01, 03, 07, 08), `serie`, `numero`, `fecha_emision`, `moneda` (PEN|USD), `adquirente_tipo_doc`, `adquirente_numero`, `adquirente_nombre`, `total_gravado`, `total_exonerado`, `total_inafecto`, `igv`, `total`, `estado` (`PENDIENTE_ENVIO`, `ENVIADO`, `ACEPTADO`, `ACEPTADO_CON_OBSERVACIONES`, `RECHAZADO`, `ANULADO`), `comprobante_origen_id`, `tipo_nota`. **No hay tipo de cambio.**
- Exportación del monitor (57): `ExportarComprobantes` con tope `MAXIMO_FILAS_EXPORTACION = 10_000`, auditoría antes del primer byte (503 `AUDITORIA_NO_DISPONIBLE` si falla), `EscritorMonitorXlsx` con exceljs, sin ARC.
- Permisos FE en `comprobantes/src/domain/permisos-fe.ts`; `plat.fe.registro_ventas` no existe.
- Emisión: `application/solicitud-emision.ts`, `emitir-comprobante.ts`, `solicitud-nota.ts`, `emitir-nota.ts`, `domain/comprobante/comprobante.ts`, `interface/comprobantes.dto.ts`.
- No hay nada de SIRE en el repo. Referencias públicas: Anexo 3 de la R.S. 112-2021/SUNAT y sus modificatorias (entre ellas la R.S. 138-2023/SUNAT) y el «Manual del servicio API del Registro de Ventas e Información Electrónica» v30 (cpe.sunat.gob.pe). Nombre del TXT: `LE` + RUC + `AAAAMM` + `00` + `140400` + `02` + indicadores + `2` + `.txt`, campos separados por `|`. Las fuentes no coinciden en la cantidad de campos: se fija en el paso 1.
- Última migración: `db/02p_fe_monitor.sql` (el 64 toma `02q`).

## Alcance

**Entra:**

- **Exportación** `GET /v1/fe/registro-ventas?empresa_id&periodo=AAAA-MM&formato=SIRE_TXT|XLSX` en `libs/plataforma/comprobantes`. Síncrona, al vuelo, sin ARC.
- **Qué sale:** facturas, boletas, notas de crédito y de débito de la empresa con `fecha_emision` en el periodo, en estado `ACEPTADO`, `ACEPTADO_CON_OBSERVACIONES` o `ANULADO`. Una fila por comprobante (también las boletas que fueron por resumen diario). Los anulados salen con montos en cero y su indicador de estado. Las notas llevan tipo, serie, número y fecha del comprobante que modifican; las de crédito, con montos negativos.
- **Qué no sale:** `RECHAZADO` nunca. `PENDIENTE_ENVIO` y `ENVIADO` se excluyen y se cuentan: el XLSX dice cuántos quedaron fuera.
- **TXT SIRE:** estructura de reemplazo de la propuesta RVIE vigente, verificada en el paso 1 contra el anexo de SUNAT y copiada a este spec. Nombre del archivo según la norma, con el RUC del emisor de la empresa.
- **XLSX:** hoja «Detalle» con una fila por comprobante (mismos datos que el TXT, con cabeceras legibles) y hoja «Resumen» con cantidad y totales (gravado, exonerado, inafecto, IGV, total) por tipo de comprobante, en PEN, y la cantidad de comprobantes pendientes excluidos.
- **Sin operaciones** (TR-CA-162): el TXT sale vacío con el indicador de «sin operaciones» en el nombre; el XLSX trae la hoja «Resumen» con «Sin operaciones».
- **Tope** de 10 000 filas (TR-RNF-125); si el periodo pasa, 422 `EXPORTACION_DEMASIADO_GRANDE`.
- **Tipo de cambio:** columna `tipo_cambio` en `fe.comprobante`. La emisión de factura o boleta en USD lo exige (> 0, tres decimales); en PEN no se acepta. Una nota en USD lo recibe opcional y, si no viene, hereda el del comprobante origen. Los USD emitidos antes de este spec salen sin tipo de cambio y marcados en el XLSX («Sin tipo de cambio»).
- **Permiso** `plat.fe.registro_ventas`, alcance `TENANT`, sensible (aal2), en los roles que hoy tienen `plat.fe.exportar`.
- **Auditoría** (TR-RN-047) antes del primer byte: empresa, periodo, formato, filas y excluidos. Si la auditoría falla, 503 y no se envía nada.

**No entra:**

- UI (empresa, periodo, formato y descarga): spec chico aparte.
- Envío del TXT a SUNAT por la API de SIRE, descarga o aceptación de la propuesta, y comparación con ella.
- Ejecución asíncrona y archivo en ARC con vencimiento a 72 h: spec 81. Aquí no se guarda archivo, así que la expiración de TR-RN-047 no aplica.
- Consolidación de boletas por rango.
- Registro de compras (RCE).
- Tipo de cambio automático (SBS o SUNAT): lo envía quien emite.
- Corregir el tipo de cambio de comprobantes ya emitidos.

## Base de código reutilizada

| Pieza | Qué se hace |
| --- | --- |
| `ExportarComprobantes`, `MAXIMO_FILAS_EXPORTACION`, `ExportacionDemasiadoGrandeError` (57) | Mismo patrón: tope, auditoría antes del primer byte, 503 si la auditoría falla. Se reutiliza la constante y el error. |
| `EscritorMonitorXlsx`, puerto `escritor-monitor.ts` (57) | Mismo patrón de exceljs para el XLSX; clase propia porque el contenido es otro. |
| `lectura-monitor.typeorm.ts` (57) | Patrón de lectura con `QueryBuilder`; aquí se une con el comprobante origen. |
| `solicitud-emision.ts`, `solicitud-nota.ts`, `comprobante.ts` (51, 54) | Suman el tipo de cambio. |

## Modelo de datos

### Migración `db/02r_fe_tipo_cambio.sql` (+ `db/rollback/…`, `db/tests/…`)

La letra se fija al implementar según el orden real de llegada a main.

- `ALTER TABLE fe.comprobante ADD COLUMN tipo_cambio numeric(10,3)` nula.
- `CHECK`: `tipo_cambio IS NULL OR tipo_cambio > 0`; `moneda <> 'PEN' OR tipo_cambio IS NULL`. No se exige en USD a nivel de base para no invalidar los ya emitidos: lo exige el dominio.
- Revisar que el trigger de inmutabilidad de `fe.comprobante` no impida la migración y que siga bloqueando cambios del tipo de cambio en un comprobante aceptado.
- Índice `(tenant_id, empresa_id, fecha_emision)` si no hay uno que sirva a la consulta del periodo (se mira el plan al implementar).
- Inverso: borra la columna y el índice.
- Prueba SQL: los `CHECK` y la inmutabilidad del tipo de cambio en un aceptado.

### Manifiesto (`plat.manifiesto.json`, versión siguiente)

- Permiso `plat.fe.registro_ventas`: alcance `TENANT`, `sensible: true`. Se suma a los roles que tienen `plat.fe.exportar`.

### Dominio (`libs/plataforma/comprobantes/src/domain/registro-ventas/`)

- `periodo.ts`: valida `AAAA-MM` y da primer y último día.
- `estados-registro.ts`: `ESTADOS_INCLUIDOS`, `ESTADOS_PENDIENTES` y `FORMATOS_REGISTRO` (`SIRE_TXT`, `XLSX`).
- `fila-registro-ventas.ts`: tipo de la fila (datos del comprobante, referencia del origen para notas, montos con signo, anulado en cero, tipo de cambio).
- `estructura-rvie.ts`: tabla de campos del TXT de reemplazo (orden, nombre, formato) fijada en el paso 1; `armarLineaRvie(fila)` y `nombreArchivoRvie(ruc, periodo, conOperaciones)`.
- `resumen-registro.ts`: totales por tipo y cantidad de excluidos.
- `permisos-fe.ts`: suma `registroVentas`.
- `comprobante.ts`, `solicitud-emision.ts`, `solicitud-nota.ts`: tipo de cambio. Error propio `TipoCambioInvalidoError` (falta en USD, viene en PEN o no es > 0).

### Aplicación, infraestructura e interfaz

- `application/registro-ventas/exportar-registro-ventas.ts`: `ExportarRegistroVentas`. Valida periodo y empresa (de este tenant y con emisor configurado), cuenta filas y excluidos, aplica el tope, audita y entrega las filas al escritor del formato.
- Puertos: `LecturaRegistroVentas` (filas del periodo en orden de fecha, tipo, serie y número, más la cantidad de pendientes) y `EscritorRegistroVentas` (dos implementaciones).
- `infrastructure/typeorm/lectura-registro-ventas.typeorm.ts`: `QueryBuilder` sobre `fe.comprobante` con `LEFT JOIN` al comprobante origen.
- `infrastructure/sire/escritor-registro-ventas.txt.ts` y `infrastructure/xlsx/escritor-registro-ventas.xlsx.ts`.
- `interface/registro-ventas.controller.ts`: `GET /v1/fe/registro-ventas` con `@Permiso('plat.fe.registro_ventas')`, OpenAPI, `Content-Disposition` con el nombre del archivo (el de la norma en TXT; `registro-ventas-{ruc}-{periodo}.xlsx` en XLSX).
- `interface/comprobantes.dto.ts`: suma `tipo_cambio` a la emisión y a la nota; la vista del comprobante lo devuelve.

## Plan de implementación

1. **Estructura RVIE.** Leer el anexo vigente del archivo de reemplazo de la propuesta RVIE (R.S. 112-2021/SUNAT, Anexo 3, y modificatorias) y el manual de la API de SIRE Ventas. Copiar a este spec una sección «Estructura del TXT» con cada campo (número, nombre, formato, de dónde sale en `fe.comprobante`) y el significado de los indicadores del nombre. Si un campo obligatorio no tiene dato en el modelo, se anota aquí y se pregunta antes de seguir.
2. **Tipo de cambio.** Migración `02r` con inverso y prueba; dominio, solicitudes, DTO y vista; pruebas de emisión en USD sin tipo de cambio (422), en PEN con tipo de cambio (422) y nota que hereda el del origen.
3. **Dominio del registro.** Periodo, estados, fila, `armarLineaRvie`, nombre del archivo y resumen, con pruebas: factura, boleta, nota de crédito con referencia y montos negativos, anulado en cero, USD con y sin tipo de cambio, periodo vacío.
4. **Lectura.** Adaptador TypeORM con la unión al origen; integración: solo la empresa y el periodo pedidos, sin `RECHAZADO`, pendientes contados aparte, aislamiento por tenant.
5. **Escritores y API.** TXT y XLSX, caso de uso, controlador, permiso en el manifiesto. Integración: TR-CA-161 a escala (las filas del archivo cuadran con el conteo y los totales del monitor para el mismo periodo), TR-CA-162, tope, 403 sin permiso, 503 si la auditoría falla.
6. **Cierre.** `code-simplifier` sobre los archivos tocados; `pnpm db:up:remoto`; `npx nx run-many -t lint test -p comprobantes api migrar`.

## Criterios de aceptación

- [ ] La sección «Estructura del TXT» está en este spec con la fuente y la versión del anexo de SUNAT usadas.
- [ ] TR-CA-161: con N comprobantes incluidos en el periodo, el TXT tiene N líneas y el XLSX N filas en «Detalle», y los totales de «Resumen» cuadran con el monitor filtrado por la misma empresa, periodo y estados.
- [ ] TR-CA-162: un periodo sin comprobantes da un TXT vacío con el indicador de sin operaciones en el nombre, y un XLSX con «Sin operaciones».
- [ ] Salen `ACEPTADO`, `ACEPTADO_CON_OBSERVACIONES` y `ANULADO` (con montos en cero); nunca `RECHAZADO`; `PENDIENTE_ENVIO` y `ENVIADO` no salen y su cantidad aparece en el «Resumen».
- [ ] Cada nota lleva tipo, serie, número y fecha del comprobante que modifica; las notas de crédito, con montos negativos.
- [ ] Cada línea del TXT tiene la cantidad de campos del anexo, separados por `|`, y el nombre del archivo sigue la norma con el RUC del emisor de la empresa.
- [ ] Emitir en USD sin tipo de cambio, o en PEN con tipo de cambio, responde 422; una nota en USD sin tipo de cambio hereda el del origen.
- [ ] Un comprobante en USD emitido antes de este spec sale sin tipo de cambio y marcado «Sin tipo de cambio» en el XLSX.
- [ ] Un periodo con más de 10 000 filas responde 422 `EXPORTACION_DEMASIADO_GRANDE`.
- [ ] Un periodo mal formado o una empresa de otro tenant o sin emisor responde 422 o 404, sin auditar.
- [ ] Sin `plat.fe.registro_ventas` responde 403; con él exige aal2.
- [ ] Cada exportación queda en la auditoría inmutable antes del primer byte; si la auditoría falla, responde 503 y no envía archivo.
- [ ] Los logs no llevan documento ni nombre del adquirente (TR-RNF-026).
- [ ] Migración `02r_fe_tipo_cambio` reversible y probada en CI contra PostgreSQL 16.
- [ ] Cobertura de dominio de `comprobantes` ≥ 70 %.
- [ ] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`; persistencia con TypeORM y sin SQL crudo en la lectura.
- [ ] `npx nx run-many -t lint test -p comprobantes api migrar` verde; `nx affected` verde en el CI del PR.

## Decisiones

- **Sí:** TXT de reemplazo RVIE y XLSX. Decisión del usuario. Cubre TR-RF-064 completo (el SRS dice `SIRE_TXT|EXCEL`).
- **Sí:** la estructura del TXT se fija en el paso 1 contra el anexo vigente y se copia al spec antes de escribir código. Las fuentes públicas no coinciden en la cantidad de campos; no se inventa.
- **Sí:** síncrona y al vuelo como el monitor, con tope de 10 000 filas y sin ARC. Decisión del usuario. Sin archivo guardado no aplica la expiración a 72 h de TR-RN-047; el permiso específico y la auditoría sí se cumplen.
- **Sí:** columna `tipo_cambio` exigida al emitir en USD. Decisión del usuario. El registro lo pide para moneda extranjera y hoy no se guarda.
- **Sí:** una nota en USD hereda el tipo de cambio del origen si no lo recibe. Así el panel de nota de crédito del 58b (en curso) no necesita un campo nuevo.
- **Sí:** se excluyen los pendientes de respuesta y se cuentan en el resumen. Decisión del usuario.
- **Sí:** una fila por comprobante, sin consolidar boletas. Decisión del usuario. Cuadra uno a uno con el monitor.
- **Sí:** solo backend. Decisión del usuario. La UI va en un spec chico aparte.
- **Sí:** alcance `TENANT` del permiso. El registro es por empresa, no por sucursal.
- **No:** usar el motor de reportes (80). No genera archivos; la dependencia de la roadmap se reemplaza por 54, 55 y 57.
- **No:** obtener el tipo de cambio de SBS o SUNAT automáticamente. Necesita una integración externa propia.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| La estructura RVIE vigente pide campos que el modelo no guarda | Paso 1 antes de todo; si falta un dato obligatorio, se pregunta y se ajusta el alcance antes de escribir código. |
| SUNAT cambia la estructura | Queda en una sola tabla de campos (`estructura-rvie.ts`) con pruebas por campo. |
| El 58b cambia el DTO del monitor y la emisión de notas en la misma lib | El segundo en llegar a main hace rebase (regla de la ola 4). |
| Un mes grande pasa las 10 000 filas | 422 claro; la exportación asíncrona llega con el 81. |
| Pasa de 10 h | El tipo de cambio en la emisión sale a su propio spec (ver estimado). |
| Choque de letra de migración con el 64 | Se fija la letra al implementar según el orden real. |

## Lo que **no** entra en este spec

- UI de la exportación.
- Envío a SUNAT por la API de SIRE y manejo de la propuesta.
- Exportación asíncrona y archivo en ARC (spec 81).
- Consolidación de boletas, registro de compras y tipo de cambio automático.

Cada uno, si llega, va en su propio spec.
