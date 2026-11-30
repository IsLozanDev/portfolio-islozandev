# SPEC 56b — Facturación electrónica: circuito de envío compartido en Redis y consulta del CDR con getStatusCdr

> **Status:** Implementado
> **Depends on:** SPEC 56, SPEC 51c
> **Date:** 2026-11-28
> **Objective:** Agregar a `libs/plataforma/comprobantes` un circuito por proveedor y ambiente en Redis, compartido por todos los workers, que se abre con el 50 % de fallos técnicos en 5 min y pausa los envíos 5 min, y `PseOsePort.consultarCdr` (`getStatusCdr` de SUNAT), que resuelve el `1033` y recupera el CDR que faltó (TR-RF-060, segunda parte).

## Por qué existe este spec

Fila 56 de `docs/roadmap-specs.md`, partida en dos por decisión del usuario (2026-11-28). El 56 trae el calendario, el plazo y la alerta. Este trae las dos piezas que quedaban de TR-RF-060 y de los riesgos del 52:

- El breaker actual vive en memoria, uno por instancia del adaptador. Abre con 5 fallos seguidos y queda abierto 30 s, y con varios workers cada uno abre por su cuenta.
- El `1033` («ya fue registrado») sale cuando el worker cayó entre el `sendBill` y la transacción. Hoy se trata como `ERROR_TECNICO` y se reintentaría sin fin.
- Si ARC falló después de la respuesta, el comprobante queda en estado final con `cdr_archivo_id` nulo (52).

Lo que hay en el código hoy (revisado al redactar):

- `infrastructure/pse/circuit-breaker.ts`: clase propia (`UMBRAL_FALLOS = 5`, `APERTURA_MS = 30_000`), en memoria y una por adaptador. Hay tres copias del mismo breaker (IDN, NOT y FE). Solo los errores técnicos cuentan.
- `pse/sunat/pse.sunat.ts`:
  - `TIMEOUT_SUNAT_MS = 15_000` y solo `urn:sendBill`;
  - un circuito abierto devuelve `ERROR_TECNICO` con `CIRCUITO_ABIERTO`;
  - `codigos-sunat.ts` manda del 100 al 1999 (salvo los de credencial) a `ERROR_TECNICO`, y el `1033` entra ahí.
- No existe `getStatus` ni `getStatusCdr`. El servicio de consulta de SUNAT (`billConsultService`) solo existe en producción, no en la beta.
- Redis: `crearClienteRedis` (seguridad), que reutiliza `parametros`.
- El trigger `fe.proteger_comprobante` (`01x`) rechaza todo cambio en un estado final, también el de `cdr_archivo_id`.
- Este spec propone la letra de migración `02h`.

## Alcance

**Entra:**

- **Circuito compartido** `CircuitoEnvioRedis`, que vive en la infraestructura del adaptador y es uno por proveedor y ambiente (`fe:circuito:SUNAT:BETA`, `fe:circuito:SUNAT:PRODUCCION`):
  - Ventana de 5 min en baldes de 1 min con contadores de envíos y fallos técnicos (`INCR` con expiración).
  - Se abre cuando, en la ventana, hay al menos 10 envíos y la mitad o más fallaron técnicamente.
  - Abierto 5 min. Después pasa a `SEMIABIERTO` y deja pasar un solo envío de prueba, tomado con `SET NX` de vida corta. Si la prueba sale bien vuelve a `CERRADO`; si falla, vuelve a `ABIERTO` otros 5 min.
  - Con el circuito abierto, el adaptador no llama a SUNAT y responde `ERROR_TECNICO` con `CIRCUITO_ABIERTO`. Se registra el intento y el calendario del 56 sigue.
  - Los rechazos de validación, las credenciales inválidas y los `NO_ENVIADO` no cuentan como fallo.
  - Si Redis no responde, el circuito se comporta como `CERRADO` y queda el log `fe.circuito.redis_no_disponible`. La venta nunca se bloquea (TR-RNF-007).
- **El breaker en memoria se queda** como protección por llamada, sin cambios.
- **Cambios de estado del circuito:** logs `fe.circuito.abierto` y `fe.circuito.cerrado` y el gauge `fe.circuito.estado` por proveedor y ambiente. No son eventos de outbox, porque no tienen tenant.
- **`PseOsePort.consultarCdr(credenciales, consulta)`**, con `consulta = { ruc, tipo, serie, numero }`:
  - Adaptador SUNAT con `getStatusCdr` contra `billConsultService` y las mismas credenciales SOL.
  - Devuelve `RespuestaPse`: `ACEPTADO` o `RECHAZADO` con el CDR, `NO_EXISTE`, o `ERROR_TECNICO`.
  - Para emisores en beta (`VERIFICADO`) responde `CONSULTA_NO_DISPONIBLE` sin llamar a SUNAT.
  - El mapeo de los códigos de `statusCdr` se confirma con el manual vigente de SUNAT al implementar y queda en `codigos-consulta-sunat.ts`.
  - `PseSimulador` suma `TOKEN_SIMULAR_YA_REGISTRADO` (el envío responde `1033`) y responde a la consulta con un CDR ficticio.
- **`YA_REGISTRADO` en `RESULTADOS_PSE`.** El adaptador SUNAT lo devuelve para el `1033`.
- **Qué hace `EnviarComprobante` con `YA_REGISTRADO`:** registra el intento y llama enseguida a `consultarCdr`.

  | Respuesta de la consulta | Qué pasa |
  | --- | --- |
  | `ACEPTADO` o `RECHAZADO` | Se registra como respuesta final, con el CDR en ARC, el evento y la fila del 56 `RESUELTO`. |
  | `NO_EXISTE` | El comprobante vuelve al calendario como `ERROR_TECNICO`. |
  | `ERROR_TECNICO` o `CONSULTA_NO_DISPONIBLE` | El comprobante queda en el calendario con resultado `YA_REGISTRADO`. |

- **Recuperación del CDR que falta.** El barrido del 56 suma una tarea que toma hasta 100 comprobantes en estado final con `cdr_archivo_id` nulo y respondidos hace más de 10 min, consulta su CDR y lo guarda en ARC:
  - el trigger deja pasar `cdr_archivo_id` y `xml_archivo_id` de `NULL` a un valor, y nada más;
  - si la consulta no devuelve CDR, se vuelve a intentar en el siguiente barrido horario, sin fin y con log de advertencia.
- **`fe.envio.resultado` y `fe.reintento_envio.ultimo_resultado`** suman `YA_REGISTRADO`, y `fe.envio` suma `CONSULTA_CDR`, para registrar las consultas como intentos.
- Migración con inverso y prueba SQL: `db/02h_fe_consulta_cdr.sql`.

**No entra (specs futuros):**

- Mover los tres breakers en memoria (IDN, NOT y FE) a `kernel-infra`. Va en su propio spec técnico.
- Humo real de `getStatusCdr`: el servicio solo existe en producción. Queda para el primer emisor en `PRODUCCION`, en los pendientes de staging.
- Monitor, reenvío manual y conciliación diaria (specs 57 y 58).
- `getStatus` por ticket para resúmenes y bajas (spec 55).

## Base de código reutilizada

| Pieza | Qué se hace |
| --- | --- |
| `PseSunat`, `sobre-send-bill.ts`, `codigos-sunat.ts` (51c) | Suman `consultarCdr`, su sobre SOAP y el mapeo del `1033`. |
| `circuit-breaker.ts` (51c) | Se queda como está; el circuito compartido se suma por fuera. |
| `crearClienteRedis` (seguridad), `parametros.module.ts` | Mismo cliente y mismo patrón de cierre. |
| `EnviarComprobante`, `ArchivosCpe` (52) | Rama `YA_REGISTRADO` y guardado del CDR recuperado. |
| `BarrerReintentosEnvio`, `fe.reintento_envio` (56) | Suma la tarea del CDR que falta y el resultado `YA_REGISTRADO`. |

## Modelo de datos

### Migración `db/02h_fe_consulta_cdr.sql` (+ `db/rollback/…`, `db/tests/…`)

- `fe.envio.resultado` suma `YA_REGISTRADO` y `CONSULTA_CDR` al `CHECK`.
- `fe.reintento_envio.ultimo_resultado` suma `YA_REGISTRADO`.
- `fe.proteger_comprobante`: en un estado final solo deja cambiar `cdr_archivo_id` y `xml_archivo_id` de `NULL` a un valor, junto con `version` y `modificado_en`.
- Función `fe.comprobantes_sin_cdr(p_antes, p_limite)` `SECURITY DEFINER` con dueño `org_lector`, como `fe.reintentos_debidos`.
- Inverso: restaura los `CHECK` y el trigger de `01x` y `02f`. Se niega si hay filas con los resultados nuevos.
- Prueba SQL:
  - un `ACEPTADO` con `cdr_archivo_id` nulo acepta el valor una vez;
  - cambiarlo de un valor a otro falla;
  - cualquier otra columna de un estado final sigue fallando.

### Dominio (`libs/plataforma/comprobantes/src/domain/`)

- `respuesta-pse.ts`: `RESULTADOS_PSE` suma `YA_REGISTRADO`, `NO_EXISTE` y `CONSULTA_NO_DISPONIBLE`. Los dos últimos solo salen de `consultarCdr`.
- `comprobante/comprobante.ts`: `adjuntarCdrRecuperado(cdrArchivoId, ahora)`, solo en estado final y con `cdr_archivo_id` nulo.
- `envio/circuito.ts`: `ESTADOS_CIRCUITO` (`CERRADO`, `ABIERTO`, `SEMIABIERTO`), `VENTANA_CIRCUITO_MIN = 5`, `APERTURA_CIRCUITO_MIN = 5`, `MINIMO_ENVIOS_CIRCUITO = 10` y `UMBRAL_FALLOS_CIRCUITO = 0.5`. La decisión es una función pura: `estadoSiguiente(contadores, estadoActual, ahora)`.

### Aplicación, infraestructura y composición

- `application/ports/pse-ose.port.ts`: `consultarCdr(credenciales, consulta): Promise<RespuestaPse>`.
- `application/ports/circuito-envio.ts`: `CircuitoEnvio.permitir(proveedor, ambiente)` y `registrar(proveedor, ambiente, fueFalloTecnico)`.
- `application/enviar-comprobante.ts`: la rama `YA_REGISTRADO`.
- `application/recuperar-cdr-faltante.ts` (`RecuperarCdrFaltante`), llamado por el barrido del 56.
- `infrastructure/redis/circuito-envio.redis.ts`, con claves de expiración corta y sin datos del tenant.
- `infrastructure/pse/sunat/sobre-get-status-cdr.ts` y `codigos-consulta-sunat.ts`. La URL de `billConsultService` va en la lista de URLs permitidas del 51c.
- `infrastructure/pse/simulador/pse.simulador.ts`: el `1033` simulado y la consulta.
- `ComprobantesModule.registerEnvios` recibe `redisUrl` (ya lo tiene) y abre el cliente del circuito con su cierre.

## Plan de implementación

1. **Dominio del circuito.** `estadoSiguiente` con pruebas:
   - menos de 10 envíos no abre;
   - 50 % de fallos en la ventana abre;
   - a los 5 min pasa a `SEMIABIERTO`;
   - la prueba buena cierra y la mala reabre;
   - los rechazos no cuentan.
2. **Circuito en Redis.** Adaptador y envoltura del adaptador SUNAT. Integración con Redis local:
   - dos instancias comparten el estado;
   - una sola prueba en `SEMIABIERTO`;
   - Redis caído → `CERRADO` y log.
3. **Consulta del CDR.** `consultarCdr` en el puerto, el sobre SOAP (confirmar la forma del servicio con el manual de SUNAT), el mapeo, el simulador y `CONSULTA_NO_DISPONIBLE` en beta. Pruebas del sobre y del mapeo.
4. **Migración `02h`** con inverso y prueba SQL.
5. **`YA_REGISTRADO` y CDR faltante.** Rama en `EnviarComprobante`, `adjuntarCdrRecuperado`, `RecuperarCdrFaltante` y la tarea en el barrido. Integración con el simulador:
   - `1033` → consulta → `ACEPTADO` con CDR y `cpe.aceptado` una vez;
   - `NO_EXISTE` → al calendario;
   - estado final sin CDR → CDR recuperado.
6. **Cierre.** `code-simplifier` sobre los archivos tocados; `pnpm db:up:remoto`; `npx nx run-many -t lint test -p comprobantes worker migrar`.

## Criterios de aceptación

- [ ] Con 10 envíos o más en 5 min y la mitad o más con error técnico, el circuito de ese proveedor y ambiente se abre en todos los workers, y durante 5 min ningún worker llama a SUNAT.
- [ ] A los 5 min, el circuito pasa a `SEMIABIERTO` y deja pasar un solo envío de prueba. Si sale bien se cierra; si falla, se reabre 5 min.
- [ ] Un rechazo de validación, una credencial inválida o un `NO_ENVIADO` no cuentan como fallo del circuito.
- [ ] Con el circuito abierto, el intento queda como `ERROR_TECNICO` con `CIRCUITO_ABIERTO` y el comprobante sigue en el calendario del 56. La emisión de los productos no se bloquea (TR-RNF-007).
- [ ] Con Redis caído, el circuito se comporta como `CERRADO` y queda el log `fe.circuito.redis_no_disponible`.
- [ ] Un `1033` en el envío lleva a `consultarCdr`. Con respuesta `ACEPTADO`, el comprobante queda `ACEPTADO` con el CDR en ARC y `cpe.aceptado` se publica una sola vez.
- [ ] Con `NO_EXISTE`, el comprobante vuelve al calendario como `ERROR_TECNICO`.
- [ ] Un emisor en beta no llama a `billConsultService`: responde `CONSULTA_NO_DISPONIBLE` y el comprobante sigue en el calendario como `YA_REGISTRADO`.
- [ ] Un comprobante en estado final con `cdr_archivo_id` nulo recibe su CDR en el barrido. El trigger acepta solo ese cambio, de `NULL` a un valor (prueba SQL).
- [ ] Los logs del circuito y de la consulta no llevan credenciales, el XML, el CDR ni datos del adquirente (TR-RNF-026).
- [ ] Migración `02h_fe_consulta_cdr` reversible y probada en CI contra PostgreSQL 16.
- [ ] Cobertura de dominio de `comprobantes` ≥ 70 %.
- [ ] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`; persistencia con TypeORM, y el único SQL crudo es la función `fe.comprobantes_sin_cdr`.
- [ ] `npx nx run-many -t lint test -p comprobantes worker migrar` verde; `nx affected` verde en el CI del PR.

## Decisiones

- **Sí:** spec aparte del 56. Decisión del usuario. Con todo junto, TR-RF-060 pasaba el tope de 10 h.
- **Sí:** circuito en Redis por proveedor y ambiente, compartido por los workers, con los umbrales del SRS. Decisión del usuario. El breaker en memoria abre por instancia y no ve la caída de SUNAT en conjunto.
- **Sí:** el breaker en memoria se queda como protección por llamada. Quitarlo cambiaría el comportamiento del 51c sin necesidad.
- **Sí:** mínimo de 10 envíos en la ventana para abrir. Sin mínimo, 1 fallo de 2 envíos abriría el circuito de todos los tenants. El SRS no fija el mínimo.
- **Sí:** con Redis caído, el circuito queda cerrado. Un fallo de Redis no puede parar la facturación; el breaker en memoria sigue protegiendo.
- **Sí:** `getStatusCdr` entra, probado con el simulador y con pruebas del sobre. Decisión del usuario. El servicio solo existe en producción, así que el humo real queda pendiente para el primer emisor en `PRODUCCION`.
- **Sí:** `YA_REGISTRADO` como resultado propio. El `1033` no es un error técnico: el comprobante sí llegó y hay que preguntar cómo quedó.
- **Sí:** el trigger deja completar `cdr_archivo_id` y `xml_archivo_id` de `NULL` a un valor en un estado final. Es la única excepción a TR-RN-022 y no cambia nada tributario: el estado y el hash ya estaban.
- **No:** mover los tres breakers a `kernel-infra` aquí. Es un cambio técnico transversal y va en su propio spec.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| La forma de `getStatusCdr` o sus códigos difieren de lo asumido | Se confirma con el manual vigente de SUNAT al implementar; queda encapsulada en el adaptador y en `codigos-consulta-sunat.ts`. |
| Sin humo real de la consulta hasta producción | Pruebas del sobre con un XML de respuesta de referencia; anotado en los pendientes de staging. |
| Un circuito abierto por un emisor con problemas afecta a los demás del mismo proveedor | Solo cuentan los errores técnicos (red, timeout, 5xx), que son de SUNAT, no del emisor. |
| Choque con el 56 en `enviar-comprobante.ts` y el barrido | Va en serie después del 56, en el mismo frente. |

## Lo que **no** entra en este spec

- Breakers unificados en `kernel-infra`.
- Humo real de `getStatusCdr`.
- Monitor, reenvío manual y conciliación (specs 57 y 58).
- `getStatus` por ticket (spec 55).

Cada uno, si llega, va en su propio spec.
