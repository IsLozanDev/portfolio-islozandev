# SPEC 119 — Facturación electrónica: exportación del registro de ventas del periodo en TXT de reemplazo SIRE (RVIE) y en XLSX

> **Status:** Implementado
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

### Estructura del TXT (paso 1)

**Fuentes** (leídas el 2026-12-07 en sunat.gob.pe):

- R.S. 112-2021/SUNAT, Anexo N.° 3 «Estructura y reglas para elaborar el archivo plano que permita la comparación con la propuesta RVIE o reemplazar esa última», texto original de 2021 (`legislacion/superin/2021/anexo-112-2021.pdf`): campos 1, 4 a 6, 14 a 28, 33 y CLU.
- R.S. 000138-2023/SUNAT, Anexo III (`legislacion/superin/2023/anexoIII-000138-2023.pdf`), vigente desde el 2023-06-28: reemplaza los campos 2, 3, 7 a 13 y 29 a 32 y las notas 1, 3, 4, 5 y 6 del Anexo 3. El artículo 3 de esa resolución permite dejar en blanco el archivo de reemplazo si no hubo operaciones en el periodo.
- R.S. 112-2021/SUNAT, Anexo N.° 2, nota 7: el archivo del generador lleva los campos 1 a 33 y 41 a 57 (CLU) y no lleva los campos 34 a 40, que SUNAT completa. La nota 4 del Anexo 3 dice lo mismo.
- R.S. 112-2021/SUNAT, Anexo N.° 1, tabla 5 (separador `|`, monto negativo «- #.##»; la R.S. 138-2023 la modifica solo en la tabla de documentos y la nota del guion), tabla 6 (nombre del archivo) y tabla 7 (CAR).
- «Manual de servicios Web API – SIRE Ventas» v22 (cpe.sunat.gob.pe): el reemplazo se importa como `.zip` con el TXT de nombre `LERRRRRRRRRRRAAAAMM0014040002OIM2.txt`. La v30 no se pudo descargar (Cloudflare); no hay una resolución posterior que modifique el Anexo 3.

**Línea:** 33 campos separados por `|`, sin palote al final ni CLU (el Anexo 3 dice que, si no se usan, no van «ni la información ni los palotes»). Una línea por comprobante, separadas por CRLF, en UTF-8. Montos con dos decimales y punto; los negativos como `-118.00`. Texto: un `|` o un salto de línea dentro de un nombre se cambia por un espacio, para no romper la línea.

| N.° | Campo (nemotécnico) | Formato | De dónde sale |
| --- | --- | --- | --- |
| 1 | RUC del generador | 11 numérico | `org.empresa.ruc` de la empresa pedida |
| 2 | Razón social del generador (ID) | hasta 1500 | `org.empresa.razon_social` |
| 3 | Periodo | `AAAAMM` | el periodo pedido |
| 4 | CAR SUNAT | vacío | «Consignar vacío. Se completará automáticamente» |
| 5 | Fecha de emisión | `DD/MM/AAAA` | `fecha_emision` |
| 6 | Fecha de vencimiento o pago | vacío | solo para el tipo 14 (recibos de servicios públicos) |
| 7 | Tipo CP/Doc. | 2 | `tipo` (01, 03, 07, 08) |
| 8 | Serie del CDP | hasta 20 | `serie` |
| 9 | Nro CP o Doc. / Nro inicial | hasta 20 | `numero`, sin ceros a la izquierda |
| 10 | Nro final (rango) | vacío | solo para consolidar; aquí hay una fila por comprobante |
| 11 | Tipo de documento de identidad del cliente | 1 | `codigo_externo` SUNAT (cat. 06) del `adquirente_tipo_doc` en TR-CAT, el mismo que va en el XML |
| 12 | Número de documento del cliente | hasta 15 | `adquirente_numero` |
| 13 | Apellidos y nombres o razón social del cliente | hasta 1500 | `adquirente_nombre` |
| 14 | Valor facturado de la exportación | monto | `0.00`: FE no emite exportaciones |
| 15 | BI gravada | monto | `total_gravado`; en una NC, negativo si el origen es del mismo periodo |
| 16 | Dscto BI | monto | en una NC cuyo origen es de un periodo anterior, `-total_gravado`; si no, `0.00` |
| 17 | IGV / IPM | monto | `igv`, con la misma regla que el 15 |
| 18 | Dscto IGV / IPM | monto | en una NC cuyo origen es de un periodo anterior, `-igv`; si no, `0.00` |
| 19 | Monto exonerado | monto | `total_exonerado`; negativo en una NC |
| 20 | Monto inafecto | monto | `total_inafecto`; negativo en una NC |
| 21 | ISC | monto | `0.00`: FE no emite con ISC |
| 22 | BI gravada IVAP | monto | `0.00`: FE no emite IVAP |
| 23 | IVAP | monto | `0.00` |
| 24 | ICBPER | monto | `0.00` (obligatorio en 01, 03, 07 y 08; «de no tener información consignar 0.00») |
| 25 | Otros tributos y cargos | monto | `0.00`: el total de FE es gravado + exonerado + inafecto + IGV |
| 26 | Total CP | monto | `total`; negativo en una NC |
| 27 | Moneda | 3 | `moneda` (PEN, USD) |
| 28 | Tipo de cambio | `#.###` | `tipo_cambio` con tres decimales; obligatorio si la moneda no es PEN; vacío en PEN y en los USD emitidos antes de este spec |
| 29 | Fecha de emisión del documento modificado | `DD/MM/AAAA` | `fecha_emision` del origen, solo en 07 y 08 |
| 30 | Tipo CP modificado | 2 | `tipo` del origen, solo en 07 y 08 |
| 31 | Serie CP modificado | hasta 20 | `serie` del origen, solo en 07 y 08 |
| 32 | Nro CP modificado | hasta 20 | `numero` del origen, solo en 07 y 08 |
| 33 | ID proyecto operadores atribución | vacío | solo consorcios y contratos de colaboración |

Anulados (`ANULADO`, baja comunicada): los campos 14 a 26 van en `0.00` (nota 3 del Anexo 3). El TXT no tiene un campo de estado (el 35, «Est. Comp», es de los que completa SUNAT): el anulado se reconoce por los montos en cero y el XLSX lo muestra en su columna «Estado».

**Nombre del archivo** (tabla 6 del Anexo 1, código de oportunidad 02):

| Posición | Valor | Significado |
| --- | --- | --- |
| 1-2 | `LE` | fijo |
| 3-13 | RUC | RUC del generador (`org.empresa.ruc`) |
| 14-17 | `AAAA` | año del periodo |
| 18-19 | `MM` | mes del periodo |
| 20-21 | `00` | día: en el RVIE siempre `00` |
| 22-27 | `140400` | identificador del libro: Registro de Ventas e Ingresos |
| 28-29 | `02` | oportunidad: reemplaza la propuesta (`01` acepta, `03` ajustes posteriores) |
| 30 | `1` | indicador de operaciones: `1` empresa operativa (`0` cierre por baja de RUC, `2` cierre del libro) |
| 31 | `1` o `0` | contenido: `1` con información, `0` sin información (TR-CA-162) |
| 32 | `1` | moneda de la contabilidad: `1` soles (`2` dólares) |
| 33 | `2` | generado por el nuevo sistema (MIGE IGV/RVIE), fijo |

Ejemplo, RUC 20601234561 y periodo 2026-11: `LE2060123456120261100140400021112.txt`; sin operaciones, `LE2060123456120261100140400021012.txt`.

**Datos que el modelo no guarda y cómo se resuelven** (ninguno es un campo obligatorio sin dato):

- Tipo de cambio (28): llega con la columna `tipo_cambio` de este spec. Los USD emitidos antes salen con el campo vacío y marcados en el XLSX, como decidió este spec; SUNAT los observará al importar.
- Indicador de moneda del nombre (32): el modelo no guarda la moneda de la contabilidad. Se fija en `1` (soles), coherente con el «Resumen» en PEN.
- Indicador de operaciones (30): no hay cierre de operaciones en el modelo; siempre `1`.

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

- [x] La sección «Estructura del TXT» está en este spec con la fuente y la versión del anexo de SUNAT usadas.
- [x] TR-CA-161: con N comprobantes incluidos en el periodo, el TXT tiene N líneas y el XLSX N filas en «Detalle», y los totales de «Resumen» cuadran con el monitor filtrado por la misma empresa, periodo y estados.
- [x] TR-CA-162: un periodo sin comprobantes da un TXT vacío con el indicador de sin operaciones en el nombre, y un XLSX con «Sin operaciones».
- [x] Salen `ACEPTADO`, `ACEPTADO_CON_OBSERVACIONES` y `ANULADO` (con montos en cero); nunca `RECHAZADO`; `PENDIENTE_ENVIO` y `ENVIADO` no salen y su cantidad aparece en el «Resumen».
- [x] Cada nota lleva tipo, serie, número y fecha del comprobante que modifica; las notas de crédito, con montos negativos.
- [x] Cada línea del TXT tiene la cantidad de campos del anexo, separados por `|`, y el nombre del archivo sigue la norma con el RUC del emisor de la empresa.
- [x] Emitir en USD sin tipo de cambio, o en PEN con tipo de cambio, responde 422; una nota en USD sin tipo de cambio hereda el del origen.
- [x] Un comprobante en USD emitido antes de este spec sale sin tipo de cambio y marcado «Sin tipo de cambio» en el XLSX.
- [x] Un periodo con más de 10 000 filas responde 422 `EXPORTACION_DEMASIADO_GRANDE`.
- [x] Un periodo mal formado o una empresa de otro tenant o sin emisor responde 422 o 404, sin auditar.
- [x] Sin `plat.fe.registro_ventas` responde 403; con él exige aal2.
- [x] Cada exportación queda en la auditoría inmutable antes del primer byte; si la auditoría falla, responde 503 y no envía archivo.
- [x] Los logs no llevan documento ni nombre del adquirente (TR-RNF-026).
- [ ] Migración `02r_fe_tipo_cambio` reversible y probada en CI contra PostgreSQL 16.
- [x] Cobertura de dominio de `comprobantes` ≥ 70 %.
- [x] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`; persistencia con TypeORM y sin SQL crudo en la lectura.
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
