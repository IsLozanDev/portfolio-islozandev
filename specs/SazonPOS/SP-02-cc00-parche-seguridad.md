# SPEC SP-02 — SazónPOS: parche de seguridad CC-00

> **Status:** Implementado
> **Depends on:** SP-01
> **Date:** 2026-12-28
> **Objective:** Cerrar los hallazgos P0 y P1 de seguridad del backend del restaurante: ninguna ruta responde sin sesión salvo las públicas declaradas, cada usuario opera solo sobre sus restaurantes, Socket.IO exige token y el HTTP queda con cabeceras, límite de tasa y Swagger apagado en producción.

## Por qué existe este spec

Fila SP-02 de `docs/roadmap-sazonpos.md`. Contexto: `docs/spec-context/sazonpos/sp-linea-base-y-cc00.md` (§6.4 a §6.7 y dudas 4 a 9 y 11). Aplica el RFC CC-00 del control de cambios y la historia F-01, que nunca se aplicó. ADR-24: las vulnerabilidades críticas se corrigen antes y aparte de la integración.

El código se implementa en `D:\Proyecto\_isLozanDev\restaurant` (remoto `IsLozanDev/project-restaurant`). En el monorepo solo vive este archivo.

Parte de lo que entra es temporal. Permanente: guard global, `@Public`, Socket.IO autenticado, helmet, límite de tasa, Swagger apagado. Temporal: los `@Roles` nuevos y el guard de pertenencia (SP-09 a SP-11 los reemplazan por `@Permiso` y `@SucursalActiva`) y la administración local de usuarios y roles (SP-07 la retira).

Estimado: 9 h (2,5 h guard global, públicas y roles; 2 h pertenencia y asignación de roles; 1,5 h Socket.IO; 1 h helmet, límite de tasa, Swagger y `?token=`; 2 h prueba E2E, humo y cierre).

Estado del repo al escribir (2026-12-28, `main` en `f7e4a68`):

- No existe `APP_GUARD`. `JwtAuthGuard` ya respeta `@Public` y lo usan 2 rutas.
- Sin guard: `user.controller` (16), `role.controller` (14), `categoria` y `valor` de maestros (13), `oauth.controller` (2), `public-restaurant`, `guest-customer`, las 4 `GET /menu/public/…` y `app.controller` (`GET /`, `GET /health`, `POST /uploads/image`).
- `menu/controllers/menu.controller.ts` no está en `controllers` de `MenuModule`: es código muerto. Resuelve la duda 4 del contexto.
- `POST /auth/login` devuelve la entidad `User` completa, con `password_hash`; el frontend la guarda en `localStorage` con `...backendUser`.
- `orders.gateway.ts`: `cors: { origin: '*' }`, sin `handleConnection`, `server.emit` a todos.
- `JwtStrategy` acepta `?token=` en cualquier ruta.
- No están instalados `helmet`, `@nestjs/throttler` ni `supertest`. Swagger se monta siempre.
- 21 usos de `@Query('restaurantId')` o `restaurants[0]` en controladores.
- `JwtPayload`: `sub`, `email`, `first_name`, `last_name`, `roles: string[]`, `restaurants: string[]`. Los roles van sin restaurante.

## Alcance

**Entra:**

- Guard global de sesión y de roles, con la lista cerrada de rutas públicas.
- `@Roles` en users, roles, maestros, tables, `POST /uploads/image` y los endpoints de `auth.controller` que hoy solo piden sesión.
- Pertenencia: guard global que rechaza un `restaurantId` ajeno; reglas de `assign-role` y `revoke-role`; dueño o pertenencia en `GET /orders/:id`.
- `POST /auth/register` restringido y retiro de la pantalla de registro del frontend.
- Retiro de `POST /payments/webhook`, de `menu.controller.ts` y de `config/database.config.ts`.
- `password_hash` fuera de toda respuesta.
- Socket.IO: token en el handshake, salas por restaurante, CORS con los orígenes del HTTP; el frontend envía el token.
- helmet, límite de tasa en tres niveles, Swagger solo fuera de producción, `?token=` solo en la ruta del SSE.
- Prueba E2E de seguridad en el job `baseline` del CI.

**Fuera de alcance (otros specs):**

- Supabase Auth, bloqueo tras 5 intentos fallidos y retiro del emisor propio: SP-07 y SP-08.
- `@Permiso`, `@SucursalActiva` y recursos pedidos por id (salvo `GET /orders/:id`): SP-09.
- Retirar los `@UseGuards(JwtAuthGuard, RolesGuard)` locales, `RolesGuard` y las rutas duplicadas de `ProductController`: SP-10 y SP-11.
- Unificar los nombres de rol (`admin` y `restaurant_admin`, `waiter` y `mesero`): SP-03.
- Token de mesa firmado para la carta QR (REST-RNF-015): spec nuevo, sin número, junto a SP-21.
- Firma HMAC del webhook de pagos: TR-PAG.
- Reemplazar `?token=` del SSE por `fetch` con cabecera: SP-07.
- RLS: llega con SP-04 y SP-05.
- Cambios de base de datos: este spec no trae migraciones.

## Base de código reutilizada

- `auth/guards/jwt-auth.guard.ts` y `auth/decorators/public.decorator.ts`: se conservan; el guard pasa a global.
- `auth/guards/roles.guard.ts` y `auth/decorators/roles.decorator.ts`: se conservan; el guard pasa a global. Su regla actual no cambia: sin `@Roles` deja pasar, `super_admin` pasa siempre.
- `AuthService.getUserRoles(userId, restaurantId)`: se usa para saber el rol de quien llama en un restaurante concreto.
- `config/entorno.ts` (`leerOrigenesPermitidos`, `validarEntorno`): se reutiliza para el CORS del socket.
- Job `baseline` de `.github/workflows/ci.yml`: se le agrega la prueba E2E; ya tiene PostgreSQL 16 con el baseline aplicado.

## Modelo de datos

No se crean ni cambian tablas. No hay migración.

Archivos nuevos del backend:

```
src/modules/auth/constants/grupos-de-roles.ts          ROLES_ADMINISTRACION, ROLES_SALON, ROLES_CAJA, ROLES_GESTION_SALON
src/modules/auth/guards/pertenencia-restaurante.guard.ts
src/modules/auth/guards/limite-de-tasa.guard.ts        extiende el guard de @nestjs/throttler
src/config/adaptador-socket-io.ts                      IoAdapter con CORS desde ORIGENES_PERMITIDOS
src/config/limites-de-tasa.ts                          nombres y valores por defecto de los tres niveles
test/jest-e2e.json
test/seguridad.e2e-spec.ts
test/sembrar-seguridad.ts                              dos restaurantes y sus usuarios de prueba
```

Archivos que se borran: `src/modules/menu/controllers/menu.controller.ts`, `src/config/database.config.ts`, `restaurant-frontend/src/app/features/auth/register/` (carpeta).

Grupos de roles (cada uno incluye los sinónimos que hoy no equivalen; `super_admin` pasa siempre por `RolesGuard`):

| Constante | Roles |
|---|---|
| `ROLES_ADMINISTRACION` | `restaurant_admin`, `admin` |
| `ROLES_GESTION_SALON` | `restaurant_admin`, `admin`, `manager` |
| `ROLES_CAJA` | `restaurant_admin`, `admin`, `manager`, `cashier` |
| `ROLES_SALON` | `restaurant_admin`, `admin`, `manager`, `cashier`, `waiter`, `mesero` |

Rutas públicas (lista cerrada; la prueba E2E falla si aparece otra):

| Ruta | Nivel de límite |
|---|---|
| `POST /auth/login`, `POST /auth/oauth/google`, `POST /auth/oauth/microsoft` | auth |
| `GET /public/restaurant/:id`, `POST /customers/guest`, las 4 `GET /menu/public/…`, `GET /tables/public`, `POST /orders/public/qr`, `GET /tables/sessions/public/by-table/:tableId` | público |
| `GET /`, `GET /health` | sin límite |

Política de roles por controlador:

| Controlador o ruta | Regla |
|---|---|
| `auth/user.controller`, `auth/role.controller` (clase) | `ROLES_ADMINISTRACION` |
| `auth.controller`: `register`, `assign-role`, `revoke-role`, `activate`, `deactivate`, `verify-email` | `ROLES_ADMINISTRACION`, más las reglas de pertenencia de abajo |
| `maestros/categoria`, `maestros/valor` | Lectura: solo sesión. Escritura: solo `super_admin` |
| `POST /uploads/image` | Los mismos roles que hoy tiene `POST /menu/products` en `ProductController` |
| tables: `GET` de mesas, áreas, sesiones, reservas y `pre-bill` | `ROLES_SALON` |
| tables: crear, editar o borrar áreas y mesas | `ROLES_GESTION_SALON` |
| tables: `PATCH /tables/:id/status`, abrir sesión, `request-bill` | `ROLES_SALON` |
| tables: `cancel`, `close`, `pay` de sesión | `ROLES_CAJA` (el mozo no cobra, cierra ni cancela) |
| reservas: cambiar estado | `ROLES_SALON` |
| reservas: crear y `/reservations/my` | `ROLES_SALON` más `customer` |
| `GET /orders/:id` | Sesión; responde 403 si quien llama no es el cliente del pedido ni pertenece a su restaurante |
| core, customers, delivery, employees, inventory, pos, payments, orders (resto) | Sin cambio de roles |

Reglas de pertenencia:

- `PertenenciaRestauranteGuard` (global, después del de sesión): lee `restaurantId` y `restaurant_id` de query, parámetros de ruta y cuerpo. Si alguno no está en `req.user.restaurants`, responde 403. Exentos: rutas `@Public` y `super_admin`.
- `assign-role` y `revoke-role`: quien llama debe tener un rol de `ROLES_ADMINISTRACION` **en ese `restaurant_id`**, consultado con `getUserRoles` (el JWT no separa roles por restaurante). Asignar o revocar el rol `super_admin` exige ser `super_admin`.
- `activate`, `deactivate`, `verify-email`: el usuario destino debe compartir al menos un restaurante con quien llama.

Límite de tasa (ventana de 60 s, contador en memoria):

| Nivel | Clave | Variable | Por defecto |
|---|---|---|---|
| auth | IP | `LIMITE_TASA_AUTH` | 10 |
| público | IP | `LIMITE_TASA_PUBLICO` | 30 |
| usuario | `sub` del token | `LIMITE_TASA_USUARIO` | 300 |

Las tres variables son opcionales y se agregan a `.env.example`.

Socket.IO:

- Handshake: el cliente envía `auth: { token }`. Sin token, con token inválido o de un usuario inactivo, el servidor desconecta.
- Salas: `restaurant:{id}`, una por cada id de `restaurants` del token.
- `emitOrderReady` emite a `restaurant:{payload.restaurantId}`, no a todos.

## Plan de implementación

Regla para todo el plan: rama `cc/SP-02-parche-seguridad` desde `main`; `/spec-impl` se detiene y pide confirmación antes de cada `git push`. No se escribe en la base real.

1. **Dependencias.** Backend: `helmet`, `@nestjs/throttler`; de desarrollo: `supertest`, `@types/supertest`, `socket.io-client`. Antes de usarlas, consultar su documentación vigente con `ctx7` (API de `@nestjs/throttler` y de `IoAdapter` para NestJS 11).
2. **Grupos de roles.** Crear `grupos-de-roles.ts` con las cuatro constantes.
3. **Rutas públicas.** Marcar `@Public` en `oauth.controller`, `public-restaurant.controller`, `guest-customer.controller`, las 4 `GET /menu/public/…`, `GET /tables/public`, `POST /auth/login`, `GET /` y `GET /health`.
4. **Guards globales.** En `app.module.ts`, `APP_GUARD` en este orden: `JwtAuthGuard`, `LimiteDeTasaGuard`, `RolesGuard`, `PertenenciaRestauranteGuard`. Los `@UseGuards` locales existentes no se tocan. Tras este paso el backend arranca y toda ruta no pública exige sesión.
5. **Roles por controlador.** Aplicar la tabla de política: users, roles, `auth.controller`, maestros, `POST /uploads/image` y los cuatro controladores de tables.
6. **Pertenencia.** Implementar `PertenenciaRestauranteGuard`. En `auth.controller`, restaurar `@Request() req` en `assign-role` y `revoke-role` y aplicar sus reglas en `AuthService`. Regla de restaurante compartido en `activate`, `deactivate` y `verify-email`. Regla de dueño o pertenencia en `GET /orders/:id`.
7. **`password_hash`.** Método `toJSON` en `auth/entities/user.entity.ts` que omite `password_hash`. En el frontend, `mapBackendUser` deja de copiar ese campo y `AuthService` reescribe el usuario guardado en `localStorage` al iniciar si aún lo contiene.
8. **Registro.** `@Roles(...ROLES_ADMINISTRACION)` en `POST /auth/register`. Frontend: borrar `features/auth/register/`, su ruta en `auth.routes.ts`, el enlace en `login.component.html`, el método `register` de `core/auth.service.ts` y la mención en `auth.interceptor.ts`.
9. **Retiros.** Quitar `POST /payments/webhook` de `payment.controller.ts` junto con el DTO y el método de servicio que solo él use. Borrar `menu.controller.ts` y sus importaciones. Borrar `config/database.config.ts` tras confirmar con `grep` que nadie lo importa.
10. **Socket.IO en el backend.** `AdaptadorSocketIo` registrado en `main-nestjs.ts` con los orígenes de `ORIGENES_PERMITIDOS`; se quita `cors: { origin: '*' }` del decorador. `OrdersGateway.handleConnection` verifica el token con `JwtService`, comprueba que el usuario esté activo y une el socket a sus salas. `emitOrderReady` emite a la sala. `OrdersModule` importa lo necesario de `AuthModule`.
11. **Socket.IO en el frontend.** `socket.service.ts` envía `auth: { token }` con el token de `AuthService`, no conecta si no hay sesión y se desconecta al cerrar sesión.
12. **Endurecimiento HTTP.** `helmet` en `main-nestjs.ts`. Swagger solo si `NODE_ENV` no es `production`; el mensaje de `GET /` deja de anunciar `/api/docs`. Extractor de `?token=` en `jwt.strategy.ts` limitado a la ruta del `@Sse('jobs/:jobId/stream')` de `inventory.controller.ts`.
13. **Límite de tasa.** `ThrottlerModule` con los tres niveles de `limites-de-tasa.ts`. `LimiteDeTasaGuard` elige el nivel: auth en `login` y OAuth, público en las demás `@Public` salvo `GET /` y `GET /health`, usuario en el resto con el `sub` como clave. Variables nuevas en `.env.example`.
14. **Prueba E2E.** `test/seguridad.e2e-spec.ts` levanta `AppModule` contra la base del baseline, siembra con `sembrar-seguridad.ts` (restaurantes A y B; un `restaurant_admin`, un `cashier`, un `waiter` y un `customer` en A; un `restaurant_admin` en B) y cubre los criterios de aceptación marcados «E2E». La lista de rutas se obtiene de los controladores registrados con `DiscoveryService` y los metadatos de ruta, no se escribe a mano. Script `test:e2e` en `package.json`.
15. **CI.** El job `baseline` corre `npm run test:e2e` después de `migration:run`, con los tres límites altos por variable salvo en el caso del 429.
16. **Documentación.** `README.md`: lista de rutas públicas, variables de límite de tasa y cómo correr `test:e2e` con un `postgres:16` desechable.
17. **PR y cierre.** PR de `cc/SP-02-parche-seguridad` a `main` con el CI en verde. Al integrarlo, marcar SP-02 y CC-00 en `docs/roadmap-sazonpos.md` y en `docs/spec-context/sazonpos/README.md`, y registrar las horas reales.

### Verificación

- En local: `npm run build`, `npm test` y `npm run test:e2e` (contra un `postgres:16` desechable con el baseline) en backend; `npm run build` y pruebas en frontend. Evidencia: la salida de cada comando.
- Humo manual con backend y frontend levantados contra la base actual, con un usuario de cada rol que exista en ella: ingreso; piso del mozo (abrir mesa, pedir, pedir la cuenta, recibir `order:ready`); caja (abrir, cobrar, cerrar); producción; carta QR de una mesa y pedido como invitado (REST-CA-019, 174 y 264). Consola del navegador sin errores 401 ni 403 inesperados.
- Si la app no levanta o algún rol no se pudo probar, se dice así en el cierre.

## Criterios de aceptación

- [x] E2E: toda ruta registrada que no está en la lista de públicas responde 401 sin token.
- [x] E2E: el conjunto de rutas con `@Public` es exactamente la lista de este spec.
- [x] E2E: cada ruta pública responde sin token con un estado distinto de 401 y 403.
- [x] E2E: un `customer` recibe 403 en `POST /auth/assign-role`.
- [x] E2E: el `restaurant_admin` de A recibe 403 al asignar un rol en B, y 403 al asignar `super_admin` en A.
- [x] E2E: el `cashier` de A recibe 403 al pedir una ruta con `restaurantId` de B por query, por cuerpo y por parámetro de ruta.
- [x] E2E: el `waiter` recibe 403 en `DELETE /tables/areas/:id` y en `pay`, `close` y `cancel` de una sesión de mesa.
- [x] E2E: un `cashier` recibe 403 en `POST /maestros/…` y 200 en su `GET`.
- [x] E2E: `POST /auth/register` sin token responde 401 y con `cashier` responde 403.
- [x] E2E: `POST /payments/webhook` responde 404.
- [x] E2E: la respuesta de `POST /auth/login` y la de `GET /auth/profile` no contienen la clave `password_hash`.
- [x] E2E: un socket sin token o con token inválido queda desconectado.
- [x] E2E: un socket del restaurante A no recibe `order:ready` de B, y uno de B sí.
- [x] E2E: superar `LIMITE_TASA_AUTH` en `POST /auth/login` devuelve 429.
- [x] E2E: con `NODE_ENV=production`, `GET /api/docs` responde 404.
- [x] E2E: `?token=` válido en una ruta distinta del SSE responde 401.
- [x] E2E: una respuesta cualquiera trae las cabeceras de helmet (`X-Content-Type-Options: nosniff`).
- [x] Tras ingresar en el frontend, ningún valor de `localStorage` contiene `password_hash`.
- [x] La ruta `/auth/register` del frontend no existe y la pantalla de ingreso no la enlaza.
- [x] `menu.controller.ts` y `config/database.config.ts` no existen y el backend compila y arranca.
- [x] `grep -rn "origin: '\*'" backend/src` no devuelve nada.
- [ ] El humo manual pasa: ingreso, piso del mozo con `order:ready`, caja, producción y carta QR con pedido de invitado.
- [x] El CI corre en el PR y sus tres trabajos terminan en verde, con `test:e2e` dentro de `baseline`.
- [x] No hay migraciones nuevas en `backend/src/migrations/`.
- [x] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`: nombres completos, sin números ni cadenas mágicas, funciones con una responsabilidad.

## Cierre (2026-12-28)

PR #2 de `project-restaurant` (`cc/SP-02-parche-seguridad`), con el CI en verde y `test:e2e` (25 pruebas) dentro de `baseline`. Al escribir esto el PR sigue abierto, sin integrar. Horas reales: pendiente de registrar (estimado 9 h).

Pendiente: el humo manual contra la base actual con un usuario por rol (único criterio sin marcar). `backend/.env` necesita `ORIGENES_PERMITIDOS`.

Cambios respecto a lo escrito arriba:

- `POST /users/:id/roles` y `DELETE /users/:id/roles/:roleId` aplican la misma regla que `assign-role` y `revoke-role`: sin ella un administrador podía asignarse `super_admin`.
- `activate`, `deactivate` y `verify-email` exigen administrar, consultado en base, un restaurante del usuario destino (no basta compartirlo), y no permiten gestionar a un `super_admin`.
- `DELETE /tables/reservations/:id`: `ROLES_SALON` más `customer`.
- El límite de tasa cuenta por nivel y clave, no por ruta. `@NivelDeTasa` marca las excepciones (auth, sin límite).
- `test:e2e` corre al final del job `baseline`, para no alterar las verificaciones del baseline. La prueba fija ella misma los límites.
- Archivos nuevos no listados: `config/configurar-aplicacion.ts`, `auth/utils/sesion-de-usuario.ts`, `auth/decorators/nivel-de-tasa.decorator.ts`, y en `test/`: `swagger-produccion.e2e-spec.ts`, `levantar-aplicacion.ts`, `tsconfig.json`, `doble-jwks-rsa.ts`. También se borró `RegisterRequest` del frontend.

## Decisiones

| Decisión | Alternativa descartada | Motivo |
|---|---|---|
| `POST /auth/register` solo para administradores y se retira la pantalla de registro | Público con límite de tasa; dejarlo para SP-07 | Decisión del usuario. El invitado usa `POST /customers/guest` y los usuarios llegan por invitación |
| Se retira `POST /payments/webhook` | Dejarlo con sesión | Decisión del usuario. No hay pasarela y un usuario autenticado podría falsear un pago; vuelve con TR-PAG y firma HMAC |
| `?token=` solo en la ruta del SSE | Reemplazarlo ya por `fetch` con cabecera; dejarlo en todas | Decisión del usuario. Pocas líneas ahora; el reemplazo va con SP-07 |
| El mozo no cobra, cierra ni cancela la sesión de mesa | Que el mozo cobre y cierre | Decisión del usuario |
| Límite de tasa en tres niveles: 10 y 30 por IP, 300 por usuario | Solo auth y públicas; uno global por IP | Decisión del usuario. Un local entero sale por una IP: el límite general va por usuario |
| Prueba E2E con supertest en el job con PostgreSQL 16 | Solo unitarias por metadatos; ambas | Decisión del usuario. Prueba el cableado real de los guards |
| `RolesGuard` también global, sin retirar los `@UseGuards` locales | Quitar los decoradores locales en los 25 controladores | El retiro es de SP-10 y SP-11; correr el guard dos veces no cambia el resultado |
| Guard de pertenencia sobre query, ruta y cuerpo | Interceptor; revisar los 21 usos uno por uno | Un solo punto y corre antes del controlador. No cubre recursos por id: limitación aceptada hasta SP-09 |
| Rol de quien asigna consultado en base por restaurante | Confiar en `roles` del JWT | El JWT mezcla roles de todos los restaurantes: un `cashier` de A con `restaurant_admin` en B pasaría |
| `toJSON` en `User` para ocultar `password_hash` | `ClassSerializerInterceptor` global con `@Exclude`; `select: false` | Cubre toda respuesta que serialice un usuario sin cambiar cómo se serializan las demás entidades; `select: false` rompe `validateUser` |
| CORS del socket con un `IoAdapter` propio | Leer la variable en el decorador `@WebSocketGateway` | El decorador se evalúa al importar, antes de que `ConfigModule` cargue el `.env` |
| Contador del límite de tasa en memoria | Redis | Hay una sola instancia del backend; Redis se evalúa en SP-29 |
| Constantes de grupos de roles con los sinónimos | Unificar nombres de rol | La unificación es de SP-03 con el manifiesto |
| `POST /uploads/image` con los roles de `POST /menu/products` | Solo sesión | Solo sube imágenes de producto y categoría: quien crea productos es quien sube |
| `maestros`: escritura solo `super_admin` | `restaurant_admin` también | Texto de CC-00: es un catálogo global, sin restaurante |
| Sin interruptor | `SEGURIDAD_CC00=off` | Un interruptor reabriría los endpoints; la reversión es desplegar `v1.0-pre-integracion` |
| Se borra `menu.controller.ts` | Protegerlo igual que `ProductController` | No está registrado en `MenuModule`: ninguna ruta suya existe |

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Una pantalla usa una ruta que queda con un rol que el usuario real no tiene (sinónimos, política de tables deducida) | Grupos con los dos nombres de cada rol; humo manual con un usuario por rol; lo que falle se corrige en el PR y se anota |
| El guard de pertenencia bloquea al rol `customer`, que envía `restaurant_id` al reservar o pedir | El cliente recibe su rol en un restaurante al registrarse, así que lo lleva en `restaurants`. Caso en la prueba E2E; si falla, la ruta se exime con una razón escrita en el PR |
| El guard de pertenencia toma por `restaurantId` un campo del cuerpo que significa otra cosa | Solo lee las dos claves exactas en el primer nivel del cuerpo; el E2E recorre las rutas con un usuario válido de A |
| Sin `trust proxy`, tras un proxy todas las peticiones comparten IP y `login` se bloquea a 10 por minuto para todos | Hoy no hay despliegue. Se anota como requisito de SP-27; los umbrales son variables |
| El límite por usuario frena la caja en hora punta | 300 por minuto por usuario y configurable; se observa en la UAT (SP-30) |
| El token del socket vence (24 h) con la pantalla del mozo abierta | El cliente ya limita los reintentos a 5; al volver a ingresar reconecta. La renovación llega con SP-08 |
| La API de `@nestjs/throttler` o de `IoAdapter` difiere de lo supuesto en NestJS 11 | Paso 1: se consulta la documentación antes de escribir el guard y el adaptador |
| La enumeración de rutas con `DiscoveryService` omite alguna | El E2E compara su total con el número de rutas que NestJS registra al arrancar |
| Quitar el registro rompe el alta del comensal por OAuth | `oauth.service.ts` crea el usuario por su cuenta y no pasa por `/auth/register`; caso de humo con Google si hay credenciales en el entorno |

## Lo que **no** entra en este spec

- Supabase Auth, MFA o bloqueo de cuenta.
- Permisos `rest.*`, `@Permiso` o `@SucursalActiva`.
- Retirar `RolesGuard`, `permissions.guard.ts` o los `@UseGuards` locales.
- Token de mesa firmado para la carta QR.
- Unificar nombres de rol o tocar las pantallas de usuarios y roles.
- RLS o cualquier migración.
- ESLint, o pruebas de dominio más allá del E2E de seguridad.
