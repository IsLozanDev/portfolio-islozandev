# SPEC 68 — Auditoría: ejecución de la cancelación ARCO, con anonimización en personas y notificaciones y bloqueo legal en facturación

> **Status:** Implementado
> **Depends on:** SPEC 65, SPEC 31, SPEC 37, SPEC 39, SPEC 42, SPEC 51, SPEC 05
> **Date:** 2026-12-20
> **Objective:** Agregar a `libs/plataforma/auditoria` la ejecución de una solicitud ARCO de cancelación declarada procedente: el responsable la confirma con MFA, cada ejecutor de plataforma anonimiza o informa su bloqueo legal (PER, NOT y FE) en la misma transacción, se publica `persona.cancelacion_aprobada` para los productos futuros y la solicitud queda ejecutada para responder (TR-RF-090, TR-RN-028, TR-RN-029, TR-RN-030).

## Por qué existe este spec

Fila 68 de `docs/roadmap-specs.md`. Contexto en `docs/spec-context/tr-aud-arco/arco-cancelacion-anonimizacion.md`. TR-RF-090 no tiene historia en el plan; el SRS lo pone en R2.

El 65 deja una `CANCELACION` decidida `PROCEDE` o `PROCEDE_PARCIAL` en `EN_EJECUCION` y no publica nada: dice que su evento es de este spec. Hoy el responsable solo puede marcar la ejecución a mano, sin que nada se haya borrado. Este spec hace el borrado real en los datos de plataforma. La UI (botón, advertencia y resultado por sistema en `arco-ui`) es el 68b.

Estimado: 9 a 10 h (1 h dominio, 1 h migraciones, 2 h orquestación y API, 2 h anonimización en PER, 1,5 h NOT y FE, 0,5 h respuesta, 1 h cierre).

Lo que hay en el código hoy (revisado al redactar):

- `libs/plataforma/auditoria/src/domain/arco/solicitud-arco.ts` (64, 65): `marcarEjecutada(ahora)` en `EN_EJECUCION`, `EjecucionPendienteError` al responder sin ejecución. `AportanteArco` con el token `APORTANTES_ARCO`: contrato con varias implementaciones, adaptadores en `apps/api/src/auditoria/` porque `auditoria` no importa PER, NOT ni FE (PL-10). Un aportante que falla deja su fila en `ERROR` y no tumba la transacción.
- `per.persona` (`db/01l_per.sql`, `01l_per_fusion.sql`): documento único por tenant (`varchar(12)`), `CHECK` que exige nombres y apellido paterno en `NATURAL`, `activo`, `fusionada_en_id` (alias del 39). `per.contacto` y direcciones. Los registros de PER no se borran: se dan de baja por estado.
- `ConsentimientoPort.revocar(personaId, finalidad, canal)` (37); `CANALES = ['PRESENCIAL','WEB','WHATSAPP','KIOSCO']`, sin un canal para ARCO.
- `ntf.mensaje` (`db/01o_not.sql`): `destino`, `destino_hash`, `persona_id`, `asunto` y `cuerpo` del correo enviado; sin trigger de inmutabilidad. `ntf.mensaje_adjunto` es de solo inserción. Bajas (`02a_not_bajas.sql`) y contactos inválidos guardan el hash del destino.
- `fe.comprobante` (`db/01u_fe_comprobante.sql`): `adquirente_tipo_doc`, `adquirente_numero`, `adquirente_nombre`, `adquirente_correo`, `adquirente_persona_id`; inmutable salvo estado (TR-RN-022).
- `@RequiereMfa` y la metadata `REQUIERE_MFA` de los permisos sensibles (05, 07): aal2 con factor de 15 min como máximo.
- Permisos ARCO del manifiesto: `plat.arco.registrar` y `plat.arco.atender`. No existe `plat.arco.cancelar`.

## Alcance

**Entra:**

- **Permiso** `plat.arco.cancelar` (alcance `TENANT`, `sensible: true`) en el manifiesto, versión siguiente, en `PLAT_RESPONSABLE_DATOS` y `PLAT_PROPIETARIO`.
- **Contrato de ejecutor** `EjecutorCancelacion` (`codigo` y `ejecutar(titular)`), con varios registrados bajo el token `EJECUTORES_CANCELACION`, el mismo patrón que `AportanteArco`. `titular` lleva `personaTitularId` (nulo si no hay persona), tipo y número de documento y correo de la solicitud. Resultado: `ANONIMIZADO`, `BLOQUEADO_LEGAL` o `SIN_DATOS`, con un `detalle` de conteos sin datos personales (por ejemplo `{ contactos: 2, direcciones: 1, consentimientos_revocados: 3 }`).
- **Tres ejecutores de plataforma**, adaptadores en `apps/api/src/auditoria/`:
  - **`PER`**: anonimiza la persona enlazada y sus alias de fusión (39). Nombres y apellidos pasan a `ANONIMIZADO`, apellido materno a nulo, número de documento a un valor irreversible y único derivado del id. Contactos y direcciones se reemplazan por `anonimizado`. Se revocan todos los consentimientos vigentes con el canal nuevo `ARCO` (TR-RN-030). Se marca `activo = false` y `anonimizada_en`. La persona deja de salir en búsquedas, en `buscarPorDocumento` y en candidatos a duplicado. Se conservan `persona_id`, roles y referencias. Sin persona enlazada: `SIN_DATOS`. Persona `JURIDICA`: `SIN_DATOS` (la Ley 29733 protege a personas naturales).
  - **`NOT`**: en los mensajes de la persona (por `persona_id` o por el hash del correo del titular) creados antes de la ejecución, `destino` y `cuerpo` se reemplazan, `asunto` pasa a «Mensaje anonimizado» y `destino_hash` al hash del id del mensaje. Se conservan estado, plantilla, fechas e intentos. Bajas y contactos inválidos conservan su hash: es lo que impide volver a escribirle. Sin mensajes: `SIN_DATOS`.
  - **`FE`**: no toca nada (TR-RN-022 y la obligación tributaria de conservar comprobantes). Cuenta los comprobantes del adquirente (por `adquirente_persona_id` o por su documento) y responde `BLOQUEADO_LEGAL` con la cantidad, o `SIN_DATOS`.
- **Ejecutar la cancelación** `POST /v1/aud/arco/:id/cancelacion` con `plat.arco.cancelar` (sensible: aal2 y MFA reciente), `version` y `confirmado: true` (TR-RNF-021, acción irreversible):
  - Solo sobre derecho `CANCELACION`, estado `EN_EJECUCION`, decisión `PROCEDE` o `PROCEDE_PARCIAL` y sin `ejecutada_en`. Si no, 409.
  - En una transacción: corre cada ejecutor pendiente o en `ERROR` en su propio punto de guardado, guarda su resultado en `aud.cancelacion_arco`, audita y publica `persona.cancelacion_aprobada` la primera vez.
  - Si ningún ejecutor queda en `ERROR`, pone `ejecutada_en` sola. Si alguno queda en `ERROR`, la solicitud sigue `EN_EJECUCION` y el mismo endpoint reintenta solo esos. Un ejecutor ya `ANONIMIZADO`, `BLOQUEADO_LEGAL` o `SIN_DATOS` no se vuelve a correr.
- **Marca manual bloqueada**: `POST /:id/ejecucion` del 65 responde 409 en una `CANCELACION`. Rectificación y oposición siguen igual.
- **Evento** `persona.cancelacion_aprobada` (`solicitud_id`, `numero`, `persona_titular_id` nulo; sin nombre, documento ni correo), en el outbox de la misma transacción. Sin consumidores en este spec.
- **Respuesta**: al responder una `CANCELACION` ejecutada, el correo usa la plantilla nueva `ARCO_CANCELACION_EJECUTADA` con el resultado por sistema («Personas: anonimizado», «Facturación: 3 comprobantes conservados por obligación legal»). El resto del flujo del 65 no cambia.
- **Detalle** de `GET /v1/aud/arco/:id` suma `cancelacion: [{ ejecutor, resultado, detalle, ejecutado_en, intentos }]` para el 68b.
- **Auditoría** (TR-RN-028): la ejecución y cada resultado quedan en `aud.evento_auditoria` con ids y conteos, sin los valores borrados. La anonimización en PER se audita sin `antes` con datos personales. Nada de la auditoría existente se borra ni se reescribe.
- **Lo que se conserva**: los datos del titular en `aud.solicitud_arco` (nombre, documento y correo), su documento de identidad en ARC y el compilado. Son la evidencia de que se atendió el derecho, protegidos por RLS y `plat.arco.atender`.
- Migraciones `db/02<letra>_per_anonimizacion.sql` y `db/02<letra>_aud_arco_cancelacion.sql`, con inverso y prueba SQL.

**No entra (specs futuros):**

- Botón, advertencia y resultado por sistema en `arco-ui`: spec 68b.
- Confirmaciones asíncronas de productos por evento, su tabla de pendientes y la alerta a las 24 h sin confirmar (TR-CA-222): con el primer producto que consuma `persona.cancelacion_aprobada`.
- Anonimización dentro de cada producto (SazónPOS y los demás).
- Usuario de SEG del titular, si también es usuario del sistema: su baja va por membresías (08).
- Reenvío de comprobantes al `adquirente_correo` después de la cancelación (59): queda como riesgo.
- Borrar o reescribir la auditoría o el documento de identidad de la solicitud.
- Identidad portable (R4).

## Base de código reutilizada

| Pieza | Qué se hace |
| --- | --- |
| `AportanteArco`, `APORTANTES_ARCO`, `aud.aporte_arco`, `IniciarAtencionArco` (65) | Mismo patrón de contrato con varias implementaciones, fila por implementación, `ERROR` sin tumbar la transacción y reintento. |
| `aportante-personas.personas.ts` (65) | Patrón de adaptador en `apps/api` sobre PER. |
| `ConsentimientoPort.revocar` (37) | Revocación de todos los consentimientos vigentes. |
| `fusionada_en_id` y `RepositorioFusiones` (39) | Encontrar los alias de la persona. |
| `correo-titular-arco.port.ts` (64, 65) | Correo de respuesta con la plantilla nueva. |
| `@RequiereMfa`, metadata `REQUIERE_MFA` (05, 07) | MFA reciente en la ejecución. |
| `auditoria-arco.ts` (64) | Auditoría de la ejecución. |

## Modelo de datos

### Migración `db/02<letra>_per_anonimizacion.sql` (+ `db/rollback/…`, `db/tests/…`)

- `per.persona`: columna `anonimizada_en timestamptz` nula; `CHECK` de que una persona anonimizada está inactiva.
- Canal `ARCO` en el `CHECK` del canal de consentimientos.
- Inverso: quita columna y canal. Se niega si hay personas anonimizadas o consentimientos con canal `ARCO`.
- Prueba SQL: el `CHECK`, el canal y que la unicidad del documento acepta los valores anonimizados.

### Migración `db/02<letra>_aud_arco_cancelacion.sql` (+ `db/rollback/…`, `db/tests/…`)

- **`aud.cancelacion_arco`**: `solicitud_id`, `ejecutor varchar(40)`, `tenant_id`, `resultado` (`CHECK`: `PENDIENTE`, `ANONIMIZADO`, `BLOQUEADO_LEGAL`, `SIN_DATOS`, `ERROR`), `detalle jsonb` nulo (solo conteos), `ejecutado_en timestamptz`, `intentos smallint`. PK (`solicitud_id`, `ejecutor`). RLS `ENABLE + FORCE` por `app.tenant_id`.
- **Plantilla** base `ARCO_CANCELACION_EJECUTADA` en `ntf.plantilla` (`tenant_id NULL`).
- Inverso: borra tabla y plantilla. Se niega si hay filas.
- Prueba SQL: RLS (otro tenant no ve nada) y el `CHECK`.

Las letras se fijan al implementar según el orden real de llegada a main; la de PER va antes.

### Manifiesto (`plat.manifiesto.json`, versión siguiente)

- Permiso `plat.arco.cancelar` en `PLAT_RESPONSABLE_DATOS` y `PLAT_PROPIETARIO`.

### Dominio (`libs/plataforma/auditoria/src/domain/arco/`)

- `cancelacion-arco.ts`: `RESULTADOS_CANCELACION`, `RESULTADOS_FINALES` (todos salvo `PENDIENTE` y `ERROR`), `EjecucionCancelacion` (resultado por ejecutor) y la regla `cancelacionCompleta(resultados)`.
- `solicitud-arco.ts`: `puedeEjecutarCancelacion()`, `completarCancelacion(ahora)` (pone `ejecutada_en`); `marcarEjecutada` rechaza `CANCELACION` con `TransicionArcoInvalidaError`. Error nuevo `CancelacionNoConfirmadaError`.
- `eventos.ts`: `personaCancelacionAprobada` (`persona.cancelacion_aprobada`) y su esquema.
- `permisos-aud.ts`: `cancelarArco`.

### PER (`libs/plataforma/personas/src/`)

- Dominio: `Persona.anonimizar(ahora)` con los valores de reemplazo como constantes (`TEXTO_ANONIMIZADO`, `prefijo de documento anonimizado`); error si ya está anonimizada.
- Caso de uso `AnonimizarPersona` (persona y alias, contactos, direcciones y consentimientos), expuesto en `PersonaPort.anonimizar(personaId) → ResultadoAnonimizacion` con los conteos.
- `CANALES` suma `ARCO`. Consultas de búsqueda, `buscarPorDocumento` y duplicados excluyen las anonimizadas.

### NOT (`libs/plataforma/notificaciones/src/`)

- Caso de uso `AnonimizarMensajesDePersona(personaId | null, correoHash | null, hasta)` → cantidad, con `QueryBuilder` (`UPDATE` por lote), expuesto en un puerto público de la lib.

### FE (`libs/plataforma/comprobantes/src/`)

- Consulta `contarComprobantesDeAdquirente(personaId | null, tipoDoc, numero)` expuesta en un puerto público de la lib.

### Aplicación, infraestructura e interfaz de `auditoria`

- Puertos: `EjecutorCancelacion` con el token `EJECUTORES_CANCELACION`, `RepositorioCancelacionArco`.
- Caso de uso `EjecutarCancelacionArco` y ampliación de `ResponderSolicitudArco` (plantilla por derecho).
- `infrastructure/typeorm/`: entidad y repositorio de `aud.cancelacion_arco`. Sin SQL crudo nuevo.
- `apps/api/src/auditoria/`: `ejecutor-personas.personas.ts`, `ejecutor-notificaciones.notificaciones.ts` y `ejecutor-comprobantes.comprobantes.ts`, registrados en `EJECUTORES_CANCELACION`.
- `interface/arco.controller.ts`: `POST /v1/aud/arco/:id/cancelacion` (`plat.arco.cancelar`, OpenAPI; 409 por estado o versión, 422 sin `confirmado`). `arco.http.ts`: `CancelacionArcoDto` en el detalle.

## Plan de implementación

1. **Dominio de AUD.** Resultados, regla de completitud, transiciones nuevas y bloqueo de la marca manual, con pruebas.
2. **Migraciones** de PER y AUD con inverso y prueba SQL; permiso en el manifiesto; plantilla.
3. **PER.** `Persona.anonimizar`, `AnonimizarPersona` con alias, contactos, direcciones y consentimientos; exclusión en búsquedas y duplicados. Integración: la persona no aparece por documento ni en candidatos; `JURIDICA` no se anonimiza; la auditoría no guarda los valores anteriores.
4. **NOT y FE.** Anonimización de mensajes y conteo de comprobantes. Integración: los mensajes de otra persona no cambian; el hash de bajas se conserva; los comprobantes no cambian.
5. **Orquestación y API.** `EjecutarCancelacionArco`, adaptadores en `apps/api`, endpoint, evento y detalle. Integración: TR-CA-221 adaptado (abajo); un ejecutor que falla queda en `ERROR`, los demás se guardan y el reintento corre solo el fallido; sin aal2 o sin MFA reciente, 401 step-up; el mismo pedido repetido no vuelve a anonimizar.
6. **Respuesta.** Plantilla `ARCO_CANCELACION_EJECUTADA` en `ResponderSolicitudArco`.
7. **Cierre.** `code-simplifier` sobre los archivos tocados; `pnpm db:up:remoto`; `npx nx run-many -t lint test -p auditoria personas notificaciones comprobantes api migrar`.

## Criterios de aceptación

- [ ] TR-CA-221 adaptado: titular con persona en PER, dos correos enviados y tres comprobantes emitidos. Después de ejecutar, la persona y sus contactos quedan anonimizados, los mensajes también, los comprobantes intactos y el detalle muestra `PER: ANONIMIZADO`, `NOT: ANONIMIZADO` y `FE: BLOQUEADO_LEGAL` con 3.
- [ ] Solo se ejecuta sobre una `CANCELACION` en `EN_EJECUCION` con decisión `PROCEDE` o `PROCEDE_PARCIAL`; en cualquier otro caso responde 409.
- [ ] Sin aal2 o con el factor de más de 15 min responde 401 step-up (TR-RN-009); sin `confirmado: true`, 422.
- [ ] Con todos los ejecutores en un resultado final, la solicitud queda con `ejecutada_en` y se puede responder; el correo usa `ARCO_CANCELACION_EJECUTADA` con el resultado por sistema.
- [ ] Un ejecutor que falla queda en `ERROR`, los demás guardan su resultado y la solicitud sigue `EN_EJECUCION`; el reintento corre solo el fallido.
- [ ] Repetir la ejecución no vuelve a correr un ejecutor ya terminado ni publica otra vez `persona.cancelacion_aprobada`.
- [ ] La marca manual de ejecución del 65 responde 409 en una `CANCELACION`.
- [ ] La persona anonimizada y sus alias no aparecen en la búsqueda, en `buscarPorDocumento` ni en candidatos a duplicado; sus consentimientos quedan revocados con canal `ARCO` (TR-RN-030).
- [ ] Una persona `JURIDICA` o una solicitud sin persona enlazada da `PER: SIN_DATOS`.
- [ ] Ni `persona.cancelacion_aprobada`, ni la auditoría de la ejecución, ni los logs llevan nombre, documento, correo ni los valores borrados (TR-RNF-026); la auditoría anterior no cambia (TR-RN-028).
- [ ] Los datos del titular en la solicitud, su documento y el compilado se conservan.
- [ ] El detalle de la solicitud trae `cancelacion` con resultado, detalle, fecha e intentos por ejecutor.
- [ ] Migraciones de PER y AUD reversibles y probadas en CI contra PostgreSQL 16.
- [ ] Cobertura de dominio de `auditoria` y `personas` ≥ 70 %.
- [ ] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`; persistencia con TypeORM, sin SQL crudo nuevo.
- [ ] `npx nx run-many -t lint test -p auditoria personas notificaciones comprobantes api migrar` verde; `nx affected` verde en el CI del PR.

## Decisiones

- **Sí:** ejecutores de plataforma en proceso, con el patrón de `AportanteArco`, y `persona.cancelacion_aprobada` publicado para los productos futuros. Decisión del usuario. Hoy no hay productos: las confirmaciones asíncronas y la alerta de 24 h (TR-CA-222) llegan con el primero.
- **Sí:** se anonimizan PER y NOT, y FE informa el bloqueo legal sin tocar nada. Decisión del usuario.
- **Sí:** los datos del titular en la solicitud ARCO se conservan como evidencia. Decisión del usuario.
- **Sí:** `ejecutada_en` se pone sola cuando todos los ejecutores terminan, y el responsable responde con el flujo del 65. Decisión del usuario. La marca manual queda bloqueada en `CANCELACION` para que no se responda sin haber borrado.
- **Sí:** el número de documento anonimizado se deriva del id de la persona. Conserva la unicidad por tenant y no se puede revertir.
- **Sí:** canal de consentimiento nuevo `ARCO`. Revocar con `PRESENCIAL` o `WEB` falsearía la evidencia.
- **Sí:** se anonimizan también los alias de fusión. Guardan los datos de la persona original.
- **Sí:** NOT conserva el hash del destino en bajas y contactos inválidos. Sin él, el titular podría volver a recibir correos promocionales.
- **Sí:** solo se anonimizan mensajes creados antes de la ejecución. El correo de respuesta de la cancelación es parte de la evidencia.
- **Sí:** UI aparte en el 68b. Decisión del usuario, para no pasar el tope de 10 h.
- **No:** borrar filas. PER y NOT conservan los ids para la integridad referencial y los comprobantes.
- **No:** tocar la auditoría inmutable ni el documento de identidad (TR-RN-028).

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Muchos mensajes de un titular alargan la transacción | `UPDATE` por lotes con tope; si se pasa, el ejecutor `NOT` queda en `ERROR` y el reintento sigue desde donde quedó. |
| Un reenvío de comprobante (59) manda correo al `adquirente_correo` de un titular cancelado | Se anota como pendiente: la entrega de FE debe consultar si la persona está anonimizada; va en su propio spec. |
| `ntf.mensaje` gana un trigger de inmutabilidad en otro spec | El ejecutor `NOT` lo detecta en su prueba de integración; habría que abrir una excepción explícita para la anonimización. |
| Un producto futuro llega sin consumidor de `persona.cancelacion_aprobada` | El contrato de ejecutor y el evento quedan documentados aquí; el spec del producto los implementa. |
| Choque de letras de migración o de versión del manifiesto | Se fijan al llegar a main; el segundo sube la suya. |

## Lo que **no** entra en este spec

- UI de la cancelación (68b).
- Confirmaciones asíncronas de productos y alerta de 24 h.
- Anonimización dentro de los productos.
- Baja del usuario de SEG del titular.
- Bloqueo del reenvío de comprobantes al titular cancelado.
- Borrado de auditoría o del documento de la solicitud.

Cada uno, si llega, va en su propio spec.
