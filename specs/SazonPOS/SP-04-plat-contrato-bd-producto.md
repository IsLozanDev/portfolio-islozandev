# SPEC SP-04 — Plataforma: contrato de base de datos para SazónPOS

> **Status:** Implementado
> **Depends on:** SPEC 06, SPEC 07 (fila del roadmap; no tiene archivo en `specs/R0-R1`), SPEC 09, SPEC 10, SPEC 11, SPEC 19a, SPEC 20a, SPEC SP-03
> **Date:** 2026-12-28
> **Objective:** Dar al backend de SazónPOS un rol de base propio, `sazonpos_app`, que solo alcanza la plataforma por un conjunto cerrado de funciones SQL aisladas por tenant.

## Por qué existe este spec

Fila SP-04 de `docs/roadmap-sazonpos.md`, frente P (monorepo). El backend del restaurante sigue en su repo y comparte la base con la plataforma (PL-08, ADR-22). Sin este contrato se conectaría como `postgres`, que en Supabase tiene `BYPASSRLS`: vería y escribiría los datos de todos los tenants.

Dar permisos sobre las tablas tampoco sirve. Las funciones de plataforma son `SECURITY INVOKER`: corren con los privilegios de quien las llama. Con ellas directas, el rol necesitaría:

- leer `seg.usuario`, que no tiene RLS y guarda el correo de todos los usuarios;
- hacer `UPDATE` en `seq.serie`, con lo que podría cambiar cualquier correlativo;
- insertar en `sync.outbox`, que solo comprueba el tenant y aceptaría un evento a nombre de la plataforma.

El paquete de contexto `sp-base-compartida-org.md` no está escrito: este spec se redactó contra las migraciones de `db/`, el código de las libs y el zip del control de cambios.

Estimado: 10 h (3 h migración y rollback; 3 h pruebas SQL y de privilegios; 1 h enmascarado y su prueba; 1,5 h guía; 1,5 h aplicación y humo en dev). El roadmap decía 8 h. Las 2 h de más son catálogos, auditoría, accesos denegados y versiones para la caché.

Estado de la base al escribir (Supabase dev, 2026-12-28):

- `sazonpos_app` no existe. API y worker se conectan como `postgres` (`BYPASSRLS = true`).
- `PUBLIC` no tiene `USAGE` en ningún esquema de plataforma.
- El tenant `humo-14` tiene suscripción REST en `PRUEBA` y 3 sucursales activas: sirve para el humo.

## Alcance

**Entra:**

- Migración `db/02z_contrato_rest.sql` y su inverso: esquema `contrato_rest`, roles `contrato_rest_dueno` y `sazonpos_app`, y 9 funciones públicas.
- Lecturas: sucursales accesibles, permisos efectivos, versiones para la caché, parámetros e ítems de catálogo.
- Escrituras: siguiente número de una serie, evento al outbox, auditoría y acceso denegado.
- Comprobación de que el tenant del contexto tiene suscripción REST, en cualquier estado.
- Prueba de privilegio mínimo en CI contra PostgreSQL 16, que recorre todos los esquemas de la base.
- Guía `docs/ops/contrato-bd-producto.md`: funciones, errores, uso por transacción, qué va por SQL y qué por HTTP, y activación del rol por ambiente.
- Aplicación en Supabase dev, activación del rol y prueba de conexión por el pooler.
- Actualizar `docs/roadmap-sazonpos.md` y el checklist de `docs/spec-context/sazonpos/README.md`.

**Fuera de alcance (otros specs):**

- Esquemas del restaurante y los permisos de `sazonpos_app` sobre ellos: SP-05. Aquí el rol no puede leer ni crear tablas en ningún esquema.
- Con qué rol corren las migraciones del restaurante: SP-05.
- Resolver el tenant desde una sucursal cuando no hay token (carta QR, invitado): SP-06. El contrato exige `app.tenant_id` ya fijado.
- Leer más datos de `org` (RUC, zona horaria, código de establecimiento): SP-06, si los necesita.
- Tipos de serie `PEDIDO` y `ORDEN_COMPRA` y las definiciones `rest.*` de parámetros: SP-13.
- Esquemas de los eventos `rest.*` en `sync.esquema_evento` y triggers que los publican: SP-14.
- Código en el repo `restaurant` (guard, adaptadores, caché): SP-09, SP-13 y SP-14.
- RLS en las tablas operativas del restaurante: diferida en el roadmap.
- Quitar `BYPASSRLS` a la conexión de API y worker: pendiente anterior de `docs/ops/supabase-ambientes.md` §7, no cambia aquí.
- Soporte para otros productos: lo generaliza el siguiente que comparta la base.
- Activar el rol en staging y producción: SP-27 y SP-29, con la guía de este spec.

## Qué va por SQL y qué por HTTP

| Necesidad del restaurante | Canal | Motivo |
|---|---|---|
| Permisos, sucursales, parámetros, catálogos | SQL | Se leen en cada petición; una llamada HTTP suma latencia y un punto de falla |
| Correlativo interno, evento, auditoría | SQL | Deben confirmarse o revertirse con la transacción de la venta |
| Acceso denegado | SQL | Lo escribe el guard, en su propia transacción |
| Emitir comprobantes, notas y bajas (TR-FE) | HTTP | Firma, envío a SUNAT y numeración viven en la API |
| Consultar RUC y DNI (TR-IDN) | HTTP | Cuota, caché y credenciales del proveedor viven en la API |
| Usuarios, roles, organización, series, valores de parámetros | `plataforma-admin` | Se administran con sus pantallas y reglas |

## Base de código reutilizada

- `seg.sucursales_accesibles`, `seg.permisos_efectivos`, `seg.versiones_seguridad`, `cfg.valor`, `cfg.versiones`, `cat.items` y `seq.siguiente`: se llaman sin cambios. El contrato no copia su lógica.
- Patrón de rol sin login dueño de funciones `SECURITY DEFINER`: `org_lector` (`db/01a_org_alta.sql`) y `sync_lector` (`db/01e_sync_relay.sql`).
- `CAMPOS_ENMASCARADOS` y `TAMANO_MAXIMO_JSON_BYTES` de `libs/plataforma/auditoria/src/domain`: la función SQL aplica las mismas reglas.
- Claves del detalle de `ACCESO_DENEGADO` que ya escribe `permiso.guard.ts`: `permiso`, `ruta`, `metodo` y `sucursal_id`.
- `conContextoBd` y `PermisosRepositorio` del zip: solo como referencia del consumidor. Consultan tablas de plataforma directo, y eso deja de ser posible.

## Modelo de datos

No hay tablas nuevas ni cambian las existentes.

### Archivos

```
db/02z_contrato_rest.sql                                            nuevo
db/rollback/02z_contrato_rest.sql                                   nuevo
db/tests/02z_contrato_rest.test.sql                                 nuevo
tools/migrar/test/db-esquemas.test.mjs                              cambia
libs/plataforma/auditoria/test/contrato-rest.integracion.spec.ts    nuevo
docs/ops/contrato-bd-producto.md                                    nuevo
docs/ops/supabase-ambientes.md                                      cambia (sección 24 y evidencia)
docs/roadmap-sazonpos.md, docs/spec-context/sazonpos/README.md      cambian
```

### Roles

| Rol | Atributos | Qué puede |
|---|---|---|
| `contrato_rest_dueno` | `NOLOGIN`, sin `BYPASSRLS` | Dueño de las funciones. Tiene los privilegios de la tabla siguiente y la RLS le aplica |
| `sazonpos_app` | `NOLOGIN` en la migración, sin `BYPASSRLS` | `USAGE` en `contrato_rest` y `EXECUTE` en las 9 funciones públicas. Nada más |

`sazonpos_app` no es miembro de `contrato_rest_dueno`. Los dos roles son del clúster: la migración los crea solo si faltan y el inverso no los borra.

Privilegios de `contrato_rest_dueno`, además de `USAGE` en cada esquema y `EXECUTE` en las funciones que llama:

| Esquema | Privilegio |
|---|---|
| `org` | `SELECT` en `suscripcion`, `sucursal`, `unidad_operativa` |
| `seg` | `SELECT` en `asignacion`, `membresia`, `rol`, `rol_permiso`, `perfil`, `perfil_rol`, `permiso`, `version_seguridad`, `manifiesto_aplicado`; `SELECT (id, estado)` en `usuario`; `INSERT` en `evento_seguridad` y `USAGE` en su secuencia |
| `cfg` | `SELECT` en `parametro_def`, `parametro_valor`, `version_tenant`, `definiciones_aplicadas` |
| `cat` | `SELECT` en `catalogo`, `catalogo_item`, `catalogo_item_tenant` |
| `seq` | `SELECT` en `serie` y `UPDATE (ultimo_numero, periodo)` |
| `sync` | `INSERT` en `outbox`, sin `SELECT` |
| `aud` | `INSERT` en `evento_auditoria` y `SELECT (tenant_id, numero, hash)`, que necesita el trigger de encadenado |

### Funciones públicas

Todas en `contrato_rest`, `SECURITY DEFINER`, `SET search_path = ''`, dueño `contrato_rest_dueno`. Ninguna recibe el tenant: sale de `app.tenant_id`.

| Función | Devuelve |
|---|---|
| `sucursales_accesibles(p_usuario uuid)` | `sucursal_id, empresa_id, codigo, nombre` |
| `permisos_efectivos(p_usuario uuid, p_sucursal uuid, p_unidad uuid DEFAULT NULL)` | `permiso_codigo` (`rest.*` y `plat.*`) |
| `versiones()` | Una fila: `seguridad_tenant, seguridad_catalogo, parametros_tenant, parametros_definiciones` |
| `parametro(p_codigo varchar, p_sucursal uuid DEFAULT NULL)` | `valor jsonb, origen varchar` |
| `catalogo_items(p_codigo varchar, p_fecha date DEFAULT NULL)` | Las columnas de `cat.items`; sin fecha usa la de `America/Lima` |
| `siguiente_numero(p_empresa uuid, p_tipo varchar, p_serie varchar)` | `serie, numero, digitos` |
| `publicar_evento(p_event_id uuid, p_sucursal uuid, p_aggregate_type text, p_aggregate_id uuid, p_event_type text, p_version bigint, p_schema_version smallint, p_payload jsonb, p_actor uuid DEFAULT NULL, p_ip inet DEFAULT NULL, p_trace_id varchar DEFAULT NULL)` | Nada |
| `registrar_auditoria(p_id uuid, p_accion varchar, p_entidad_tipo varchar, p_entidad_id varchar, p_usuario uuid, p_sucursal uuid, p_antes jsonb, p_despues jsonb, p_motivo varchar DEFAULT NULL, p_ip inet DEFAULT NULL, p_trace_id varchar DEFAULT NULL)` | Nada |
| `registrar_acceso_denegado(p_usuario uuid, p_permiso varchar, p_sucursal uuid, p_metodo varchar, p_ruta varchar, p_motivo varchar, p_modo varchar, p_ip inet DEFAULT NULL)` | Nada |

Reglas:

- `siguiente_numero` numera con `now()`. No acepta un instante: una fecha pasada en una serie `DIARIO` reiniciaría el correlativo.
- `publicar_evento` escribe `origin = 'CLOUD'` y `occurred_at = now()`. El tipo cumple `^rest\.[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$`. No comprueba que el esquema esté registrado.
- `registrar_auditoria` escribe `tipo = 'OPERACION'`, `origen = 'DIRECTO'` y `ocurrido_en = now()`. La acción cumple el mismo patrón `rest.*`.
- `registrar_auditoria` reemplaza por `***` los campos sensibles en cualquier nivel de `antes` y `despues`. Un JSON de más de 64 KB se guarda como `{"_truncado": true, "bytes": n}`.
- `registrar_acceso_denegado` guarda en `detalle`: `producto` (`REST`), `permiso`, `sucursal_id`, `metodo`, `ruta`, `motivo` y `modo`. `p_modo` admite `SOMBRA` y `PERMISOS`. No valida la sucursal: una sucursal ajena es justo lo que se registra.
- `p_sucursal` de `publicar_evento` y `registrar_auditoria` es NULL o una sucursal del tenant.

Funciones internas, sin `EXECUTE` para `sazonpos_app`: `tenant_actual()`, `exigir_tenant()`, `exigir_sucursal(uuid, uuid)` (tenant y sucursal), `es_nombre_rest(text)` (formato `rest.*` de eventos y acciones), `campos_enmascarados()`, `enmascarar(jsonb)` y `preparar_contenido(jsonb)`.

### Tenant

`tenant_actual()` devuelve `app.tenant_id` solo si ese tenant tiene una fila `REST` en `org.suscripcion`, en cualquier estado. Si no, devuelve NULL.

- Lecturas: con NULL devuelven cero filas. `versiones()` también.
- Escrituras: con NULL fallan con `TENANT_SIN_REST`.
- `permisos_efectivos` ya exige suscripción vigente para los `rest.*`. Una suscripción vencida deja al usuario sin permisos, pero no corta un cierre de caja en curso.

### Errores

El mensaje empieza por el código, para que el restaurante lo distinga sin leer el texto.

| Código | SQLSTATE | Cuándo |
|---|---|---|
| `TENANT_SIN_REST` | `42501` | Escritura sin `app.tenant_id` o con un tenant sin suscripción REST |
| `SUCURSAL_AJENA` | `22023` | La sucursal no es del tenant |
| `EVENTO_NO_PERMITIDO` | `22023` | `p_event_type` no cumple el patrón `rest.*` |
| `ACCION_NO_PERMITIDA` | `22023` | `p_accion` no cumple el patrón `rest.*` |
| `MODO_INVALIDO` | `22023` | `p_modo` distinto de `SOMBRA` y `PERMISOS` |
| `SERIE_SUNAT_NO_PERMITIDA` | `22023` | Tipo `BOLETA`, `FACTURA`, `NOTA_CREDITO` o `NOTA_DEBITO` |
| `SERIE_NO_DISPONIBLE` | `P0002` | La serie no existe, está inactiva o es de otro tenant |

`event_id` o `id` repetido falla con `23505`: el restaurante lo trata como ya registrado.

### Uso por transacción

El restaurante se conecta por el pooler en modo transacción (puerto 6543), con usuario `sazonpos_app.<project_ref>`. Toda llamada va dentro de una transacción que empieza con `SELECT set_config('app.tenant_id', $1, true)`. El tenant sale del token verificado, nunca de una cabecera ni del cuerpo.

`registrar_acceso_denegado` va en su propia transacción: la petición denegada no confirma ninguna.

### Permisos, eventos y endpoints

Ninguno nuevo. No hay endpoints HTTP, permisos del manifiesto ni tipos de evento de plataforma.

### RNF propios

RNF-010 (aislamiento), RNF-011 (secretos), RNF-012 (privilegio mínimo), RNF-013 y 112 (auditoría inmutable), RNF-026 (sin datos personales en la auditoría), RNF-101 (versiones para la caché), RNF-106 (outbox en la misma transacción). Reglas: TR-RN-007, 014, 016, 028 y 034.

## Plan de implementación

1. Crear `db/02z_contrato_rest.sql` con el esquema, los dos roles, los privilegios del dueño, `tenant_actual()` y `exigir_tenant()`. Crear el inverso. Registrar el caso en `db-esquemas.test.mjs`.
2. Agregar las 5 funciones de lectura. En `02z_contrato_rest.test.sql`, sembrar dos tenants con REST y uno sin REST, y probar lecturas y aislamiento con `SET LOCAL ROLE sazonpos_app`.
3. Agregar `siguiente_numero` y `publicar_evento` con sus validaciones. Probar cada error y que un `ROLLBACK` no consume el número ni deja el evento.
4. Agregar `campos_enmascarados`, `preparar_contenido`, `registrar_auditoria` y `registrar_acceso_denegado`. Probar enmascarado anidado, recorte y que `aud.verificar_cadena` sigue válida.
5. Cerrar la migración: `REVOKE EXECUTE` a `PUBLIC` en todas las funciones, `GRANT` a `sazonpos_app` en las 9 públicas, `REVOKE CREATE` del dueño sobre el esquema y el bloque de `anon` y `authenticated` (regla 8).
6. Agregar a `db-esquemas.test.mjs` la prueba de privilegio mínimo: recorre `pg_namespace`, `pg_class` y `pg_proc`, no una lista fija. Un esquema futuro mal concedido la hace fallar.
7. Agregar `contrato-rest.integracion.spec.ts` en `auditoria`: compara `campos_enmascarados()` y el límite de 64 KB con las constantes de TypeScript.
8. Ensayar en PGlite: aplicar, probar, revertir y reaplicar.
9. Escribir `docs/ops/contrato-bd-producto.md` y la sección 24 de `docs/ops/supabase-ambientes.md`.
10. Pasar `code-simplifier:code-simplifier` sobre los archivos modificados y revisar su diff.
11. Verificación local: `npx nx run-many -t lint test -p migrar auditoria db` (confirmar antes los nombres con `nx show projects`).
12. Supabase dev: `pnpm db:up:remoto`. El usuario activa el rol con la guía (`LOGIN` y contraseña). La contraseña no pasa por el chat ni por el repo.
13. Humo por el pooler como `sazonpos_app` con el tenant `humo-14`. Las escrituras van en una transacción que termina en `ROLLBACK`: `sync.outbox` y `aud.evento_auditoria` no admiten borrado. Anotar la evidencia.
14. Actualizar la fila SP-04 del roadmap (10 h, `contrato_rest`, 9 funciones), su nota de cierre y el checklist de contexto.

## Criterios de aceptación

Privilegio mínimo:

- [ ] `sazonpos_app` y `contrato_rest_dueno` no tienen `LOGIN`, `BYPASSRLS`, `SUPERUSER` ni `CREATEROLE` tras la migración en CI.
- [x] `sazonpos_app` no tiene ningún privilegio sobre tablas, vistas ni secuencias de ningún esquema que no sea de sistema.
- [x] Fuera de los esquemas de sistema y `public`, `sazonpos_app` solo tiene `USAGE` en `contrato_rest`, y `CREATE` en ninguno.
- [x] En `contrato_rest`, `sazonpos_app` puede ejecutar exactamente las 9 funciones públicas.
- [x] Como `sazonpos_app`, `SELECT` sobre `seg.usuario`, `UPDATE` sobre `seq.serie` e `INSERT` directo en `sync.outbox` fallan con `42501`.
- [x] `SET ROLE contrato_rest_dueno` desde `sazonpos_app` falla.
- [x] `anon` y `authenticated` no tienen `USAGE` en `contrato_rest` ni `EXECUTE` en sus funciones.

Lecturas y aislamiento:

- [x] Dado un usuario con `REST_MOZO` en una sucursal, `permisos_efectivos` devuelve lo mismo que `seg.permisos_efectivos` para ese usuario y sucursal.
- [x] Dado `app.tenant_id` del tenant A, ninguna función de lectura devuelve datos del tenant B, tampoco pasando un usuario o una sucursal de B.
- [x] Sin `app.tenant_id`, o con un tenant sin suscripción REST, las 5 lecturas devuelven cero filas.
- [x] Con la suscripción REST en `VENCIDA`, `permisos_efectivos` no devuelve ningún `rest.*` y `parametro` sigue respondiendo.
- [x] `parametro` con sucursal devuelve el valor de la sucursal antes que el de empresa, tenant y defecto (TR-RN-014).
- [x] Al otorgar un rol a un miembro, `versiones().seguridad_tenant` sube; al cambiar un valor de parámetro, sube `parametros_tenant`.
- [x] `catalogo_items('MEDIO_PAGO')` devuelve los ítems globales y los propios del tenant, con su `estado`.

Correlativos:

- [x] Dos llamadas seguidas a `siguiente_numero` sobre una serie `TICKET` devuelven números consecutivos.
- [x] Si la transacción se revierte, el siguiente número es el mismo (TR-RN-016).
- [x] Los cuatro tipos SUNAT fallan con `SERIE_SUNAT_NO_PERMITIDA` y `ultimo_numero` no cambia.
- [x] Una serie inexistente, inactiva o de otro tenant falla con `SERIE_NO_DISPONIBLE`.

Outbox, auditoría y accesos denegados:

- [x] `publicar_evento` con `rest.pedido.registrado` deja una fila con el tenant del contexto y `origin = 'CLOUD'`.
- [x] `publicar_evento` con `tenant.suspendido` o `plat.rol.creado` falla con `EVENTO_NO_PERMITIDO`.
- [x] Un `event_id` repetido falla con `23505`.
- [x] Una sucursal de otro tenant falla con `SUCURSAL_AJENA` en `publicar_evento` y en `registrar_auditoria`.
- [x] Con un tenant sin suscripción REST, las 4 escrituras fallan con `TENANT_SIN_REST`; con suscripción `VENCIDA`, funcionan.
- [x] Dado `antes = {"cliente": {"dni": "45678912"}}`, la fila guarda `{"cliente": {"dni": "***"}}`.
- [x] Un `despues` de más de 64 KB se guarda como `_truncado`.
- [x] Tras insertar por el contrato, `aud.verificar_cadena` da la cadena del tenant por válida.
- [x] `campos_enmascarados()` y `CAMPOS_ENMASCARADOS` tienen los mismos elementos.
- [x] `registrar_acceso_denegado` deja una fila `ACCESO_DENEGADO` cuyo `detalle.permiso` es el permiso pedido, que es lo que la bitácora muestra como resumen.

Migración y cierre:

- [ ] La migración se aplica, se revierte y se reaplica en PostgreSQL 16 en CI. Tras el inverso no existe `contrato_rest` y los dos roles no conservan privilegios en la base.
- [x] En Supabase dev, `sazonpos_app` se conecta por el pooler (6543) con `sazonpos_app.<project_ref>`.
- [x] En esa conexión, `sucursales_accesibles` responde con `humo-14` y `SELECT` sobre `seg.usuario` falla con `42501`.
- [x] Tras el humo no queda ninguna fila nueva en `sync.outbox`, `aud.evento_auditoria` ni `seg.evento_seguridad`.
- [x] `get_advisors` de seguridad no muestra avisos nuevos.
- [ ] Ninguna contraseña ni cadena de conexión queda en el repo (`gitleaks` en verde).
- [x] `docs/ops/contrato-bd-producto.md` describe las 9 funciones, los 7 códigos de error, la tabla SQL/HTTP y la activación del rol.
- [x] `npx nx run-many -t lint test` de los proyectos tocados termina en verde.
- [x] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`.

Cierre (2026-12-28): los criterios marcados se comprobaron en PGlite (PostgreSQL 17) y, los de conexión y privilegios, también en Supabase dev. Los tres sin marcar esperan el CI del PR (PostgreSQL 16 y `gitleaks`). En dev no se obtuvo un número con `siguiente_numero`: `humo-14` no tiene series internas.

Sin verificación con Playwright: este spec no toca ninguna app Angular.

## Decisiones

- **Sí:** funciones fachada `SECURITY DEFINER` en un esquema propio. El producto depende de 9 firmas y no de las tablas, que pueden cambiar.
- **No:** `GRANT` por columna sobre las funciones y tablas actuales. Dejaba al producto leer asignaciones y alterar `ultimo_numero`.
- **Sí:** dueño sin `BYPASSRLS`. Aunque la función sea `SECURITY DEFINER`, la RLS por tenant sigue siendo la segunda barrera.
- **Sí:** contrato solo para REST, con el producto fijo. No hay otro consumidor a la vista.
- **No:** tabla que asocie rol y producto. Sumaba una tabla y cerca de 1,5 h sin uso.
- **Sí:** exigir suscripción REST en cualquier estado. Limita el daño si el backend del restaurante se ve comprometido, sin cortar operaciones al vencer.
- **No:** exigir suscripción vigente en las escrituras. Cortaría correlativos y eventos de una caja abierta.
- **Sí:** solo eventos `rest.*`. Un producto no publica a nombre de la plataforma.
- **No:** exigir el esquema del evento registrado. Un esquema olvidado revertiría la venta; el relay ya omite los tipos sin suscriptores.
- **Sí:** series SUNAT prohibidas por SQL. TR-FE las numera al emitir y así no quedan huecos.
- **No:** agregar `PEDIDO` y `ORDEN_COMPRA` aquí. Toca el dominio, la API y la pantalla de series; es de SP-13.
- **Sí:** enmascarar en la base, con una prueba que compara la lista con la de TypeScript. La auditoría es inmutable: un dato personal que entre no se puede borrar.
- **No:** rechazar la auditoría con campos sensibles. Un campo olvidado revertiría la anulación completa.
- **Sí:** el tenant sale de `app.tenant_id` y no es un parámetro. Es el mismo mecanismo de la RLS y evita que los dos difieran.
- **Sí:** errar cuando la serie no existe. `seq.siguiente` devuelve cero filas, y un número nulo pasaría inadvertido hasta guardar el pedido.
- **Sí:** rol `NOLOGIN` en la migración y activación manual por ambiente. Ninguna contraseña entra al repo ni al pipeline (regla 9).
- **Sí:** catálogos, auditoría, accesos denegados y versiones entran ahora, aunque sus consumidores son SP-09, SP-14 y SP-16. El rol y sus privilegios se revisan una sola vez.
- **Sí:** SQL en la migración y no en un repositorio TypeORM. Son funciones de base de datos (regla 11).

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Una migración futura cambia una tabla o función que el contrato usa | `02z_contrato_rest.test.sql` corre en CI con todas las migraciones aplicadas |
| Una migración futura concede de más a `PUBLIC` o al rol | La prueba de privilegio mínimo recorre todos los esquemas |
| El backend del restaurante fija el `app.tenant_id` de otro cliente REST | La base no puede distinguirlo. El tenant sale solo del token verificado (SP-07, SP-09) y la guía lo exige |
| `registrar_auditoria` serializa por tenant hasta el commit (bloqueo de encadenado) | La guía pide llamarla al final de la transacción |
| `siguiente_numero` bloquea la serie hasta el commit | La guía pide no hacer llamadas HTTP dentro de esa transacción |
| La lista de campos sensibles no cubre claves propias del restaurante (`telefono`, `phone`) | SP-14 define los payloads sin datos personales; ampliar la lista es un cambio en los dos lados, que la prueba vigila |
| El inverso no quita `LOGIN` a un rol ya activado | El rol queda sin privilegios en la plataforma; la guía indica desactivarlo a mano |
| El registro del SQL Editor puede guardar la contraseña al activar el rol | La guía recomienda `\password` de `psql`, que envía solo el hash; con el panel, rotarla después |

## Lo que **no** entra en este spec

- Esquemas y tablas del restaurante, y los permisos del rol sobre ellos (SP-05).
- Resolver el tenant sin token y más datos de `org` (SP-06).
- Guard, caché y adaptadores en el repo del restaurante (SP-09, SP-13, SP-14).
- Series `PEDIDO` y `ORDEN_COMPRA`, parámetros `rest.*` y esquemas de eventos `rest.*` (SP-13, SP-14).
- RLS en las tablas operativas del restaurante.
- Contrato para otros productos.
- Activación del rol en staging y producción (SP-27, SP-29).

Cada uno, si llega, va en su propio spec.
