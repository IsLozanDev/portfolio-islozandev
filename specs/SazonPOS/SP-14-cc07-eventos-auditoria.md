# SPEC SP-14 — SazónPOS: eventos y auditoría en la plataforma

> **Status:** Implementado
> **Depends on:** SPEC 11, SPEC 72, SPEC SP-03, SPEC SP-04, SPEC SP-06, SPEC SP-09, SPEC SP-11, SPEC SP-13
> **Date:** 2026-12-31
> **Objective:** Que cada pedido, pago y movimiento de stock del restaurante publique su evento en la plataforma, y que anular, reembolsar, ajustar stock y cerrar caja queden auditados.

## Por qué existe este spec

Fila SP-14 de `docs/roadmap-sazonpos.md` (CC-07, historia C-08). El código del restaurante vive en `D:\Proyecto\_isLozanDev\restaurant`. SP-04 ya dejó `publicar_evento` y `registrar_auditoria` en `contrato_rest`; nadie las llama todavía.

Estimado: 9,5 h (1 h manifiesto y guía; 2 h triggers; 3 h transacciones y auditoría; 0,5 h ajuste exacto; 2 h pruebas; 1 h humo y cierre). El roadmap decía 7 h: no contaba las transacciones que faltan.

Lo que se encontró al leer el código (2026-12-31):

- `payments.payments` solo recibe los pedidos web entregados. La caja y las mesas no escriben ahí (SP-15).
- Anular un pedido, liberar una mesa y mover stock guardan en varios pasos sin transacción. Un fallo a la mitad deja datos a medias.
- Liberar una mesa anula sus pedidos con un `UPDATE` en SQL directo, que no pasa por `OrderService`.
- Si falta stock para el tercer plato de un pedido, los insumos de los dos primeros ya se descontaron.
- En inventario, «Fijar: cantidad exacta» envía la cantidad final a una ruta que la suma. Fijar en 10 un insumo con 5 lo deja en 15. Visto en el código, sin reproducir.
- `orders.orders` no tiene columna de versión, y el outbox exige una.
- El SRS REST y `16_cc07` no están en este equipo. Los nombres y payloads de este spec son propuesta propia, y no se citan criterios REST-CA.

## Alcance

**Entra:**

- Triggers que publican cinco tipos de evento `rest.*` al insertar o cambiar pedidos, pagos y movimientos de stock.
- Esquemas de esos eventos en la sección `eventos` del manifiesto REST.
- Auditoría desde el código de: anular pedido, liberar mesa, reembolsar en caja, cerrar caja y agregar, retirar o ajustar stock.
- Una transacción por cada operación auditada y por cada pedido que pasa a preparación.
- Usuario en los eventos, con `app.usuario_id`.
- Motivo opcional en la API al liberar mesa y reembolsar. Al anular un pedido ya existe.
- Corrección de «Fijar: cantidad exacta».

**Fuera de alcance (otros specs):**

- Pedir el motivo en pantalla y hacerlo obligatorio, con PIN de supervisor: SP-23.
- Pagos de caja y mesas en `payments.payments`, y su estado correcto: SP-15.
- Devolver las cuotas del día al liberar una mesa: SP-23.
- Auditar apertura, suspensión y reanudación de caja, y la anulación de compras.
- Auditar descuentos (SP-24) y transferencias de mesa (SP-25).
- Consumidores de los eventos `rest.*`. Ninguno existe hoy.
- Purga del outbox.
- Eventos al editar un pedido sin cambiar su estado, y de carta, mesas, reservas o clientes.
- Enlazar el descuento de insumos con el pedido que lo causó. Hoy el movimiento guarda el producto.
- Staging y producción: SP-27 y SP-29.

## Modelo de datos

### Eventos (`rest.manifiesto.json` 1.3.0)

Todos en `schema_version` 1, `publico: false`, sin propiedades adicionales. Los importes y cantidades van como número. Un campo sin valor no se envía.

| Tipo | Cuándo | `aggregate_type` | Obligatorios | Opcionales |
|---|---|---|---|---|
| `rest.pedido.registrado` | `INSERT` en `orders.orders` | `PEDIDO` | `pedido_id`, `numero`, `tipo`, `estado`, `total` | `igv`, `costo_delivery`, `atencion_mesa_id` |
| `rest.pedido.estado_cambiado` | Cambia `status`, salvo a `cancelled` | `PEDIDO` | `pedido_id`, `numero`, `estado_anterior`, `estado_nuevo` | — |
| `rest.pedido.anulado` | `status` pasa a `cancelled` | `PEDIDO` | `pedido_id`, `numero`, `estado_anterior`, `total` | — |
| `rest.pago.registrado` | `INSERT` en `payments.payments` | `PAGO` | `pago_id`, `pedido_id`, `tipo`, `estado`, `monto` | `medio`, `moneda` |
| `rest.inventario.movimiento_registrado` | `INSERT` en `inventory.inventory_transactions` | `MOVIMIENTO_INVENTARIO` | `movimiento_id`, `insumo_id`, `tipo`, `razon`, `cantidad` | `stock_anterior`, `stock_nuevo`, `referencia_tipo`, `referencia_id` |

- Los valores de estado, tipo, medio y razón son los que guarda la base (`confirmed`, `dine_in`, `production`), como `enum` en el esquema.
- Ningún payload lleva nombre, teléfono, correo, documento, dirección, notas ni motivo. El contrato no enmascara los eventos.

### Triggers (`1700000000005-eventos-a-la-plataforma.ts`)

- Función `core.publicar_evento_rest(sucursal, aggregate_type, aggregate_id, event_type, version, payload, actor)`: averigua el tenant con `contrato_rest.contexto_sucursal`, lo fija en `app.tenant_id` para la transacción y llama a `contrato_rest.publicar_evento`.
- Tres funciones de trigger `AFTER ... FOR EACH ROW`, una por tabla. Corren con los privilegios de quien escribe, con `search_path` vacío.
- `event_id`: `gen_random_uuid()`. Cada fila publica una vez, así que no se repite y no hace falta el `SAVEPOINT` que anotó SP-04.
- `version`: microsegundos de `clock_timestamp()` en los pedidos. El `UPDATE` bloquea la fila, así que crece en cada cambio. En pagos y movimientos, que solo se insertan, es 1.
- `actor`: `app.usuario_id`. Si no está, el `user_id` del pago o del movimiento. `orders.user_id` no se usa: es el cliente. Un pedido por QR queda sin actor.
- La sucursal de un pago sin `restaurant_id` se toma de su pedido.
- La reversa borra los triggers y las cuatro funciones. No toca los eventos ya publicados.

### Auditoría

| Acción | Entidad | `antes` | `despues` | Motivo |
|---|---|---|---|---|
| `rest.pedido.anular` | `PEDIDO` | `estado` | `estado`, `numero`, `total` | `reason` |
| `rest.atencion_mesa.anular` | `ATENCION_MESA` | `estado` | `estado`, `mesa_id`, `pedidos_anulados` | `reason` |
| `rest.caja.reembolsar` | `SESION_CAJA` | `total_reembolsos` | `total_reembolsos`, `monto` | `reason` |
| `rest.caja.cerrar` | `SESION_CAJA` | `estado` | `estado`, `efectivo_inicial`, `ventas_efectivo`, `reembolsos`, `efectivo_esperado`, `efectivo_contado`, `diferencia` | Notas del cierre |
| `rest.inventario.ajustar_stock` | `INSUMO` | `stock` | `stock`, `cantidad`, `operacion` (`AGREGAR`, `RETIRAR`, `AJUSTAR`) | `reason` |

Cada fila lleva el usuario y la sucursal del contexto. El motivo admite 500 caracteres; más largo responde 400.

### API del restaurante

| Ruta | Cambio |
|---|---|
| `PATCH /orders/:id/cancel` | `reason` se valida: texto de hasta 500 |
| `POST /tables/sessions/:id/cancel` | Acepta `reason` opcional |
| `POST /pos/sessions/:id/refund` | Acepta `reason` opcional |
| `POST /inventory/:id/adjust-stock` | Acepta `newQuantity` (0 o más) en vez de `quantity`. Con los dos, o con ninguno, responde 400 |
| `POST /inventory/:id/{add,remove}-stock` | `reason` se valida igual |

## Archivos

Monorepo:

```
libs/plataforma/seguridad/manifiesto/rest.manifiesto.json       cambia (1.3.0, sección `eventos`)
libs/plataforma/seguridad/test/manifiesto-rest.spec.ts          cambia
docs/ops/contrato-bd-producto.md, docs/ops/supabase-ambientes.md   cambian
docs/roadmap-sazonpos.md, docs/spec-context/sazonpos/README.md     cambian
```

Sin migraciones en `db/`: el contrato sigue con 16 funciones.

Restaurante, `backend/`:

```
src/migrations/1700000000005-eventos-a-la-plataforma.ts         nuevo
src/plataforma/auditoria/{auditoria.service,auditoria.module}.ts (y .spec.ts)   nuevos
src/plataforma/organizacion/organizacion.service.ts             cambia (fija también `app.usuario_id`)
src/modules/orders/{controllers,dto,services}/                  cambian
src/modules/tables/{controllers,dto,services}/table-session*    cambian
src/modules/pos/{pos.controller,pos.service,pos-checkout.service}.ts, dto/pos.dto.ts   cambian
src/modules/inventory/{controllers,dto,services}/inventory*     cambian
src/modules/menu/services/production.service.ts                 cambia (recibe la transacción)
test/plataforma-minima.sql                                      cambia (dos funciones del contrato)
test/eventos-y-auditoria.e2e-spec.ts                            nuevo
```

Restaurante, `restaurant-frontend/src/app/`:

```
shared/services/inventory.service.ts, features/inventory/inventory.component.ts   cambian («Fijar»)
```

## Comportamiento

### Eventos

- El evento se guarda en la transacción del cambio. Si no se puede publicar, el cambio se revierte.
- Cobrar una mesa avanza sus pedidos estado por estado, así que publica un evento por cada paso, como los registra hoy la base.
- Un plato con ocho insumos publica ocho eventos de inventario.
- Sin suscriptores, el relay avanza y no encola nada.
- El backend fija `app.usuario_id` al crear un pedido con sesión, cobrar en caja, cambiar un estado, liberar una mesa y mover stock.

### Operaciones en una transacción

- **Anular pedido** (por `/cancel`, `/status` o `PUT`): bloquea el pedido, devuelve las cuotas, guarda el estado y el motivo, cierra la mesa si era su último pedido activo y audita. Si falla la devolución de cuotas, se revierte todo; hoy solo se avisa.
- **Liberar mesa:** bloquea la atención, anula sus pedidos, libera la mesa y audita una fila por la mesa y otra por cada pedido anulado, con el mismo motivo.
- **Reembolsar y cerrar caja:** se audita dentro de la transacción que ya bloquea la sesión.
- **Mover stock:** bloquea el insumo, guarda el movimiento y el stock, y audita.
- **Pasar a preparación:** descuenta los insumos de todos los platos y cambia el estado, o no hace nada. Bloquea los insumos en orden de id, para que dos pedidos no se bloqueen entre sí.
- La auditoría va al final: bloquea la cadena del tenant hasta el commit.
- Los avisos por Socket.IO salen después del commit.
- Dos anulaciones simultáneas del mismo pedido dejan un evento y una fila de auditoría. La segunda responde 400, como cualquier cambio de estado inválido.

### Lo que no cambia

- El pago de un pedido web sigue siendo tolerante: si falla, queda el error en el log y el pedido se entrega. Lo rehace SP-15.
- `rest.pago.registrado` sale con estado `pending` hasta que SP-15 corrija `createPayment`.

### «Fijar: cantidad exacta»

- El frontend envía `newQuantity`. El movimiento guarda la diferencia con el stock anterior.
- Si la cantidad es igual a la actual, responde bien sin movimiento, evento ni auditoría.
- `quantity` conserva su significado de diferencia.

Sin pantallas nuevas ni cambios de diseño. El frontend usa Angular 19 y no consume `shared/ui`.

## RF y RNF

| ID | Cobertura |
|---|---|
| REST-RF-134 | Eventos de dominio: pedido, pago e inventario |
| REST-RF-040 | Evento y auditoría de la anulación. El PIN y el motivo obligatorio van en SP-23 |
| REST-RF-088 | Evento del descuento de insumos |

RNF propios: RNF-010 (aislamiento), 013 y 112 (auditoría inmutable), 026 (sin datos personales) y 106 (outbox). Permisos nuevos: ninguno.

## Plan de implementación

`/spec-impl` pide confirmación antes de cada `git push`. Rama del restaurante: `cc/SP-14-eventos-auditoria`.

1. **Manifiesto REST 1.3.0** con los cinco esquemas, su prueba y la guía del contrato. PR del monorepo.
2. **Registrar en Supabase dev**, con el CI en verde: `pnpm manifiesto:aplicar:remoto`. El backend actual no cambia.
3. **Triggers.** Migración con reversa, funciones en `plataforma-minima.sql` y pruebas de los cinco eventos. El backend sin cambios ya publica, sin actor en los pedidos.
4. **Auditoría y contexto.** `AuditoriaService` y `app.usuario_id`, con pruebas unitarias.
5. **Pedidos y mesas.** Anulación, liberación y paso a preparación en una transacción.
6. **Caja.** Reembolso y cierre auditados.
7. **Inventario.** Movimientos en una transacción, auditoría y `newQuantity`, con el cambio del frontend.
8. **PR del restaurante.** Pasar `code-simplifier` sobre los archivos modificados y revisar su diff. Compilación, pruebas y CI en verde.
9. **Puesta en dev**, con autorización: `migration:run` y después el backend nuevo.
10. **Humo en dev** con Playwright. Los pedidos, movimientos, eventos y filas de auditoría no se borran: se pide autorización antes.
11. **Cierre.** Roadmap, checklist y `supabase-ambientes.md` con el orden de despliegue.

## Criterios de aceptación

Plataforma (unitarias):

- [x] El manifiesto REST 1.3.0 es válido y declara los cinco tipos.
- [x] Ningún esquema de evento tiene un campo de nombre, teléfono, correo, documento, dirección, notas o motivo.

Eventos (E2E con PostgreSQL 16):

- [x] Crear un pedido deja un `rest.pedido.registrado` con su sucursal, su tenant y el usuario de la sesión.
- [x] Un pedido por QR deja su evento sin actor.
- [x] Pasar un pedido de `confirmed` a `preparing` deja un `rest.pedido.estado_cambiado` con los dos estados.
- [x] Anular deja un `rest.pedido.anulado` y ningún `rest.pedido.estado_cambiado`.
- [x] Editar un pedido sin cambiar su estado no publica nada.
- [x] Los eventos de un mismo pedido tienen versiones crecientes.
- [x] Un pedido web entregado deja un `rest.pago.registrado`.
- [x] Preparar un plato con dos insumos deja dos `rest.inventario.movimiento_registrado`.
- [x] El payload de cada tipo tiene exactamente los campos de su tabla.
- [x] Si `publicar_evento` falla, `POST /orders` no deja pedido, ítems ni número consumido.
- [x] La reversa quita los triggers, y crear un pedido sigue funcionando.

Auditoría (E2E):

- [x] Anular un pedido por `/cancel`, por `/status` y por `PUT` deja una fila en cada caso, con usuario, sucursal y estado anterior.
- [x] Liberar una mesa con dos pedidos pendientes deja tres filas de auditoría y dos eventos `rest.pedido.anulado`.
- [x] Reembolsar en caja deja el monto y el motivo.
- [x] Cerrar una caja con 100 de apertura, 50 en ventas en efectivo, 10 en reembolsos y 135 contados audita 140 esperados y −5 de diferencia.
- [x] Agregar, retirar y ajustar stock dejan una fila cada uno con el stock anterior y el nuevo.
- [x] Si `registrar_auditoria` falla, el pedido sigue sin anular, la caja abierta y el stock igual.
- [x] Dos anulaciones simultáneas del mismo pedido dejan un evento y una fila de auditoría.
- [x] Un motivo de 501 caracteres responde 400.

Inventario (E2E y unitarias):

- [x] Con stock 5, `newQuantity: 10` lo deja en 10 y el movimiento guarda 5.
- [x] `newQuantity` igual al stock no deja movimiento.
- [x] `quantity` y `newQuantity` juntos responden 400.
- [x] Si falta stock para el segundo plato, el pedido no cambia de estado y no se descuenta ningún insumo.

Navegador y base (Playwright, Supabase dev):

- [x] Fijar un insumo en una cantidad exacta muestra esa cantidad después de recargar.
- [x] Un pedido creado y anulado desde la pantalla deja sus eventos en `sync.outbox` y su fila en la pantalla de auditoría de `plataforma-admin`.
- [x] Los eventos generados en el humo cumplen el esquema registrado en `sync.esquema_evento`.
- [x] El cursor del relay pasa los eventos `rest.*` sin dejar fallidos.
- [x] Ningún recorrido deja errores en la consola.

Cierre:

- [x] El CI de los dos PR termina en verde.
- [x] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`.

## Decisiones

- **Sí:** eventos por trigger y auditoría en el código. Decisión del usuario. El trigger capta también el SQL directo; el código conoce al usuario y el motivo.
- **Sí:** el evento de pago nace en `payments.payments`. Decisión del usuario. Hasta SP-15 solo cubre los pedidos web; después cubre el resto sin tocar el trigger.
- **Sí:** un evento por movimiento de stock. Decisión del usuario, sabiendo que genera muchas filas y que el outbox no tiene purga.
- **Sí:** si falla el evento o la auditoría, se revierte la operación. Decisión del usuario. Cumple la regla 4 de `CLAUDE.md`.
- **Sí:** tres eventos de pedido, con la anulación aparte. Decisión del usuario.
- **Sí:** motivo opcional en la API y obligatorio en SP-23. Decisión del usuario. Evita rehacer los diálogos dos veces.
- **Sí:** corregir «Fijar» aquí. Decisión del usuario. Este spec ya reescribe esa función.
- **No:** auditar apertura, suspensión y reanudación de caja, ni la anulación de compras. Decisión del usuario.
- **No:** columna `version` en los pedidos. Solo la usaría el outbox, y la hora bajo bloqueo ya ordena los cambios.
- **No:** motivo en el evento de anulación. Es texto libre y puede traer datos personales. Queda en la auditoría.
- **No:** moneda en los eventos de pedido. Exige leer un parámetro por cada fila; el pago sí la trae.
- **No:** validar el payload contra el esquema al publicar. El contrato no lo hace y sumaría una lectura por evento. Lo cubren las pruebas y el humo.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Un fallo del contrato detiene pedidos, anulaciones y movimientos de stock | Decisión asumida. La reversa de la migración quita los triggers sin tocar datos |
| Al cobrar una mesa, `paySession` ignora los errores al avanzar cada pedido: si falla el evento, la mesa queda cobrada con pedidos sin entregar | Ya ocurre hoy con cualquier error. Se anota para SP-15, que rehace ese cobro |
| El outbox crece con cada insumo descontado | Se mide el número de filas en el humo y se anota la purga en el roadmap antes del piloto |
| La auditoría bloquea la cadena del tenant y las sucursales se esperan entre sí | Va al final de la transacción, sin llamadas externas dentro |
| Un script que escribe como dueño de la base no tiene `EXECUTE` en `contrato_rest` y falla en el trigger | Se prueba `datos:copiar` y la siembra E2E en el paso 3 |
| Un motivo escrito por el usuario trae datos personales | Queda solo en la auditoría, que se consulta con permiso |
| El SRS define otros nombres o campos de evento | Se contrasta si aparece el archivo antes de aprobar. Después de registrar, un cambio exige una versión nueva |

## Lo que **no** entra en este spec

- Motivo en pantalla, PIN de supervisor y cuotas al liberar mesa (SP-23).
- Pagos de caja y mesas (SP-15).
- Auditoría de descuentos (SP-24) y transferencias (SP-25).
- Consumidores de eventos y purga del outbox.
- Staging y producción (SP-27 y SP-29).

Cada uno, si llega, va en su propio spec.
