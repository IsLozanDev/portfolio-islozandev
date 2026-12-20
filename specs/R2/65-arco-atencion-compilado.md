# SPEC 65 — Auditoría: atención de solicitudes ARCO con aportes de datos, decisión, prórroga, respuesta con compilado y cumplimiento mensual

> **Status:** Implementado
> **Depends on:** SPEC 20a, SPEC 31, SPEC 33, SPEC 37, SPEC 42, SPEC 59, SPEC 64
> **Date:** 2026-12-18
> **Objective:** Agregar a `libs/plataforma/auditoria` la atención de una solicitud ARCO por el responsable de datos: recolectar los aportes de PER y AUD, decidir con fundamento, prorrogar una vez, marcar la ejecución y responder al titular por correo con el compilado JSON adjunto, más la consulta mensual de cumplimiento (TR-RF-089, TR-RN-029, TR-RNF-116).

## Por qué existe este spec

Fila 65 de `docs/roadmap-specs.md` (R2-17, parte «b» de ARCO). Contexto en `docs/spec-context/tr-aud-arco/arco-registro-atencion.md`. El 64 dejó la solicitud `REGISTRADA` con plazo, alertas y `arco.solicitado`; aquí se recorre el resto de los estados. La UI en `admin-cliente` es el spec 67 y la cancelación con anonimización, el 68.

Estimado: 7 a 8 h (1 h dominio, 1 h migración, 1,5 h aportes, 2 h decisión, prórroga y ejecución, 1,5 h respuesta y compilado, 0,5 h cumplimiento, 0,5 h cierre).

Lo que hay en el código hoy (revisado al redactar):

- `libs/plataforma/auditoria/src/domain/arco/`: `SolicitudArco` (solo `registrar` y umbrales), `ESTADOS_ARCO` ya con los seis estados de TR-RF-089, `ESTADOS_ARCO_ABIERTOS`, `plazo-arco.ts` con `fechaDeAlerta`.
- `application/arco/`: registrar, listar, consultar, constancia y alertas. `application/ports/dependencias-externas-arco.port.ts` con `DOCUMENTO_IDENTIDAD_ARCO`, `TITULAR_PERSONA`, `PLAZOS_ARCO` y `CALENDARIO_ARCO`; sus adaptadores están en `apps/api/src/auditoria/` porque `auditoria` no importa PER, ARC, CFG ni CAT (PL-10).
- `aud.solicitud_arco` (`db/02q_aud_arco.sql`): sin columnas de decisión, prórroga ni respuesta. `aud.alerta_arco` con PK (`solicitud_id`, `umbral`).
- Eventos de AUD: `arco.solicitado` y `aud.arco.por_vencer`. No existen `arco.respondida` ni los de ejecución.
- ARC (33): `ArchivoSistemaPort` con `GuardarArchivoComando` para archivos que sube el sistema; `ARCHIVO_PORT.urlDescarga` audita la descarga de una categoría sensible. El autorizador de `aud.solicitud_arco` ya deja leer con `plat.arco.atender`.
- NOT (42, 59): `NOTIFICACION_PORT.enviar` acepta hasta 5 adjuntos de ARC (10 MB sumados) y se une a la transacción del llamador.
- PER (31, 37): `PERSONA_PORT.obtener(personaId)` devuelve datos, contactos y direcciones; `ConsentimientoPort.vigente(personaId, finalidad)`.
- AUD (20a): los accesos sensibles se guardan con `persona_titular_id`; `LecturaAuditoria.recorrer` lee por lotes.
- No existe ningún producto: los aportantes de este spec son de plataforma.
- Última migración: `db/02r_fe_tipo_cambio.sql`.

## Alcance

**Entra:**

- **Aportes de datos** (`aud.aporte_arco`): contrato `AportanteArco` (código y `aportar(titular)`), con varios aportantes registrados bajo el token `APORTANTES_ARCO`. Dos aportantes en este spec:
  - `PER`: datos de la persona, contactos, direcciones y consentimientos vigentes por finalidad. Adaptador en `apps/api` sobre `PERSONA_PORT` y `ConsentimientoPort`.
  - `AUD`: accesos sensibles registrados sobre el titular (fecha, recurso, finalidad, sin el nombre del actor). Dentro de `auditoria`.
  - Sin `persona_titular_id` en la solicitud, los dos responden `SIN_DATOS`.
- **Iniciar la atención**: el responsable pasa la solicitud de `REGISTRADA` a `EN_ATENCION` y en la misma transacción se recolectan los aportes. Se puede repetir para reintentar los aportes en `ERROR`.
- **Decidir** con `PROCEDE`, `PROCEDE_PARCIAL` o `IMPROCEDENTE`, fundamento de 20 a 2000 caracteres y confirmación explícita (TR-RNF-021):
  - `IMPROCEDENTE`: la solicitud queda `IMPROCEDENTE`, se guarda `respondida_en` y el titular recibe el fundamento por correo.
  - `PROCEDE` o `PROCEDE_PARCIAL` en `ACCESO`: sigue `EN_ATENCION`, lista para responder.
  - `PROCEDE` o `PROCEDE_PARCIAL` en `RECTIFICACION`, `OPOSICION` o `CANCELACION`: pasa a `EN_EJECUCION`. Rectificación y oposición publican `arco.rectificacion_aprobada` o `arco.oposicion_aprobada` (solo ids). La cancelación no publica nada aquí: su evento es del spec 68.
- **Marcar ejecutada**: el responsable confirma que el cambio se hizo en los sistemas (`ejecutada_en`). Sin eso no se puede responder una solicitud `EN_EJECUCION`.
- **Prórroga** una sola vez, con justificación de 20 a 2000 caracteres, en una solicitud abierta y no vencida. Suma otra vez el plazo original en días hábiles desde el vencimiento, recalcula `alerta_50_en` y `alerta_80_en` sobre el tramo de prórroga y borra las marcas de `aud.alerta_arco` para que las alertas vuelvan a salir. El titular recibe un correo con el nuevo vencimiento si tiene correo.
- **Responder**: la solicitud queda `RESPONDIDA` con `respondida_en`. En `ACCESO` se arma el compilado JSON con los aportes `APORTADO`, se guarda en ARC (categoría nueva `COMPILADO_ARCO`, sensible) y va adjunto al correo. Publica `arco.respondida`. Sin correo del titular no se envía nada: el responsable descarga el compilado por ARC y lo entrega.
- **Cumplimiento mensual** (TR-RNF-116): `GET /v1/aud/arco/cumplimiento?anio` con total, respondidas en plazo, fuera de plazo, en curso y porcentaje por mes de recepción.
- **Detalle** de la solicitud ampliado: decisión, fundamento, prórroga, ejecución, aportes y `compilado_archivo_id`.
- **Auditoría** (TR-RN-028) de cada paso: inicio, decisión, prórroga, ejecución y respuesta.
- Migración `db/02s_aud_arco_atencion.sql` con inverso y prueba SQL. Plantillas `ARCO_RESPUESTA`, `ARCO_IMPROCEDENTE` y `ARCO_PRORROGA`.

**No entra (specs futuros):**

- UI en `admin-cliente`: spec 67.
- Cancelación y anonimización, y el evento de cancelación aprobada: spec 68.
- Aportantes de productos (SazónPOS y los demás), de NOT y de FE. Se suman con el mismo contrato `AportanteArco`.
- Consumidores de `arco.rectificacion_aprobada` y `arco.oposicion_aprobada` (por ejemplo, PER revocando consentimientos en una oposición).
- Compilado en PDF.
- Aportes por HTTP desde un sistema externo y recolección asíncrona por consumidor de `arco.solicitado`.
- Estado `CERRADA`: queda reservado.
- Tablero de cumplimiento con TR-REP.

## Base de código reutilizada

| Pieza | Qué se hace |
| --- | --- |
| `SolicitudArco`, `plazo-arco.ts`, `fechas-arco.ts` (64) | El agregado gana las transiciones; `fechaDeAlerta` sirve para el tramo de prórroga. |
| `dependencias-externas-arco.port.ts` y adaptadores de `apps/api/src/auditoria/` (64) | Mismo patrón para el aportante de PER, el guardado del compilado y el correo de respuesta. |
| `EnviarConstanciaArco`, `correo-titular-arco.port.ts` (64) | Mismo puerto de correo al titular, con adjuntos. |
| `ArchivoSistemaPort` (33) | Guarda el compilado. |
| `NOTIFICACION_PORT.enviar` con `adjuntos` (59) | Correo de respuesta. |
| `LecturaAuditoria.recorrer` (20a) | Aportante `AUD`. |
| `auditoria-arco.ts` (64) | Auditoría de los pasos nuevos. |

## Modelo de datos

### Migración `db/02s_aud_arco_atencion.sql` (+ `db/rollback/…`, `db/tests/…`)

La letra se fija al implementar según el orden real de llegada a main.

- **`aud.solicitud_arco`**, columnas nuevas (todas nulas salvo `prorrogada`):
  - `atencion_iniciada_en timestamptz`.
  - `decision varchar(16)` (`CHECK`: `PROCEDE`, `PROCEDE_PARCIAL`, `IMPROCEDENTE`), `fundamento varchar(2000)` (`CHECK` largo >= 20), `decidida_en timestamptz`, `decidida_por uuid`.
  - `ejecutada_en timestamptz`.
  - `prorrogada boolean NOT NULL DEFAULT false`, `prorroga_justificacion varchar(2000)` (`CHECK` largo >= 20), `prorrogada_en timestamptz`, `vence_original_en date`.
  - `respondida_en date` (fecha en hora de Perú, comparable con `vence_en`), `compilado_archivo_id uuid`.
  - `CHECK`: `decision` y `fundamento` van juntos; `prorrogada` implica justificación y `vence_original_en`; estado `RESPONDIDA` o `IMPROCEDENTE` implica `respondida_en` y `decision`.
- **`aud.aporte_arco`**: `solicitud_id`, `aportante varchar(40)` (código en mayúsculas), `tenant_id`, `estado` (`CHECK`: `PENDIENTE`, `APORTADO`, `SIN_DATOS`, `ERROR`), `datos jsonb` nulo (solo en `APORTADO`), `aportado_en`, `intentos smallint`. PK (`solicitud_id`, `aportante`). RLS `ENABLE + FORCE` por `app.tenant_id`.
- **Categoría ARC** `COMPILADO_ARCO` (`sensible = true`, tipo JSON) en `CODIGOS_CATEGORIA` y su fila semilla.
- **Plantillas** base en `ntf.plantilla` (`tenant_id NULL`): `ARCO_RESPUESTA`, `ARCO_IMPROCEDENTE`, `ARCO_PRORROGA`.
- Inverso: quita columnas, tabla, plantillas y categoría. Se niega si hay solicitudes con decisión o aportes.
- Prueba SQL: RLS de `aud.aporte_arco`, los `CHECK` nuevos y que `aud.arco_por_alertar` vuelve a devolver una solicitud prorrogada cuando se borran sus marcas.

### Dominio (`libs/plataforma/auditoria/src/domain/arco/`)

- `solicitud-arco.ts`: métodos `iniciarAtencion(ahora)`, `decidir(decision, fundamento, actor, ahora)`, `marcarEjecutada(ahora)`, `prorrogar(justificacion, nuevoPlazo, ahora)` y `responder(compiladoArchivoId, ahora)`. Cada uno valida el estado de origen y lanza `TransicionArcoInvalidaError`. Además `ProrrogaYaUsadaError`, `SolicitudVencidaError`, `FundamentoInvalidoError`, `EjecucionPendienteError`.
- `decision-arco.ts`: `DECISIONES_ARCO`, largo mínimo y máximo del fundamento y de la justificación, y qué derechos pasan por `EN_EJECUCION`.
- `aporte-arco.ts`: `ESTADOS_APORTE`, `AporteArco` y la regla de respuesta: en `ACCESO` no se responde con aportes en `PENDIENTE`; con alguno en `ERROR` solo se admite `PROCEDE_PARCIAL`.
- `compilado-arco.ts`: función pura que arma el documento (`numero`, `derecho`, `generado_en`, `decision` y una sección por aportante) y su nombre de archivo `ARCO-AAAA-NNNNN.json`.
- `cumplimiento-arco.ts`: `enPlazo(respondidaEn, venceEn)` y el porcentaje mensual.
- `eventos.ts`: suma `arcoRespondida` (`arco.respondida`: `solicitud_id`, `numero`, `derecho`, `decision`, `en_plazo`), `arcoRectificacionAprobada` y `arcoOposicionAprobada` (`solicitud_id`, `numero`, `persona_titular_id` nulo). Esquemas en `infrastructure/event-schemas.ts`.

### Aplicación, infraestructura e interfaz

- Puertos nuevos en `application/ports/`: `AportanteArco` con el token `APORTANTES_ARCO`, `RepositorioAportesArco`, `AlmacenCompiladoArco` (sobre `ArchivoSistemaPort`). `correo-titular-arco.port.ts` suma respuesta, improcedencia y prórroga.
- Casos de uso en `application/arco/`: `IniciarAtencionArco` (transición y recolección), `DecidirSolicitudArco`, `MarcarEjecucionArco`, `ProrrogarSolicitudArco`, `ResponderSolicitudArco`, `ConsultarCumplimientoArco`. Todos en una transacción con auditoría y eventos por outbox (regla 4). Un aportante que falla deja su fila en `ERROR` y no tumba la transacción.
- `application/arco/aportante-accesos-sensibles.ts`: aportante `AUD`.
- `infrastructure/typeorm/`: entidad y repositorio de aportes; columnas nuevas en la entidad de la solicitud; el cumplimiento con `QueryBuilder` agrupado por mes. Sin SQL crudo nuevo.
- `apps/api/src/auditoria/`: `aportante-personas.personas.ts`, `almacen-compilado.archivos.ts` y el adaptador de correo ampliado.
- `interface/arco.controller.ts`, todas con `plat.arco.atender` (sensible, aal2) y OpenAPI:

  | Método | Ruta | Qué hace |
  | --- | --- | --- |
  | `POST` | `/v1/aud/arco/:id/atencion` | Inicia la atención y recolecta aportes; repetible para reintentar |
  | `POST` | `/v1/aud/arco/:id/decision` | `decision`, `fundamento`, `confirmado` |
  | `POST` | `/v1/aud/arco/:id/ejecucion` | Marca ejecutada |
  | `POST` | `/v1/aud/arco/:id/prorroga` | `justificacion` |
  | `POST` | `/v1/aud/arco/:id/respuesta` | Responde, genera y adjunta el compilado |
  | `GET` | `/v1/aud/arco/cumplimiento?anio` | Cumplimiento por mes |

  Todas piden `version` para el bloqueo optimista. Una transición inválida responde 409; una validación, 422.

## Plan de implementación

1. **Dominio.** Transiciones, decisión, aportes, compilado y cumplimiento, con pruebas de cada transición válida e inválida, prórroga única, regla de aportes y armado del compilado.
2. **Migración `02s`** con inverso y prueba SQL; categoría `COMPILADO_ARCO` y plantillas.
3. **Aportes.** Contrato, repositorio, aportantes `PER` y `AUD`, `IniciarAtencionArco` y su ruta. Integración: persona enlazada aporta; sin persona, `SIN_DATOS`; un aportante que falla queda en `ERROR` y el reintento lo resuelve.
4. **Decisión, ejecución y prórroga.** Casos de uso, eventos de ejecución, correo de improcedencia y de prórroga, rutas. Integración: cada rama por derecho, prórroga con vencimiento y alertas nuevas.
5. **Respuesta y compilado.** `ResponderSolicitudArco`, guardado en ARC, correo con adjunto, `arco.respondida`. Integración: TR-CA-219 adaptado.
6. **Cumplimiento.** Consulta y ruta.
7. **Cierre.** `code-simplifier` sobre los archivos tocados; `pnpm db:up:remoto`; `npx nx run-many -t lint test -p auditoria notificaciones archivos api migrar`.

## Criterios de aceptación

- [ ] TR-CA-219 adaptado: `ARCO-2026-NNNNN` de ACCESO en su día hábil 8 de 20, con aportes de `PER` y `AUD`, se responde con `PROCEDE`: queda `RESPONDIDA`, en plazo, y el titular recibe el correo con el compilado JSON adjunto.
- [ ] Iniciar la atención deja la solicitud `EN_ATENCION` y una fila por aportante en `aud.aporte_arco`; repetirlo solo reintenta los que están en `ERROR` o `PENDIENTE`.
- [ ] Sin `persona_titular_id`, `PER` y `AUD` quedan en `SIN_DATOS` y la solicitud se puede responder igual.
- [ ] `IMPROCEDENTE` con fundamento de menos de 20 caracteres, o sin `confirmado`, responde 422. Con fundamento válido la solicitud queda `IMPROCEDENTE` y el titular recibe el fundamento.
- [ ] `PROCEDE` en `RECTIFICACION` deja `EN_EJECUCION` y escribe `arco.rectificacion_aprobada`; en `OPOSICION`, `arco.oposicion_aprobada`; en `CANCELACION`, `EN_EJECUCION` sin evento.
- [ ] Responder una solicitud `EN_EJECUCION` sin `ejecutada_en` responde 409.
- [ ] La prórroga suma el plazo original en días hábiles desde el vencimiento, guarda `vence_original_en`, y las alertas de 50 % y 80 % vuelven a salir una vez cada una sobre el tramo nuevo. Una segunda prórroga responde 409; una justificación corta, 422; una solicitud ya vencida, 409.
- [ ] En `ACCESO` no se responde con aportes en `PENDIENTE`; con alguno en `ERROR` solo con `PROCEDE_PARCIAL`.
- [ ] El compilado se guarda en ARC como `COMPILADO_ARCO` de la solicitud y su descarga queda auditada como sensible.
- [ ] Sin correo del titular, responder no envía nada y deja `compilado_archivo_id` para la descarga.
- [ ] Una solicitud `RESPONDIDA` o `IMPROCEDENTE` deja de alertar y no admite más transiciones (409).
- [ ] `GET /v1/aud/arco/cumplimiento?anio=2026` devuelve por mes total, en plazo, fuera de plazo, en curso y porcentaje; una abierta con `vence_en` pasado cuenta como fuera de plazo.
- [ ] Cada paso escribe sus eventos en el outbox dentro de la misma transacción y queda en la auditoría inmutable.
- [ ] Dos peticiones concurrentes sobre la misma solicitud: una gana y la otra responde 409 por `version`.
- [ ] Sin `plat.arco.atender` o sin aal2, todas las rutas responden 403.
- [ ] Un tenant no ve ni modifica solicitudes ni aportes de otro (RLS y contexto).
- [ ] Los eventos y logs no llevan documento, nombre, correo, descripción, fundamento ni datos de los aportes (TR-RNF-026).
- [ ] Migración `02s_aud_arco_atencion` reversible y probada en CI contra PostgreSQL 16.
- [ ] Cobertura de dominio de `auditoria` ≥ 70 %.
- [ ] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`; persistencia con TypeORM y sin SQL crudo nuevo.
- [ ] `npx nx run-many -t lint test -p auditoria notificaciones archivos api migrar` verde; `nx affected` verde en el CI del PR.

## Decisiones

- **Sí:** aportantes de plataforma `PER` y `AUD` más el contrato para productos. Decisión del usuario. No hay productos todavía; así TR-CA-219 se prueba de punta a punta.
- **Sí:** compilado en JSON, guardado en ARC y adjunto al correo; sin correo, lo entrega el responsable. Decisión del usuario.
- **Sí:** eventos de ejecución sin consumidores y marca manual de ejecución antes de responder. Decisión del usuario.
- **Sí:** consulta simple de cumplimiento por mes. Decisión del usuario.
- **Sí:** la prórroga suma otra vez el plazo original, sin parámetros nuevos. Decisión del usuario.
- **Sí:** los aportes se recolectan en la API al iniciar la atención, dentro del proceso, y no con un consumidor de `arco.solicitado` en el worker. Los aportantes de hoy son libs del mismo monorepo y responden en milisegundos; el worker no tiene cableados PER ni sus adaptadores. `arco.solicitado` sigue publicándose para los productos que lleguen.
- **Sí:** los datos del aporte van en `jsonb` dentro de `aud.aporte_arco`, protegidos por RLS, y no como un archivo por aporte. Solo el compilado final es un archivo.
- **Sí:** `IMPROCEDENTE` decide y responde en un solo paso. No hay nada que ejecutar ni compilar.
- **Sí:** tras la prórroga se borran las marcas de `aud.alerta_arco`. La evidencia de las alertas anteriores está en la auditoría inmutable; la tabla solo sirve de idempotencia.
- **Sí:** `respondida_en` es una fecha en hora de Perú. Se compara directo con `vence_en`.
- **Sí:** el aportante `AUD` no incluye el nombre de quien accedió. El titular tiene derecho a saber qué se vio y para qué, no a los datos del empleado.
- **No:** paso de cierre separado. `RESPONDIDA` e `IMPROCEDENTE` son finales; `CERRADA` queda reservado.
- **No:** permisos nuevos. Todo va con `plat.arco.atender`.
- **No:** prórroga de una solicitud ya vencida.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| `ArchivoSistemaPort` deja el archivo pendiente de antivirus y el correo sale antes de que esté `DISPONIBLE` | Se revisa al implementar el estado que devuelve `guardar`; si no queda `DISPONIBLE`, el correo sale por un consumidor de `arco.respondida`. |
| El compilado pasa los 10 MB de adjuntos de NOT | Los accesos sensibles se acotan a los últimos 12 meses; si aun así pasa el tope, el correo sale sin adjunto y avisa que el responsable lo entrega. |
| Un aportante lento alarga la transacción de inicio | Cada aportante lee con límite; los productos pesados irán por evento en su propio spec. |
| El 72 cambia la forma de declarar esquemas de eventos | El que llegue segundo a main adapta `event-schemas.ts` de `auditoria`. |
| Choque de letra de migración con el 72 | Se fija la letra al implementar según el orden real. |

## Lo que **no** entra en este spec

- UI en `admin-cliente` (spec 67).
- Cancelación y anonimización (spec 68).
- Aportantes de productos, NOT y FE; consumidores de los eventos de ejecución.
- Compilado en PDF, aportes por HTTP y recolección asíncrona.

Cada uno, si llega, va en su propio spec.
