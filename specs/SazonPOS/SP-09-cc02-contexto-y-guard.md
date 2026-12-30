# SPEC SP-09 — SazónPOS: permisos de la plataforma por sucursal en el backend

> **Status:** Implementado
> **Depends on:** SPEC SP-03, SPEC SP-04, SPEC SP-06, SPEC SP-07
> **Date:** 2026-12-30
> **Objective:** Que el backend del restaurante autorice cada petición con los permisos `rest.*` del usuario en la sucursal activa, y que con la suscripción vencida o la sucursal inactiva solo deje terminar lo que quedó abierto.

## Por qué existe este spec

Fila SP-09 de `docs/roadmap-sazonpos.md`: CC-02 parte 1, historia C-04, ADR-23. El código vive sobre todo en `D:\Proyecto\_isLozanDev\restaurant\backend`. El monorepo suma una función al contrato de base de datos. El paquete `sp-permisos-y-shell.md` no está escrito: este spec se redactó contra el código de los dos repos y el zip del control de cambios.

Estimado: 12 h (2,5 h contrato y pruebas; 4 h accesos, caché, guard y decoradores; 1,5 h `/restaurants`; 1 h terminar lo abierto; 2 h pruebas E2E; 1 h dev, humo y cierre). El roadmap decía 8 h y solo repo R. Pasa el tope de 10 h por decisión del usuario: se propuso partirlo y prefirió un solo spec.

Lo que se encontró al escribir (2026-12-30):

- `RolesGuard` mezcla los roles de todas las sucursales: quien administra A y es cajero en B actúa como administrador en B.
- `PATCH /restaurants/:id/status`, `/location` y `/delivery-settings` no comprueban de quién es el restaurante. El guard de pertenencia busca `:restaurantId` y esas rutas usan `:id`.
- `GET /restaurants` responde 500 y no filtra por tenant.
- Cada petición abre una transacción y lee los roles por el pooler.
- Con la suscripción vencida o la sucursal inactiva, el usuario recibe 403 en todo. SP-06 había dejado que la caja abierta se pudiera cerrar.
- CORS solo admite `Content-Type` y `Authorization`: un navegador no podría enviar `X-Sucursal-Id`.
- La hoja de ruta retira `@Roles` en SP-11, pero el modo sombra lo necesita hasta el UAT (SP-30).

## Alcance

**Entra:**

- Monorepo: función `contrato_rest.accesos_usuario`, su reversión, sus pruebas y la guía.
- Lectura de sucursales, roles y permisos del usuario en una sola consulta, con caché en memoria de 60 s.
- `ContextoSucursalGuard` global: sucursal activa, pertenencia, permiso y contexto de la petición. Reemplaza a `PertenenciaRestauranteGuard`.
- Decoradores `@Permiso`, `@SoloSucursal`, `@Propio`, `@PermiteTerminar` y `@SucursalActiva`.
- Cabecera `X-Sucursal-Id`, también en CORS.
- `SEGURIDAD_MODO` con `SOMBRA` y `PERMISOS`, y registro de accesos denegados.
- `/restaurants` como primer controlador migrado, con sus huecos cerrados y dos rutas retiradas.
- Terminar lo abierto: 20 rutas de caja, mesas, pedidos y restaurante.

**Fuera de alcance (otros specs):**

- `@Permiso` en los demás controladores, y comprobar que un recurso pedido por id sea de la sucursal activa: SP-10 y SP-11.
- Segundo control de los siete permisos sensibles: PIN de supervisor en SP-23.
- Enviar `X-Sucursal-Id` desde el frontend, selector de sucursal, menú por permiso y aviso de suscripción vencida: SP-12.
- Retirar `RolesGuard`, `@Roles` y las tablas `app_auth.roles`: después del corte con el piloto (SP-30).
- Dar acceso a quien solo tiene roles propios del tenant: con el retiro de `RolesGuard`.
- Impedir en la plataforma que se inactive una sucursal o caja con sesión abierta (REST-CA-009): sigue sin spec.
- Permisos por caja (`X-Unidad-Id`).
- Staging y producción: SP-27 y SP-29.

## Qué se conserva del zip

| Del zip (`codigo/src/plataforma`) | Aquí |
|---|---|
| Guard global con cabecera, `restaurantId` de compatibilidad y sucursal única | Se conserva |
| `@Permiso`, `@Propio`, `@SucursalActiva` y `SEGURIDAD_MODO` | Se conservan |
| En sombra no se bloquea nada | Cambia: una sucursal ajena se bloquea siempre |
| `PermisosRepositorio` lee `org` y `seg` | Se descarta: `sazonpos_app` solo alcanza `contrato_rest` |
| Contexto en `AsyncLocalStorage` con un interceptor | Se descarta: va en la petición. El interceptor espera un solo valor y rompe el SSE de importación |
| `/restaurants` con permisos `plat.sucursal.*` | Se descarta: esos códigos no existen. Se usa `rest.restaurante.editar` |

## Modelo de datos

### Contrato (monorepo): `db/03c_contrato_rest_accesos.sql`

| Función | Devuelve | Tenant |
|---|---|---|
| `accesos_usuario(p_usuario uuid)` | `sucursal_id uuid, operativa boolean, roles varchar[], permisos varchar[]` | Exige `app.tenant_id`; sin él, cero filas |

- `STABLE`, `SECURITY DEFINER`, `search_path = ''` y `timezone = 'America/Lima'`. Dueño: `contrato_rest_dueno`. `EXECUTE` solo para `sazonpos_app`.
- Una fila por sucursal donde el usuario tiene una asignación vigente, **también si la sucursal está inactiva o la suscripción venció**.
- `operativa` es verdadero si la sucursal está activa y la suscripción REST está en `PRUEBA` o `ACTIVA` y vigente.
- `roles`: roles REST predefinidos, activos y no obsoletos, con la misma regla de `roles_usuario`.
- `permisos`: solo `rest.*` no obsoletos, de roles predefinidos y propios del tenant. Son los que tendría si la sucursal estuviera operativa.
- Una asignación de unidad cuenta para la sucursal de esa unidad, si la unidad está activa.
- Un usuario bloqueado, una membresía suspendida o una asignación revocada, vencida o futura no dan filas.
- No reemplaza `seg.permisos_efectivos`: la plataforma sigue cortando los `rest.*` al vencer.
- `roles_usuario` queda en la base sin uso, para que el backend anterior siga funcionando. La retira SP-11, como ya estaba previsto.

Sin tablas nuevas ni migraciones en el restaurante.

### Sesión y contexto (restaurante)

```ts
interface AccesoASucursal {
  sucursalId: string;
  operativa: boolean;
  roles: string[];                // nombres que usa @Roles
  permisos: ReadonlySet<string>;  // rest.*
}

interface ContextoDeSucursal {
  tenantId: string;
  usuarioId: string;
  sucursalId: string;
  operativa: boolean;
  permisos: ReadonlySet<string>;
}
```

- `SesionDeUsuario` gana `accesos: AccesoASucursal[]`. `roles` y `restaurants` se conservan, calculados desde `accesos`, con las sucursales operativas primero.
- `req.contexto` lleva el `ContextoDeSucursal`. Falta en rutas públicas, en `@Propio` y en rutas sin migrar donde no se pudo saber la sucursal.
- Como hoy, para abrir sesión hace falta al menos un rol REST predefinido.

### Decoradores

| Decorador | Qué exige |
|---|---|
| `@Permiso('rest.x.y')` | Sucursal activa con acceso y ese permiso en ella |
| `@SoloSucursal()` | Sucursal activa con acceso, sin permiso |
| `@Propio()` | Solo sesión. La ruta responde datos de quien llama, y su servicio filtra |
| `@PermiteTerminar()` | Nada más: marca que la ruta sigue disponible con la sucursal no operativa |
| `@SucursalActiva()` | Parámetro: entrega el id de la sucursal del contexto |

Una ruta con `@Permiso`, `@SoloSucursal` o `@Propio` es una ruta **migrada**. `@Permiso` y `@SoloSucursal` documentan la cabecera en OpenAPI.

### Variables de entorno (opcionales)

| Variable | Defecto | Valores |
|---|---|---|
| `SEGURIDAD_MODO` | `SOMBRA` | `SOMBRA` o `PERMISOS`. Otro valor impide arrancar |
| `SEGURIDAD_CACHE_SEGUNDOS` | `60` | Entero de 0 a 60. Con 0 no hay caché; lo usan las pruebas |

## Archivos

Monorepo:

```
db/03c_contrato_rest_accesos.sql                      nuevo
db/rollback/03c_contrato_rest_accesos.sql             nuevo
db/tests/03c_contrato_rest_accesos.test.sql           nuevo
tools/migrar/test/db-esquemas.test.mjs                cambia (13 funciones; reversión)
docs/ops/contrato-bd-producto.md                      cambia
docs/ops/supabase-ambientes.md                        cambia (sección 29)
docs/roadmap-sazonpos.md                              cambia
docs/spec-context/sazonpos/README.md                  cambia
```

Restaurante (`backend/`):

```
src/plataforma/accesos/accesos.service.ts             nuevo (lectura y caché)
src/plataforma/accesos/registro-de-denegaciones.service.ts   nuevo
src/plataforma/accesos/accesos.module.ts              nuevo
src/plataforma/contexto/contexto-de-sucursal.ts       nuevo (tipos y sucursal de la petición)
src/plataforma/contexto/contexto-sucursal.guard.ts    nuevo
src/plataforma/contexto/decoradores.ts                nuevo
src/plataforma/**/*.spec.ts                           nuevos y cambian
src/plataforma/sesion/{sesion.service,sesion.module}.ts   cambian
src/config/modo-de-seguridad.ts                       nuevo
src/config/configurar-aplicacion.ts                   cambia (CORS)
src/app.module.ts                                     cambia (orden de los guards)
src/modules/auth/guards/roles.guard.ts                cambia
src/modules/auth/guards/pertenencia-restaurante.guard.ts   se borra
src/modules/auth/controllers/auth.controller.ts       cambia
src/modules/core/{controllers/restaurant.controller,services/restaurant.service}.ts   cambian
src/modules/pos/pos.controller.ts                     cambia (@PermiteTerminar)
src/modules/tables/controllers/{tables,areas,table-sessions}.controller.ts   cambian (@PermiteTerminar)
src/modules/orders/controllers/order.controller.ts    cambia (@PermiteTerminar)
test/plataforma-minima.{sql,ts}                       cambian
test/permisos.e2e-spec.ts                             nuevo
test/{organizacion,seguridad,sesion}.e2e-spec.ts      cambian
.env.example, ../README.md                            cambian
```

## Comportamiento

### Orden de los guards globales

`JwtAuthGuard` → `LimiteDeTasaGuard` → `ContextoSucursalGuard` → `RolesGuard`.

### Qué sucursal se usa

1. La cabecera `X-Sucursal-Id`.
2. Si no viene, la que nombra la petición: `restaurantId`, `restaurant_id` o `sucursal_id` en query, ruta o primer nivel del cuerpo.
3. Si no nombra ninguna, la única sucursal del usuario.

El paso 2 mantiene el frontend actual hasta SP-12.

| Caso | Respuesta |
|---|---|
| Un id que no es UUID | 400 `SUCURSAL_INVALIDA` |
| La petición nombra dos sucursales distintas, o una distinta de la cabecera | 400 `SUCURSAL_AMBIGUA` |
| Ruta `@Permiso` o `@SoloSucursal` sin forma de saber la sucursal | 400 `SIN_SUCURSAL` |
| Sucursal sin acceso, en cualquier ruta no pública y en los dos modos | 403 `SUCURSAL_AJENA`, «No tienes acceso a ese restaurante» |
| Sucursal no operativa en una ruta sin `@PermiteTerminar` | 403 `SUCURSAL_NO_OPERATIVA` |
| Usuario sin ninguna sucursal operativa, en una ruta sin `@PermiteTerminar` ni `@Propio` | 403 `SUCURSAL_NO_OPERATIVA` |
| Falta el permiso, en modo `PERMISOS` | 403 `SIN_PERMISO` |
| Usuario sin ningún acceso | 403 «No tiene acceso a este restaurante», como hoy |

- El cuerpo es `{ statusCode, codigo, message }`. El frontend de SP-08 solo cierra el paso con el mensaje de la última fila, así que los demás no sacan al usuario de su pantalla.
- Mensaje de `SUCURSAL_NO_OPERATIVA`: «La suscripción venció o la sucursal está inactiva. Solo puede cobrar las mesas abiertas y cerrar la caja.»
- `@Propio` no resuelve sucursal, pero una ajena nombrada en la petición también se rechaza.

### Modos

| | `SOMBRA` | `PERMISOS` |
|---|---|---|
| Ruta migrada | Decide `@Roles`. Si falta el permiso, se registra y se deja pasar | Decide el permiso; `RolesGuard` no actúa |
| Ruta sin migrar | Decide `@Roles` | Decide `@Roles` |
| Pertenencia y sucursal no operativa | Bloquean | Bloquean |

- En sombra, si `@Roles` rechaza a quien sí tiene el permiso, se escribe un aviso en el log con el permiso y el patrón de la ruta. No va a la bitácora: el contrato solo registra denegaciones del permiso.
- Las rutas migradas conservan `@Roles` junto a `@Permiso` hasta el corte.
- Cambiar de modo es cambiar la variable y reiniciar, sin desplegar código.

### Caché

- Memoria del proceso, con clave tenant y usuario. Guarda los accesos y los datos ya copiados al espejo.
- Las peticiones simultáneas del mismo usuario comparten una sola lectura.
- No se guardan errores ni respuestas sin accesos.
- Antes de negar por sucursal ajena, no operativa o falta de permiso, relee la base si lo guardado tiene más de 5 s. Así una sucursal o un rol nuevos sirven casi al instante.
- Quitar un acceso tarda hasta 60 s en aplicar. Reemplaza el criterio de SP-07 «la siguiente petición responde 403».
- Al escribir se descartan las entradas vencidas.
- El espejo del usuario se comprueba al leer la base o si cambian el correo o el nombre del token.

### Registro de denegaciones

- `SUCURSAL_AJENA` y `SIN_PERMISO` se registran con `contrato_rest.registrar_acceso_denegado`, en su propia transacción. En sombra, `modo = 'SOMBRA'`; una sucursal ajena va siempre con `PERMISOS`, porque se bloqueó.
- `ruta` es el patrón (`/api/restaurants/:restaurantId`), sin valores.
- La misma combinación de usuario, permiso, sucursal, ruta y modo se registra una vez por minuto.
- Si el registro falla, se escribe un aviso en el log y la respuesta no cambia.

### `/restaurants`

| Ruta | Exige | Cambio |
|---|---|---|
| `GET /` | `@Propio` | Lista solo los restaurantes del usuario. Deja de responder 500 |
| `POST /` | `rest.restaurante.editar` en la `sucursal_id` enviada | Una sucursal ajena o inexistente responde 403, no 404; una inactiva, 403, no 409 |
| `GET /:restaurantId` | `@SoloSucursal`, `@PermiteTerminar` | — |
| `GET /:restaurantId/stats` | `rest.restaurante.editar` | — |
| `POST /:restaurantId/delivery-check` | `@SoloSucursal` | El parámetro deja de llamarse `:id` |
| `PATCH /:restaurantId` y sus `status`, `location`, `delivery-settings`, `opening-hours`, `settings` | `rest.restaurante.editar` | Los tres primeros dejan de llamarse `:id` y ya comprueban la sucursal |
| `GET /nearby`, `GET /slug/:slug` | — | Se retiran con su código |

`GET /restaurants/nearby` pasa a responder 400, porque `nearby` cae en `:restaurantId` y no es un UUID.

En modo `PERMISOS`, el encargado puede crear el restaurante de una sucursal suya; hoy solo el administrador. Y cajero y mozo pueden leer los datos de su restaurante.

`GET /auth/profile` pasa a `@Propio` y toma los roles de la sesión.

### Terminar lo abierto

Rutas con `@PermiteTerminar` (20):

| Módulo | Rutas |
|---|---|
| Caja (9) | `GET /pos/terminals/active`, `GET /pos/status/terminal/:terminalId`, `GET /pos/sessions/:id`, `GET /pos/sessions/terminal/:terminalId/active`, `POST /pos/sessions/:id/resume`, `PATCH /pos/sessions/:id/cash-breakdown`, `POST /pos/sessions/:id/end`, `GET /pos/sessions/:id/reports/session`, `GET /pos/reports/cash-drawer/:sessionId` |
| Mesas (8) | `GET /tables`, `GET /tables/areas`, `GET /tables/sessions`, `GET /tables/sessions/:id/pre-bill`, `POST /tables/sessions/:id/request-bill`, `POST /tables/sessions/:id/pay`, `POST /tables/sessions/:id/close`, `POST /tables/sessions/:id/cancel` |
| Pedidos (2) | `GET /orders`, `GET /orders/:id` |
| Restaurante (1) | `GET /restaurants/:restaurantId` |

- `resume` entra porque una sesión de caja suspendida no se puede cerrar sin reanudarla.
- No entran abrir caja, abrir mesa, `POST /orders`, `POST /pos/sessions/:id/checkout` ni `/sale`. Como no se puede abrir nada nuevo, lo pendiente se agota solo.
- No hay plazo propio. Con la suscripción vencida, la plataforma suspende el tenant al acabar `plat.suscripcion.dias_gracia` y el token siguiente sale sin tenant.
- El rol se sigue exigiendo: un mozo no cierra la caja.

## Permisos, eventos y auditoría

- Sin permisos ni manifiesto nuevos. Se usa `rest.restaurante.editar`.
- Los siete permisos sensibles se exigen como cualquier otro. El segundo control es el PIN de SP-23.
- Sin eventos nuevos. Las denegaciones quedan en `seg.evento_seguridad` como `ACCESO_DENEGADO`.

## RF, criterios y RNF

| ID | Cobertura |
|---|---|
| REST-RF-010 | Mecanismo. REST-CA-027: el permiso se evalúa por sucursal, probado en `/restaurants`; las anulaciones llegan con SP-11 y SP-23. REST-CA-029: 403 y registro, en rutas migradas y modo `PERMISOS` |
| REST-RF-009 | REST-CA-025 parcial: el suspendido pierde el acceso en 60 s como máximo |
| REST-RN-025 | Parcial: permiso en la sucursal activa. PIN en SP-23 |
| REST-CA-009 | No se cumple. Se reduce el daño: la caja abierta se puede cerrar |

RNF propios: RNF-010 (aislamiento), RNF-012 (OWASP ASVS 2), RNF-026 (registros sin datos personales) y RNF-101 (permisos con caché).

## Plan de implementación

`/spec-impl` pide confirmación antes de cada `git push` y antes del paso 9.

1. **Contrato.** En una rama del monorepo, crear `03c`, su reversión y su prueba SQL. Ampliar `db-esquemas.test.mjs`. Verificar con PGlite y abrir el PR.
2. **Base de pruebas.** En la rama `cc/SP-09-contexto-y-guard` del restaurante, agregar a `plataforma-minima.sql` `accesos_usuario` y `registrar_acceso_denegado` con las mismas firmas, permisos por rol y estado de la suscripción.
3. **Accesos.** `accesos.service.ts` con su caché, y `SesionService` leyendo de él. `roles` y `restaurants` siguen iguales para los guards actuales. Las pruebas E2E corren con caché 0.
4. **Modo y registro.** `modo-de-seguridad.ts` y `registro-de-denegaciones.service.ts`, con pruebas unitarias.
5. **Guard y decoradores.** `ContextoSucursalGuard` con la pertenencia de hoy, los códigos de error y los modos. Se borra `PertenenciaRestauranteGuard`, `RolesGuard` atiende el modo y CORS admite la cabecera. Ninguna ruta está migrada todavía.
6. **`/restaurants` y perfil.** Decoradores, parámetros, lista filtrada y rutas retiradas. Ajustar las pruebas de organización.
7. **Terminar lo abierto.** `@PermiteTerminar` en las 20 rutas, con sus pruebas E2E.
8. **PR del restaurante.** README, `.env.example` y CI en verde.
9. **Dev.** Integrado el PR del monorepo, aplicar `03c` con `pnpm db:up:remoto`. El backend nuevo no arranca sesiones sin ella.
10. **Humo en dev** con Playwright y el tenant `rincon-del-blady`: el cajero abre caja y mesa, se vence la suscripción, cobra la mesa y cierra la caja; se restaura la suscripción. El usuario ingresa las claves y autoriza el cambio de la suscripción.
11. **Cierre.** Guía del contrato, `supabase-ambientes.md`, checklist y roadmap: SP-09 en 12 h y repo «R y P»; SP-10 y SP-11 agregan `@Permiso` sin quitar `@Roles`; el retiro de `RolesGuard` pasa a después de SP-30. Pasar `code-simplifier` sobre los archivos modificados.

## Criterios de aceptación

Contrato (PostgreSQL 16, CI del monorepo):

- [x] En una sucursal operativa, `roles` coincide con `roles_usuario`, y `permisos` con la unión de los `rest.*` de `permisos_efectivos` sin unidad y con cada unidad activa.
- [x] Con la suscripción vencida, cancelada o cumplida, y con la sucursal inactiva, devuelve la fila con `operativa = false` y los mismos roles y permisos.
- [x] Devuelve cero filas sin `app.tenant_id`, con otro tenant, con el usuario bloqueado, con la membresía suspendida y con la asignación revocada, vencida o futura.
- [x] No devuelve ningún `plat.*`. Un rol propio del tenant aporta permisos, pero no aparece en `roles`.
- [x] `sazonpos_app` alcanza exactamente 13 funciones y ninguna tabla de plataforma; `anon` y `authenticated`, ninguna.
- [x] La reversión de `03c` deja las 12 funciones de SP-07 y la migración se puede volver a aplicar.

Unitarias (restaurante):

- [x] Diez lecturas simultáneas del mismo usuario hacen una sola consulta; pasados 60 s hacen otra.
- [x] Un error o una respuesta sin accesos no se guarda.
- [x] Una denegación con lo guardado de más de 5 s relee la base; con menos, no.
- [x] Dos tenants con el mismo usuario no comparten entrada.
- [x] `SEGURIDAD_MODO=OTRO` y `SEGURIDAD_CACHE_SEGUNDOS=-1` impiden arrancar; sin las variables valen `SOMBRA` y 60.
- [x] La misma denegación dos veces en un minuto se registra una vez. Si el registro falla, la respuesta es la misma.

API (E2E, como `sazonpos_app`):

- [x] Cada fila de la tabla «Qué sucursal se usa» responde su estado y su código.
- [x] Un usuario administrador en A y cajero en B recibe 200 en `PATCH /restaurants/A` y, en modo `PERMISOS`, 403 `SIN_PERMISO` en `PATCH /restaurants/B`.
- [x] En modo `SOMBRA`, esa segunda petición pasa y deja una fila `ACCESO_DENEGADO` con `modo = 'SOMBRA'`.
- [x] En los dos modos, el administrador de A recibe 403 en `status`, `location` y `delivery-settings` de B, del mismo tenant y de otro.
- [x] En modo `PERMISOS`, el cajero lee `GET /restaurants/A` y una ruta sin migrar sigue decidida por `@Roles`.
- [x] `GET /restaurants` responde 200 solo con los restaurantes del usuario.
- [x] `GET /restaurants/slug/x` responde 404 y `GET /restaurants/nearby`, 400.
- [x] Una petición `OPTIONS` con `X-Sucursal-Id` desde un origen permitido la admite.
- [x] La lista de rutas públicas no cambia, y toda ruta no pública responde 401 sin token.
- [x] El SSE de importación sigue entregando sus eventos.

Terminar lo abierto (E2E, con suscripción vencida y con sucursal inactiva):

- [x] Con caja y mesa abiertas, el cajero cobra la mesa, cuenta el efectivo, cierra la caja y descarga su reporte.
- [x] Una sesión de caja suspendida se reanuda y se cierra.
- [x] Abrir caja, abrir mesa, `POST /orders`, `checkout`, `/sale` y `PATCH /restaurants/A` responden 403 `SUCURSAL_NO_OPERATIVA`.
- [x] Recorriendo los metadatos, las rutas con `@PermiteTerminar` son exactamente las 20 del spec.
- [x] El mozo sigue recibiendo 403 al cerrar la caja.
- [x] `GET /auth/profile` responde 200. Al restaurar la suscripción, abrir caja vuelve a funcionar en 5 s o menos.

Dev:

- [x] `sazonpos_app` ejecuta 13 funciones y `get_advisors` de seguridad no muestra avisos nuevos.
- [x] El humo del paso 10 termina en el navegador, sin errores 500 ni `42501` en el log.
- [x] Con el frontend actual, sin `X-Sucursal-Id`, el cajero abre caja, cobra y cierra.

Cierre:

- [x] El CI de los dos PR termina en verde.
- [x] `git grep PertenenciaRestaurante` no encuentra nada en `backend/`.
- [x] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`.

Este spec no cambia pantallas. El frontend solo se usa para el humo.

## Decisiones

- **Sí:** los permisos sensibles solo exigen el permiso; el PIN llega en SP-23. Decisión del usuario. Corrige lo que anotó SP-08, que esperaba aal2 aquí.
- **No:** aal2 para cajero y cocina. Tendrían que usar TOTP para anular un pedido en plena atención.
- **Sí:** terminar lo abierto, limitado a mesas y caja. Decisión del usuario. No deja dinero ni mesas a medias.
- **No:** cobrar en caja con la suscripción vencida. `checkout` crea el pedido y lo cobra a la vez: sería seguir vendiendo.
- **Sí:** sin plazo propio. Decisión del usuario. Nada nuevo se puede abrir, y la gracia de la plataforma pone el corte final.
- **Sí:** una sola función que devuelve roles, permisos y estado. Una lectura por minuto y usuario, en vez de tres.
- **No:** quitar la condición de vigencia a `seg.permisos_efectivos`. La usan todos los productos.
- **Sí:** caché en memoria de 60 s, sin leer `versiones()`. Decisión del usuario. Es la vigencia que ya usa la plataforma, y evita Redis y un viaje a la base por petición.
- **Sí:** releer antes de negar. Quien acaba de recibir un permiso no espera un minuto.
- **Sí:** `@Roles` convive con `@Permiso` hasta el corte de SP-30. Decisión del usuario. Sin él, el modo sombra no tiene quién decida.
- **Sí:** la sucursal ajena se bloquea también en sombra. Decisión del usuario. La sombra prueba la matriz de permisos, no el aislamiento.
- **Sí:** estrenar en `/restaurants`. Decisión del usuario. Prueba el guard con rutas reales y cierra huecos conocidos.
- **Sí:** leer el restaurante exige solo acceso a la sucursal. Decisión del usuario. Sus datos ya son públicos en gran parte y no toca el manifiesto.
- **Sí:** retirar `nearby` y `slug`. Decisión del usuario. Nadie las llama y no filtran por tenant.
- **Sí:** contexto en la petición. Nadie lo necesita fuera del controlador todavía; SP-13 y SP-14 deciden si hace falta otra vía.
- **Sí:** un solo guard para pertenencia y permiso. Dos leerían la misma sucursal con reglas que podrían separarse.
- **No:** adivinar la sucursal cuando hay varias. Un cobro podría caer en el local equivocado.
- **No:** renombrar `@Public`. Funciona y el cambio no aporta nada.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| `accesos_usuario` repite las condiciones de `seg` y puede separarse de ellas | La prueba compara su resultado con `permisos_efectivos` y `roles_usuario` en las sucursales operativas |
| Quitar un rol o bloquear a un usuario tarda hasta 60 s | Aceptado por el usuario. Reiniciar el backend lo aplica al momento |
| Con varias instancias del backend, cada una tiene su caché | El máximo sigue siendo 60 s. El piloto usa una |
| En una ruta sin migrar que recibe solo un id, quien tiene una sucursal operativa y otra no puede operar la segunda | SP-10 y SP-11 comprueban la sucursal del recurso. El piloto tiene una sola |
| Las rutas de caja y mesas por id no comprueban la sucursal del recurso | Ya pasa hoy. Lo cierra SP-11 |
| La carta QR puede agregar pedidos a una mesa abierta con la suscripción vencida | Es pública y no cambia aquí. La mesa se cobra y se cierra igual; no se pueden abrir otras |
| El backend nuevo se despliega sin `03c` | Toda petición con sesión fallaría. El orden queda en `supabase-ambientes.md` para SP-27 y SP-29 |
| El humo vence la suscripción real de dev | Se anotan los valores antes, se restauran al terminar y se comprueba abriendo caja |

## Lo que **no** entra en este spec

- `@Permiso` y recursos por id en los demás controladores (SP-10 y SP-11).
- PIN de supervisor (SP-23).
- Selector de sucursal, cabecera desde el frontend y avisos en pantalla (SP-12).
- Retiro de `RolesGuard` y roles propios del tenant (después de SP-30).
- REST-CA-009 en la plataforma.
- Permisos por caja.
- Staging y producción (SP-27 y SP-29).

Cada uno, si llega, va en su propio spec.
