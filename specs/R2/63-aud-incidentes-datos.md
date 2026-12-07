# SPEC 63 — Auditoría: registro de incidentes de seguridad de datos con plazo de 48 h, alertas e informe para la ANPD

> **Status:** Implementado
> **Depends on:** SPEC 20b, SPEC 42
> **Date:** 2026-12-05
> **Objective:** Agregar a `libs/plataforma/auditoria` el incidente de seguridad de datos de plataforma (registro, plazo de 48 h para notificar a la ANPD, alertas a 24, 40 y 48 h, medidas e informe XLSX), operado solo desde la consola, y abrirlo en `BORRADOR` cuando la verificación diaria publica `aud.integridad.rota` (TR-RF-091, TR-RN-048).

## Por qué existe este spec

Fila 63 de `docs/roadmap-specs.md` (R2-17, parte de incidentes). Contexto en `docs/spec-context/tr-aud-arco/arco-incidentes-datos.md`, parte «a». La UI de la consola es el spec 66.

ANPD es la Autoridad Nacional de Protección de Datos Personales (Ministerio de Justicia). La Ley 29733 y su reglamento (D.S. 016-2024-JUS) piden notificarle un incidente con datos personales dentro de las 48 h de conocido. No tiene API: el informe se descarga y se presenta por su canal.

Lo que hay en el código hoy (revisado al redactar):

- `libs/plataforma/auditoria`: `EVENTOS_AUD.integridadRota` (`aud.integridad.rota`, payload `numero_roto`, `motivo`, `modo`, `desde_numero`, sin datos personales), publicado por `verificar-integridad.ts`. Tablas `aud.evento_auditoria` y `aud.verificacion_integridad`. Exportación XLSX en `infrastructure/xlsx/escritor-auditoria.xlsx.ts` (exceljs).
- Único consumidor de `aud.integridad.rota`: `notificaciones/src/interface/avisos-plataforma.consumidor.ts` (`AvisarIntegridadRota`), que manda el correo a `NOT_CORREO_OPERACION`. La plantilla `INTEGRIDAD_ROTA` ya dice «Revisa el incidente…».
- `EnvioAvisos` (`notificaciones/src/application/avisos/envio-avisos.ts`): `aOperacion` (env `NOT_CORREO_OPERACION`) y `aPropietarios` (propietarios del tenant del evento). Plantillas base sembradas por SQL con `tenant_id NULL` (`db/01s_not_avisos_plataforma.sql`).
- Tareas del worker: `apps/worker/src/auditoria/tarea-verificacion.ts` y `apps/worker/src/envios-fe/tarea-reintentos-fe.ts` (`upsertJobScheduler` con `every`). Patrón de alerta idempotente: `fe.reintentos_por_alertar` (`SECURITY DEFINER`, solo ids) más relectura por tenant con versión optimista (`barrer-reintentos-envio.ts`).
- `VERIFICADOR_OPERADOR` (`catalogos/src/application/ports/verificador-operador.ts`), implementado en `apps/api` con `ExigirOperador`.
- No existen `plat.incidente.gestionar`, tablas de incidentes ni nada de ARCO. Correlativos (10) es por empresa y tipo tributario: no sirve para `INC-AAAA-NNNN`.
- Última migración: `db/02m_cms.sql`. Este spec usa `02o` (el 57 usa `02p`; si cambia el orden de implementación, se corre la letra).

## Alcance

**Entra:**

- **Incidente de plataforma** `aud.incidente`, que vive en el tenant operador y afecta a uno o varios tenants (`aud.incidente_tenant`). Campos de TR-RF-091: fecha de conocimiento, descripción, tenants afectados, categorías de datos, titulares estimados, medidas, `notificado_anpd_en`.
- **Estados:**

  | Estado | Cómo se llega | Plazo |
  | --- | --- | --- |
  | `BORRADOR` | Automático por `aud.integridad.rota` | No corre |
  | `ABIERTO` | Registro manual, o confirmación de un `BORRADOR` con su fecha de conocimiento | Corre: `vence_en = fecha_conocimiento + 48 h` corridas |
  | `DESCARTADO` | Un operador descarta un `BORRADOR` con motivo (la ruptura no afectó datos personales) | — |
  | `NOTIFICADO` | Se registra `notificado_anpd_en <= vence_en` | Cerrado |
  | `NOTIFICADO_FUERA_DE_PLAZO` | Se registra `notificado_anpd_en > vence_en`, con justificación obligatoria | Cerrado |
  | `CERRADO` | Un operador lo cierra desde `NOTIFICADO` o `NOTIFICADO_FUERA_DE_PLAZO` | — |

- **Código** `INC-AAAA-NNNN` con contador por año en `aud.contador_incidente`, tomado con `FOR UPDATE` en la misma transacción.
- **Consumidor de `aud.integridad.rota`** en `auditoria` (`@SuscribirEvento`, idempotente por `event_id`): crea un `BORRADOR` con origen `INTEGRIDAD`, el tenant de la verificación como afectado y la descripción armada con el payload. Una rotura, un borrador. El correo de NOT del 44 sigue igual.
- **Control de plazos** en `apps/worker` (BullMQ repetible cada 15 min, env `AUD_PLAZOS_INCIDENTES_CADA_MS`): busca incidentes `ABIERTO` que cruzaron 24, 40 o 48 h desde la fecha de conocimiento y publica `aud.incidente.por_vencer` una sola vez por umbral (`aud.alerta_incidente`). Textos: «Quedan 24 horas…», «Quedan 8 horas para notificar a la ANPD» (alerta crítica, TR-CA-224) y «Venció el plazo…».
- **Avisos por TR-NOT** (consumidores nuevos en `notificaciones`, plantillas sembradas por SQL):
  - `aud.incidente.registrado` (al pasar a `ABIERTO`): a `NOT_CORREO_OPERACION` y a los propietarios de cada tenant afectado.
  - `aud.incidente.por_vencer`: solo a `NOT_CORREO_OPERACION`.
- **Informe ANPD** en XLSX (exceljs), síncrono, auditado, sin guardarlo en ARC: datos del incidente, tenants afectados (razón social y RUC), categorías, titulares estimados, medidas, fechas y plazo.
- **API** `/v1/aud/incidentes`, todo con `plat.incidente.gestionar` (sensible, aal2), `VERIFICADOR_OPERADOR` y OpenAPI.
- **Auditoría** (TR-RNF-013, TR-RN-028) de cada registro, confirmación, descarte, cambio de medidas, notificación, cierre y descarga del informe.
- Migración `db/02o_aud_incidentes.sql` con inverso y prueba SQL.

**No entra (specs futuros):**

- UI en la consola (lista con reloj, registro en panel lateral, detalle, informe): spec 66. La opción de menú `plat.consola.incidentes` va ahí.
- Vista o registro del responsable de datos del cliente en `admin-cliente`: decisión del usuario, va en su propio spec.
- Comunicación a los titulares afectados (paso 4 de TR-RF-091): spec propio. Aquí solo se registra `titulares_estimados`.
- Envío electrónico a la ANPD (no hay API).
- Incidentes automáticos por otros eventos de seguridad (accesos denegados masivos, etc.): reglas de TR-OBS (R3-10).
- Informe en PDF o guardado como evidencia en ARC.

## Base de código reutilizada

| Pieza | Qué se hace |
| --- | --- |
| `EVENTOS_AUD`, `event-schemas.ts` (20b) | Suman `aud.incidente.registrado` y `aud.incidente.por_vencer` con su esquema Ajv. |
| `@SuscribirEvento` (11) | Consumidor de `aud.integridad.rota` en `auditoria`. |
| `escritor-auditoria.xlsx.ts`, `ExportarAuditoria` (20b) | Mismo patrón (cabeceras al abrir, `destroy` si falla) para el informe. No se reutiliza la clase: el contenido es otro. |
| `tarea-verificacion.ts`, `tarea-reintentos-fe.ts` (20b, 56) | Patrón de la tarea de plazos. |
| `fe.reintentos_por_alertar` y `barrer-reintentos-envio.ts` (56) | Patrón de la función `SECURITY DEFINER` que solo devuelve ids y de la alerta idempotente. |
| `EnvioAvisos`, `avisos-plataforma.consumidor.ts`, `01s_not_avisos_plataforma.sql` (44) | Consumidores y plantillas nuevas. Suma `aPropietariosDelTenant(tenantId, …)` para avisar a cada tenant afectado. |
| `VERIFICADOR_OPERADOR`, `ExigirOperador` (19d, 17b) | Solo operadores de plataforma usan la API. |

## Modelo de datos

### Migración `db/02o_aud_incidentes.sql` (+ `db/rollback/…`, `db/tests/…`)

- **`aud.incidente`**: `id uuid`, `tenant_id` (operador), `codigo varchar(13)` único (`INC-AAAA-NNNN`), `origen` (`MANUAL`|`INTEGRIDAD`), `evento_origen_id uuid` único y nulo (el `event_id` de la rotura), `fecha_conocimiento timestamptz` nula solo en `BORRADOR`, `descripcion varchar(4000)`, `categorias_datos text[]`, `titulares_estimados int` (>= 0, nulo), `medidas varchar(4000)`, `estado` (`CHECK` con los seis estados), `vence_en timestamptz` (generada: `fecha_conocimiento + interval '48 hours'`), `notificado_anpd_en timestamptz`, `justificacion_tardia varchar(2000)`, `motivo_descarte varchar(2000)`, `registrado_por uuid`, `creado_en`, `modificado_en`, `version`.
  - `CHECK`: `fecha_conocimiento` no nula salvo en `BORRADOR` y `DESCARTADO`; `justificacion_tardia` no nula en `NOTIFICADO_FUERA_DE_PLAZO`; `motivo_descarte` no nulo en `DESCARTADO`.
  - RLS por `tenant_id`. Índice `(tenant_id, estado, vence_en)`.
- **`aud.incidente_tenant`** (`incidente_id`, `tenant_afectado_id`, `tenant_id`), PK (`incidente_id`, `tenant_afectado_id`). RLS por `tenant_id` (el operador).
- **`aud.alerta_incidente`** (`incidente_id`, `umbral_horas` 24|40|48, `emitida_en`, `tenant_id`), PK (`incidente_id`, `umbral_horas`).
- **`aud.contador_incidente`** (`tenant_id`, `anio`, `ultimo`), PK (`tenant_id`, `anio`).
- **Función** `aud.incidentes_por_alertar(p_ahora, p_limite)` `SECURITY DEFINER` con dueño `org_lector`: devuelve `(tenant_id, incidente_id, umbral_horas)` de incidentes `ABIERTO` que cruzaron un umbral sin fila en `aud.alerta_incidente`. Solo ids.
- **Permiso** en el manifiesto (`plat.manifiesto.json`, versión siguiente): `plat.incidente.gestionar`, alcance `TENANT`, `sensible: true`.
- **Plantillas** base en `ntf.plantilla` (`tenant_id NULL`): `INCIDENTE_REGISTRADO` e `INCIDENTE_POR_VENCER`.
- Inverso: borra tablas, función y plantillas. Se niega si hay incidentes.
- Prueba SQL: RLS (otro tenant no ve nada), los `CHECK`, `vence_en` generada, la función solo devuelve umbrales sin alerta.

### Dominio (`libs/plataforma/auditoria/src/domain/incidente/`)

- `incidente.ts`: agregado `Incidente` con `registrar`, `crearBorradorPorIntegridad`, `confirmar(fechaConocimiento, ahora)`, `descartar(motivo)`, `registrarMedidas`, `registrarNotificacionAnpd(notificadoEn, justificacion, ahora)`, `cerrar`, `umbralesCruzados(ahora)`. Errores propios: `FechaConocimientoFuturaError`, `JustificacionTardiaRequeridaError`, `TransicionIncidenteInvalidaError`, `NotificacionAnteriorAlConocimientoError`.
- `estados-incidente.ts`: `ESTADOS_INCIDENTE`, `ORIGENES_INCIDENTE`, `PLAZO_NOTIFICACION_HORAS = 48`, `UMBRALES_ALERTA_HORAS = [24, 40, 48]`.
- `codigo-incidente.ts`: formato `INC-AAAA-NNNN`; el año sale de la fecha de registro en hora de Perú.
- `permisos-aud.ts`: suma `plat.incidente.gestionar`.

### Aplicación, infraestructura e interfaz

- Casos de uso en `application/incidentes/`: `RegistrarIncidente`, `ConfirmarIncidente`, `DescartarIncidente`, `RegistrarMedidas`, `RegistrarNotificacionAnpd`, `CerrarIncidente`, `ListarIncidentes`, `ConsultarIncidente`, `GenerarInformeAnpd`, `CrearBorradorPorIntegridad`, `AlertarPlazosIncidentes`. Cada uno en su transacción con su evento en el outbox (regla 4).
- Puertos: `RepositorioIncidentes`, `ContadorIncidentes`, `EscritorInformeAnpd`, `DatosTenantsAfectados` (razón social y RUC, adaptador sobre ORG en `apps/api`).
- `infrastructure/typeorm/`: entidades y repositorio con `QueryBuilder`. SQL crudo solo en el contador (`FOR UPDATE`) y la llamada a `aud.incidentes_por_alertar`.
- `infrastructure/xlsx/escritor-informe-anpd.xlsx.ts`.
- `interface/incidentes.controller.ts`:

  | Método | Ruta | Qué hace |
  | --- | --- | --- |
  | `GET` | `/v1/aud/incidentes?estado&pagina&tamano` | Lista paginada, con `vence_en` y horas restantes |
  | `GET` | `/v1/aud/incidentes/:id` | Detalle con tenants y alertas emitidas |
  | `POST` | `/v1/aud/incidentes` | Registro manual, queda `ABIERTO` |
  | `POST` | `/v1/aud/incidentes/:id/confirmacion` | `BORRADOR` → `ABIERTO` con fecha de conocimiento y datos |
  | `POST` | `/v1/aud/incidentes/:id/descarte` | `BORRADOR` → `DESCARTADO` con motivo |
  | `PUT` | `/v1/aud/incidentes/:id/medidas` | Medidas, categorías y titulares estimados |
  | `POST` | `/v1/aud/incidentes/:id/notificacion-anpd` | Fecha de notificación y, si es tardía, justificación |
  | `POST` | `/v1/aud/incidentes/:id/cierre` | Cierra |
  | `GET` | `/v1/aud/incidentes/:id/informe` | Descarga el XLSX |

- `interface/integridad-rota.consumidor.ts`: consumidor de `aud.integridad.rota`.
- `notificaciones`: `avisar-incidente-registrado.ts`, `avisar-incidente-por-vencer.ts` y sus suscripciones; `CODIGOS_AVISO` suma los dos códigos.
- `apps/worker/src/auditoria/tarea-plazos-incidentes.ts` y su registro en `verificacion.module.ts`.

## Plan de implementación

1. **Dominio.** Agregado, estados, código y errores, con pruebas: plazo de 48 h corridas, umbrales 24/40/48, TR-CA-223 (conocido el 10/10/2026 09:00, notificado el 11/10/2026 15:00 → `NOTIFICADO`), notificación tardía sin justificación rechazada, fecha de conocimiento futura rechazada, transiciones inválidas.
2. **Migración `02o`** con inverso y prueba SQL; permiso en el manifiesto; plantillas.
3. **Persistencia y casos de uso de registro.** Repositorio TypeORM, contador, casos de uso manuales, controlador con `@Permiso`, `VERIFICADOR_OPERADOR` y OpenAPI. Integración: un no operador recibe 403; cada cambio queda auditado.
4. **Consumidor de integridad.** `CrearBorradorPorIntegridad`; integración: el mismo `event_id` dos veces crea un solo borrador.
5. **Plazos y avisos.** `AlertarPlazosIncidentes`, función SQL, tarea del worker, consumidores y plantillas en `notificaciones`, `aPropietariosDelTenant`. Integración: a las 40 h sale una sola alerta «Quedan 8 horas…»; dos corridas seguidas no la repiten; el registro avisa a los propietarios de cada tenant afectado.
6. **Informe ANPD.** Escritor XLSX y endpoint; prueba de que el archivo trae los campos de TR-RF-091 y queda auditado.
7. **Cierre.** `code-simplifier` sobre los archivos tocados; `pnpm db:up:remoto`; `npx nx run-many -t lint test -p auditoria notificaciones api worker migrar`.

## Criterios de aceptación

- [x] TR-CA-223: conocido el 10/10/2026 09:00 y notificado a la ANPD el 11/10/2026 15:00, queda `NOTIFICADO` dentro del plazo.
- [x] TR-CA-224: con 40 h sin notificar, sale una sola alerta crítica «Quedan 8 horas para notificar a la ANPD» a `NOT_CORREO_OPERACION`.
- [ ] Las alertas de 24, 40 y 48 h salen una sola vez cada una, aunque la tarea corra varias veces o en dos workers.
- [x] Una notificación después de `vence_en` queda `NOTIFICADO_FUERA_DE_PLAZO` y exige justificación; sin ella responde 422.
- [x] Una fecha de conocimiento futura, o una notificación anterior a la fecha de conocimiento, responde 422.
- [x] `aud.integridad.rota` crea un incidente `BORRADOR` sin plazo; el mismo `event_id` repetido no crea otro.
- [x] Un `BORRADOR` confirmado pasa a `ABIERTO` con `vence_en = fecha_conocimiento + 48 h`; uno descartado exige motivo y no genera alertas.
- [x] Al pasar a `ABIERTO` se avisa a `NOT_CORREO_OPERACION` y a los propietarios de cada tenant afectado.
- [ ] El código sale `INC-AAAA-NNNN` sin huecos ni repetidos con registros concurrentes.
- [x] El informe XLSX trae fecha de conocimiento, descripción, tenants afectados, categorías, titulares estimados, medidas, `vence_en` y `notificado_anpd_en`.
- [x] Toda la API exige `plat.incidente.gestionar` con aal2 y operador de plataforma; un usuario de tenant cliente recibe 403.
- [x] Registro, confirmación, descarte, medidas, notificación, cierre y descarga del informe quedan en la auditoría inmutable.
- [x] Los eventos y logs no llevan descripción, medidas ni datos personales: solo ids, código, estado y umbral (TR-RNF-026).
- [ ] Migración `02o_aud_incidentes` reversible y probada en CI contra PostgreSQL 16.
- [x] Cobertura de dominio de `auditoria` ≥ 70 %.
- [x] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`; persistencia con TypeORM, y el único SQL crudo es el contador y `aud.incidentes_por_alertar`.
- [ ] `npx nx run-many -t lint test -p auditoria notificaciones api worker migrar` verde; `nx affected` verde en el CI del PR.

## Decisiones

- **Sí:** incidente de plataforma con tabla puente de tenants afectados, en el tenant operador. Un incidente de plataforma puede tocar varios tenants (RF-091 trae `tenants_afectados[]`).
- **Sí:** `plat.incidente.gestionar` va en el rol predefinido `PLAT_PROPIETARIO`. Decisión del usuario al consolidar. La API exige además operador de plataforma, así que un propietario de un tenant cliente sigue recibiendo 403.
- **Sí:** solo la consola en R2. Decisión del usuario. El responsable del cliente recibe el aviso; su vista va en otro spec.
- **Sí:** `aud.integridad.rota` crea un `BORRADOR` sin plazo, y el plazo corre desde que un operador lo confirma. Decisión del usuario. No toda ruptura de la cadena afecta datos personales.
- **Sí:** estado `DESCARTADO` para un `BORRADOR` que no es incidente de datos. Sin él, los borradores de integridad quedarían abiertos para siempre. No está en el SRS: revisar al aprobar.
- **Sí:** alertas a `NOT_CORREO_OPERACION`; el registro también a los propietarios de los tenants afectados. Decisión del usuario.
- **Sí:** informe XLSX síncrono, sin ARC. Decisión del usuario. Reusa el patrón de exceljs del 20b.
- **Sí:** código con contador propio en `aud`. Decisión del usuario. Correlativos (10) es por empresa y tipo tributario.
- **Sí:** 48 h corridas, no hábiles; el año del código y los textos en hora de Perú.
- **Sí:** control cada 15 min, no diario. El umbral de 40 h necesita precisión de minutos, no de un día.
- **No:** comunicación a titulares en este spec. Decisión del usuario; va en su propio spec.
- **No:** reutilizar la clase `EscritorAuditoria`. Es específica de los eventos de auditoría; se copia el patrón.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| `EnvioAvisos.aPropietarios` usa el tenant del evento, y el incidente vive en el tenant operador | `aPropietariosDelTenant(tenantId, …)` abre la unidad de trabajo con cada tenant afectado; prueba de integración con dos tenants. |
| `NOT_CORREO_OPERACION` no configurado en un ambiente | Ya queda el log `not.aviso.sin_destinatarios`; se anota en los pendientes de staging que la env es obligatoria allí. |
| El artículo exacto del D.S. 016-2024-JUS sobre el plazo cambia | El plazo es la constante `PLAZO_NOTIFICACION_HORAS`; se verifica al implementar. |
| Choque de letra de migración con el 57 | Se fija la letra al implementar según el orden real. |

## Lo que **no** entra en este spec

- UI de la consola (spec 66).
- Vista del responsable del cliente en `admin-cliente`.
- Comunicación a titulares.
- Envío electrónico a la ANPD.
- Incidentes por otros eventos de seguridad (TR-OBS, R3-10).
- Informe en PDF o en ARC.

Cada uno, si llega, va en su propio spec.
