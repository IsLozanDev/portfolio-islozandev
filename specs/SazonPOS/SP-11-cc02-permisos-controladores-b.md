# SPEC SP-11 — SazónPOS: permisos y aislamiento por sucursal en carta, inventario, pedidos y caja

> **Status:** Implementado
> **Depends on:** SPEC SP-03, SPEC SP-04, SPEC SP-07, SPEC SP-09, SPEC SP-10
> **Date:** 2026-12-30
> **Objective:** Que las rutas de carta, inventario, pedidos y caja exijan su permiso `rest.*` y solo alcancen recursos de la sucursal activa.

## Por qué existe este spec

Fila SP-11 de `docs/roadmap-sazonpos.md`: CC-02 parte 3, historia C-04, ADR-23. El código vive en `D:\Proyecto\_isLozanDev\restaurant\backend`. El monorepo cambia el manifiesto REST y retira una función del contrato. El paquete `sp-permisos-y-shell.md` no está escrito: este spec se redactó contra el código, el manifiesto REST 1.0.0 y el Anexo A (`datos/endpoints.tsv` del zip del control de cambios).

Los cinco módulos (inventory, menu, orders, payments y pos) tienen 146 rutas: 5 públicas, 45 que se retiran y 96 que se migran.

Estimado: 15,5 h (1,5 h manifiesto y contrato; 1,5 h base de pruebas; 1 h retiro de rutas; 2,5 h carta; 2,5 h inventario y compras; 2 h caja; 2,5 h pedidos; 0,5 h pendientes de SP-10; 1,5 h humo y cierre). El roadmap decía 9 h y solo repo R. Pasa el tope de 10 h por decisión del usuario: se propuso partirlo y prefirió un solo spec.

Lo que se encontró al escribir (2026-12-30):

- Pedidos, pagos, terminales, sesiones de caja, productos, categorías, variantes y proveedores se leen y cambian por id sin mirar la sucursal.
- `GET /pos/terminals`, `/pos/terminals/active`, `/pos/sessions/history` e `/inventory/suppliers`, sin nombrar restaurante, no filtran o usan el primero de la sesión.
- El mozo no puede enviar pedidos ni marcarlos entregados: `@Roles` lo excluye y `REST_MOZO` solo tiene `rest.pedido.ver`. Su pantalla llama a esas rutas.
- `PATCH /orders/:id/cancel` responde 400 a quien no sea el «cliente» del pedido. Las pantallas cancelan con `PATCH /orders/:id/status`.
- `POST /orders` guarda como cliente al usuario que atiende. La columna `orders.user_id` apunta a usuarios, no a clientes.
- `POST /pos/sessions/start` toma del cuerpo quién abre la caja. Los movimientos de stock leen `req.user.id`, que no existe desde SP-07.
- Las órdenes de compra leen `req.user.restaurantId`, que tampoco existe, y `GET /inventory/:id` captura `GET /inventory/purchase-orders`.
- El frontend no llama a ninguna ruta de `/payments`, y `POST /payments/:id/process` simula el cobro con un 5 % de fallo al azar.
- Las «rutas duplicadas de `ProductController`» que anotó SP-02 no existen: el Anexo A las contaba desde `menu.controller.ts`, que SP-02 borró, y leía mal el prefijo del controlador.

## Alcance

**Entra:**

- `@Permiso` en 96 rutas, junto al `@Roles` que ya tienen.
- Sucursal activa en toda lectura y escritura, también en los ids que llegan en el cuerpo.
- Retiro de 45 rutas sin uso, entre ellas todo `/payments`.
- Manifiesto REST 1.1.0: el mozo crea pedidos y cambia su estado.
- Anular un pedido exige `rest.pedido.anular` por cualquier ruta.
- El responsable de caja, stock y compras sale de la sesión.
- Estadísticas del cliente desde `personaId`.
- `GET /pos/terminals` disponible para terminar lo abierto.
- Retiro de `contrato_rest.roles_usuario`.
- Pendientes de SP-10: `sortBy` de clientes, caja del cobro filtrada en la consulta e ids no válidos en mesas.

**Fuera de alcance (otros specs):**

- Recalcular en el backend el precio de los pedidos, incluidos los de la carta QR. Queda en el roadmap como pendiente **antes del piloto**, sin spec.
- Enviar `X-Sucursal-Id`, ocultar botones por permiso y que el mozo no vea «cancelar»: SP-12.
- Motivo obligatorio, PIN de supervisor y anulación por ítem: SP-23.
- Rutas de cobro y reembolso: SP-15 y SP-19 crean las que necesiten.
- Registrar bien el pago automático del pedido entregado, que hoy queda `pending`: SP-15.
- Numeración de pedidos y compras: SP-13.
- Pasar algún ambiente a modo `PERMISOS`, y retirar `@Roles`, `RolesGuard` y los `@UseGuards` locales: SP-30 y después.
- Staging y producción: SP-27 y SP-29.

## Modelo de datos

Sin tablas ni eventos nuevos, y sin migraciones en el restaurante. No hay variables de entorno nuevas.

### Manifiesto REST 1.1.0 (monorepo)

`REST_MOZO` suma `rest.pedido.crear` y `rest.pedido.cambiar_estado`: pasa de 13 a 15 permisos. No recibe `rest.pedido.anular`. Los 103 permisos y las opciones de menú no cambian.

### Contrato (monorepo): `db/03d_contrato_rest_retiro_roles.sql`

Borra `contrato_rest.roles_usuario(uuid)`, sin uso desde SP-09. Quedan 12 funciones. La reversión la crea de nuevo, con el dueño y los privilegios de `03b`.

La prueba de `03b` se borra. La de `03c` comparaba los roles con esa función: pasa a comparar con una lista esperada, escrita en la prueba.

### Cambios en los DTO (restaurante)

| DTO | Cambio |
|---|---|
| Los de crear que traen `restaurantId` o `restaurant_id` | El campo pasa a opcional, salvo en `POST /orders/public/qr`. El servicio usa solo la sucursal activa |
| `CreateOrderDto` | `customerId` se admite y se ignora. `personaId` se valida como UUID |
| `UpdateOrderDto` | `restaurantId` y `customerId` se ignoran |
| `StartSessionDto` | `user_id` pasa a opcional y se ignora |
| `ReceiveItemsDto` | `userId` se ignora |
| `CustomerFilterDto` | `sortBy` solo admite `createdAt`, `lastOrderDate`, `totalOrders`, `totalSpent` y `averageOrderValue`. Otro valor responde 400 |

En carta e inventario, los cuerpos que se copian enteros a la entidad (`Object.assign`) no pueden cambiar `id`, el restaurante ni, en proveedores, `personaJuridicaId`: el servicio los descarta.

## Archivos

Monorepo:

```
libs/plataforma/seguridad/manifiesto/rest.manifiesto.json          cambia (1.1.0)
libs/plataforma/seguridad/test/{manifiesto-rest,menu-rest}.spec.ts cambian
db/03d_contrato_rest_retiro_roles.sql                              nuevo
db/rollback/03d_contrato_rest_retiro_roles.sql                     nuevo
db/tests/03b_contrato_rest_roles.test.sql                          se borra
db/tests/03c_contrato_rest_accesos.test.sql                        cambia
tools/migrar/test/db-esquemas.test.mjs                             cambia (12 funciones; reversión)
docs/ops/{contrato-bd-producto,supabase-ambientes}.md              cambian
docs/roadmap-sazonpos.md, docs/spec-context/sazonpos/README.md     cambian
```

Restaurante (`backend/`):

```
src/modules/menu/controllers/product.controller.ts                 cambia
src/modules/menu/services/{product,production}.service.ts          cambian
src/modules/inventory/controllers/{inventory,purchase-order}.controller.ts   cambian
src/modules/inventory/services/{inventory,purchase-order,import-job}.service.ts   cambian
src/modules/inventory/inventory.module.ts                          cambia (orden de los controladores)
src/modules/orders/controllers/order.controller.ts                 cambia
src/modules/orders/services/order.service.ts                       cambia
src/modules/orders/services/anulacion.ts                           nuevo (exigir el permiso de anular)
src/modules/orders/services/anulacion.spec.ts                      nuevo
src/modules/orders/dto/{create,update}-order.dto.ts                cambian
src/modules/payments/payment.controller.ts, dto/payment.dto.ts     se borran
src/modules/payments/{payment.service,payment.module}.ts           cambian (queda createPayment)
src/modules/pos/{pos.controller,pos.service,pos-checkout.service,pos-report.service}.ts   cambian
src/modules/pos/dto/pos.dto.ts                                     cambia
src/modules/tables/controllers/*.ts                                cambian (ids con ParseUUIDPipe)
src/modules/tables/services/table-sessions.service.ts              cambia (caja y pedidos por sucursal)
src/modules/customers/dto/customer-filter.dto.ts                   cambia (sortBy)
src/modules/customers/services/customer.service.ts                 cambia (suma de totalSpent)
test/plataforma-minima.sql                                         cambia (matriz 1.1.0; sin roles_usuario)
test/sembrar-recursos.ts                                           cambia
test/permisos-controladores-b.e2e-spec.ts                          nuevo
test/{seguridad,permisos,organizacion}.e2e-spec.ts                 cambian
../README.md                                                       cambia
```

## Comportamiento

### Permiso por ruta

Carta (32), bajo `/menu`. `R` abrevia `restaurants/:restaurantId`.

| Permiso | Rutas |
|---|---|
| `rest.carta.ver` | `GET R/products`, `products/:id`, `R/categories`, `R/categories/:categoryId/products`, `R/products/search`, `R/variants`, `products/:productId/variants` |
| `rest.carta.exportar` | `GET products/export` |
| `rest.carta.crear` | `POST products`, `categories`, `products/:productId/variants`, `R/variants`; `PATCH products/:id`, `categories/:id`, `variants/:variantId`; `PUT products/:id/menu-dia-components`; `POST products/:productId/assign-variant/:variantId`; `DELETE products/:productId/unassign-variant/:variantId` |
| `rest.carta.editar` | `PATCH products/:id/toggle-availability` |
| `rest.carta.eliminar` | `DELETE products/:id`, `categories/:id`, `variants/:variantId` |
| `rest.receta.ver` · `crear` · `eliminar` | `GET`, `POST R/products/:productId/recipes`; `DELETE R/products/:productId/recipes/:recipeItemId` |
| `rest.receta.editar` | `PUT R/products/:productId/recipes`, `PATCH R/products/:productId/recipes/:recipeItemId` |
| `rest.produccion.ver` | `GET R/daily-quotas`, `R/products/:productId/daily-quota`, `products/:id/component-quotas` |
| `rest.produccion.ver_reportes` | `GET R/products/:productId/production-capacity` |
| `rest.produccion.gestionar_cuota` | `PUT R/products/:productId/daily-quota` |

Seis rutas de `rest.carta.crear` se apartan del Anexo A, que pide `rest.carta.editar`: cocina tiene ese permiso para marcar agotados, y con él podría cambiar precios. Son los tres `PATCH`, los componentes del menú del día y la asignación de variantes.

Inventario (25), bajo `/inventory`:

| Permiso | Rutas |
|---|---|
| `rest.inventario.ver` | `GET /`, `categories`, `low-stock`, `search`, `stock-movements`, `:id` |
| `rest.inventario.ver_reportes` | `GET value-report` |
| `rest.inventario.crear` · `editar` · `eliminar` | `POST /`; `PATCH :id`; `DELETE :id` |
| `rest.inventario.ajustar_stock` | `POST :id/adjust-stock`, `:id/add-stock`, `:id/remove-stock` |
| `rest.insumo.ver` · `ver_reportes` · `exportar` | `GET ingredients`; `GET ingredients/stats`; `GET export/ingredients` |
| `rest.insumo.crear` · `editar` · `eliminar` | `POST ingredients`; `PUT`, `DELETE ingredients/:id` |
| `rest.insumo.importar` | `POST ingredients/bulk/async`, SSE `jobs/:jobId/stream` |
| `rest.proveedor.ver` · `crear` · `editar` · `eliminar` | `GET`, `POST suppliers`; `PUT`, `DELETE suppliers/:id` |

Compras (8), bajo `/inventory/purchase-orders`:

| Permiso | Rutas |
|---|---|
| `rest.compra.ver` · `ver_reportes` | `GET /`, `:id`; `GET stats` |
| `rest.compra.crear` · `editar` · `eliminar` | `POST /`; `PUT :id`; `DELETE :id` |
| `rest.compra.cambiar_estado` · `recibir` | `PATCH :id/status`; `POST :id/receive` |

Pedidos (9), bajo `/orders`:

| Permiso | Rutas |
|---|---|
| `rest.pedido.ver` | `GET /`, `kitchen`, `:id` |
| `rest.pedido.crear` | `POST /` |
| `rest.pedido.cambiar_estado` | `PATCH :id/status` |
| `rest.pedido.anular` | `PATCH :id/cancel` |
| `rest.pedido.editar` | `PUT :id` |
| `rest.reporte.ver_reportes` · `exportar` | `GET stats`; `GET export` |

`GET /orders/:id` no tiene `@Roles` y sigue sin él.

Caja (22), bajo `/pos`:

| Permiso | Rutas |
|---|---|
| `rest.terminal.ver` | `GET terminals`, `terminals/active`, `terminals/:id`, `status/terminal/:terminalId` |
| `rest.terminal.crear` · `editar` · `cambiar_estado` | `POST terminals`; `PATCH terminals/:id`; `PATCH terminals/:id/status` |
| `rest.caja.ver` | `GET sessions/:id`, `sessions/terminal/:terminalId/active` |
| `rest.caja.abrir` | `POST sessions/start`, `sessions/:id/resume` |
| `rest.caja.cerrar` | `POST sessions/:id/end`, `sessions/:id/suspend`; `PATCH sessions/:id/cash-breakdown` |
| `rest.caja.cobrar` | `POST sessions/:id/sale`, `sessions/:id/checkout` |
| `rest.caja.reembolsar` | `POST sessions/:id/refund` |
| `rest.reporte.ver` | `GET reports/daily-sales` |
| `rest.reporte.ver_reportes` | `GET sessions/history`, `sessions/:id/reports/session`, `reports/daily-consolidated`, `reports/cash-drawer/:sessionId` |

`checkout` se aparta del Anexo A, que pide `rest.caja.cerrar`: cobrar no es cerrar la caja. Los roles predefinidos que tienen uno tienen el otro.

Las rutas públicas (las cuatro de `/menu/public` y `POST /orders/public/qr`) siguen siendo públicas.

### Rutas retiradas (45)

| Módulo | Rutas |
|---|---|
| Pagos (17) | Todo `/payments` |
| Pedidos (12) | `GET restaurant/:restaurantId`, `customer`, `customer/:customerId`; `PATCH :id/confirm`, `prepare`, `ready`, `dispatch`, `deliver`; `DELETE :id`; `GET analytics/restaurant/:restaurantId/stats`, `revenue`, `popular-items` |
| Carta (6) | `GET R/products/featured`, `R/menu`; `PATCH products/bulk/availability`, `products/reorder`, `categories/reorder`; `POST R/products/:productId/confirm-production` |
| Caja (6) | `GET terminals/number/:terminalNumber`, `terminals/:id/statistics`, `sessions`, `reports/daily`, `dashboard/summary`; `POST terminals/:id/ping` |
| Inventario (4) | `GET ingredients/low-stock`, `ingredients/expired`, `ingredients/expiring-soon`, `suppliers/:id` |

Se retiran con el código que solo ellas usan. `PaymentService` conserva `createPayment`, que usa el pedido entregado, y `ProductionService` conserva `confirmProduction`, que descuenta insumos al preparar.

Responden 404, salvo tres que caen en una ruta `:id` y responden 400: `GET /orders/customer`, `PATCH /menu/products/reorder` y `PATCH /menu/categories/reorder`. Las dos últimas ya responden 400 hoy.

### Recursos de otra sucursal

- Se aplica la regla de SP-10: el servicio recibe `sucursalId`, lo pone en el `WHERE`, y un id ajeno responde el mismo 404 que uno inexistente, sin registrarse como acceso denegado.
- Una variante es de la sucursal si lo es su restaurante o el del producto al que pertenece. Las creadas desde un producto no guardan restaurante.
- El progreso de una importación solo se entrega a la sucursal que la inició. Un trabajo ajeno o inexistente responde 404.
- Los listados y reportes usan la sucursal activa, aunque la petición no nombre restaurante.
- También responden 404, sin crear ni cambiar nada, estos ids del cuerpo:

| Ruta | Id |
|---|---|
| `POST /orders`, `PUT /orders/:id`, `POST /orders/public/qr` | `tableSessionId`, `personaId` |
| `POST /pos/sessions/start` | `terminal_id` |
| `POST /pos/sessions/:id/checkout` | `customerId`, `productId` y `menuDiaComponentIds` de los ítems |
| `PUT /menu/products/:id/menu-dia-components` | `productId` de cada componente |
| `POST`, `PUT /inventory/purchase-orders` | `supplierId`, `ingredientId` de los ítems |

- Tres casos conservan su respuesta actual: un producto ajeno en `POST /orders` responde 400 («ya no están disponibles»), una categoría ajena en un producto, su error de validación, y un `purchaseOrderItemId` de otra orden se ignora al recibir.
- En la carta QR, la sucursal es el `restaurantId` del cuerpo.
- `PurchaseOrderController` se registra antes que `InventoryController`, y los `:id` de inventario y mesas se validan como UUID: uno no válido responde 400.

Las rutas por id que no nombran la sucursal siguen respondiendo 400 `SIN_SUCURSAL` a quien tenga varias, hasta SP-12.

### Pedidos

- **Mozo.** `waiter` y `mesero` entran al `@Roles` de `POST /orders` y `PATCH /orders/:id/status`.
- **Anular.** Llevar un pedido a `cancelled` exige `rest.pedido.anular` en la sucursal activa, en los dos modos: por `status`, por `PUT /orders/:id` con `status` y por `/cancel`. Sin él, 403 `SIN_PERMISO` y el pedido no cambia.
- **`PATCH /orders/:id/cancel`** deja de exigir ser el cliente. Hace lo mismo que `status`: valida la transición, devuelve las cuotas y cierra la atención de mesa si no quedan pedidos activos. Además guarda `reason`.
- **Cliente.** Un pedido nuevo no guarda `customerId`. Si trae `personaId`, suma sus estadísticas (`totalOrders`, `totalSpent`, `averageOrderValue` y `lastOrderDate`) como números. Las ventas por `checkout` siguen sin sumar, como hoy.

Los pedidos anteriores conservan el usuario en `orders.user_id`; no se corrigen.

### Responsable

`POST /pos/sessions/start`, los tres movimientos de stock y `POST /inventory/purchase-orders/:id/receive` guardan al usuario de la sesión.

### Terminar lo abierto

`GET /pos/terminals` gana `@PermiteTerminar`: las rutas pasan de 20 a 21. Desde otro equipo se elige el terminal, se retoma la caja abierta y se cierra. Abrir una caja sigue respondiendo 403.

### Qué cambia por rol al pasar a `PERMISOS`

En `SOMBRA` sigue decidiendo `@Roles`. Cuando el modo cambie:

| Rol | Gana | Pierde |
|---|---|---|
| Cajero | Variantes de la carta, cuotas del día, stock bajo y movimientos; estadísticas de pedidos, historial de cajas y consolidado diario | Ver el progreso de una importación |
| Mozo | Leer la carta y el tablero de cocina | — |
| Cocina | — | Ver el progreso de una importación |
| Repartidor y personal | — | Leer un pedido por id |

Las variantes le faltan hoy al cajero: el diálogo de la caja las pide y recibe 403 en sombra.

## RF, criterios y RNF

| ID | Cobertura |
|---|---|
| REST-RF-010 | REST-CA-027 y REST-CA-029, en los cinco módulos. Cierra CC-02 en el backend |
| REST-RF-014, 016, 017, 024, 025, 026, 027 | Permisos de carta, disponibilidad, variantes, menú del día y cuotas |
| REST-RF-037, 041, 042, 043, 047 | Permisos de pedidos. El 037 queda operativo para el mozo |
| REST-RF-051, 052 | Permisos de terminales y apertura de caja |
| REST-RF-087, 089, 093, 094, 097 | Recetas, movimientos, importación, proveedores y recepción |
| REST-RF-119 | La mesa y el cliente del pedido QR deben ser del restaurante |
| REST-RN-025 | Parcial: permiso en la sucursal activa. PIN en SP-23 |

RNF propios: RNF-010 (aislamiento), RNF-012 (OWASP ASVS 2) y RNF-026 (registros sin datos personales).

## Plan de implementación

`/spec-impl` pide confirmación antes de cada `git push` y antes del paso 10. Rama del restaurante: `cc/SP-11-permisos-controladores-b`.

1. **Monorepo.** Manifiesto 1.1.0 con sus pruebas; `03d`, su reversión y las pruebas del contrato. Verificar con PGlite y abrir el PR.
2. **Base de pruebas.** Copiar a `plataforma-minima.sql` la matriz 1.1.0 de los recursos de estos módulos y quitar `roles_usuario`. `sembrar-recursos.ts` suma categoría, producto, variante, receta, insumo, proveedor, orden de compra, terminal y sesión de caja.
3. **Rutas retiradas.** Quitar las 45 y su código sin uso. Ajustar las pruebas que las usan.
4. **Carta.** Permisos y sucursal en productos, categorías, variantes, recetas y cuotas.
5. **Inventario y compras.** Permisos, sucursal, orden de los controladores, importación y responsable.
6. **Caja.** Permisos, sucursal en `PosService`, `checkout` y reportes, responsable, y `exigirCajaDeLaSucursal` reemplazado por la búsqueda filtrada. `GET /pos/terminals` con `@PermiteTerminar`.
7. **Pedidos.** Permisos, sucursal, mozo, `anulacion.ts` con sus pruebas unitarias, `/cancel` y estadísticas por `personaId`.
8. **Pendientes de SP-10 y prueba de cierre.** `sortBy`, ids de mesas y la prueba que exige que toda ruta del backend esté migrada o sea pública.
9. **Revisión y PR del restaurante.** Pasar `code-simplifier` sobre los archivos modificados y revisar su diff. `build`, `test` y `test:e2e`. README y CI en verde.
10. **Dev.** Integrado el PR del monorepo, `pnpm db:up:remoto` (`03d`) y `pnpm manifiesto:aplicar:remoto` con REST 1.1.0. El backend desplegado debe ser el de SP-09 o posterior.
11. **Humo en dev** con Playwright, el tenant `rincon-del-blady` y el backend local, primero en `SOMBRA` y después en `PERMISOS`. El mozo abre una mesa, envía un pedido y lo marca entregado; el cajero cobra la mesa, hace una venta en caja y la cierra; el administrador edita un producto, ajusta stock y crea y recibe una orden de compra. El usuario ingresa las claves. Los datos creados se dan de baja por estado, no se borran.
12. **Cierre.** Roadmap (SP-11 con 96 rutas, 15,5 h y repo «R y P»; pendientes para SP-12, SP-15 y SP-23; precio de los pedidos antes del piloto), checklist (CC-02 y RF-010), guía del contrato y `supabase-ambientes.md`.

## Criterios de aceptación

Monorepo (CI, PostgreSQL 16):

- [x] El manifiesto REST es 1.1.0, `REST_MOZO` tiene 15 permisos con `rest.pedido.crear` y `rest.pedido.cambiar_estado`, y no tiene `rest.pedido.anular`. Los demás roles no cambian.
- [x] `sazonpos_app` alcanza exactamente 12 funciones; `anon` y `authenticated`, ninguna.
- [x] La reversión de `03d` deja las 13 funciones de SP-09 y la migración se puede volver a aplicar.
- [x] La prueba de `accesos_usuario` sigue comprobando los roles sin `roles_usuario`.

Rutas (E2E, desde los metadatos):

- [x] Toda ruta del backend es pública o tiene `@Permiso`, `@SoloSucursal` o `@Propio`.
- [x] Las 96 rutas exigen exactamente el permiso de las tablas de este spec.
- [x] Las 45 rutas retiradas responden 404 con un token válido, salvo las tres que responden 400.
- [x] La lista de rutas públicas no cambia, y la de `@PermiteTerminar` es la de SP-09 más `GET /pos/terminals`.

Permisos (E2E):

- [x] En `PERMISOS`, por cada uno de los 5 roles distintos del administrador local y del encargado (que tiene permiso en todas estas rutas), una ruta no admitida de estos módulos responde 403 `SIN_PERMISO` y queda registrada. Al encargado y a los demás que tienen permisos en ellos, una admitida les pasa.
- [x] En `PERMISOS`, cocina marca agotado un producto y recibe 403 al cambiar su precio.
- [x] En los dos modos, el mozo crea un pedido en su mesa y lo marca entregado.
- [x] En los dos modos, el mozo recibe 403 al cancelar por `status` y por `/cancel`, y el pedido no cambia.
- [x] Con `rest.pedido.editar` y sin `rest.pedido.anular` (rol propio), `PUT /orders/:id` con `status: cancelled` responde 403.
- [x] El cajero cancela por `/cancel` un pedido confirmado: queda el motivo, vuelven las cuotas y, si era el último activo, se cierra la atención.

Aislamiento (E2E, con B del mismo tenant y con una sucursal de otro tenant):

- [x] El administrador de A recibe 404 en cada ruta por id con un recurso ajeno, y el recurso no cambia.
- [x] Cada id de la tabla del cuerpo, si es ajeno, responde 404 y no se crea ni cambia nada.
- [x] `POST /orders/public/qr` con la atención de mesa o el cliente de otro restaurante responde 404.
- [x] Los listados y reportes de los cuatro módulos, sin nombrar restaurante, traen solo lo de la sucursal activa.
- [x] Un cuerpo con otro `restaurantId`, `restaurant_id` o `id` no mueve un producto, categoría, variante, insumo, proveedor ni pedido.
- [x] El flujo de importación de A responde 404 a un usuario de B.

Funcionamiento (E2E):

- [x] Las ocho rutas de `/inventory/purchase-orders` responden 2xx al administrador con datos válidos.
- [x] Abrir caja con el `user_id` de otro guarda al usuario de la sesión. Ajustar stock y recibir una compra también.
- [x] Un pedido con `personaId` y total 25.90 de un cliente que tenía 100.00 y 1 pedido lo deja en 125.90 y 2. `orders.user_id` queda nulo.
- [x] Con la suscripción vencida, `GET /pos/terminals` responde 200 y `POST /pos/sessions/start`, 403 `SUCURSAL_NO_OPERATIVA`.
- [x] `GET /customers?sortBy=x` responde 400; con `totalSpent`, 200. Un id que no es UUID en mesas o inventario responde 400.

Regresión y cierre:

- [x] Las pruebas de SP-09 y SP-10 siguen en verde.
- [x] `git grep -nE "user\.restaurantId|user\??\.restaurants|req\.user\.(id|userId)" -- src/modules` no encuentra nada en los controladores de estos módulos.
- [x] En dev, `sazonpos_app` ejecuta 12 funciones, el manifiesto REST vigente es 1.1.0 y `get_advisors` de seguridad no muestra avisos nuevos.
- [x] El humo del paso 11 termina en los dos modos sin errores 500 en el log. Hubo uno al avanzar una compra, porque la pantalla enviaba un estado que la base no admite; se corrigió en este spec y se repitió desde la pantalla en `PERMISOS`, sin errores.
- [x] El CI de los dos PR termina en verde.
- [x] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`.

Este spec no cambia pantallas. El frontend solo se usa para el humo.

## Decisiones

- **Sí:** un solo spec con los cinco módulos. Decisión del usuario, sabiendo que pasa de 10 h.
- **Sí:** retirar las 45 rutas que el frontend no llama. Decisión del usuario. Incluye `/payments`, cuyo cobro es una simulación.
- **Sí:** dar al mozo crear pedidos y cambiar su estado. Decisión del usuario. Sin eso, su pantalla no sirve y RF-037 no se cumple.
- **No:** dar al mozo `rest.pedido.anular`. Decisión del usuario. Es sensible, y el PIN llega en SP-23.
- **Sí:** exigir `rest.pedido.anular` en los dos modos. Decisión del usuario. En sombra, el mozo podría anular con el permiso de cambiar estado.
- **Sí:** corregir `/cancel` y conservarla. Decisión del usuario. Es la única que guarda el motivo.
- **Sí:** estadísticas por `personaId`. Decisión del usuario. `user_id` apunta a usuarios y nunca pudo guardar un cliente.
- **Sí:** el responsable sale de la sesión. Decisión del usuario. El campo del cuerpo se admite porque el frontend lo envía.
- **Sí:** `GET /pos/terminals` para terminar lo abierto. Decisión del usuario. Solo lee.
- **No:** recalcular precios aquí. Decisión del usuario. Es un hueco real de la carta QR y queda anotado antes del piloto.
- **Sí:** `rest.carta.crear` para editar la carta. Mismo criterio que SP-10 usó con el repartidor: no toca la matriz, y cocina no cambia precios.
- **No:** quitar `rest.carta.editar` a cocina. Perdería marcar agotados, que hoy usa.
- **Sí:** `rest.caja.cobrar` en `checkout`. El Anexo A pedía el permiso de cierre.
- **Sí:** 404 si `personaId` es ajeno. Guardarlo ataría el pedido a un cliente de otro restaurante.
- **Sí:** retirar `roles_usuario` aquí. Estaba previsto desde SP-07, y este spec ya abre un PR en el monorepo.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Un servicio olvida el filtro de sucursal | La prueba de aislamiento recorre todas las rutas por id. La sucursal es un parámetro obligatorio: si falta en una llamada, no compila |
| Un cambio en `PosService` u `OrderService` rompe el cobro | El humo cobra una mesa y una venta de caja en los dos modos |
| El PR es grande y difícil de revisar | Un commit por módulo, en el orden del plan |
| `03d` se aplica con un backend anterior a SP-09 | Ese backend lee los roles con `roles_usuario` y toda petición fallaría. El orden queda en `supabase-ambientes.md` para SP-27 y SP-29 |
| El manifiesto 1.1.0 no se aplica en un ambiente | En `SOMBRA` el mozo trabaja igual y quedan denegaciones registradas; en `PERMISOS` recibe 403. SP-27 y SP-29 lo aplican antes |
| Algún cliente externo usa las rutas retiradas | El único cliente conocido es el frontend, y no las usa |
| La matriz de las pruebas se separa del manifiesto | Se copia de la versión 1.1.0 y la cabecera lo dice. El humo en `PERMISOS` usa el manifiesto real |
| Al mozo le falla el botón de cancelar | Ya le falla hoy. SP-12 lo oculta |

## Lo que **no** entra en este spec

- Precio de los pedidos calculado en el backend.
- Cabecera desde el frontend y botones por permiso (SP-12).
- PIN de supervisor y anulación por ítem (SP-23).
- Cobros, reembolsos y registro de pagos (SP-15 y SP-19).
- Paso a modo `PERMISOS` (SP-30) y retiro de `@Roles`.
- Staging y producción (SP-27 y SP-29).

Cada uno, si llega, va en su propio spec.
