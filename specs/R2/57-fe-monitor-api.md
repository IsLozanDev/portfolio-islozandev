# SPEC 57 — Facturación electrónica: API del monitor de comprobantes pendientes y rechazados

> **Status:** Implementado
> **Depends on:** SPEC 52, SPEC 55, SPEC 33, SPEC 56, SPEC 56b
> **Date:** 2026-12-05
> **Objective:** Agregar a `libs/plataforma/comprobantes` la API del monitor: lista paginada con filtros y totales por estado, detalle con intentos y error, reenvío manual de los pendientes por falla técnica, descarga de XML y CDR con URL firmada y exportación XLSX auditada (TR-RF-063, back).

## Por qué existe este spec

Fila 57 de `docs/roadmap-specs.md` (R2-08, parte B). Contexto en `docs/spec-context/tr-fe/fe-contingencia-monitor.md`. La UI es el spec 58.

Lo que hay en el código hoy (revisado al redactar):

- `interface/comprobantes.controller.ts` (`fe/comprobantes`, cabecera `X-Sucursal-Id` obligatoria): emitir, notas, `GET :id` (con `plat.fe.emitir`, sin filtro de sucursal), representación, entrega y baja. No hay listado, descarga de XML/CDR, reenvío ni exportación.
- `fe.comprobante`: `estado` (`ESTADOS_COMPROBANTE`), `tipo`, `sucursal_id`, `fecha_emision`, `modo_envio`, `codigo_respuesta`, `descripcion_respuesta`, `observaciones`, `xml_archivo_id`, `cdr_archivo_id`, `respondido_en`. No hay índices para listar por estado ni por sucursal.
- `fe.envio`: un registro por intento con `resultado`, `codigo`, `descripcion`, `enviado_en`. `fe.reintento_envio` (56): `intentos`, `proximo_intento_en`, `vence_envio_en`, `vencido`.
- `ColaEnviosFe.encolar` usa `jobId = comprobanteId`, así que un reenvío con ese jobId quedaría deduplicado. `EnviarComprobante` descarta lo que no esté en `PENDIENTE_ENVIO` o vaya por `RESUMEN`.
- `ArchivosCpe` solo guarda XML y CDR; no da URL. El 53 ya pide URL firmada con `ArchivoPort.urlDescarga` (`archivos-representacion.arc.ts`, 900 s).
- Patrón de lista, alcance y exportación en `auditoria` (20b): `alcance-auditoria.ts` (`SucursalFueraDeAlcanceError`), `filtro-auditoria.ts` (`MAXIMO_DIAS_RANGO = 92`, `MAXIMO_FILAS_EXPORTACION = 10_000`, `TAMANO_PAGINA_MAXIMO = 100`), `ExportacionDemasiadoGrandeError`, `escritor-auditoria.xlsx.ts`.
- Permisos FE en el manifiesto: `configurar`, `consultar`, `emitir`, `pdf`, `nota_credito`, `nota_debito`, `entregar`, `baja`. No hay `monitorear`, `reenviar` ni `exportar`.
- Última migración: `db/02n_seg_productos_sitio.sql` (83b). El 63 usa `02o`; este, `02p`.

## Alcance

**Entra:**

- **Controlador nuevo** `interface/monitor.controller.ts` bajo `/v1/fe/monitor/comprobantes`, con `X-Sucursal-Id` y OpenAPI:

  | Método | Ruta | Permiso | Qué hace |
  | --- | --- | --- | --- |
  | `GET` | `/` | `plat.fe.monitorear` | Lista paginada (`pagina`, `tamano` ≤ 100), orden por fecha de emisión descendente |
  | `GET` | `/totales` | `plat.fe.monitorear` | Totales por estado con los mismos filtros, sin el de estado |
  | `GET` | `/:id` | `plat.fe.monitorear` | Detalle con respuesta de SUNAT, observaciones, intentos y calendario |
  | `POST` | `/:id/reenvio` | `plat.fe.reenviar` | Reenvío manual, 202 |
  | `GET` | `/:id/xml` | `plat.fe.monitorear` | `{url, expira_en}`, URL firmada de 900 s |
  | `GET` | `/:id/cdr` | `plat.fe.monitorear` | `{url, expira_en}`, URL firmada de 900 s |
  | `GET` | `/exportacion` | `plat.fe.exportar` (sensible, aal2) | XLSX con los mismos filtros |

- **Filtros** (TR-RF-063): `fecha_desde` y `fecha_hasta` (obligatorias, máximo 92 días), `sucursal_id`, `tipo` (`01`|`03`|`07`|`08`), `estado` (los seis de `ESTADOS_COMPROBANTE`) y `vencido` (booleano, de `fe.reintento_envio`).
- **Fila de la lista:** id, tipo, serie-número, fecha de emisión, sucursal, adquirente (tipo y número de documento, nombre), total y moneda, estado, código y descripción de respuesta, intentos, `vencido`.
- **Detalle:** lo anterior más observaciones, `respondido_en`, si hay XML y CDR, y los intentos de `fe.envio` (resultado, código, descripción, fecha, duración) con `proximo_intento_en` y `vence_envio_en`.
- **Alcance de sucursal** con el patrón del 20b: si el permiso alcanza el tenant, filtra por cualquier sucursal o todas; si no, queda forzado a la sucursal de `X-Sucursal-Id`, y pedir otra responde 403 `SucursalFueraDeAlcanceError`. El detalle, el reenvío y las descargas aplican el mismo alcance: un comprobante de otra sucursal responde 404.
- **Reenvío manual** (`ReenviarComprobante`):
  - Procede solo en `PENDIENTE_ENVIO` con `modo_envio = INDIVIDUAL`, también si está vencido.
  - `RECHAZADO` responde 422 `COMPROBANTE_RECHAZADO_NO_REENVIABLE` con «Un comprobante rechazado no se reenvía; emita uno nuevo corregido» (TR-CA-160).
  - Otro estado o modo `RESUMEN` responde 422 `COMPROBANTE_NO_REENVIABLE`.
  - Encola en `fe-envios` con jobId `${comprobanteId}-m${intentos}`: dos clics seguidos sin intento nuevo no duplican el trabajo. El envío sigue por `EnviarComprobante` (mismo serie-número, circuito del 56b y calendario del 56).
  - Queda auditado (`fe.comprobante.reenviado`).
- **Descarga de XML y CDR:** `ArchivosCpe` suma `urlDescarga(archivoId)` sobre `ArchivoPort.urlDescarga` (adjunto, 900 s). Sin archivo (por ejemplo, CDR aún no recuperado) responde 404 `ARCHIVO_CPE_NO_DISPONIBLE`.
- **Exportación** con el patrón del 20b: síncrona, máximo 10 000 filas (422 `EXPORTACION_DEMASIADO_GRANDE`), recorrida por keyset, auditada antes de escribir (503 si la auditoría no responde), sin archivo guardado.
- **Permisos** nuevos en el manifiesto (versión siguiente) y en `PERMISOS_FE`: `plat.fe.monitorear` (alcance `SUCURSAL`), `plat.fe.reenviar` (alcance `SUCURSAL`) y `plat.fe.exportar` (alcance `SUCURSAL`, `sensible: true`).
- **Índices** para la lista y los totales (RNF-002): `(tenant_id, fecha_emision, estado)` y `(tenant_id, sucursal_id, fecha_emision)` en `fe.comprobante`.
- Migración `db/02p_fe_monitor.sql` con inverso y prueba SQL.

**No entra (specs futuros):**

- Pantallas del monitor, y baja y nota de crédito desde el detalle: spec 58.
- Conciliación diaria emitidos vs CDR con métrica (TR-RNF-104): decisión del usuario; va con TR-OBS (R3).
- Exportación asíncrona con archivo que expira a las 72 h (TR-RN-047): con TR-REP (spec 81).
- Ticket P2 automático (TR-SOP, R3) y alertas de negocio (TR-OBS, R3-10).
- Reenvío de boletas que van por resumen diario (las maneja el 55) y reenvío en lote.
- Cambiar `GET /v1/fe/comprobantes/:id`: se queda como está, para el producto que emite.

## Base de código reutilizada

| Pieza | Qué se hace |
| --- | --- |
| `alcance-auditoria.ts`, `filtro-auditoria.ts`, `SucursalFueraDeAlcanceError` (20b) | Mismo patrón y mismos límites en `domain/monitor/filtro-monitor.ts`. |
| `ExportarAuditoria`, `escritor-auditoria.xlsx.ts`, `ExportacionDemasiadoGrandeError` (20b) | Mismo patrón para `ExportarComprobantes` y `escritor-monitor.xlsx.ts`. |
| `ColaEnviosFe`, `EnviarComprobante` (52, 56) | `encolarReenvio` con jobId propio; el envío no cambia. |
| `ArchivosCpe`, `archivos-representacion.arc.ts` (52, 53) | `urlDescarga` con el mismo patrón que la representación. |
| `ComprobantesFiltro` (51) | Suma los errores nuevos. |

## Modelo de datos

### Migración `db/02p_fe_monitor.sql` (+ `db/rollback/…`, `db/tests/…`)

- `CREATE INDEX ix_comprobante_monitor ON fe.comprobante (tenant_id, fecha_emision, estado)`.
- `CREATE INDEX ix_comprobante_monitor_sucursal ON fe.comprobante (tenant_id, sucursal_id, fecha_emision)`.
- Inverso: los borra.
- Prueba SQL: con filas sembradas, `EXPLAIN` del filtro por estado y del filtro por sucursal usa el índice.

### Dominio (`libs/plataforma/comprobantes/src/domain/monitor/`)

- `filtro-monitor.ts`: `FiltroMonitor`, validación (rango obligatorio, máximo 92 días, tipo y estado válidos), `TAMANO_PAGINA_MAXIMO = 100`, `MAXIMO_FILAS_EXPORTACION = 10_000`.
- `reenvio.ts`: `verificarReenviable(comprobante)`, función pura, con `ComprobanteRechazadoNoReenviableError` y `ComprobanteNoReenviableError`.
- `permisos-fe.ts`: suma `monitorear`, `reenviar` y `exportar`.

### Aplicación, infraestructura e interfaz

- `application/monitor/`: `ListarComprobantesMonitor`, `ContarComprobantesPorEstado`, `ConsultarComprobanteMonitor`, `ReenviarComprobante`, `ObtenerUrlArchivoCpe`, `ExportarComprobantes`, `alcance-monitor.ts`.
- Puertos: `LecturaMonitor` (lista, totales, detalle, recorrido para exportar), `EscritorMonitor` (XLSX). `ColaEnviosFe` suma `encolarReenvio`; `ArchivosCpe` suma `urlDescarga`.
- `infrastructure/typeorm/lectura-monitor.typeorm.ts`: `QueryBuilder` sobre la transacción activa, con `LEFT JOIN` a `fe.reintento_envio` y `GROUP BY estado` para los totales. Sin consultas SQL crudas; solo tres expresiones dentro del `QueryBuilder` que el ORM no expresa (ver Decisiones).
- `infrastructure/xlsx/escritor-monitor.xlsx.ts`.
- `interface/monitor.controller.ts` y sus DTO.

## Plan de implementación

1. **Dominio.** Filtro y reenviable con pruebas: rango sin fechas o de más de 92 días rechazado; `RECHAZADO` con el texto de TR-CA-160; `PENDIENTE_ENVIO` individual vencido sí procede; `RESUMEN` no.
2. **Migración `02p`** con inverso y prueba SQL; permisos en el manifiesto y en `PERMISOS_FE`.
3. **Lista, totales y detalle.** Lectura TypeORM, alcance de sucursal, controlador. Integración: TR-CA-159 (3 rechazados en la semana, filtro `RECHAZADO` → los 3 con código y descripción); los totales suman lo mismo que la lista sin filtro de estado; un usuario de sucursal no ve otra.
4. **Reenvío y descargas.** `ReenviarComprobante`, `encolarReenvio`, `urlDescarga`. Integración con el simulador: un `PENDIENTE_ENVIO` reenviado se envía y queda en estado final; dos reenvíos seguidos encolan un solo trabajo; un CDR inexistente da 404.
5. **Exportación.** Caso de uso, escritor y endpoint con aal2; más de 10 000 filas da 422; queda auditada.
6. **Cierre.** `code-simplifier` sobre los archivos tocados; `pnpm db:up:remoto`; `npx nx run-many -t lint test -p comprobantes seguridad api migrar`.

## Criterios de aceptación

- [x] TR-CA-159: con 3 rechazados en la semana, el filtro `RECHAZADO` los lista a los 3 con código y descripción de SUNAT.
- [x] TR-CA-160: reenviar una factura `RECHAZADA` responde 422 «Un comprobante rechazado no se reenvía; emita uno nuevo corregido».
- [x] El reenvío de un `PENDIENTE_ENVIO` individual, también vencido, responde 202 y el comprobante se envía con el mismo serie-número; queda auditado.
- [x] Dos reenvíos seguidos sin un intento nuevo en medio encolan un solo trabajo.
- [x] Un `PENDIENTE_ENVIO` en modo `RESUMEN` o un comprobante en otro estado responde 422 `COMPROBANTE_NO_REENVIABLE`.
- [x] Los totales por estado cuadran con la lista para los mismos filtros.
- [x] Un usuario cuyo permiso no alcanza el tenant solo ve su sucursal: pedir otra da 403 y el detalle de otra sucursal da 404.
- [x] Un rango sin fechas o de más de 92 días responde 422.
- [x] XML y CDR se descargan con una URL firmada de 900 s; sin archivo responde 404.
- [x] La exportación exige `plat.fe.exportar` con aal2, se audita, y con más de 10 000 filas responde 422.
- [x] La lista y los totales usan los índices nuevos (prueba SQL con `EXPLAIN`).
- [x] Los logs no llevan documento ni nombre del adquirente, XML ni CDR (TR-RNF-026).
- [ ] Migración `02p_fe_monitor` reversible y probada en CI contra PostgreSQL 16.
- [x] Cobertura de dominio de `comprobantes` ≥ 70 %.
- [x] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`; persistencia con TypeORM; las únicas expresiones crudas son las tres anotadas en Decisiones.
- [ ] `npx nx run-many -t lint test -p comprobantes seguridad api migrar` verde; `nx affected` verde en el CI del PR.

## Decisiones

- **Sí:** tres permisos: `monitorear`, `reenviar` y `exportar` (sensible). Decisión del usuario. La exportación lleva DNI de adquirentes y exige aal2.
- **Sí:** se reenvían los `PENDIENTE_ENVIO` individuales, también vencidos. Decisión del usuario. Un vencido igual se puede aceptar en SUNAT; el monitor no debe dejarlo atascado.
- **Sí:** alcance de sucursal con el patrón del 20b. Decisión del usuario.
- **Sí:** exportación XLSX síncrona con límite y sin archivo guardado. Decisión del usuario. Se desvía de TR-RN-047 (archivo de 72 h) hasta TR-REP asíncrono (spec 81).
- **Sí:** XML y CDR con URL firmada en JSON. Decisión del usuario. Cumple la regla 8 igual que la representación del 53.
- **Sí:** controlador propio bajo `/v1/fe/monitor/comprobantes`. El `GET /v1/fe/comprobantes/:id` actual es del producto que emite, con otro permiso y sin intentos; mezclar los dos ataría permisos distintos a la misma ruta.
- **Sí:** jobId `${comprobanteId}-m${intentos}` para el reenvío. Con el jobId del primer envío BullMQ lo descartaría; con uno aleatorio, dos clics enviarían dos veces.
- **Sí:** los tres permisos del monitor van a `PLAT_PROPIETARIO` y a `PLAT_ENCARGADO_FACTURACION`. Decisión del usuario al consolidar: el encargado de facturación es quien opera el monitor.
- **Sí:** tres expresiones SQL dentro del `QueryBuilder` de `lectura-monitor.typeorm.ts`, porque TypeORM no las expresa: la comparación de tuplas `(fecha_emision, id) < (:fecha, :id)` del keyset de la exportación (usa el índice en una sola condición), el `COUNT(*)` correlacionado de `fe.envio` para `intentos` (subconsulta del `QueryBuilder`; un `JOIN` con `GROUP BY` duplicaría filas con el `LEFT JOIN` a `fe.reintento_envio`) y `COALESCE(reintento.vencido, false)` (un comprobante sin fila de reintento no está vencido). Decisión del usuario al consolidar.
- **No:** conciliación diaria con métrica. Decisión del usuario; va con TR-OBS.
- **No:** paginación por keyset en la lista. Offset con tope de 100 por página y rango de 92 días alcanza; el keyset queda solo para la exportación, como en el 20b.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| La lista no llega a p95 < 1,5 s con 100 000 comprobantes (TR-RNF-002) | Índices nuevos y `EXPLAIN` en la prueba SQL; la medición con volumen real queda en los pendientes de staging. |
| El `LEFT JOIN` a `fe.reintento_envio` encarece los totales | Los totales solo agrupan `fe.comprobante`; el join entra solo si se filtra por `vencido`. |
| Choque con el 58 o con el 56 en `cola-envios.ts` | El 58 solo consume la API; el cambio en la cola es un método nuevo. |
| Choque de letra de migración con el 63 | Se fija la letra al implementar según el orden real. |

## Lo que **no** entra en este spec

- Pantallas del monitor y acciones de baja y NC (spec 58).
- Conciliación diaria emitidos vs CDR.
- Exportación asíncrona con expiración de 72 h (spec 81).
- Ticket P2 y alertas de negocio (R3).
- Reenvío de boletas por resumen y reenvío en lote.

Cada uno, si llega, va en su propio spec.
