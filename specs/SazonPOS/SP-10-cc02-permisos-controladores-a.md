# SPEC SP-10 — SazónPOS: permisos y aislamiento por sucursal en clientes, delivery, empleados, maestros y mesas

> **Status:** Implementado
> **Depends on:** SPEC SP-03, SPEC SP-09
> **Date:** 2026-12-30
> **Objective:** Que las rutas de clientes, delivery, empleados, maestros y mesas exijan su permiso `rest.*` y solo alcancen recursos de la sucursal activa.

## Por qué existe este spec

Fila SP-10 de `docs/roadmap-sazonpos.md`: CC-02 parte 2, historia C-04, ADR-23. El código vive en `D:\Proyecto\_isLozanDev\restaurant\backend`; el monorepo solo cambia documentación. El paquete `sp-permisos-y-shell.md` no está escrito: este spec se redactó contra el código, el manifiesto REST y el Anexo A (`datos/endpoints.tsv` del zip del control de cambios).

Estimado: 10 h (1 h base de pruebas y retiro de rutas; 2,5 h clientes; 2 h mesas; 1,5 h empleados y sueldos; 1,5 h delivery; 0,5 h maestros; 1 h humo y cierre). El roadmap decía 8 h y 157 endpoints. SP-07 retiró las rutas de usuarios y roles, y SP-09 ya migró `/restaurants` y el perfil: quedan 94. Este spec retira 15 y migra 79.

Lo que se encontró al escribir (2026-12-30):

- Las rutas por id no comprueban la sucursal. Con el id se puede leer o cambiar un cliente, un empleado, una mesa o una entrega de otra sucursal y de otro tenant.
- En `/customers/:personaId/contacts/:id` y en sus direcciones, `:personaId` se ignora.
- `GET /customers` y `/customers/stats` sin `restaurantId` devuelven los de todos los restaurantes.
- `/employees` usa el primer restaurante de la sesión, no la sucursal activa.
- `POST /tables/sessions/:id/pay` acepta en `posSessionId` la caja de otro restaurante.
- `GET /deliveries` y `/deliveries/active` piden `driver.user`, que no existe. Asignar repartidor guarda el id del empleado donde la base exige el del usuario.
- `POST /deliveries` y `PATCH /deliveries/:id` reciben interfaces, no clases: nada se valida, y se puede cambiar `restaurant_id`.
- El sueldo sale en `GET /employees` con solo `rest.empleado.ver`, y se cambia en `PATCH /employees/:id` sin el permiso sensible.
- El 403 del administrador al buscar clientes, anotado en SP-06, debería estar resuelto: desde SP-07 `REST_ADMIN_LOCAL` equivale a `restaurant_admin` y a `admin`. Aquí se prueba.

## Alcance

**Entra:**

- `@Permiso` en 79 rutas, junto al `@Roles` que ya tengan.
- `@SucursalActiva` en lugar de `@Query('restaurantId')`, `query.restaurant_id`, `req.user.restaurants[0]` y el restaurante del cuerpo.
- Toda lectura y escritura por id filtrada por la sucursal activa, también en los ids que llegan en el cuerpo.
- Retiro de 15 rutas sin uso o que nadie puede usar.
- Sueldo protegido por `rest.empleado.editar_remuneracion`, al leer, exportar y escribir.
- Delivery: las 10 rutas responden, los cuerpos se validan y el repartidor solo alcanza sus entregas.

**Fuera de alcance (otros specs):**

- Inventory, menu, orders, payments y pos, incluido el selector de caja con la sucursal no operativa y `contrato_rest.roles_usuario`: SP-11.
- Enviar `X-Sucursal-Id` desde el frontend, ocultar botones por permiso y quitar los de crear y editar maestros: SP-12.
- Pantalla de delivery: espera otra forma de datos. Sin spec.
- Permiso para escribir maestros, y maestros por tenant. Sin spec.
- PIN de supervisor para anulaciones: SP-23.
- Pasar algún ambiente a modo `PERMISOS` y retirar `@Roles`: SP-30 y después.
- `sortBy` de `GET /customers`, que llega al `ORDER BY` sin lista cerrada: se anota para SP-11.
- Clientes compartidos entre sucursales (CC-06).

## Modelo de datos

Sin tablas, migraciones, permisos ni eventos nuevos. No cambia el manifiesto REST. No hay variables de entorno nuevas.

Cambios en los DTO:

| DTO | Cambio |
|---|---|
| Los de crear que traen `restaurantId` o `restaurant_id` | El campo pasa a opcional. El frontend lo sigue enviando y el guard lo lee; el servicio usa solo la sucursal activa |
| `UpdateCompleteCustomerDto` | Admite `restaurantId`, pero se ignora: un cliente no cambia de sucursal |
| `CreateDeliveryDto` y `UpdateDeliveryDto` | Se usan las clases de `dto/delivery.dto.ts` y se borran las interfaces del servicio. Los campos van en `snake_case`. `driver_id` sale de las dos: se asigna por su ruta |
| `DeliveryQueryDto` | `restaurant_id` sigue siendo opcional y `driver_id` se quita |

`AssignDriverDto.driver_id` sigue siendo el id del empleado. En `delivery.deliveries.driver_id` se guarda su `user_id`, como exige la llave foránea. `:driverId` en `GET /deliveries/driver/:driverId` es ese id de usuario.

## Archivos

Restaurante (`backend/`):

```
src/modules/customers/controllers/{customer,customer-address,contact-method}.controller.ts   cambian
src/modules/customers/services/{customer,customer-address,contact-method}.service.ts         cambian
src/modules/customers/dto/*.ts                          cambian; se borra complete-profile.dto.ts
src/modules/customers/customers.module.ts               cambia (salen dos controladores)
src/modules/delivery/controllers/delivery.controller.ts cambia
src/modules/delivery/services/delivery.service.ts       cambia
src/modules/delivery/dto/delivery.dto.ts                cambia
src/modules/employees/controllers/employee.controller.ts   cambia
src/modules/employees/services/employee.service.ts      cambia
src/modules/employees/services/remuneracion.ts          nuevo (quitar y exigir el sueldo)
src/modules/employees/services/remuneracion.spec.ts     nuevo
src/modules/employees/dto/employee.dto.ts               cambia
src/modules/maestros/controllers/{categoria,valor}.controller.ts   cambian
src/modules/maestros/services/{categoria,valor}.service.ts         cambian (sale la escritura)
src/modules/tables/controllers/*.ts                     cambian (4)
src/modules/tables/services/*.ts                        cambian (4)
src/modules/tables/dto/{area,reservation,table,table-session}.dto.ts   cambian
src/modules/pos/pos-checkout.service.ts                 cambia (llamadas a CustomerService)
src/modules/orders/services/{order,order-customer-integration}.service.ts   cambian (ídem)
src/modules/auth/constants/grupos-de-roles.ts           cambia si algún grupo queda sin uso
test/plataforma-minima.sql                              cambia (matriz de los 8 recursos)
test/rutas.ts                                           cambia (exigencia de cada ruta)
test/sembrar-recursos.ts                                nuevo
test/permisos-controladores-a.e2e-spec.ts               nuevo
test/{seguridad,permisos,sesion}.e2e-spec.ts            cambian
../README.md                                            cambia
```

Monorepo: `docs/roadmap-sazonpos.md`, `docs/spec-context/sazonpos/README.md` y `docs/ops/supabase-ambientes.md` (sección 29).

## Comportamiento

### Permiso por ruta

Clientes (26). `contacts` y `addresses` cuelgan de `/customers/:personaId`.

| Permiso | Rutas |
|---|---|
| `rest.cliente.ver` | `GET /customers`, `/customers/:id`, `/customers/document/:documentType/:documentNumber`; `GET` de `contacts`, `contacts/:id`, `addresses`, `addresses/:id` |
| `rest.cliente.crear` | `POST /customers`, `contacts`, `addresses` |
| `rest.cliente.editar` | `PUT /customers/:id`, `contacts/:id`, `contacts/:id/set-primary`, `contacts/:id/verify`, `contacts/:id/unverify`, `addresses/:id`, `addresses/:id/set-default` |
| `rest.cliente.activar` | `PUT` de `contacts/:id/activate`, `contacts/:id/deactivate`, `addresses/:id/activate`, `addresses/:id/deactivate` |
| `rest.cliente.eliminar` | `DELETE /customers/:id`, `contacts/:id`, `addresses/:id` |
| `rest.cliente.ver_reportes` | `GET /customers/stats` |
| `rest.cliente.exportar` | `GET /customers/export` |

Delivery (10):

| Permiso | Rutas |
|---|---|
| `rest.delivery.ver` | `GET /deliveries`, `/deliveries/active`, `/deliveries/driver/:driverId`, `/deliveries/:id` |
| `rest.delivery.ver_reportes` | `GET /deliveries/statistics` |
| `rest.delivery.crear` | `POST /deliveries`, `PATCH /deliveries/:id`, `PATCH /deliveries/:id/assign-driver` |
| `rest.delivery.cambiar_estado` | `PATCH /deliveries/:id/status`, `PATCH /deliveries/:id/location` |

Tres rutas se apartan del Anexo A, que pide `rest.delivery.editar` en `PATCH /:id`, `assign-driver` y `location`: el repartidor tiene ese permiso.

Empleados (17):

| Permiso | Rutas |
|---|---|
| `rest.empleado.ver` | `GET /employees`, `/active`, `/departments`, `/positions`, `/search`, `/number/:employeeNumber`, `/:id` |
| `rest.empleado.crear` | `POST /employees` |
| `rest.empleado.editar` | `PATCH /employees/:id`, `/:id/leave`, `/:id/return-from-leave` |
| `rest.empleado.activar` | `PATCH /employees/:id/activate`, `/:id/deactivate`, `/:id/terminate` |
| `rest.empleado.editar_remuneracion` | `PATCH /employees/:id/compensation` |
| `rest.empleado.eliminar` | `DELETE /employees/:id` |
| `rest.empleado.exportar` | `GET /employees/export` |

Maestros (7), con `rest.maestro.ver`: `GET /maestros/categorias`, `/activas`, `/combos`, `/:codigo`; `GET /maestros/valores`, `/por-categoria/:codigoCat`, `/:codigo`. No tienen `@Roles` y siguen sin él. Sus tablas son comunes a todos los tenants, así que no se filtran.

Mesas (19):

| Permiso | Rutas |
|---|---|
| `rest.salon.ver` · `crear` · `editar` · `activar` | `GET`, `POST /tables/areas`; `PATCH`, `DELETE /tables/areas/:id` |
| `rest.reserva.ver` · `crear` · `cambiar_estado` · `anular` | `GET`, `POST /tables/reservations`; `PATCH /tables/reservations/:id/status`; `DELETE /tables/reservations/:id` |
| `rest.atencion_mesa.ver` | `GET /tables/sessions`, `GET /tables/sessions/:id/pre-bill` |
| `rest.atencion_mesa.abrir` · `editar` · `anular` · `cerrar` · `cobrar` | `POST /tables/sessions` y sus `/:id/request-bill`, `/:id/cancel`, `/:id/close`, `/:id/pay` |
| `rest.mesa.ver` · `crear` · `editar` · `cambiar_estado` | `GET`, `POST /tables`; `PATCH /tables/:id`; `PATCH /tables/:id/status` |

Las 8 rutas de mesas con `@PermiteTerminar` lo conservan. Las rutas públicas (`GET /tables/public`, `GET /tables/sessions/public/by-table/:tableId`, `POST /customers/guest`, `GET /public/restaurant/:id`) no cambian.

### Rutas retiradas (15)

| Rutas | Motivo |
|---|---|
| `GET /contacts`, `/contacts/search/email/:email`, `/contacts/search/phone/:phone`, `/addresses`, `/addresses/nearby` | Nadie las llama y buscan en todos los tenants. `nearby` necesita PostGIS, que las migraciones no instalan |
| `GET /customers/me`, `PATCH /customers/me/complete` | El comensal no inicia sesión desde SP-07 |
| `PUT /customers/:id/stats` | Permite inflar el gasto de un cliente. Los pedidos lo actualizan desde el servicio |
| `GET /tables/reservations/my` | Lee `req.user.id`, que la sesión no trae |
| `POST`, `PATCH /:codigo` y `PATCH /:codigo/toggle-estado` de `/maestros/categorias` y `/maestros/valores` | Exigen `super_admin`, que nadie tiene desde SP-07 |

Se retiran con el código que solo ellas usan. Responden 404, salvo `GET /customers/me`, que cae en `:id` y responde 400.

### Recursos de otra sucursal

- Todo servicio de estos módulos recibe `sucursalId` y lo pone en el `WHERE` de la consulta. No se busca primero y se compara después.
- Un id de otra sucursal responde el mismo 404 que uno inexistente. No se registra como acceso denegado.
- Un contacto o una dirección debe ser del cliente `:personaId`, y ese cliente, de la sucursal.
- También responden 404 estos ids del cuerpo:

| Ruta | Id |
|---|---|
| `POST /tables`, `PATCH /tables/:id` | `areaId` |
| `POST /tables/reservations` | `tableId` |
| `POST /tables/sessions` | `tableId`, `reservationId` |
| `POST /deliveries` | `order_id`, `zone_id` |
| `PATCH /deliveries/:id` | `zone_id` |
| `PATCH /deliveries/:id/assign-driver` | `driver_id` |

- Dos excepciones conservan lo que hoy pasa con un id que no existe: `waiterId` al abrir mesa se ignora, y `posSessionId` al cobrar se reemplaza por la caja física activa de la sucursal. Una caja ajena nunca recibe la venta.
- `DELETE /tables/areas/:id` deja de responder 200 con un id inexistente: responde 404.
- `CustomerService.create`, `findById`, `findByDocument` y `updateCustomerStats` exigen la sucursal. Caja y pedidos pasan la suya: un `customerId` ajeno en `checkout` responde 404; en un pedido, no actualiza las estadísticas de ese cliente.

### Varias sucursales

Las rutas por id no nombran la sucursal. Hasta que SP-12 envíe `X-Sucursal-Id`, quien tenga varias recibe 400 `SIN_SUCURSAL` en ellas. Con una sola, nada cambia. **SP-10 no se despliega para usuarios de varias sucursales antes de SP-12.**

### Sueldo

Datos: `hourly_wage` y `annual_salary` al leer; `hourlyWage` y `annualSalary` al escribir. Sin `rest.empleado.editar_remuneracion` en la sucursal activa, en los dos modos:

- Toda respuesta de `/employees` omite los dos campos.
- El Excel sale sin las columnas «Tarifa/Hora» y «Salario Anual».
- `POST /employees` y `PATCH /employees/:id` con alguno de los dos campos responden 403 `SIN_PERMISO` y no guardan nada.

`PATCH /employees/:id/compensation` sigue la regla general: en sombra decide `@Roles`.

### Delivery

- `GET /deliveries` y `/active` responden 200 con el repartidor en `driver` (`id`, nombre y apellido). `/active` y `/driver/:driverId` filtran por varios estados con `In`.
- `GET /deliveries` conserva su forma `{ deliveries, total, page, limit }` y aplica los filtros `status`, `start_date` y `end_date`, que hoy ignora.
- Asignar a un empleado sin usuario vinculado responde 400.
- Quien no tiene `rest.delivery.crear` solo alcanza las entregas con su id en `driver_id`: las listas salen filtradas, y una ajena por id, estado o ubicación responde 404. Vale en los dos modos.
- `GET /deliveries/driver/:driverId` con el id de otro repartidor le devuelve una lista vacía.

### Qué cambia por rol al pasar a `PERMISOS`

En `SOMBRA` sigue decidiendo `@Roles`. Cuando el modo cambie:

| Rol | Gana | Pierde |
|---|---|---|
| Cajero | Listar, buscar y ver empleados, sin sueldo | Cancelar una mesa abierta |
| Mozo | — | Cancelar una reserva |
| Cocina | Áreas y cargos de empleados | — |
| Administrador y encargado | Enviar la ubicación de una entrega | — |

Con la suscripción vencida, el cajero cobra o cierra la mesa, pero para cancelarla hace falta el administrador o el encargado.

## RF, criterios y RNF

| ID | Cobertura |
|---|---|
| REST-RF-010 | REST-CA-027 y REST-CA-029, en los cinco módulos |
| REST-RF-028, 030, 031, 034, 036 | Permisos de salón, mesas, atención y reservas |
| REST-RF-074, 075, 076 | Permisos de clientes, contactos y direcciones |
| REST-RF-083, 084 | Registro, asignación y seguimiento de entregas, solo en el backend |
| REST-RF-101, 102 | Licencias y remuneración |
| REST-RN-025 | Parcial: permiso en la sucursal activa. PIN en SP-23 |

RNF propios: RNF-010 (aislamiento), RNF-012 (OWASP ASVS 2) y RNF-026 (registros sin datos personales).

## Plan de implementación

`/spec-impl` pide confirmación antes de cada `git push`. Rama del restaurante: `cc/SP-10-permisos-controladores-a`.

1. **Base de pruebas.** Copiar a `plataforma-minima.sql` la matriz del manifiesto para `cliente`, `delivery`, `empleado`, `maestro`, `salon`, `reserva`, `atencion_mesa` y `mesa`. `rutas.ts` expone la exigencia de cada ruta. `sembrar-recursos.ts` crea en una sucursal un cliente con contacto y dirección, área, mesa, reserva, atención, empleado, pedido y entrega.
2. **Rutas retiradas.** Quitar las 15 y su código sin uso. Ajustar `seguridad.e2e-spec.ts`.
3. **Maestros.** `@Permiso('rest.maestro.ver')` en las 7 lecturas.
4. **Clientes.** Permisos, sucursal en los tres servicios y llamadas desde caja y pedidos.
5. **Mesas.** Permisos, sucursal en los cuatro servicios, ids del cuerpo y caja del cobro.
6. **Empleados.** Permisos, sucursal activa y `remuneracion.ts` con sus pruebas unitarias.
7. **Delivery.** DTO validados, consultas corregidas, asignación por usuario, permisos y alcance del repartidor.
8. **Prueba de cierre.** La que exige que toda ruta de los siete módulos esté migrada o sea pública.
9. **Revisión.** Pasar `code-simplifier` sobre los archivos modificados y revisar su diff. `lint`, `build`, `test` y `test:e2e`.
10. **PR del restaurante.** README y CI en verde.
11. **Humo en dev** con Playwright, el tenant `rincon-del-blady` y el backend local, primero en `SOMBRA` y después en `PERMISOS`: el cajero busca un cliente, abre una mesa, la cobra y cierra la caja; el administrador edita un área, una mesa y un empleado. El usuario ingresa las claves. Los datos creados se dan de baja por estado, no se borran.
12. **Cierre.** Roadmap (SP-10 con 79 rutas y 10 h; conteo de SP-11 recontado; pendientes para SP-11 y SP-12; pantalla de delivery sin spec), checklist y guía.

## Criterios de aceptación

Rutas (E2E, desde los metadatos):

- [x] Toda ruta de auth, core, customers, delivery, employees, maestros y tables es pública o tiene `@Permiso`, `@SoloSucursal` o `@Propio`.
- [x] Las 79 rutas exigen exactamente el permiso de las tablas de este spec.
- [x] Las 15 rutas retiradas responden 404 con un token válido, salvo `GET /customers/me`, que responde 400.
- [x] La lista de rutas públicas y la de `@PermiteTerminar` no cambian.

Permisos (E2E):

- [x] En `PERMISOS`, por cada uno de los 6 roles distintos del administrador local, una ruta admitida de estos módulos pasa y una no admitida responde 403 `SIN_PERMISO` y queda registrada. El administrador local tiene todos los permisos de estos módulos.
- [x] En `PERMISOS`, el cajero recibe 403 al cancelar una mesa y el mozo al cancelar una reserva; el encargado puede hacer las dos cosas.
- [x] En `SOMBRA`, el cajero cancela la mesa y queda una fila `ACCESO_DENEGADO` con `modo = 'SOMBRA'`.
- [x] El administrador encuentra a un cliente por documento en los dos modos.
- [x] Un usuario con roles en A y B recibe 400 `SIN_SUCURSAL` en `PATCH /tables/:id` sin cabecera, y 200 con `X-Sucursal-Id`.

Aislamiento (E2E, con B del mismo tenant y con una sucursal de otro tenant):

- [x] El administrador de A recibe 404 en cada ruta por id con un recurso ajeno, y el recurso no cambia.
- [x] Un contacto de A pedido con el `:personaId` de otro cliente de A responde 404.
- [x] Cada id de la tabla del cuerpo, si es ajeno, responde 404 y no se crea ni cambia nada.
- [x] Cobrar una mesa de A con el `posSessionId` de una caja de B suma la venta a la caja de A, y la de B no cambia.
- [x] `GET /customers`, `/customers/stats`, `/customers/export` y `/employees` sin nombrar restaurante traen solo lo de la sucursal activa.
- [x] `PUT /customers/:id` con `restaurantId` no mueve al cliente.
- [x] `checkout` con un `customerId` ajeno responde 404.

Sueldo:

- [x] Con `REST_COCINA`, `GET /employees` y `/employees/:id` no traen `hourly_wage` ni `annual_salary`; con `REST_ADMIN_LOCAL`, sí.
- [x] Sin el permiso, el Excel no tiene las dos columnas, y crear o editar con sueldo responde 403 sin guardar nada, también en `SOMBRA`. Se prueba con un rol que tiene `crear`, `editar` y `exportar`, pero no `editar_remuneracion`.

Delivery (E2E):

- [x] Las 10 rutas responden 2xx al administrador con datos válidos.
- [x] Asignar a un empleado guarda su `user_id`, y ese repartidor ve la entrega en `GET /deliveries` y en `/driver/:driverId`.
- [x] El repartidor recibe 404 en el detalle, el estado y la ubicación de una entrega ajena, y una lista vacía con el id de otro repartidor.
- [x] En `PERMISOS`, el repartidor recibe 403 al editar y al asignar.
- [x] `PATCH /deliveries/:id` con `restaurant_id` distinto de la sucursal activa, `driver_id` o un campo desconocido no cambia la entrega.

Regresión y cierre:

- [x] Las pruebas de terminar lo abierto de SP-09 siguen en verde.
- [x] `git grep -nE "Query\('restaurantId'\)|user\.restaurantId|restaurants\??\.?\[0\]"` en los siete módulos solo encuentra rutas públicas.
- [x] El humo del paso 11 termina en los dos modos sin errores 500 en el log. Nota: en `PERMISOS` hubo uno ajeno al recorrido, por una petición de prueba con el id `undefined`; el usuario lo aceptó el 2026-12-30.
- [x] El CI del PR termina en verde.
- [x] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`.

Este spec no cambia pantallas. El frontend solo se usa para el humo.

## Decisiones

- **Sí:** retirar las 9 rutas sin uso. Decisión del usuario. Migrarlas era proteger código que nadie llama.
- **Sí:** retirar la escritura de maestros. Decisión del usuario. Ya respondía 403 a todos, y sus tablas son comunes a los tenants.
- **Sí:** en anulaciones vale la matriz. Decisión del usuario. No toca el manifiesto, y la sombra muestra el efecto antes del corte.
- **Sí:** proteger el sueldo al leer y al escribir, en los dos modos. Decisión del usuario. En `PERMISOS` lo vería el cajero, y cocina ya lo ve hoy.
- **Sí:** el repartidor solo alcanza sus entregas. Decisión del usuario.
- **Sí:** reconocer al repartidor por no tener `rest.delivery.crear`. Mirar el rol dejaría fuera los roles propios del tenant.
- **No:** quitar `rest.delivery.editar` a `REST_REPARTIDOR`. Exige otro manifiesto y otro PR; basta con que ninguna ruta lo pida.
- **Sí:** arreglar el backend de delivery y dejar la pantalla. Decisión del usuario.
- **Sí:** 404 para un recurso de otra sucursal. Decisión del usuario. No revela que existe y se resuelve en la misma consulta.
- **No:** tomar la sucursal del recurso, ni adelantar el interceptor del frontend. Decisión del usuario. SP-12 lo resuelve y el piloto tiene una sola sucursal.
- **Sí:** mantener las dos excepciones de `waiterId` y `posSessionId`. Hoy el cobro ya se recupera de una caja que no existe; responder 404 podría cortar cobros que funcionan.
- **No:** registrar como denegación el 403 del sueldo. El registro lo hace el guard por ruta, y esta regla depende del cuerpo.
- **Sí:** `restaurantId` sigue admitido en los cuerpos. La validación rechaza campos desconocidos, y el frontend lo envía hasta SP-12.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Un servicio olvida el filtro de sucursal | La prueba de aislamiento recorre todas las rutas por id con recursos de otra sucursal y de otro tenant |
| Cambiar `CustomerService` rompe caja o pedidos | La sucursal es un parámetro obligatorio: si falta en una llamada, no compila. El humo cobra una venta |
| La matriz de las pruebas se separa del manifiesto | Se copia de `rest.manifiesto.json` 1.0.0, y la cabecera del bloque lo dice. El humo en `PERMISOS` usa el manifiesto real |
| Un usuario con varias sucursales recibe 400 hasta SP-12 | No se despliega para ellos antes. Queda en el roadmap |
| Algún cliente externo usa las rutas retiradas o el cuerpo en `camelCase` de delivery | El único cliente conocido es el frontend, y no las usa |
| Entregas antiguas con un `driver_id` incorrecto | No puede haberlas: la llave foránea las rechaza |

## Lo que **no** entra en este spec

- Inventory, menu, orders, payments y pos (SP-11).
- Cabecera desde el frontend, botones por permiso y pantalla de maestros (SP-12).
- Pantalla de delivery.
- Escritura de maestros por tenant.
- PIN de supervisor (SP-23).
- Paso a modo `PERMISOS` (SP-30) y retiro de `@Roles`.

Cada uno, si llega, va en su propio spec.
