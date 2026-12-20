# SPEC 72 — Eventos: registro versionado de esquemas con compatibilidad hacia atrás, suscripciones y catálogo por API

> **Status:** Implementado
> **Depends on:** SPEC 06, SPEC 11
> **Date:** 2026-12-18
> **Objective:** Dar a TR-EVT un registro de tipos de evento (`sync.esquema_evento`) alimentado desde los esquemas TypeScript de cada lib, con verificación de compatibilidad contra las 2 versiones anteriores en el CLI y en CI, chequeo al arrancar en `api` y `worker`, suscripciones registradas por el worker y el catálogo en `GET /v1/evt/catalogo` (TR-RF-094, TR-RNF-117).

## Por qué existe este spec

Fila 72 de `docs/roadmap-specs.md`. Contexto en `docs/spec-context/tr-pendientes-base/evt-registro-esquemas.md`. El spec 02 lo pasó al 11 y el 11 lo dejó fuera. Lo necesitan los webhooks salientes (129) y el primer productor externo (SazónPOS, spec 25).

Estimado: 8 a 9 h (1,5 h dominio de compatibilidad, 1 h migración, 2 h declaraciones y registro único, 1,5 h CLI e instantánea, 1 h arranque y suscripciones, 1 h API, 0,5 h cierre).

Lo que hay en el código hoy (revisado al redactar):

- `kernel` exporta `EventSchemaValidator`; `kernel-infra`, `InMemoryEventSchemaValidator` (Ajv, clave `tipo@version`) y `OutboxPublisher`, que valida antes de insertar.
- Doce libs (`archivos`, `auditoria`, `catalogos`, `cms`, `comprobantes`, `correlativos`, `identidad`, `notificaciones`, `org`, `parametros`, `personas`, `seguridad`) exportan `ESQUEMAS_<LIB>` (`Record<tipo, esquema>`) y `registrarEsquemas<Lib>`, todos en `schema_version = 1`.
- El registro es a mano y desigual: `apps/api/src/main.ts` llama a 11 `registrarEsquemas<Lib>` (no a `registrarEsquemasAud`, aunque la API publica `arco.solicitado`: se confirma al implementar dónde se registra); `apps/worker/src/worker.module.ts`, a 9 (sin `parametros`, `correlativos` ni `personas`). Los CLI y las pruebas de integración registran cada uno su lista.
- `libs/plataforma/eventos`: `RegistroSuscripcionesNest` recorre los `@SuscribirEvento` al iniciar y solo expone `consumidores()` y `consumidoresDe(tipo)`. `PERMISOS_EVT` tiene `plat.evento.consultar` y `plat.evento.reprocesar`. `apps/api/src/eventos/fallidos.controller.ts` sirve `/v1/evt/fallidos`.
- Manifiesto `libs/plataforma/seguridad/manifiesto/plat.manifiesto.json` en 1.47.0, sin sección `eventos`. Lo aplica `apps/api/src/cli/aplicar-manifiesto.ts`.
- Última migración: `db/02r_fe_tipo_cambio.sql`.

## Alcance

**Entra:**

- **Declaración de eventos en TypeScript**: cada lib pasa de `Record<tipo, esquema>` a una lista `EVENTOS_<LIB>` de `DeclaracionEvento` (`tipo`, `version`, `esquema`, `productor`, `publico`). El tipo vive en `kernel`. `registrarEsquemas<Lib>` se mantiene y recorre la lista.
- **Registro único**: lib nueva `libs/plataforma/eventos-arranque` con `DECLARACIONES_PLATAFORMA` (las doce libs) y `registrarEsquemasPlataforma(validator)`. `main.ts` de la API, `worker.module.ts` y los CLI dejan sus listas a mano y llaman a esa función.
- **Tabla `sync.esquema_evento`**, solo inserción: una versión registrada no cambia.
- **Verificador de compatibilidad** en el dominio de `eventos`, puro. La versión nueva se compara con las 2 anteriores. Reglas:
  - Permite: agregar un campo opcional, quitar un campo opcional y ampliar un `enum`.
  - Rechaza: quitar un campo obligatorio o volverlo opcional, cambiar el `type` de un campo, volver obligatorio un campo existente, agregar un campo obligatorio nuevo, reducir un `enum`, y cambiar entre `enum` y `type`.
  - Recorre objetos anidados e `items` de arreglos. Un esquema con `oneOf`, `anyOf`, `allOf` o `$ref` se rechaza por no verificable.
  - Devuelve la lista de rupturas con la ruta del campo y el código de la regla.
- **CLI `eventos:registrar`** en `apps/api/src/cli/` (local con `DATABASE_URL`; Supabase solo con `--remoto`, como `manifiesto:aplicar`): por cada declaración, si la versión existe e iguala no hace nada; si existe y difiere, falla; si es nueva, exige que sea la siguiente sin huecos, verifica compatibilidad e inserta. Dos corridas seguidas dan 0 cambios (TR-RNF-120). Con `--verificar` no escribe.
- **Sección `eventos` del manifiesto** para productos externos: `eventos: [{ tipo, schema_version, esquema, publico }]`, opcional. `aplicar-manifiesto.ts` la registra con el mismo caso de uso y `productor = producto_codigo`. El manifiesto PLAT no la usa.
- **Prueba de contrato en CI** (TR-RNF-117): instantánea versionada `libs/plataforma/eventos-arranque/esquemas-registrados.json` con todas las versiones publicadas. Una prueba falla si una versión de la instantánea difiere de su declaración, si una declaración nueva no está en la instantánea, o si rompe compatibilidad con las 2 anteriores. El comando `eventos:instantanea` agrega las versiones nuevas; nunca modifica una existente.
- **Chequeo al arrancar** en `api` y `worker`: cada declaración debe existir idéntica en `sync.esquema_evento`. Si falta o difiere, el proceso no arranca. Variable `EVT_ESQUEMAS_ARRANQUE` (`estricto` por defecto, `aviso` solo registra el error). Sin consultas por evento: la validación al publicar sigue en memoria.
- **Suscripciones**: tabla `sync.suscripcion_evento`. Al arrancar, cada proceso con `@SuscribirEvento` reemplaza sus filas (inserta las nuevas y borra las que ya no existen) en una transacción. Una suscripción a un tipo que no está declarado detiene el arranque en modo `estricto`.
- **API del catálogo** en `apps/api/src/eventos/catalogo.controller.ts`, con permiso nuevo `plat.evento.catalogo` y OpenAPI: lista por tipo con productor, versiones y consumidores, y detalle con los esquemas.
- Columna `publico` (falso por defecto) para TR-INT, sin forma de cambiarla desde la API.
- Migración `db/02t_sync_esquemas.sql` con inverso y prueba SQL.

**No entra (specs futuros):**

- Pantalla del catálogo en la consola: spec nuevo `evt-catalogo-consola-ui` (4 a 5 h), que puede sumar la pantalla de fallidos pendiente. Falta su fila en el roadmap.
- Validar el payload en el relay o en el consumidor.
- Conversión de eventos de versiones viejas (upcasting).
- Eventos públicos para webhooks (129): solo queda la columna.
- Esquemas de SazónPOS (spec 25): solo queda lista la sección del manifiesto.
- Purga del outbox.
- Comparar restricciones finas (`pattern`, `minItems`, `maxLength`).

## Base de código reutilizada

| Pieza | Qué se hace |
| --- | --- |
| `InMemoryEventSchemaValidator` y `EventSchemaValidator` (02) | Se conservan; cambia quién los alimenta. |
| `ESQUEMAS_<LIB>` y `registrarEsquemas<Lib>` de las doce libs | Cambian de forma a `EVENTOS_<LIB>`; las pruebas que llaman a `registrarEsquemas<Lib>` siguen igual. |
| `RegistroSuscripcionesNest` (11) | Suma `suscripciones()` con los pares consumidor y tipo. |
| `manifiesto.cli.ts`, `aplicar-manifiesto.ts` (06) | Patrón del CLI y de `--remoto`; nueva sección opcional. |
| `fallidos.controller.ts` (11) | Patrón del controlador de EVT en `apps/api`. |
| `libs/plataforma/observabilidad-arranque` | Patrón de lib de arranque que importa varias libs. |

## Modelo de datos

### Migración `db/02t_sync_esquemas.sql` (+ `db/rollback/…`, `db/tests/…`)

La letra se fija al implementar según el orden real de llegada a main.

- **`sync.esquema_evento`**: `event_type varchar(120)`, `schema_version smallint` (`CHECK` >= 1), `esquema jsonb`, `productor varchar(40)`, `publico boolean NOT NULL DEFAULT false`, `registrado_en timestamptz`. PK (`event_type`, `schema_version`). Trigger que rechaza `UPDATE` y `DELETE`.
- **`sync.suscripcion_evento`**: `event_type varchar(120)`, `consumidor varchar` (mismo formato que `sync.evento_procesado.consumidor`), `proceso varchar(20)` (`api` o `worker`), `registrado_en`. PK (`event_type`, `consumidor`).
- Catálogo global: sin `tenant_id` ni RLS por tenant. `REVOKE` a `anon` y `authenticated` (regla 8).
- Inverso: borra las dos tablas y el trigger.
- Prueba SQL: `UPDATE` y `DELETE` sobre `sync.esquema_evento` fallan; la PK rechaza una versión repetida; `anon` y `authenticated` no leen.

### Manifiesto (`plat.manifiesto.json`, versión siguiente)

- Permiso `plat.evento.catalogo`, alcance de plataforma, no sensible, en los mismos roles que hoy tienen `plat.evento.consultar`.
- Esquema del manifiesto: sección opcional `eventos`.

### Código

- `kernel`: `DeclaracionEvento` (`tipo`, `version`, `esquema`, `productor`, `publico`).
- `libs/plataforma/eventos/src/domain/`:
  - `compatibilidad-esquemas.ts`: `verificarCompatibilidad(anterior, nueva)` devuelve `RupturaCompatibilidad[]` (`ruta`, `regla`); constantes `VERSIONES_ANTERIORES_COMPARADAS = 2` y los códigos de regla.
  - `registro-esquemas.ts`: decide por cada declaración entre `SIN_CAMBIO`, `NUEVA`, `DIFIERE`, `HUECO_DE_VERSION` e `INCOMPATIBLE`, con la comparación canónica del JSON (claves ordenadas).
  - `permisos-evt.ts`: suma `eventoCatalogo`.
- `libs/plataforma/eventos/src/application/`: `RegistrarEsquemas` (con modo verificar), `ComprobarEsquemasAlArrancar`, `SincronizarSuscripciones`, `ConsultarCatalogoEventos`; puertos `RepositorioEsquemas` y `RepositorioSuscripciones`.
- `libs/plataforma/eventos/src/infrastructure/typeorm/`: entidades y repositorios con `getRepository` y `QueryBuilder`. Sin SQL crudo.
- `libs/plataforma/eventos-arranque` (lib nueva, `scope:plataforma`): `DECLARACIONES_PLATAFORMA`, `registrarEsquemasPlataforma`, la instantánea `esquemas-registrados.json` y la prueba de contrato.
- Doce libs: `infrastructure/event-schemas.ts` pasa a `EVENTOS_<LIB>`; `index.ts` lo exporta.
- `apps/api`: `main.ts` y `cli/plataforma.cli.ts` usan el registro único; `cli/eventos.cli.ts` (`eventos:registrar`, `eventos:instantanea`); `cli/aplicar-manifiesto.ts` con la sección `eventos`; `eventos/catalogo.controller.ts` y `catalogo.http.ts`; el chequeo al arrancar.
- `apps/worker`: `worker.module.ts` y los CLI usan el registro único; chequeo y sincronización de suscripciones al arrancar.
- `package.json`: scripts `eventos:registrar`, `eventos:registrar:remoto` y `eventos:instantanea`. El paso de despliegue que corre las migraciones corre después `eventos:registrar`.

### API

| Método | Ruta | Permiso | Qué hace |
| --- | --- | --- | --- |
| `GET` | `/v1/evt/catalogo?tipo&productor` | `plat.evento.catalogo` | Tipos con productor, `publico`, versiones (`schema_version`, `registrado_en`) y consumidores |
| `GET` | `/v1/evt/catalogo/:tipo` | `plat.evento.catalogo` | Lo anterior más el esquema de cada versión |

## Plan de implementación

1. **Dominio.** Verificador de compatibilidad y decisión de registro, con pruebas: TR-CA-231, TR-CA-232, cada regla de rechazo, objetos anidados, arreglos, palabras no verificables y la ventana de 2 versiones.
2. **Migración `02t`** con inverso y prueba SQL; permiso en el manifiesto.
3. **Declaraciones y registro único.** `DeclaracionEvento` en `kernel`, las doce libs a `EVENTOS_<LIB>`, lib `eventos-arranque`, y `api`, `worker`, CLI y pruebas usando `registrarEsquemasPlataforma`.
4. **CLI e instantánea.** `RegistrarEsquemas`, repositorios, `eventos:registrar` con `--verificar` y `--remoto`, sección `eventos` del manifiesto, `eventos:instantanea`, instantánea inicial con todas las v1 y prueba de contrato. Integración: dos corridas dan 0 cambios; una versión cambiada falla.
5. **Arranque y suscripciones.** `ComprobarEsquemasAlArrancar`, `EVT_ESQUEMAS_ARRANQUE`, `suscripciones()` en el registro y `SincronizarSuscripciones`. Integración: falta de registro detiene el arranque; un consumidor retirado desaparece de la tabla.
6. **API.** Consulta y controlador con `@Permiso` y OpenAPI.
7. **Cierre.** `code-simplifier` sobre los archivos tocados; `pnpm db:up:remoto` y `pnpm eventos:registrar:remoto` en dev; `npx nx run-many -t lint test` sobre `kernel`, `eventos`, `eventos-arranque`, las doce libs, `api`, `worker` y `migrar` (confirmar los nombres de proyecto con `nx show projects`).

## Criterios de aceptación

- [ ] TR-CA-231: `cita.creada` v1 con `fecha_hora` y `profesional_id`; registrar v2 con el campo opcional `modalidad` queda aceptado.
- [ ] TR-CA-232: v2 con obligatorio `profesional_id`; registrar v3 que lo elimina se rechaza y nombra el campo y la regla.
- [ ] Se rechaza: cambiar `string` por `number`, agregar un campo obligatorio nuevo, volver obligatorio uno existente, volver opcional uno obligatorio y reducir un `enum`.
- [ ] Se acepta: ampliar un `enum`, agregar o quitar un campo opcional.
- [ ] Una v4 se compara con v3 y v2, no con v1.
- [ ] Un esquema con `oneOf`, `anyOf`, `allOf` o `$ref` se rechaza por no verificable.
- [ ] `eventos:registrar` dos veces seguidas: la segunda informa 0 cambios.
- [ ] Una versión ya registrada con otro esquema hace fallar el CLI sin escribir nada; una versión con hueco (v1 a v3), también.
- [ ] `UPDATE` y `DELETE` sobre `sync.esquema_evento` fallan en la base.
- [ ] La prueba de contrato falla si se edita el esquema de una versión de la instantánea, si falta una declaración en la instantánea o si una versión nueva rompe compatibilidad.
- [ ] `api` y `worker` registran los mismos esquemas: no queda ninguna llamada suelta a `registrarEsquemas<Lib>` en `main.ts`, `worker.module.ts` ni en los CLI.
- [ ] Con una declaración que no está en `sync.esquema_evento` o difiere, `api` y `worker` no arrancan en modo `estricto`; en modo `aviso` arrancan y registran el error.
- [ ] Publicar un evento con un `schema_version` sin esquema sigue fallando dentro de la transacción con `EventSchemaValidationError`.
- [ ] Al arrancar el worker, `sync.suscripcion_evento` refleja sus `@SuscribirEvento`; quitar un consumidor y reiniciar borra su fila.
- [ ] Una suscripción a un tipo no declarado detiene el arranque en modo `estricto`.
- [ ] Un manifiesto de producto con sección `eventos` registra sus tipos con `productor = producto_codigo`; aplicarlo dos veces no cambia nada.
- [ ] `GET /v1/evt/catalogo` devuelve cada tipo con productor, versiones y consumidores; sin `plat.evento.catalogo` responde 403.
- [ ] `sync.esquema_evento` y `sync.suscripcion_evento` no son legibles por `anon` ni `authenticated`.
- [ ] Migración `02t_sync_esquemas` reversible y probada en CI contra PostgreSQL 16.
- [ ] Cobertura de dominio de `eventos` ≥ 70 %.
- [ ] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`; persistencia con TypeORM y sin SQL crudo.
- [ ] `nx run-many -t lint test` de los proyectos tocados verde; `nx affected` verde en el CI del PR.

## Decisiones

- **Sí:** compatibilidad de lectura hacia atrás estricta. Decisión del usuario. Va más allá de TR-CA-232: también rechaza campos obligatorios nuevos y `enum` reducido.
- **Sí:** los esquemas siguen en TypeScript y el CLI los vuelca a la base; el manifiesto JSON solo para productos externos. Decisión del usuario. Se conserva el tipado y el reúso de constantes del dominio.
- **Sí:** registro único en código y chequeo contra la base al arrancar, sin consultas por evento. Decisión del usuario. Cierra la asimetría entre `api` y `worker`.
- **Sí:** API y suscripciones en este spec; la pantalla de consola aparte. Decisión del usuario.
- **Sí:** instantánea `esquemas-registrados.json` en el repositorio como historia para la prueba de contrato. La base de CI nace vacía y el código solo guarda la versión vigente; sin instantánea, CI no tiene contra qué comparar.
- **Sí:** volver opcional un campo obligatorio cuenta como quitarlo. Para quien lee, el campo puede faltar.
- **Sí:** quitar un campo opcional se permite. Quien lo leía ya toleraba su ausencia.
- **Sí:** las versiones no tienen huecos y una versión registrada es inmutable, con trigger en la base además de la regla del CLI.
- **Sí:** lib nueva `eventos-arranque`. `eventos` no puede importar las doce libs porque ellas importan `eventos` por `@SuscribirEvento`.
- **Sí:** columna `proceso` en las suscripciones. Cada proceso reemplaza solo sus filas y no borra las del otro.
- **Sí:** `EVT_ESQUEMAS_ARRANQUE=aviso` como salida de emergencia en un despliegue donde no corrió el CLI.
- **No:** leer los esquemas de la base para validar. El código desplegado y la base podrían no coincidir y el fallo aparecería al publicar, no al arrancar.
- **No:** evento `evento.esquema_registrado`. El registro lo hace el despliegue, no un usuario; queda en el log del CLI.
- **No:** comparar `pattern`, `minItems` ni `maxLength`. Decidir si una expresión regular es más estricta que otra no es viable; se anota como límite conocido.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Un despliegue sin `eventos:registrar` deja `api` y `worker` sin arrancar | El paso va junto a las migraciones en el despliegue; `EVT_ESQUEMAS_ARRANQUE=aviso` destraba la emergencia. |
| Cambio en doce libs choca con specs en paralelo que agregan eventos (65, 73) | El cambio por lib es mecánico; el que llegue segundo a main adapta su `event-schemas.ts` y corre `eventos:instantanea`. |
| Un esquema v1 ya publicado usa una palabra no verificable | Se revisa al crear la instantánea inicial; la v1 entra sin comparar porque no tiene anteriores. |
| Las pruebas de integración que arman su propio validador no pasan por el chequeo | Siguen con `registrarEsquemas<Lib>`; el chequeo se prueba en su propia integración. |
| El manifiesto lo suben también el 65 o el 73 | El segundo en llegar a main sube la versión de nuevo. |
| Choque de letra de migración con el 65 | Se fija la letra al implementar según el orden real. |

## Lo que **no** entra en este spec

- Pantalla del catálogo en la consola (`evt-catalogo-consola-ui`).
- Validación en relay y consumidor, y upcasting.
- Eventos públicos para webhooks (spec 129) y esquemas de SazónPOS (spec 25).
- Purga del outbox.

Cada uno, si llega, va en su propio spec.
