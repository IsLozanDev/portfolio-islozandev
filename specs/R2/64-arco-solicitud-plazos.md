# SPEC 64 — Auditoría: registro de solicitudes ARCO por el responsable de datos, con vencimiento en días hábiles, constancia y alertas al 50 % y 80 % del plazo

> **Status:** Implementado
> **Depends on:** SPEC 09, SPEC 19c, SPEC 20a, SPEC 31, SPEC 33, SPEC 42, SPEC 44
> **Date:** 2026-12-07
> **Objective:** Agregar a `libs/plataforma/auditoria` la solicitud de derechos ARCO registrada por el responsable de datos del tenant (número `ARCO-AAAA-NNNNN`, documento de identidad obligatorio, vencimiento en días hábiles, constancia por correo al titular y evento `arco.solicitado`), con una tarea diaria que avisa a los propietarios al 50 % y 80 % del plazo (TR-RF-088 y alertas de TR-RF-089, TR-RN-029, TR-RNF-116).

## Por qué existe este spec

Fila 64 de `docs/roadmap-specs.md` (R2-17, parte «a» de ARCO). Contexto en `docs/spec-context/tr-aud-arco/arco-registro-atencion.md`. La atención (aportes de productos, decisión, prórroga y respuesta) es el spec 65; la UI en `admin-cliente`, el 67.

ARCO son los derechos de Acceso, Rectificación, Cancelación y Oposición de la Ley 29733 y su reglamento (D.S. 016-2024-JUS). En R2 no hay portal (TR-POR es R3-07): el titular presenta su pedido presencialmente o por correo, y el responsable de datos del tenant lo registra.

Estimado: 8 h (1 h dominio, 1 h migración, 2,5 h registro y API, 1 h constancia, 1,5 h plazos y alertas, 1 h cierre).

Lo que hay en el código hoy (revisado al redactar):

- `libs/plataforma/auditoria`: slice de incidentes del 63 (`domain/incidente/`, `application/incidentes/`, contador propio `aud.contador_incidente` con `anioEnPeru()`, alerta idempotente por PK en `aud.alerta_incidente`, función `SECURITY DEFINER` que solo devuelve ids). `EVENTOS_AUD`, `PERMISOS_AUD`. No hay nada de ARCO.
- Correlativos (10): `CORRELATIVO_PORT.siguiente` exige `empresaId` y un `TipoDocumento` tributario. No sirve para un número por tenant.
- Calendario (19c): `CALENDARIO_PORT.sumarDiasHabiles(fecha, dias, sucursalId?)` y `esDiaHabil` con fechas `YYYY-MM-DD`; sábado hábil por `plat.calendario.sabado_habil`. No hay función para contar días hábiles entre dos fechas.
- Archivos (33): `ARCHIVO_PORT.estado(archivoId)` devuelve estado, categoría y entidad; un archivo de otro tenant da `ArchivoNoEncontradoError`. La carga exige `entidadTipo` y `entidadId`, y se autoriza con `AUTORIZADORES_ENTIDAD`. No hay categoría para documentos de identidad.
- Personas (31): `PERSONA_PORT.buscarPorDocumento(tipo, numero)` dentro del tenant.
- Notificaciones (42, 44): `NOTIFICACION_PORT.enviar({ plantilla, destinatario: { correo }, variables, finalidad, claveIdempotencia })` y `EnvioAvisos.aPropietarios`. Plantillas base sembradas en la migración del spec (patrón de `db/02o_aud_incidentes.sql`).
- Parámetros (09): `PARAMETRO_PORT.valor(codigo)`; definiciones en `"parametros"` de `plat.manifiesto.json` (versión 1.44.0).
- Worker: `apps/worker/src/auditoria/verificacion.module.ts`, `tarea-verificacion.ts` (cron diario con `pattern` y `tz`) y `tarea-plazos-incidentes.ts`.
- Última migración: `db/02p_fe_monitor.sql`.

## Alcance

**Entra:**

- **Solicitud ARCO** `aud.solicitud_arco` en el tenant del responsable, con derecho (`ACCESO`|`RECTIFICACION`|`CANCELACION`|`OPOSICION`), descripción (10 a 2000), canal (`PRESENCIAL`|`CORREO`), fecha de recepción, titular y documento de identidad.
- **Titular:** tipo y número de documento (`TIPOS_DOCUMENTO_PERSONA`), nombre y correo guardados en la solicitud, protegidos por RLS. Si la persona existe en PER (`buscarPorDocumento`), se enlaza `persona_titular_id`; si no, queda nulo. El correo es obligatorio en canal `CORREO` y opcional en `PRESENCIAL`.
- **Documento de identidad obligatorio** (TR-CA-218 adaptado): categoría ARC nueva `DOCUMENTO_IDENTIDAD` con `sensible = true`. El cliente genera el `id` de la solicitud (UUID), sube el archivo con `entidadTipo = 'aud.solicitud_arco'` y ese id, y después registra la solicitud con el mismo id y el `archivoId`. Se valida categoría, entidad y estado `DISPONIBLE`. Sin documento, 422.
- **Fecha de recepción** la ingresa el responsable (por defecto hoy en hora de Perú); no puede ser futura.
- **Plazo** en días hábiles desde la fecha de recepción (sin sucursal: feriados globales y del tenant, sábado según `plat.calendario.sabado_habil`). Parámetros nuevos `plat.arco.dias_acceso` = 20 y `plat.arco.dias_otros` = 10, no editables por el tenant. El plazo se copia a la solicitud al registrar: un cambio posterior del parámetro no la mueve.
- **Número** `ARCO-AAAA-NNNNN` con contador propio por tenant y año (`aud.contador_arco`, `FOR UPDATE`), año de la fecha de registro en hora de Perú.
- **Evento `arco.solicitado`** en el outbox, en la misma transacción del registro (regla 4). Solo ids, número, derecho y vencimiento. Todavía sin consumidores de productos (spec 65).
- **Constancia al titular** por correo, sin PDF: plantilla `ARCO_CONSTANCIA` con número, derecho, fecha de recepción y vencimiento. La envía un consumidor de `arco.solicitado` en `auditoria`, solo si la solicitud tiene correo; idempotente por `event_id`.
- **Alertas al 50 % y 80 % del plazo** (TR-RNF-116, TR-CA-220): tarea diaria en `apps/worker` que publica `aud.arco.por_vencer` una sola vez por umbral y solicitud abierta. Aviso por correo a los propietarios del tenant (`EnvioAvisos.aPropietarios`, plantilla `ARCO_POR_VENCER`): «Solicitud ARCO {numero} por vencer en {dias} días hábiles».
- **API** `/v1/aud/arco`: registrar, listar y detalle, con `@Permiso` y OpenAPI.
- **Permisos y rol:** `plat.arco.registrar` y `plat.arco.atender`, ambos sensibles (aal2). Rol predefinido nuevo `PLAT_RESPONSABLE_DATOS` con los dos más `plat.archivo.subir`, `plat.archivo.descargar` y `plat.sesion.contexto`; `PLAT_PROPIETARIO` también los recibe.
- **Auditoría** (TR-RN-028) del registro y de cada alerta emitida.
- Migración `db/02q_aud_arco.sql` con inverso y prueba SQL.

**No entra (specs futuros):**

- Aportes de productos, decisión (`PROCEDE`, `PROCEDE_PARCIAL`, `IMPROCEDENTE`), prórroga, respuesta, compilado y reporte de cumplimiento mensual: spec 65.
- UI en `admin-cliente` (bandeja con plazos, registro en panel lateral, detalle): spec 67. La opción de menú va ahí.
- Presentación por el titular desde el portal (`publico.arco.solicitar`, TR-POR R3-07) y el aviso al responsable cuando la solicitud llega por el portal.
- Cancelación y anonimización (TR-RF-090): spec 68.
- Constancia en PDF.
- Cifrado propio del documento del titular: queda protegido por RLS y por la categoría sensible de ARC.

## Base de código reutilizada

| Pieza | Qué se hace |
| --- | --- |
| `aud.contador_incidente`, `contador-incidentes.typeorm.ts`, `anioEnPeru()` (63) | Mismo patrón para `aud.contador_arco`. |
| `aud.alerta_incidente`, `aud.incidentes_por_alertar`, `AlertarPlazosIncidentes` (63) | Mismo patrón de alerta idempotente y función que solo devuelve ids. |
| `tarea-verificacion.ts` (20b) | Patrón de cron diario con zona horaria para la tarea de plazos. |
| `CALENDARIO_PORT` (19c) | `sumarDiasHabiles` para el vencimiento y para las fechas de alerta. |
| `ARCHIVO_PORT`, `AUTORIZADORES_ENTIDAD`, `archivos-marca.arc.ts` (33, 83) | Validación del documento y autorizador de la entidad `aud.solicitud_arco`. |
| `PERSONA_PORT.buscarPorDocumento` (31) | Enlace opcional con la persona. |
| `NOTIFICACION_PORT.enviar`, `EnvioAvisos.aPropietarios`, `avisos-plataforma.consumidor.ts` (42, 44) | Constancia al titular y alerta a los propietarios. |
| `PARAMETRO_PORT` (09) | Plazos legales. |

## Modelo de datos

### Migración `db/02q_aud_arco.sql` (+ `db/rollback/…`, `db/tests/…`)

La letra se fija al implementar según el orden real de llegada a main.

- **`aud.solicitud_arco`**: `id uuid` (lo genera el cliente), `tenant_id`, `numero varchar(16)` único por tenant (`ARCO-AAAA-NNNNN`), `derecho` (`CHECK` con los cuatro), `descripcion varchar(2000)` (`CHECK` largo >= 10), `canal` (`PRESENCIAL`|`CORREO`), `titular_tipo_documento varchar(2)`, `titular_numero_documento varchar(20)`, `titular_nombre varchar(200)`, `titular_correo varchar(254)` nulo, `persona_titular_id uuid` nulo, `documento_archivo_id uuid`, `estado` (`CHECK` con los estados de TR-RF-089: `REGISTRADA`, `EN_ATENCION`, `EN_EJECUCION`, `RESPONDIDA`, `IMPROCEDENTE`, `CERRADA`; este spec solo produce `REGISTRADA`), `recibida_en date`, `plazo_dias_habiles smallint`, `vence_en date`, `alerta_50_en date`, `alerta_80_en date`, `registrada_por uuid`, `creado_en`, `modificado_en`, `version`.
  - `CHECK`: `titular_correo` no nulo cuando `canal = 'CORREO'`; `vence_en > recibida_en`.
  - RLS `ENABLE + FORCE` por `app.tenant_id`. Índices `(tenant_id, estado, vence_en)` y `(tenant_id, titular_tipo_documento, titular_numero_documento)`.
  - Tabla mutable (el 65 cambia estado y fechas); la evidencia va a `aud.evento_auditoria`.
- **`aud.contador_arco`** (`tenant_id`, `anio`, `ultimo`), PK (`tenant_id`, `anio`), RLS.
- **`aud.alerta_arco`** (`solicitud_id`, `umbral` 50|80, `emitida_en`, `tenant_id`), PK (`solicitud_id`, `umbral`), RLS.
- **Función** `aud.arco_por_alertar(p_hoy date, p_limite int)` `SECURITY DEFINER` con dueño `org_lector`: devuelve `(tenant_id, solicitud_id, umbral)` de solicitudes en estado abierto (`REGISTRADA`, `EN_ATENCION`, `EN_EJECUCION`) con `alerta_50_en` o `alerta_80_en <= p_hoy` y sin fila en `aud.alerta_arco`. Solo ids.
- **Categoría ARC** `DOCUMENTO_IDENTIDAD` (`sensible = true`, tipos PDF, JPG y PNG) donde se definen las demás categorías (código en `CODIGOS_CATEGORIA` y su fila semilla).
- **Plantillas** base en `ntf.plantilla` (`tenant_id NULL`): `ARCO_CONSTANCIA` y `ARCO_POR_VENCER`.
- Inverso: borra tablas, función, plantillas y categoría. Se niega si hay solicitudes.
- Prueba SQL: RLS (otro tenant no ve nada), los `CHECK`, la función solo devuelve umbrales vencidos sin alerta y no devuelve solicitudes cerradas.

### Manifiesto (`plat.manifiesto.json`, versión siguiente)

- Permisos `plat.arco.registrar` y `plat.arco.atender`: alcance `TENANT`, `sensible: true`.
- Rol `PLAT_RESPONSABLE_DATOS`: `plat.arco.registrar`, `plat.arco.atender`, `plat.archivo.subir`, `plat.archivo.descargar`, `plat.sesion.contexto`. Los de archivos hacen falta para subir y ver el documento de identidad por ARC. `PLAT_PROPIETARIO` suma los dos permisos.
- Parámetros `plat.arco.dias_acceso` (ENTERO, 20) y `plat.arco.dias_otros` (ENTERO, 10), `editable: false`.

### Dominio (`libs/plataforma/auditoria/src/domain/arco/`)

- `solicitud-arco.ts`: agregado `SolicitudArco` con `registrar(datos, plazo, ahora)` y `umbralesPendientes(hoy)`. Valida descripción, correo según canal, fecha de recepción no futura y documento presente. Errores propios: `RecepcionFuturaError`, `CorreoTitularRequeridoError`, `DocumentoIdentidadInvalidoError`.
- `derechos-arco.ts`: `DERECHOS_ARCO`, `CANALES_ARCO`, `ESTADOS_ARCO`, `ESTADOS_ARCO_ABIERTOS`, `UMBRALES_ALERTA_ARCO = [50, 80]`.
- `plazo-arco.ts`: elige el parámetro según el derecho (`ACCESO` → `dias_acceso`, el resto → `dias_otros`) y calcula los días hábiles de cada umbral: `Math.ceil(plazo * umbral / 100)`. Acceso: alertas en los días 10 y 16; rectificación: días 5 y 8 (TR-CA-220: quedan 2).
- `numero-arco.ts`: formato `ARCO-AAAA-NNNNN`.
- `permisos-aud.ts`: suma `registrarArco` y `atenderArco`. `eventos.ts`: suma `arcoSolicitado` (`arco.solicitado`) y `arcoPorVencer` (`aud.arco.por_vencer`).

### Aplicación, infraestructura e interfaz

- Casos de uso en `application/arco/`:
  - `RegistrarSolicitudArco`: en una transacción valida el documento por `ARCHIVO_PORT`, busca la persona, lee el plazo, calcula `vence_en`, `alerta_50_en` y `alerta_80_en` con `sumarDiasHabiles`, toma el número, guarda, audita y escribe `arco.solicitado`. Idempotente por `id`: el mismo id con los mismos datos devuelve la solicitud existente; con otros datos, 409.
  - `ListarSolicitudesArco` (filtros estado, derecho, vencidas; paginado; con días hábiles restantes calculados) y `ConsultarSolicitudArco`.
  - `EnviarConstanciaArco`: consumidor de `arco.solicitado`; si hay correo, `NOTIFICACION_PORT.enviar` con `claveIdempotencia = event_id` y `finalidad: 'TRANSACCIONAL'`.
  - `AlertarPlazosArco`: llama a `aud.arco_por_alertar`, y por cada tenant abre la unidad de trabajo, inserta en `aud.alerta_arco`, audita y publica `aud.arco.por_vencer` (`solicitud_id`, `numero`, `umbral`, `dias_restantes`, `vence_en`).
- Puertos: `RepositorioSolicitudesArco`, `ContadorArco`, `DocumentoIdentidadArco` (adaptador sobre `ARCHIVO_PORT`), `TitularPersona` (adaptador sobre `PERSONA_PORT`), `PlazosArco` (adaptador sobre `PARAMETRO_PORT`).
- `infrastructure/typeorm/`: entidades y repositorio con `QueryBuilder`. SQL crudo solo en el contador (`FOR UPDATE`) y la llamada a `aud.arco_por_alertar`.
- `infrastructure/arc/autorizador-solicitud-arco.ts`: autorizador de `aud.solicitud_arco` en `AUTORIZADORES_ENTIDAD`. `puedeEditar`: el actor tiene `plat.arco.registrar` y la solicitud todavía no existe. `puedeLeer`: el actor tiene `plat.arco.atender`.
- `interface/arco.controller.ts`:

  | Método | Ruta | Permiso | Qué hace |
  | --- | --- | --- | --- |
  | `POST` | `/v1/aud/arco` | `plat.arco.registrar` | Registra; devuelve número, vencimiento y fechas de alerta |
  | `GET` | `/v1/aud/arco?estado&derecho&vencidas&pagina&tamano` | `plat.arco.atender` | Lista paginada con días hábiles restantes |
  | `GET` | `/v1/aud/arco/:id` | `plat.arco.atender` | Detalle con titular, documento y alertas emitidas |

- `interface/arco-solicitado.consumidor.ts`: constancia.
- `notificaciones`: `avisar-arco-por-vencer.ts` y su suscripción; `CODIGOS_AVISO` suma `ARCO_CONSTANCIA` y `ARCO_POR_VENCER`.
- `apps/worker/src/auditoria/tarea-plazos-arco.ts`: cron diario (env `AUD_PLAZOS_ARCO_CRON`, por defecto `0 7 * * *`, `tz: 'America/Lima'`), registrada en `verificacion.module.ts`.

## Plan de implementación

1. **Dominio.** Agregado, derechos, plazo, número y errores, con pruebas: umbrales de 20 y 10 días, recepción futura rechazada, correo obligatorio en canal `CORREO`, documento obligatorio.
2. **Migración `02q`** con inverso y prueba SQL; categoría ARC, plantillas, permisos, rol y parámetros en el manifiesto.
3. **Registro y consulta.** Repositorio TypeORM, contador, adaptadores de archivos, personas y parámetros, autorizador de ARC, casos de uso y controlador con `@Permiso` y OpenAPI. Integración: TR-CA-217 adaptado, TR-CA-218 adaptado, idempotencia por id, aislamiento por tenant, auditoría.
4. **Constancia.** Consumidor de `arco.solicitado` y plantilla. Integración: el mismo `event_id` dos veces manda un solo correo; sin correo no manda nada.
5. **Plazos y alertas.** `AlertarPlazosArco`, función SQL, tarea del worker, consumidor y plantilla en `notificaciones`. Integración: TR-CA-220; dos corridas el mismo día no repiten la alerta; una solicitud cerrada no alerta.
6. **Cierre.** `code-simplifier` sobre los archivos tocados; `pnpm db:up:remoto`; `npx nx run-many -t lint test -p auditoria notificaciones archivos api worker migrar`.

## Criterios de aceptación

- [x] TR-CA-217 adaptado: el responsable registra un pedido de ACCESO de Juana Quispe recibido por correo el 12/10/2026, con documento: queda `ARCO-2026-NNNNN` `REGISTRADA` con vencimiento a 20 días hábiles, y Juana recibe la constancia por correo.
- [x] TR-CA-218 adaptado: sin documento de identidad, o con un archivo que no es `DOCUMENTO_IDENTIDAD` de esa solicitud o no está `DISPONIBLE`, responde 422 y no registra nada.
- [x] TR-CA-220: una RECTIFICACION en su día hábil 8 de 10 genera una sola alerta «Solicitud ARCO {numero} por vencer en 2 días hábiles» a los propietarios del tenant.
- [x] Las alertas de 50 % y 80 % salen una sola vez cada una, aunque la tarea corra dos veces o en dos workers; una solicitud fuera de los estados abiertos no alerta.
- [x] El vencimiento salta fines de semana (según `plat.calendario.sabado_habil`) y los feriados globales y del tenant.
- [x] Cambiar `plat.arco.dias_acceso` no mueve el vencimiento de las solicitudes ya registradas.
- [x] Una fecha de recepción futura responde 422; un canal `CORREO` sin correo del titular responde 422.
- [x] Si la persona existe en PER, la solicitud queda con `persona_titular_id`; si no, se registra igual con el id nulo.
- [x] El número sale `ARCO-AAAA-NNNNN` sin huecos ni repetidos con registros concurrentes del mismo tenant.
- [x] El mismo `id` registrado dos veces con los mismos datos devuelve la misma solicitud; con otros datos responde 409.
- [x] `arco.solicitado` se escribe en el outbox en la misma transacción del registro; si el registro falla, no hay evento.
- [x] Un usuario sin `plat.arco.registrar` recibe 403 al registrar; sin `plat.arco.atender`, al listar o ver el detalle; los dos exigen aal2.
- [x] Un tenant no ve ni registra solicitudes de otro (RLS y contexto).
- [ ] La descarga del documento de identidad queda auditada como sensible por ARC.
- [x] El registro y cada alerta quedan en la auditoría inmutable.
- [x] Los eventos y logs no llevan documento, nombre, correo ni descripción del titular: solo ids, número, derecho, umbral y fechas (TR-RNF-026).
- [ ] Migración `02q_aud_arco` reversible y probada en CI contra PostgreSQL 16.
- [x] Cobertura de dominio de `auditoria` ≥ 70 %.
- [x] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`; persistencia con TypeORM, y el único SQL crudo es el contador y `aud.arco_por_alertar`.
- [ ] `npx nx run-many -t lint test -p auditoria notificaciones archivos api worker migrar` verde; `nx affected` verde en el CI del PR.

## Decisiones

- **Sí:** solo registra el responsable en R2 (canal `PRESENCIAL` o `CORREO`). El portal es R3; usará la misma API con su propio permiso.
- **Sí:** contador propio `aud.contador_arco` por tenant y año. Decisión del usuario. Correlativos exige empresa y tipo tributario.
- **Sí:** titular con tipo, número, nombre y correo en la solicitud, y `persona_titular_id` opcional. Decisión del usuario. Sin cifrado propio: RLS más categoría sensible de ARC.
- **Sí:** plazos como parámetros CFG no editables por el tenant, copiados a la solicitud al registrar. Decisión del usuario. El SRS pide verificar los plazos del D.S. 016-2024-JUS; así se corrigen sin despliegue.
- **Sí:** alertas a los propietarios del tenant con `EnvioAvisos`. Decisión del usuario. No hace falta un envío por rol.
- **Sí:** `plat.arco.registrar` (sin ID en el SRS) y `plat.arco.atender`, ambos sensibles; rol nuevo `PLAT_RESPONSABLE_DATOS` (ACT-18) y los dos en `PLAT_PROPIETARIO`. Decisión del usuario.
- **Sí:** documento obligatorio en categoría nueva `DOCUMENTO_IDENTIDAD` sensible. Decisión del usuario.
- **Sí:** el cliente genera el id de la solicitud para subir el documento antes de registrar. ARC exige `entidadId` al cargar; así el registro es un solo paso y además idempotente.
- **Sí:** constancia por correo sin PDF, solo si hay correo. Decisión del usuario. En `PRESENCIAL` sin correo, la UI del 67 la imprime.
- **Sí:** la fecha de recepción la ingresa el responsable y no puede ser futura. Decisión del usuario. El plazo legal corre desde que llegó el pedido, no desde que se cargó.
- **Sí:** `arco.solicitado` se publica en este spec. Decisión del usuario. El 65 suma los consumidores de productos.
- **Sí:** las fechas de alerta se calculan al registrar (`alerta_50_en`, `alerta_80_en`) con `sumarDiasHabiles`. Evita agregar al calendario una función para contar días hábiles entre fechas; el 65 las recalcula si hay prórroga.
- **Sí:** el `CHECK` de estado ya trae los estados de TR-RF-089, aunque aquí solo se use `REGISTRADA`. Evita otra migración en el 65 solo por el `CHECK`.
- **Sí:** tarea diaria a las 07:00 de Lima. Los umbrales son en días, no en horas.
- **No:** aviso al responsable al registrar. En R2 lo registra él mismo; el aviso llega con el portal.
- **No:** usar correlativos (10) ni agregar `ARCO` a `TIPOS_DOCUMENTO`.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Los plazos del D.S. 016-2024-JUS difieren de 20 y 10 días hábiles | Son parámetros; se verifican al implementar y se corrige el valor por defecto en el manifiesto. |
| Un archivo subido para un id que nunca se registra queda huérfano | Lo limpia el barrido de cargas pendientes de ARC; si quedó `DISPONIBLE`, se anota en los pendientes de retención (spec 69). |
| El manifiesto lo suben también el 58b y el 73 | El segundo en llegar a main sube la versión de nuevo (regla de la ola 4). |
| Choque de letra de migración con el 119 | Se fija la letra al implementar según el orden real. |

## Lo que **no** entra en este spec

- Atención, decisión, prórroga, respuesta y compilado (spec 65).
- UI en `admin-cliente` (spec 67).
- Portal del titular (R3-07).
- Cancelación y anonimización (spec 68).
- Constancia en PDF y cifrado propio del documento.

Cada uno, si llega, va en su propio spec.
