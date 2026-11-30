# SPEC 56 — Facturación electrónica: calendario de reintentos de envío hasta el plazo y alerta a 24 h del vencimiento

> **Status:** Implementado
> **Depends on:** SPEC 52, SPEC 44, SPEC 09
> **Date:** 2026-11-28
> **Objective:** Agregar a `libs/plataforma/comprobantes` la tabla `fe.reintento_envio` y un barrido por minuto en el worker, que vuelven a enviar los comprobantes que quedaron en `PENDIENTE_ENVIO` a los 1, 5, 15 y 60 min y después cada hora, y que publican `cpe.envio_por_vencer` una sola vez a 24 h del plazo, con un error crítico en Sentry y un correo a los propietarios del tenant (TR-RF-060, primera parte).

## Por qué existe este spec

Fila 56 de `docs/roadmap-specs.md` (R2-08: TR-RF-060). Contexto: `docs/spec-context/tr-fe/fe-contingencia-monitor.md`, parte A. El 52 reintenta 3 veces con backoff y, si se agotan los intentos, deja el comprobante en `PENDIENTE_ENVIO` sin ningún trabajo en BullMQ: nadie lo vuelve a mirar. TR-RNF-105 pide cero comprobantes vencidos aunque SUNAT esté caído 6 h.

Por decisión del usuario, TR-RF-060 se parte en dos. Este spec trae el calendario, el plazo y la alerta. El circuito compartido en Redis y `getStatusCdr` (para el `1033` y el CDR que falte) van en el 56b.

Lo que hay en el código hoy (revisado al redactar):

- `cola-envios.ts`: `fe-envios`, `INTENTOS_ENVIO_FE = 3`, backoff exponencial desde 5 s, `jobId = comprobanteId`, `removeOnComplete` y `removeOnFail`.
- `EnviarComprobante.procesar`:
  - con `ERROR_TECNICO` (y `EN_PROCESO`) lanza `ErrorTecnicoPseError` salvo en el último intento;
  - `CREDENCIAL_INVALIDA` y `NO_ENVIADO` registran el intento y terminan sin reintento;
  - descarta lo que no está `PENDIENTE_ENVIO` y las boletas `RESUMEN`.
- `fe.envio` cuenta los intentos por comprobante (`siguienteIntento = MAX + 1`).
- Barridos: `tarea-programaciones.ts` usa `upsertJobScheduler` con `every`. La lectura entre tenants va por una función `SECURITY DEFINER` con dueño `org_lector` (`ntf.programaciones_atrasadas`, `01t`).
- Parámetros FE en el manifiesto: `plat.fe.dias_aviso_certificado` y `plat.fe.boleta_monto_identificacion`. No hay plazo de envío.
- Avisos de NOT (44): `EVENTOS_AVISADOS` y `EnvioAvisos.aPropietarios` mandan un TRANSACCIONAL a cada propietario del tenant.
- Sentry: `REPORTADOR_ERRORES` (kernel-infra), implementado en `observabilidad`.
- Última letra de migración: `02b`. Este spec propone `02f` (FE) y `02g` (NOT); el 54 toma `02c` y el 59 toma `02d` y `02e`.

## Alcance

**Entra:**

- **Tabla `fe.reintento_envio`**, una fila por comprobante pendiente, con el calendario.
- **Cuándo entra un comprobante al calendario.** `EnviarComprobante` hace un upsert de la fila en la misma transacción que registra el intento, cuando el resultado no es final:
  - `ERROR_TECNICO` en el último intento del trabajo;
  - `CREDENCIAL_INVALIDA`;
  - `NO_ENVIADO` (emisor no habilitado, sin adaptador, datos incompletos).

  Las boletas `RESUMEN` no entran: las cubre el 55.
- **Calendario** (`domain/reintento/calendario-reintentos.ts`):
  - `ERROR_TECNICO`: a los 1, 5, 15 y 60 min del último intento y después cada 60 min;
  - `CREDENCIAL_INVALIDA` y `NO_ENVIADO`: cada 60 min desde el primero, porque piden que el administrador corrija la configuración.
- **Barrido** `BarrerReintentosEnvio`, cada minuto con `upsertJobScheduler` (`FE_REINTENTOS_CADA_MS`, 60 000 por defecto):
  1. Lee hasta 500 filas `PENDIENTE` con `proximo_intento_en <= now()` por la función `fe.reintentos_debidos`, de todos los tenants.
  2. Encola cada una en `fe-envios` con `jobId = ${comprobanteId}-r${intentos}` y un solo intento de trabajo: el calendario reemplaza al backoff.
  3. El procesador ya descarta lo que no está `PENDIENTE_ENVIO`, así que un encolado de más no envía dos veces.
- **Al llegar una respuesta final** (aceptado, aceptado con observaciones o rechazado), `EnviarComprobante` marca la fila `RESUELTO` en la misma transacción.
- **Plazo de envío:**
  - `vence_envio_en` es el fin del día (America/Lima) de `fecha_emision + plat.fe.plazo_envio_dias`;
  - parámetro nuevo `plat.fe.plazo_envio_dias`, alcance EMPRESA, 3 por defecto;
  - el valor se verifica contra la norma vigente de SUNAT antes de producción.
- **Pasado el plazo**, el calendario sigue cada hora (SUNAT decide si lo acepta) y la fila queda con `vencido = true` para el monitor (57). Cuando la fila pasa a vencida, sale una sola vez el log crítico `fe.envio.plazo_vencido` a Sentry.
- **Alerta a 24 h** (TR-CA-154). El mismo barrido toma las filas `PENDIENTE` con `vence_envio_en - 24 h <= now()` y `alertado_en` nulo, y en una transacción por fila:
  1. marca `alertado_en`;
  2. publica `cpe.envio_por_vencer` por outbox, sin datos del adquirente;
  3. reporta un error crítico a Sentry con `REPORTADOR_ERRORES`, con el tenant, el comprobante y la serie-número.
- **Correo de la alerta.** NOT suma `cpe.envio_por_vencer` a `EVENTOS_AVISADOS` y lo manda a los propietarios del tenant con la plantilla base nueva `CPE_ENVIO_POR_VENCER` (patrón del 44). El ticket P2 lo consumirá TR-SOP en R3.
- **Evento `cpe.envio_por_vencer`** con esquema registrado en `registrarEsquemasFe`:
  - carga `{ comprobante_id, tipo, serie, numero, fecha_emision, vence_envio_en, intentos, ultimo_resultado }`;
  - clave de aviso por `event_id`.
- **Métricas OTel:** gauges `fe.reintentos.pendientes` y `fe.reintentos.vencidos`, como `registrarMetricasOutbox`. Cuentan con la función `fe.reintentos_conteo()`, que cruza tenants y solo devuelve cuentas.
- Manifiesto PLAT: el parámetro `plat.fe.plazo_envio_dias`.
- Migraciones con inverso y prueba SQL: `db/02f_fe_reintentos.sql` y `db/02g_not_aviso_envio_por_vencer.sql`.

**No entra (specs futuros):**

- Circuito compartido en Redis (50 % de fallos en 5 min, abierto 5 min, SEMIABIERTO) y `getStatusCdr` para el `1033` y el CDR que falte (spec 56b).
- Reenvío manual de un pendiente desde el monitor y su vista (specs 57 y 58).
- Ticket P2 automático (TR-SOP, R3) y alertas de negocio de TR-OBS (R3-10).
- Conciliación diaria emitidos contra CDR (TR-RNF-104), en el 57.
- Reintento de boletas `RESUMEN`, que van en el resumen diario (55).

## Base de código reutilizada

| Pieza | Qué se hace |
| --- | --- |
| `EnviarComprobante`, `cola-envios.ts` (52) | El procesador suma el upsert y la resolución de la fila; la cola acepta trabajos de un intento. |
| `RepositorioEnvios` (52) | Sin cambios: `fe.envio` sigue contando los intentos por comprobante. |
| `BarrerProgramacionesAtrasadas`, `ntf.programaciones_atrasadas` (45) | Patrón del barrido entre tenants con función `SECURITY DEFINER` y dueño `org_lector`. |
| `tarea-programaciones.ts` (45) | Patrón de `upsertJobScheduler` con `every`. |
| `EnvioAvisos`, `EVENTOS_AVISADOS` (44) | El correo a los propietarios. |
| `ParametroPort` (09), `dias-aviso.parametros.ts` (49) | Lectura del plazo por empresa. |
| `registrarMetricasOutbox` (21) | Patrón de las métricas. |

## Modelo de datos

### Migración `db/02f_fe_reintentos.sql` (+ `db/rollback/…`, `db/tests/…`)

```sql
CREATE TABLE fe.reintento_envio (
  comprobante_id      uuid PRIMARY KEY REFERENCES fe.comprobante(id),
  tenant_id           uuid NOT NULL,
  estado              varchar(10) NOT NULL CHECK (estado IN ('PENDIENTE','RESUELTO')),
  intentos            smallint NOT NULL CHECK (intentos >= 1),
  ultimo_resultado    varchar(26) NOT NULL CHECK (ultimo_resultado IN ('ERROR_TECNICO','CREDENCIAL_INVALIDA','NO_ENVIADO')),
  proximo_intento_en  timestamptz NOT NULL,
  vence_envio_en      timestamptz NOT NULL,
  vencido             boolean NOT NULL DEFAULT false,
  alertado_en         timestamptz,
  version             integer NOT NULL DEFAULT 1,
  creado_en           timestamptz NOT NULL DEFAULT now(),
  modificado_en       timestamptz
);
CREATE INDEX ix_reintento_debido ON fe.reintento_envio (proximo_intento_en) WHERE estado = 'PENDIENTE';
CREATE INDEX ix_reintento_alerta ON fe.reintento_envio (vence_envio_en) WHERE estado = 'PENDIENTE' AND alertado_en IS NULL;

CREATE FUNCTION fe.reintentos_debidos(p_ahora timestamptz, p_limite integer)
RETURNS TABLE (comprobante_id uuid, tenant_id uuid, intentos smallint)
LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path = fe, pg_temp AS $$ … $$;
-- y fe.reintentos_por_alertar(p_ahora, p_limite) con la misma forma.
-- y fe.reintentos_conteo() RETURNS TABLE (pendientes bigint, vencidos bigint), solo para los gauges.
```

- RLS `ENABLE + FORCE` por `app.tenant_id` y `REVOKE` a `anon, authenticated`. Las funciones tienen dueño `org_lector` con `SELECT` y política de lectura, como `01t`.
- No se borra: `RESUELTO` es terminal y un trigger rechaza `DELETE` y la vuelta de `RESUELTO` a `PENDIENTE`.
- Inverso: borra las funciones y la tabla. Se niega si hay filas `PENDIENTE`.
- Prueba SQL:
  - la función devuelve solo filas debidas y `PENDIENTE`, de dos tenants;
  - `DELETE` falla y `RESUELTO → PENDIENTE` falla;
  - aislamiento con dos `app.tenant_id` en lecturas directas.

### Migración `db/02g_not_aviso_envio_por_vencer.sql`

Semilla de la plantilla base `CPE_ENVIO_POR_VENCER` (CORREO, `es`), con las variables `tenant`, `serie_numero`, `tipo`, `fecha_emision`, `vence_envio_en` e `intentos`, como `01s`. Inverso: la borra y se niega si tiene personalizaciones.

### Dominio de FE (`libs/plataforma/comprobantes/src/domain/`)

- `reintento/reintento-envio.ts`: agregado `ReintentoEnvio` con `registrarFallo(resultado, ahora)`, `resolver(ahora)`, `marcarAlertado(ahora)` y `debeAlertar(ahora)`. Lleva `version` para el bloqueo optimista.
- `reintento/calendario-reintentos.ts`:
  - `ESPERAS_ERROR_TECNICO_MIN = [1, 5, 15, 60]` y `ESPERA_HORARIA_MIN = 60`;
  - `proximoIntento(resultado, intentosEnCalendario, ahora)`.
- `reintento/plazo-envio.ts`: `venceEnvioEn(fechaEmision, plazoDias, zona)` y `ANTICIPACION_ALERTA_HORAS = 24`.
- `eventos-fe.ts`: `envioPorVencer: 'cpe.envio_por_vencer'`.

### Aplicación, infraestructura y composición

- `application/barrer-reintentos-envio.ts`: `BarrerReintentosEnvio.ejecutar()` encola los debidos y procesa las alertas, con `LIMITE_BARRIDO = 500`.
- `application/ports/repositorio-reintentos.ts`: `porComprobante`, `guardar` (upsert con `version`), `debidos(ahora, limite)` y `porAlertar(ahora, limite)`.
- `application/ports/plazo-envio.ts`: `PlazoEnvio.dias(empresaId)` sobre `ParametroPort`.
- `application/enviar-comprobante.ts`:
  - el fallo no final hace upsert del reintento;
  - la respuesta final lo resuelve;
  - el trabajo del barrido trae `origen: 'CALENDARIO'` y no relanza `ErrorTecnicoPseError`, porque el calendario fija la siguiente espera.
- `infrastructure/typeorm/`: `ReintentoEnvioEntidad` y `RepositorioReintentosTypeOrm`. `debidos` y `porAlertar` llaman a las funciones con `manager.query`: SQL crudo justificado, porque es una función de base de datos que cruza tenants.
- `infrastructure/bullmq/cola-envios.ts`: `encolarDelCalendario(trabajo)` con `attempts: 1`.
- `infrastructure/metricas-reintentos.ts`: los dos gauges.
- `apps/worker/src/envios-fe/tarea-reintentos-fe.ts`: el scheduler y el procesador del barrido. `FE_REINTENTOS_CADA_MS` en `config/env.ts`.
- NOT: `EVENTOS_AVISADOS.cpeEnvioPorVencer`, `CODIGOS_AVISO.cpeEnvioPorVencer`, la carga tipada y el consumidor con `aPropietarios`. NOT solo lee la carga del evento, sin importar de `fe`.
- Logs: comprobante, serie-número, intentos, resultado y espera. Nunca datos del adquirente.

## Plan de implementación

1. **Migración `02f`** con funciones, trigger, inverso y prueba SQL.
2. **Dominio.** `ReintentoEnvio`, calendario, plazo y evento con esquema. Pruebas:
   - las esperas 1, 5, 15, 60, 60… del `ERROR_TECNICO`;
   - 60 min fijos para `CREDENCIAL_INVALIDA` y `NO_ENVIADO`;
   - `vence_envio_en` al fin del día de Lima;
   - la alerta sale una sola vez;
   - `RESUELTO` no vuelve a `PENDIENTE`.
3. **Parámetro y repositorio.** `plat.fe.plazo_envio_dias` en el manifiesto, `PlazoEnvio`, entidad y repositorio. Integración contra PGlite de `debidos` y `porAlertar`, con dos tenants.
4. **Procesador.** Upsert en el fallo, resolución en la respuesta final y trabajo de un intento. Integración con el simulador:
   - error técnico agotado → fila `PENDIENTE` con `proximo_intento_en = +1 min`;
   - aceptado al reintento → `RESUELTO` y `cpe.aceptado`;
   - credencial inválida → cada 60 min;
   - boleta `RESUMEN` sin fila.
5. **Barrido y alerta.** `BarrerReintentosEnvio`, scheduler, métricas y Sentry. Integración:
   - TR-CA-153 con el simulador caído y 140 pendientes;
   - TR-CA-154;
   - doble barrido sin doble envío;
   - pasado el plazo, `vencido` y el log crítico.
6. **Correo de la alerta.** Migración `02g`, el consumidor de NOT y sus pruebas: un correo por propietario, y el evento repetido no duplica.
7. **Cierre.** `code-simplifier` sobre los archivos tocados; `pnpm db:up:remoto`; `npx nx run-many -t lint test -p comprobantes notificaciones worker migrar`.

## Criterios de aceptación

- [ ] Un comprobante que agota los 3 intentos del 52 con `ERROR_TECNICO` queda con una fila `PENDIENTE` en `fe.reintento_envio` y se reintenta a los 1, 5, 15 y 60 min, y después cada hora.
- [ ] `CREDENCIAL_INVALIDA` y `NO_ENVIADO` entran al calendario con reintento cada 60 min.
- [ ] TR-CA-153: con el simulador en error técnico durante 2 h y 140 comprobantes en cola, al volver el simulador los 140 quedan en estado final y sus filas `RESUELTO`.
- [ ] TR-CA-154: un comprobante pendiente a 24 h de `vence_envio_en` publica `cpe.envio_por_vencer` una sola vez, reporta un error crítico a Sentry y NOT manda `CPE_ENVIO_POR_VENCER` a cada propietario del tenant.
- [ ] Dos barridos seguidos, o un barrido más el trabajo original, no envían dos veces el mismo comprobante a SUNAT.
- [ ] Pasado `vence_envio_en`, el comprobante se sigue reintentando cada hora, la fila queda `vencido = true` y el log crítico `fe.envio.plazo_vencido` sale una sola vez.
- [ ] `vence_envio_en` se calcula con `plat.fe.plazo_envio_dias` de la empresa (3 por defecto) al fin del día de America/Lima. Cambiar el parámetro cambia el plazo de los comprobantes que entran después.
- [ ] Las boletas `RESUMEN` no entran al calendario.
- [ ] Una respuesta final deja la fila `RESUELTO`. `fe.reintento_envio` no admite `DELETE` ni la vuelta a `PENDIENTE` (prueba SQL).
- [ ] La función `fe.reintentos_debidos` cruza tenants solo para leer ids, y el procesador relee cada comprobante con el contexto del tenant y la RLS (TR-RNF-010).
- [ ] `cpe.envio_por_vencer` tiene esquema registrado y no lleva datos del adquirente (TR-RNF-026).
- [ ] Los gauges `fe.reintentos.pendientes` y `fe.reintentos.vencidos` se publican.
- [ ] Migraciones `02f_fe_reintentos` y `02g_not_aviso_envio_por_vencer` reversibles y probadas en CI contra PostgreSQL 16.
- [ ] Cobertura de dominio de `comprobantes` ≥ 70 %.
- [ ] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`; persistencia con TypeORM, y el único SQL crudo son las tres funciones (`reintentos_debidos`, `reintentos_por_alertar` y `reintentos_conteo`), con la razón en este spec.
- [ ] `npx nx run-many -t lint test -p comprobantes notificaciones worker migrar` verde; `nx affected` verde en el CI del PR.

## Decisiones

- **Sí:** TR-RF-060 partido en 56 y 56b. Decisión del usuario. Con las cuatro áreas eran 11-13 h. Este spec trae calendario, plazo y alerta; el 56b, circuito y `getStatusCdr`.
- **Sí:** tabla `fe.reintento_envio` con un barrido por minuto. Decisión del usuario. El calendario sobrevive a la pérdida de Redis (TR-RNF-105) y no abre el trigger que protege `fe.comprobante`. El monitor (57) la lee.
- **No:** columnas de reintento en `fe.comprobante`. Habría que ampliar las columnas mutables de `fe.proteger_comprobante`.
- **No:** calendario solo con trabajos diferidos de BullMQ. Si Redis se pierde, los pendientes quedan sin reintento.
- **Sí:** el calendario del SRS (1, 5, 15, 60 min y luego cada hora), no el «máximo 5» de T-S3, que queda desactualizado.
- **Sí:** `CREDENCIAL_INVALIDA` y `NO_ENVIADO` también entran, cada hora. Decisión del usuario. El administrador puede corregir la configuración, y sin calendario vencerían en silencio.
- **Sí:** se sigue reintentando pasado el plazo, con la marca `vencido`. Cero perdidos (TR-RNF-104): SUNAT decide si lo acepta y el encargado lo ve en el monitor.
- **Sí:** alerta con evento, error crítico en Sentry y correo a los propietarios por NOT. Decisión del usuario. TR-SOP llega en R3 y consumirá el mismo evento para el ticket P2.
- **Sí:** NOT consume `cpe.envio_por_vencer` con el patrón del 44, sin importar de `fe`. La carga trae todo lo que el correo necesita.
- **Sí:** plazo por parámetro de empresa, 3 días por defecto, a verificar contra la norma vigente antes de producción. TR-RN-020 dice «verificar plazos vigentes» y TR-CA-154 se prueba con el parámetro, no con un número fijo.
- **Sí:** el trabajo del calendario tiene un solo intento. Si no, el backoff de BullMQ se sumaría al calendario y lo desordenaría.
- **Sí:** función `SECURITY DEFINER` para leer los debidos de todos los tenants. Es el patrón del 45 y devuelve solo ids; el envío relee con la RLS.
- **Sí:** una tercera función, `fe.reintentos_conteo()`, para los gauges. Decisión del usuario al implementar: con RLS FORCE y funciones con límite no hay otra forma de contar exacto entre tenants; solo devuelve cuentas.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Plazo real de SUNAT distinto de 3 días | Es un parámetro. Se verifica contra la norma vigente antes de producción y se anota en `docs/ops/supabase-ambientes.md`. |
| Un `1033` (ya registrado) se reintenta cada hora sin fin hasta el 56b | Queda visible como `ERROR_TECNICO` en `fe.envio`. El 56b lo resuelve con `getStatusCdr`. |
| Muchos pendientes tras una caída larga saturan SUNAT al volver | Límite de 500 por barrido y concurrencia 4 del worker. El circuito compartido llega en el 56b. |
| Choque con el 54 y el 59 en `enviar-comprobante.ts`, `eventos-fe.ts` y el manifiesto | Va después del 59 en el mismo frente. Se rebasa sobre los PR que lleguen antes. |

## Ejecución en paralelo (worktree)

- Va en el frente A, en un worktree propio (`spec-56-fe-reintentos-contingencia`), después del 59 y en paralelo con el 54 (frente B).
- Archivos compartidos con el 54:
  - `enviar-comprobante.ts`: solo lo cambia este spec; las notas del 54 pasan por el mismo procesador sin tocarlo;
  - `eventos-fe.ts`, `event-schemas.ts` y `plat.manifiesto.json`: entradas distintas;
  - letras de migración: `02c` en el 54, `02f` y `02g` aquí.
- El segundo PR se rebasa sobre el primero.

## Lo que **no** entra en este spec

- Circuito compartido y `getStatusCdr` (spec 56b).
- Reenvío manual y monitor (specs 57 y 58).
- Ticket P2 y alertas de negocio (R3).
- Conciliación diaria emitidos contra CDR (spec 57).

Cada uno, si llega, va en su propio spec.
