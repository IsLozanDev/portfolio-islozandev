# Contexto para linea-base-repo (SP-01) y cc00-parche-seguridad (SP-02)

Paquete de contexto (no es el spec). Fuentes: `docs/roadmap-sazonpos.md`, `SazonPOS_Informe_Brechas.docx` §4 y §5, `SazonPOS_Control_Cambios_Integracion_Transversal.docx` §3, §6, §7 (CC-00) y §9.1, `datos/endpoints.tsv` del zip (Anexo A), `SRS_REST_SazonPOS.xlsx` (hojas RF, Criterios GWT, RNF, Reglas de negocio), `3_plan.json` (F-01) y el repo `D:\Proyecto\_isLozanDev\restaurant` leído el 2026-12-27.

Los dos specs se implementan en el repo del restaurante, no en el monorepo. No hay cambios de base de datos en SP-02; SP-01 solo agrega la migración baseline.

## 1. Alcance y dependencias

- Fase 0 de la hoja. SP-01 no depende de nada; SP-02 depende de SP-01. Todo lo demás del frente R se apoya en estos dos.
- Sin componente TR: es higiene del repo y un parche de emergencia (ADR-24: las vulnerabilidades críticas se corrigen antes y aparte de la integración).
- Lo que SP-02 pone es en parte temporal. Permanente: guard global, `@Public`, Socket.IO autenticado, helmet, throttler, Swagger apagado. Temporal: los `@Roles` nuevos y el interceptor de `restaurantId`, que SP-09 a SP-11 reemplazan por `@Permiso` y `@SucursalActiva`; y la administración local de usuarios y roles, que SP-07 retira.

| SP | Slug | Áreas | h |
|---|---|---|---|
| 01 | linea-base-repo | (a) repositorio: commits, remoto, etiqueta, ramas; (b) base de datos: baseline y retiro de scripts sueltos; (c) configuración: entornos, secretos por defecto, CI mínimo | 6 |
| 02 | cc00-parche-seguridad | (a) guard global, `@Public` y roles por endpoint; (b) pertenencia al restaurante y asignación de roles; (c) Socket.IO y endurecimiento HTTP | 9 |

- Fuera de alcance: Supabase Auth (SP-07, SP-08), `@Permiso` y contexto de sucursal (SP-09 a SP-11), mover la base al proyecto de la plataforma (SP-05), token de mesa firmado para la carta QR (REST-RNF-015; ver duda 8), firma del webhook de pagos (TR-PAG, diferido), pruebas de dominio (SP-28), subir Angular o NestJS de versión.
- Reglas que sí aplican (hoja, «Reglas de esta hoja»): secretos solo por entorno, migraciones reversibles, código limpio en lo nuevo. No aplican la estructura hexagonal ni la de libs Angular.

## 2. RF y hallazgos

SP-01 no cubre RF. SP-02 protege lo que ya existe; no implementa RF nuevos.

| Origen | ID | Qué pide | Spec |
|---|---|---|---|
| Informe §4 | P0 seguridad | Endpoints sin autenticación: users (16), roles (14), menu (18), maestros (13) | SP-02 |
| Informe §4 | P0 seguridad | Tenant tomado de parámetros en users y customers | SP-02 (mitigación) |
| Informe §4 | P1 seguridad | Sin límite de peticiones ni cabeceras; Swagger en `/api/docs` | SP-02 |
| Informe §4 | P1 configuración | `environment.ts` con USD, inglés, restaurante fijo y URL de devtunnels | SP-01 |
| Informe §4 | P1 repositorio | 37 archivos sin commit | SP-01 |
| Informe §4 | P2 base de datos | 9 scripts `fix-*.js` / `check-*.js` y SQL sueltos | SP-01 |
| Informe §4 | P2 código | `restaurant-new.entity.ts` duplica la tabla y no se usa | SP-01 |
| Control de cambios | CC-00, puntos 1 a 8 | Ver §6 | SP-02 |
| Plan | F-01 (sprint 0, 5 h) | «Aplicar CC-00 si aún no está en producción» | SP-02 |

RF del SRS que tocan estos endpoints, sin cambio funcional aquí: REST-RF-007 y 008 (ingreso), 009 y 010 (usuarios y roles), 012 (revocar sesiones), 077 (invitado), 118 y 119 (carta QR y pedido desde la mesa). Su versión definitiva llega con SP-07, SP-08 y SP-12.

## 3. Criterios GWT

Del control de cambios, CC-00 (los cuatro son criterios de SP-02):

- Ninguna ruta de escritura responde sin sesión.
- Un usuario con rol `customer` recibe 403 en `POST /auth/assign-role`.
- Un cajero de un restaurante recibe 403 al pedir datos de otro.
- El evento `order:ready` solo llega a clientes del mismo restaurante.

Del SRS, para no romperlos (regresión): REST-CA-019 (ingreso correcto), REST-CA-174 (invitado escanea el QR y ve la carta), REST-CA-264 (pedido desde la mesa llega a producción).

Faltan y se proponen:

SP-01
- Clon limpio del repo → `npm ci`, `build`, `lint` y `test` pasan en backend y frontend, en local y en CI.
- Base vacía de PostgreSQL 16 + `migration:run` → el esquema resultante es igual al de la base actual (comparación de `pg_dump --schema-only`).
- Base actual marcada con el baseline → `migration:run` no ejecuta nada y `migration:show` no deja pendientes.
- Arranque sin `JWT_SECRET` o sin `DB_PASSWORD` → el backend no inicia y nombra la variable que falta.
- `grep` de `devtunnels` y del UUID `b71a80e4…` en `src/` de ambos proyectos → sin resultados.
- La etiqueta `v1.0-pre-integracion` existe en el remoto y `main` no tiene commits sin subir.

SP-02
- Petición sin token a cada ruta no marcada `@Public` → 401. Prueba generada desde la lista de rutas, no escrita a mano.
- Las rutas públicas del §6 responden sin token.
- Usuario `restaurant_admin` del restaurante A asigna un rol en el restaurante B → 403. Asignar `super_admin` → 403 para cualquiera que no lo sea.
- Mesero llama a `DELETE /tables/areas/:id` → 403.
- Socket sin token o con token inválido → conexión rechazada. Socket del restaurante A no recibe `order:ready` del B.
- Más peticiones que el umbral a `POST /auth/login` → 429 (TR-RNF-015).
- `NODE_ENV=production` → `GET /api/docs` responde 404.
- El flujo del mozo, la caja y la producción sigue funcionando con los roles actuales (prueba manual con la lista de humo de §9.1 del control de cambios).

## 4. Reglas y RNF

| ID | Texto corto | Spec |
|---|---|---|
| TR-RNF-009 | Autenticación centralizada; bloqueo tras 5 intentos fallidos | SP-02 solo el límite de tasa; el bloqueo llega con Supabase Auth (SP-07) |
| TR-RNF-010 | Aislamiento por tenant con doble barrera | SP-02 pone la primera barrera en la aplicación; RLS queda diferido |
| TR-RNF-011 | TLS y secretos en gestor de secretos | SP-01: sin secretos por defecto en el código |
| TR-RNF-012 | OWASP ASVS nivel 2, validación en servidor | SP-02 |
| TR-RNF-015 | Límite de tasa por IP y usuario en endpoints públicos y de autenticación, 429 | SP-02 |
| REST-RNF-015 | Endpoints públicos de carta y pedido QR con token de mesa firmado y ≤ 30 solicitudes/min por IP | SP-02 solo el límite de tasa (duda 8) |
| REST-RNF-016 | Webhook de pasarela solo con firma HMAC válida | Fuera: SP-02 deshabilita la ruta (duda 6) |
| REST-RNF-024 | ≥ 100 conexiones Socket.IO por sucursal, reconexión ≤ 5 s | SP-02 no debe degradarlo al autenticar el handshake |
| TR-RNF-025 | Cobertura de dominio ≥ 70 % | No en esta fase; SP-01 solo deja el CI corriendo las dos pruebas que existen |
| REST-RN-025 | Permisos `rest.*` en la sucursal activa | SP-09; aquí solo pertenencia al restaurante |

Reglas operativas del control de cambios (§6.4) que SP-01 instala: rama `cc/CC-NN` por RFC, etiqueta semántica al desplegar, línea base etiquetada `v1.0-pre-integracion`, respaldo completo antes de cada migración.

## 5. Historia del backlog

- F-01 (R0, sprint 0, 5 h): CC-00. Nunca se aplicó: el repo no tiene commits desde el 2026-06-25.
- Informe de brechas, Sprint 0 («Seguridad y base», 1 semana): guard global y `@Public`, tenant desde el token, throttler y helmet, PEN y es-PE, commit de pendientes, migración base, eliminar la entidad duplicada. SP-01 y SP-02 lo cubren entero, salvo «tenant desde el token» que aquí es mitigación.

## 6. Código actual y cambio pedido

Stack: backend NestJS 11, TypeORM 0.3, `commonjs`, `strict` activo (sin `strictPropertyInitialization`); frontend Angular 19.2, Material 19, Tailwind 3.4, `socket.io-client` 4.8.

### 6.1 Estado del repositorio (SP-01)

| Hecho | Detalle |
|---|---|
| Remoto atrasado | `main` está **58 commits por delante** de `origin/main`; el último push es del 2026-05-27. El respaldo remoto no existe para un mes de trabajo |
| Sin commit | 32 archivos modificados y 5 sin seguimiento (874 inserciones, 98 borrados) |
| Stashes | 2: «WIP on main: 04c2949 feat(menu)…» y «migration:main-agents/component-separation-employees-menu» |
| Ramas locales | `agents/component-separation-employees-menu`, `claude/hardcore-joliot`, `claude/nifty-curran-a8d082`, `claude/quirky-matsumoto-dde0f1`, `claude/thirsty-mccarthy-35e1b6`, `claude/thirsty-yalow`, `claude/vigilant-gauss`; cuatro con worktree en `.claude/worktrees` |
| CI | No hay `.github/` |
| Pruebas | 2 archivos: `oauth.service.spec.ts` y `app.component.spec.ts` |

Los 37 archivos sin commit, por tema:

| Tema | Archivos | Nota |
|---|---|---|
| Guard con `@Public` | `auth/guards/jwt-auth.guard.ts`, `auth/decorators/public.decorator.ts` (nuevo) | Es el arranque de CC-00; ya lo usan `POST /orders/public/qr` y `GET /tables/sessions/public/by-table/:tableId` |
| WebSocket | `package.json`, `package-lock.json`, `orders/gateways/orders.gateway.ts`, `orders/services/order.service.ts`, `orders/controllers/order.controller.ts` | Agrega `@nestjs/websockets` y `platform-socket.io` |
| Caja y táper | `pos/entities/pos-session.entity.ts`, `pos/pos-report.service.ts`, `pos/pos.controller.ts`, migraciones `1750400000000` y `1750600000000` (nuevas), `tables/entities/table-session.entity.ts`, `tables/services/table-sessions.service.ts`, `tables/controllers/table-sessions.controller.ts` | |
| Reservas | `tables/dto/reservation.dto.ts`, migración `1750200000000-fix-reservations-constraints.ts` (nueva) | |
| Frontend | `core/auth.service.ts`, `core/services/tables.service.ts`, `shared/interceptors/auth.interceptor.ts`, `layouts/main-layout/*` (3), `features/customer/qr-menu/*` (2), `features/pos/*` (5 más la carpeta nueva `pos-daily-sales/`), `features/waiter/*` (4) | |
| **No debe entrar tal cual** | `main-nestjs.ts` (CORS con `https://b8lljsl3-4200.brs.devtunnels.ms`), `environments/environment.ts` (`apiUrl` y `socketUrl` de devtunnels) | Duda 1 |

### 6.2 Base de datos y scripts sueltos (SP-01)

- 37 migraciones en `backend/src/migrations` (3 sin seguimiento). No hay migración inicial: la más antigua (`1737003000000-fix-employees-is-active-column`) ya altera tablas. El esquema base se creó fuera de las migraciones.
- Raíz de `backend/`: `check-dependencies.js`, `check-enum-types.js`, `fix-all-dependencies.js`, `fix-database-direct.js`, `fix-database-schema.js`, `fix-inventory-dependencies.js`, `fix-sku-column.js`, `fix-terminal-type-online.js`, `create_product_recipes.sql`, `fix_employees_is_active.sql`, `script/customers.sql`.
- `db_backup/`: `db_restaurant_backup.sql` (3 090 líneas, datos de prueba), `migration_fix_entities_homologation.sql`, `delete-table.sql`, `qGeneral.sql`, `logs_db-restaurant.txt`.
- `data-source.ts` apunta a `migrations/*` y a una carpeta `subscribers/` que no existe.
- Base real: proyecto Supabase propio (`cswftpxqkuxgtzfmqhzl`, visible en `storageUrl`), distinto del de la plataforma.
- Entidad duplicada: `core/entities/restaurant-new.entity.ts` junto a `restaurant.entity.ts`; ningún archivo la importa por ruta (`grep` de `restaurant-new` sin resultados), pero TypeORM la carga igual por el glob `**/*.entity`. Confirmar que no se exporta desde `entities/index.ts` y que el backend arranca sin ella.

Cambio pedido: una migración baseline generada **desde la base real** (no desde las entidades: el riesgo declarado en el control de cambios es que difieran), que en una base vacía recrea el esquema y en la base actual se marca como ejecutada. Las 37 migraciones previas se archivan o se conservan según la duda 3. Los scripts sueltos salen del repo una vez confirmado que su efecto ya está en el esquema real.

### 6.3 Configuración (SP-01)

| Archivo | Hoy | Cambio |
|---|---|---|
| `environments/environment.ts` | `currency: 'USD'`, `defaultLanguage: 'en'`, `defaultRestaurantId` fijo, URLs de devtunnels, `appName` en inglés | PEN, es-PE, `localhost`, sin restaurante fijo |
| `environments/environment.prod.ts` | Igual, con `https://api.restaurant.com` de marcador | Ídem; la URL real llega en SP-27 |
| `jwt.strategy.ts` | `configService.get('JWT_SECRET', 'defaultSecret')` | Sin valor por defecto: falla al arrancar |
| `app.module.ts` | `DB_PASSWORD` con valor por defecto `'password'` | Ídem, con validación de entorno al inicio |
| `.env.example` | `DEFAULT_RESTAURANT_ID` fijo, `API_RATE_LIMIT=100` sin uso, `SOCKET_PORT`, `PAYMENT_PROVIDER=stripe`, SMTP y WhatsApp sin uso | Dejar solo lo que el código lee |
| `main-nestjs.ts` | CORS con lista fija | Orígenes por variable (como `ORIGENES_PERMITIDOS` de la plataforma) |

`defaultRestaurantId` se usa en 17 archivos del frontend (carta del cliente, carrito, reservas, piso del mozo, mesas, inventario, pedidos, tablero). Quitarlo del todo exige que el restaurante venga de la sesión (staff) o del QR (cliente): ver duda 2.

### 6.4 Guards por controlador (SP-02)

No existe `APP_GUARD`. `RolesGuard` deja pasar si el endpoint no declara `@Roles`, compara nombres normalizados y `super_admin` pasa siempre; primero mira `roles` del JWT y luego la base.

| Controlador | Endpoints | Hoy | Cambio de CC-00 |
|---|---|---|---|
| `auth/user.controller` | 16 | Sin guard | Sesión + `restaurant_admin`, `super_admin` |
| `auth/role.controller` | 14 | Sin guard | Ídem |
| `auth/auth.controller` | 11 | `register` y `login` abiertos; 8 con solo sesión, entre ellos `assign-role`, `revoke-role`, `activate`, `deactivate`, `verify-email` | Los cinco exigen `restaurant_admin` y pertenencia; `register` según la duda 5 |
| `auth/oauth.controller` | 2 | Sin guard | `@Public` |
| `maestros/categoria`, `valor` | 13 | Sin guard | Lectura con sesión; escritura solo `super_admin` |
| `menu/menu.controller` | 18 | Sin guard; duplica rutas de `ProductController` bajo `menu/` | Retirar (duda 4) o proteger igual que `ProductController` |
| `menu/product.controller` | 42 | 4 `GET /menu/public/…` sin guard y repetidas con roles | `@Public` en las 4; la duplicación se limpia en SP-11 |
| `tables/areas`, `reservations`, `table-sessions`, `tables` | 22 | Solo sesión, sin roles | `@Roles` según la tabla de abajo |
| `core/public-restaurant` | 1 | Sin guard | `@Public` |
| `customers/guest-customer` | 1 | Sin guard | `@Public` |
| `payments` | 18 | 17 con roles; `POST /payments/webhook` con solo sesión y cuerpo sin verificar | Duda 6 |
| `orders` | 22 | 19 con roles, 1 `@Public`, `GET /orders/customer` y `GET /orders/:id` con solo sesión | `GET /orders/:id` valida dueño o pertenencia |
| core, customers, delivery, employees, inventory, pos | 141 | Con roles | Sin cambio, salvo el interceptor |

Rutas públicas legítimas (Anexo A, «(público)»): `POST /auth/login`, `POST /auth/oauth/google`, `POST /auth/oauth/microsoft`, `GET /public/restaurant/:id`, `POST /customers/guest`, las cuatro `GET /menu/public/…`, `GET /tables/public`, `POST /orders/public/qr`, `GET /tables/sessions/public/by-table/:tableId`, y `GET /` y salud de `app.controller` (3 endpoints, revisar cuáles).

Política de roles para `tables` (el Anexo A da el permiso destino; el rol de hoy se deduce de quién usa la pantalla):

| Rutas | Permiso futuro | Roles en CC-00 |
|---|---|---|
| `GET /tables`, `/tables/areas`, `/tables/sessions`, `/tables/reservations`, `pre-bill` | `rest.mesa.ver`, `rest.salon.ver`, `rest.atencion_mesa.ver`, `rest.reserva.ver` | `restaurant_admin`, `manager`, `cashier`, `waiter`, `mesero` |
| Crear, editar o borrar áreas y mesas | `rest.salon.*`, `rest.mesa.crear`, `editar` | `restaurant_admin`, `manager` |
| `PATCH /tables/:id/status`, abrir sesión, `request-bill` | `rest.mesa.cambiar_estado`, `rest.atencion_mesa.abrir`, `editar` | los cinco de arriba |
| `cancel`, `close`, `pay` de sesión | `rest.atencion_mesa.anular`, `cerrar`, `cobrar` | `restaurant_admin`, `manager`, `cashier` |
| Reservas: crear y cambiar estado | `rest.reserva.crear`, `cambiar_estado` | los cinco, más `customer` en crear y en `/reservations/my` |

Sinónimos que hoy no equivalen (control de cambios §3.1) y que SP-02 debe respetar al escribir `@Roles`: `restaurant_admin` y `admin`; `waiter` y `mesero`; `kitchen_staff` y `kitchen`; `driver` (backend) y `delivery_driver` (menú del frontend). No se unifican aquí; lo hace SP-03 con el manifiesto.

### 6.5 Pertenencia al restaurante (SP-02)

- `JwtPayload`: `sub`, `email`, `first_name`, `last_name`, `roles[]`, `restaurants[]`. Los roles van sin restaurante: un usuario con `cashier` en A y `manager` en B lleva los dos nombres para ambos.
- 23 usos de `@Query('restaurantId')` o `req.user.restaurants[0]` en controladores: user (3), customer (2), employee (5), inventory (2), order (4), pos (2), areas (1), reservations (1), table-sessions (1), tables (2). Además llega por cuerpo y por parámetro de ruta.
- `assignRole` recibe `user_id`, `restaurant_id` y `role_id` del cuerpo y no mira quién llama (la línea `@Request() req` está comentada).
- Cambio: interceptor o guard global que tome el `restaurantId` de query, cuerpo y ruta y lo rechace con 403 si no está en `req.user.restaurants`; `super_admin` exento. Limitación conocida y aceptada: no cubre recursos pedidos por id (`GET /orders/:id`), que SP-09 resuelve con `@SucursalActiva`.

### 6.6 Socket.IO (SP-02)

- `orders.gateway.ts`: `cors: { origin: '*' }`, sin `handleConnection`, `this.server.emit('order:ready', payload)` a todos los clientes. El payload ya trae `restaurantId`.
- Frontend: `shared/services/socket.service.ts` conecta con `io(baseUrl, { transports: ['websocket'] })` sin token. Lo usa `features/waiter/waiter.component.ts`.
- Cambio: token en `auth` del handshake, verificación en `handleConnection`, unión a la sala `restaurant:{id}` por cada restaurante del usuario, `server.to(sala).emit(...)`, CORS con los mismos orígenes del HTTP.

### 6.7 Endurecimiento HTTP (SP-02)

- No están instalados `helmet` ni `@nestjs/throttler`.
- Swagger se monta siempre en `api/docs`.
- `JwtStrategy` acepta el token por `?token=` para el SSE de importación (`inventory.service.ts:506`, `EventSource`). El token queda en logs de acceso y en el historial (duda 7).
- `ValidationPipe` global con `whitelist` y `forbidNonWhitelisted`: correcto, no se toca.
- Límite del cuerpo en 10 MB para importaciones: se mantiene.

## 7. Contrato con la plataforma

Ninguno. Estos dos specs no leen ni escriben esquemas de plataforma. Se toman solo convenciones para no rehacerlas después:

| Convención | Origen en el monorepo | Uso aquí |
|---|---|---|
| Orígenes de CORS por variable | `ORIGENES_PERMITIDOS`, spec 17c | Mismo nombre de variable |
| Validación del entorno al arrancar | `apps/api` (campos de entorno por lib) | Fallar con el nombre de la variable que falta |
| Límite de tasa | spec 08 (endpoint público de aceptar invitación), TR-RNF-015 | Mismos umbrales como punto de partida |
| Decorador `@Publico` | spec 05 | En el restaurante se llama `@Public` (ya existe); SP-09 decide si se renombra |

## 8. Migración, reversión e interruptor

| Spec | Migración | Reversión | Interruptor |
|---|---|---|---|
| SP-01 | Baseline del esquema real. En la base actual solo inserta su fila en la tabla de migraciones | `down` vacío en la base actual; en una base nueva, borrar los esquemas. Etiqueta `v1.0-pre-integracion` como punto de retorno del código | No |
| SP-02 | Ninguna | Desplegar la etiqueta anterior (no recomendado, CC-00) | No. El control de cambios pide interruptor solo cuando cambia comportamiento de negocio; aquí un interruptor reabriría los endpoints |

Antes de tocar la base real: respaldo completo (regla operativa de §6.4 del control de cambios). SP-01 lo exige porque marca el baseline en esa base.

## 9. Ambigüedades y preguntas candidatas

1. **Archivos sin commit:** ¿entran los 37 tal cual, agrupados por tema, o alguno se descarta? Propuesta: commits por tema (los seis grupos de §6.1) y las URLs de devtunnels fuera; si se necesitan para probar en el celular, por variable local sin seguimiento.
2. **`defaultRestaurantId`:** quitarlo del todo toca 17 archivos y depende de que el restaurante venga de la sesión. Propuesta: en SP-01 pasa a variable de entorno de compilación y deja de estar fijo en el código; se elimina en SP-12 con el selector de sucursal. Para la carta QR ya viene de la mesa.
3. **Migraciones previas al baseline:** ¿se archivan las 37 en una carpeta fuera del `data-source` o se conservan y el baseline va primero con su marca de tiempo anterior? Propuesta: archivarlas; el historial queda en git y en la etiqueta.
4. **`MenuController`:** el frontend solo llama a `/menu/products/export`, que es de `ProductController`. Propuesta: retirar `MenuController` entero tras confirmarlo con `grep` y con la prueba de humo.
5. **`POST /auth/register`:** hoy cualquiera crea un usuario. Con el OAuth del comensal fuera del MVP y los usuarios por invitación, ¿se cierra ya o se deja para SP-07? Propuesta: cerrarlo en SP-02 (solo `restaurant_admin`), porque el invitado de la carta usa `POST /customers/guest`.
6. **`POST /payments/webhook`:** no hay pasarela integrada y el cuerpo no se verifica. Propuesta: deshabilitarlo (404) hasta TR-PAG en vez de dejarlo público sin firma.
7. **Token por `?token=` en el SSE de importación:** ¿se acepta hasta SP-07 o se cambia ya? Propuesta: limitarlo a la ruta del SSE en vez de aceptarlo en todas; el reemplazo (token de un solo uso o `fetch` con cabecera) va con SP-07.
8. **Token de mesa firmado (REST-RNF-015):** `POST /orders/public/qr` acepta cualquier cuerpo y `GET /tables/sessions/public/by-table/:tableId` solo pide el id de la mesa. SP-02 pone límite de tasa. ¿El token firmado entra antes de producción? No está en la hoja; si entra, es un spec nuevo junto a SP-21.
9. **Umbrales del límite de tasa:** REST-RNF-015 da 30 solicitudes por minuto por IP para la carta. Falta el de `login` y el general; un restaurante entero sale por una sola IP, así que el general no puede ser bajo. Propuesta: por usuario autenticado y por IP solo en rutas públicas.
10. **Ramas y stashes:** siete ramas locales y dos stashes. ¿Alguna tiene trabajo que deba entrar antes de etiquetar la línea base? Hay que revisarlas una por una; no se borran sin tu confirmación.
11. **Política de roles de `tables`:** la tabla de §6.4 es deducida. Confirmar en particular que el mozo no cobra ni cierra la sesión de mesa (`pay`, `close`).
12. **CI:** ¿GitHub Actions en el repo `project-restaurant` con lint, build y test de los dos proyectos, sin base de datos? La comprobación del baseline contra PostgreSQL 16 se puede sumar aquí o dejarla para SP-05.
