# SPEC SP-21 — SazónPOS: estaciones de producción y pantalla de cocina

> **Status:** Implementado
> **Depends on:** SPEC SP-03, SPEC SP-11, SPEC SP-12, SPEC SP-12b, SPEC SP-14, SPEC SP-15, SPEC SP-19
> **Date:** 2027-01-02
> **Objective:** Que cada plato confirmado aparezca en vivo en la pantalla de la estación que lo prepara, y que cocina lo marque ahí hasta dejar listo el pedido.

## Por qué existe este spec

Hoy cocina trabaja con la pantalla Pedidos, que muestra pedidos completos, no avisa de los nuevos y no distingue cocina de barra.

El código vive en `D:\Proyecto\_isLozanDev\restaurant`. En el monorepo cambian el manifiesto REST y los documentos.

Estimado: 18 h (el roadmap decía 8). Pasa el tope de 10 h. El usuario decidió hacerlo en un solo spec y sin cortes.

Lo que se encontró al leer el código (2027-01-02):

- **Los platos no tienen estado.** Solo lo tiene el pedido. El SRS da RF-047 por implementado, pero con dos estaciones el «Listo» de una cerraría lo de la otra.
- **El Menú del Día es una sola línea.** Sus componentes van en `order_items.menu_dia_component_ids`, sin estado ni cantidad propia.
- **El socket solo emite `order:ready`.** Nadie avisa de un pedido nuevo.
- **El frontend deja de reconectar al quinto intento.** Una pantalla de cocina quedaría muda después de un corte largo.
- **La sesión se cierra por inactividad.** Una pantalla que nadie toca se cerraría sola.
- **Un pedido se confirma por tres caminos:** el mozo al crearlo, la caja al cobrarlo y el cambio de estado en Pedidos.
- **Cobrar una mesa recorre todos los estados hasta «Entregado»**, aunque haya platos en cocina. En el camino también avisa al mozo que el pedido está listo.
- **`GET /orders/kitchen` filtra los últimos 200 pedidos** y ninguna pantalla lo usa.
- **`assets/sounds/order-ready.mp3` no existe.** El aviso del mozo no suena.

## Alcance

**Entra:**

- Estaciones por sucursal: crear, renombrar, ordenar y desactivar.
- Estación por categoría y, si hace falta, por producto. La del producto prevalece.
- Aviso de productos disponibles sin estación.
- Un registro por plato de cocina, con su estación y su estado. En el Menú del Día, uno por el menú y uno por cada componente.
- Pantalla `/cocina` en vivo, filtrada por estación, con aviso sonoro y minutos transcurridos.
- Marcar por plato o por comanda, y deshacer un «Listo» durante 30 segundos.
- Retiro del aviso al mozo cuando se deshace.
- Aviso en la caja antes de cobrar una mesa con platos en cocina.
- Tres permisos nuevos en el manifiesto REST.

**Fuera de alcance (otros specs):**

- Impresión de comandas, y si una estación usa pantalla, impresora o ambas: SP-22.
- Semáforo de demora, umbrales y prioridad (RF-048).
- Aviso al mozo por cada plato, vibración y marca en el plano (RF-050).
- Anular un plato suelto: SP-23.
- Retirar de cocina un plato devuelto en un reembolso parcial.
- Descontar los insumos de los componentes del Menú del Día. Hoy solo se descuentan los del menú.
- Sonido en la vista del mozo.
- App separada `rest-kds`. La pantalla va en el frontend actual.
- Staging y producción: SP-27 y SP-29.

## Modelo de datos

Migración `1700000000012-estaciones-y-platos.ts`, con su reversión:

```sql
CREATE TABLE menu.estaciones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES core.restaurants (id),
  nombre varchar(30) NOT NULL,
  orden integer NOT NULL DEFAULT 0,
  activa boolean NOT NULL DEFAULT true,
  creada_en timestamptz NOT NULL DEFAULT now()
);
-- único: (restaurant_id, lower(nombre))

ALTER TABLE menu.product_categories ADD COLUMN estacion_id uuid REFERENCES menu.estaciones (id);
ALTER TABLE menu.products ADD COLUMN estacion_id uuid REFERENCES menu.estaciones (id);

CREATE TABLE orders.platos_de_cocina (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pedido_id uuid NOT NULL REFERENCES orders.orders (id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES orders.order_items (id) ON DELETE CASCADE,
  posicion integer NOT NULL,          -- 0 es el producto de la línea; 1 en adelante, sus componentes
  producto_id uuid NOT NULL REFERENCES menu.products (id),
  nombre varchar(255) NOT NULL,
  cantidad integer NOT NULL,          -- CHECK > 0
  estacion_id uuid REFERENCES menu.estaciones (id),
  estado varchar(14) NOT NULL DEFAULT 'PENDIENTE', -- PENDIENTE | EN_PREPARACION | LISTO
  enviado_en timestamptz NOT NULL DEFAULT now(),
  iniciado_en timestamptz,
  listo_en timestamptz
);
-- único: (item_id, posicion); índice: (pedido_id)
```

Convenciones:

- **Estación efectiva:** la del producto si está activa; si no, la de su categoría si está activa; si no, ninguna.
- **La estación se copia al confirmar.** Reasignar un producto solo afecta a los pedidos nuevos.
- **Los empaques no crean platos**, porque no tienen producto.
- **Los pedidos anteriores a la migración no tienen platos.** No aparecen en `/cocina` y se terminan desde Pedidos, como hoy.
- Las estaciones no se borran: se desactivan.

Sin eventos de dominio nuevos. El cambio de estado del pedido ya publica `rest.pedido.estado_cambiado` por su trigger.

### Permisos

Manifiesto REST 1.7.0 → 1.8.0. Pasa de 105 a 108 permisos y de 22 a 24 recursos. Ninguno es sensible.

| Permiso | Administrador | Encargado | Cocina |
|---|---|---|---|
| `rest.estacion.administrar` | Sí | Sí | No |
| `rest.kds.ver` | Sí | Sí | Sí |
| `rest.kds.marcar` | Sí | Sí | Sí |

El manifiesto también suma la opción de menú `rest.cocina`, con la ruta `/cocina` y el permiso `rest.kds.ver`.

## API del restaurante

| Ruta | Permiso | Qué hace |
|---|---|---|
| `GET /estaciones` | `rest.carta.ver` | Las de la sucursal, en orden, con las inactivas |
| `POST /estaciones`, `PATCH /estaciones/:id` | `rest.estacion.administrar` | Crea; cambia nombre, orden o `activa` |
| `GET /estaciones/productos-sin-estacion` | `rest.estacion.administrar` | Id, nombre y categoría de los productos disponibles sin estación efectiva |
| `POST` y `PATCH` de `/menu/categories` y `/menu/products` | `rest.carta.crear`, como hoy | Aceptan `estacionId`, que puede ser `null` |
| `GET /cocina/comandas?estacionId=` | `rest.kds.ver` | Comandas con platos sin terminar. Sin `estacionId`, las de todas |
| `PATCH /cocina/platos` | `rest.kds.marcar` | Cambia el estado de uno o varios platos de un pedido |
| `GET /cocina/platos-de-mesa/:atencionId` | `rest.atencion_mesa.cobrar` | Cuántos platos de la mesa faltan terminar |

`GET /orders/kitchen` se retira: no tiene consumidor. Con él se va `OrderService.getKitchenOrders` del frontend.

```ts
// GET /cocina/comandas
interface Comanda {
  pedidoId: string;
  numero: string;
  canal: 'dine_in' | 'takeaway' | 'delivery';
  mesa: string | null;
  cliente: string | null;      // solo si no hay mesa
  mozo: string | null;         // el de la atención, si tiene
  enviadoEn: string;
  nota: string | null;         // kitchen_note
  platos: PlatoDeCocina[];
}
interface PlatoDeCocina {
  id: string;
  nombre: string;
  cantidad: number;
  variante: string | null;
  notas: string[];             // item_note y special_instructions
  alergenos: string[];
  componenteDe: string | null; // nombre del menú, si es un componente
  estacionId: string | null;
  estado: 'PENDIENTE' | 'EN_PREPARACION' | 'LISTO';
  listoEn: string | null;
}

// PATCH /cocina/platos
interface MarcarPlatosDto {
  pedidoId: string;
  platoIds: string[];          // de 1 a 100
  estado: 'EN_PREPARACION' | 'LISTO';
}
```

Variante y notas van solo en el plato de posición 0.

### Errores

| Código | HTTP | Cuándo |
|---|---|---|
| `ESTACION_REPETIDA` | 409 | Ya hay una con ese nombre en la sucursal, sin distinguir mayúsculas |
| `ESTACION_CON_PLATOS` | 409 | Se desactiva y tiene platos sin terminar en pedidos activos |
| `PLATO_EN_OTRO_ESTADO` | 409 | La transición no es válida: otra pantalla lo cambió |
| `PLAZO_PARA_DESHACER` | 409 | Pasaron más de 30 segundos desde el «Listo» |
| `PEDIDO_FUERA_DE_COCINA` | 409 | El pedido ya se entregó, anuló o reembolsó |

Una estación, un pedido, un plato o una atención de otra sucursal responde 404. Un formato incorrecto responde 400.

### Tiempo real

Ambos eventos van a la sala del restaurante, después de confirmar la transacción.

| Evento | Datos | Cuándo |
|---|---|---|
| `cocina:cambio` | `restaurantId`, `pedidoId` | Se confirma, marca, entrega, anula o reembolsa un pedido, o se cobra su mesa |
| `order:ready:retirado` | `restaurantId`, `orderId` | Se deshace un «Listo» y el pedido deja de estar listo |

`cocina:cambio` no lleva el contenido: la pantalla vuelve a consultar. Así recupera lo perdido en un corte y no viajan notas ni nombres a quien no tiene el permiso.

## Comportamiento

### Entrada a cocina

- Los platos se crean en la misma transacción que deja el pedido en `confirmed`, por cualquiera de los tres caminos.
- Un pedido por QR o web espera en `pending` hasta que alguien lo confirma.
- Crear los platos dos veces no es posible: lo impide el índice único.

### Marcar

1. Se bloquea la fila del pedido y después sus platos. Dos estaciones que marcan a la vez se esperan.
2. Cada plato avanza de `PENDIENTE` a `EN_PREPARACION` y de ahí a `LISTO`. No se salta un paso.
3. **Primer plato en preparación:** el pedido pasa a `preparing` y descuenta los insumos de todo el pedido, una sola vez, como hoy.
4. **Último plato listo:** el pedido pasa a `ready` y se avisa al mozo con `order:ready`.
5. Si falta un insumo, no cambia nada y la pantalla muestra el mensaje del backend.
6. Si un plato de la petición no puede cambiar, no cambia ninguno.

### Deshacer

- Pedir `EN_PREPARACION` para un plato `LISTO` lo devuelve, hasta 30 segundos después de `listo_en`. El plazo lo mide el servidor.
- Si el pedido estaba en `ready`, vuelve a `preparing` y sale `order:ready:retirado`. Los insumos no se descuentan otra vez.
- El mozo recibe el aviso de «listo» al instante. Al deshacer, su ventana se cierra si es la de ese pedido.
- Si el mozo ya lo entregó, responde `PEDIDO_FUERA_DE_COCINA`.
- `PATCH /orders/:id/status` no permite ese retroceso.

### Pantalla Pedidos

Conserva sus botones. «Preparar» pone en preparación todos los platos pendientes, y «Lista» deja listos todos.

### Salida de cocina

| Qué pasa | Qué hace la pantalla |
|---|---|
| Todos los platos de la comanda en esa estación están listos | La tarjeta sale al terminar los 30 segundos para deshacer |
| El pedido se entrega, anula o reembolsa completo | La tarjeta sale |
| Se cobra la mesa | La tarjeta sale cuando el pedido queda entregado |
| El pedido tiene más de 24 horas | No se muestra. Sigue en Pedidos |

Si al cobrar falta un insumo, el pedido queda cobrado y sin entregar, como hoy, y sus platos siguen en cocina.

### Cobrar una mesa

- Al abrir el cobro, la caja consulta cuántos platos faltan. Si hay alguno, muestra «Quedan 2 platos en cocina. Si cobra, saldrán de la pantalla de cocina».
- No impide cobrar. Si la consulta falla, el cobro sigue sin aviso.
- El recorrido automático hasta «Entregado» no avisa al mozo ni a cocina en cada paso. Solo emite un `cocina:cambio` al final.

### Pantalla `/cocina`

Ocupa toda la ventana, sin el menú lateral, como la vista del mozo.

- **Estación:** un selector con las activas y «Todas». La elección se recuerda por navegador y sucursal. Si la estación se desactivó, vuelve a pedirla.
- **Sin estación:** esos platos aparecen en todas las pantallas con la etiqueta «Sin estación».
- **Orden:** por hora de envío, la más antigua primero.
- **Tarjeta:** número, mesa o cliente, canal, mozo, minutos desde el envío, nota del pedido y platos con cantidad, variante, notas y alérgenos.
- **Minutos:** sin colores ni umbrales. Se actualizan solos.
- **Marcar:** tocar un plato lo avanza. El botón de la tarjeta avanza todos los de esa estación: «Preparar todo» si hay pendientes, «Todo listo» si no.
- **Sin `rest.kds.marcar`:** se ve todo y no se puede tocar.
- **Deshacer:** un plato listo queda tachado con «Deshacer» durante 30 segundos.
- **Otras estaciones:** la tarjeta dice «Faltan 2 platos en otras estaciones», si los hay.

**Sonido.** Suena al aparecer un plato nuevo en la estación elegida, no al abrir la pantalla. Se genera con Web Audio, sin archivo. El navegador exige un toque previo: hasta entonces se ve «Toque para activar el sonido».

**Conexión.**

- Vuelve a consultar con cada `cocina:cambio`, al reconectar y cada 30 segundos.
- Varios avisos seguidos se juntan en una consulta.
- Sin conexión muestra una franja «Sin conexión. Los platos pueden no estar al día» y conserva lo último.
- `SocketService` deja de limitarse a cinco intentos, para todas las pantallas. La espera entre intentos no pasa de 5 segundos.

**Sesión.** Mientras `/cocina` está abierta no se cierra por inactividad.

**Legibilidad.** Platos y cantidades a 24 px o más, y contraste de 7:1 o más (REST-RNF-010).

Entra al menú en «Operaciones» como «Cocina». Es la portada de `REST_COCINA`, que hoy es Pedidos.

### Carta

- Pestaña «Estaciones» en `/admin/menu`, con `rest.estacion.administrar`: lista, alta, edición y activar o desactivar.
- Arriba avisa «1 producto activo sin estación» y lista sus nombres. Sin ninguno, no aparece.
- El diálogo de categoría tiene «Estación», con «Sin estación».
- El diálogo de producto tiene «Estación», con «La de su categoría (Barra)» como primera opción.

### Datos personales

El nombre del cliente solo va en `GET /cocina/comandas`. Ni él ni las notas se escriben en logs ni viajan por el socket.

## Archivos

Restaurante, `backend/src/`:

```
migrations/1700000000012-estaciones-y-platos.ts                  nuevo
modules/menu/entities/estacion.entity.ts                         nuevo
modules/menu/entities/{product,product-category}.entity.ts       cambian (estacionId)
modules/menu/controllers/estaciones.controller.ts                nuevo
modules/menu/services/estaciones.service.ts                      nuevo: administrar y productos sin estación
modules/menu/estacion-efectiva.ts (y .spec.ts)                   nuevos: la regla
modules/menu/dto/estacion.dto.ts                                 nuevo
modules/menu/{dto/product.dto,dto/product-category.dto,services/product.service,menu.module}.ts   cambian
modules/orders/entities/plato-de-cocina.entity.ts                nuevo
modules/orders/controllers/cocina.controller.ts                  nuevo
modules/orders/services/platos-de-cocina.service.ts              nuevo: crear, marcar y deshacer
modules/orders/services/comandas.service.ts                      nuevo: lo que ve la pantalla
modules/orders/services/estado-de-plato.ts (y .spec.ts)          nuevos: transiciones y plazo
modules/orders/dto/marcar-platos.dto.ts                          nuevo
modules/orders/gateways/orders.gateway.ts                        cambia (dos eventos)
modules/orders/services/order.service.ts                         cambia (crea platos, los avanza y avisa)
modules/orders/controllers/order.controller.ts                   cambia (retira GET kitchen)
modules/orders/orders.module.ts                                  cambia
modules/pos/pos-checkout.service.ts                              cambia (crea platos)
modules/tables/services/table-sessions.service.ts                cambia (entrega sin avisos intermedios; guarda al mozo que abre la mesa)
modules/reembolsos/reembolsos.service.ts                         cambia (avisa a cocina)
```

Pruebas, `backend/test/`: nuevo `estaciones-y-cocina.e2e-spec.ts`. Cambian `plataforma-minima.sql`, `sembrar-recursos.ts`, `copiar-restaurante` (con `scripts/copiar-restaurante/tablas.ts`), `seguridad`, `reembolsos`, `permisos-controladores-a` y el inventario de `permisos-controladores-b`.

Restaurante, `restaurant-frontend/src/app/`:

```
features/cocina/cocina.routes.ts                                 nuevo
features/cocina/cocina.component.{ts,html} (y .spec.ts)          nuevos
features/cocina/components/tarjeta-de-comanda/                   nuevo
features/cocina/services/cocina.service.ts (y .spec.ts)          nuevos: consulta, avisos y marcado
features/cocina/services/aviso-sonoro.service.ts                 nuevo
features/menu/components/estaciones-tab/                         nuevo
features/menu/dialogs/{category-dialog,product-dialog}/          cambian
features/menu/menu-page.component.{ts,html}                      cambian
features/pos/components/pos-tables/                              cambia (aviso antes de cobrar)
features/waiter/waiter.component.ts                              cambia (retira el aviso)
shared/models/{estacion,comanda}.model.ts                        nuevos
shared/models/menu.model.ts                                      cambia
shared/services/estaciones.service.ts                            nuevo
shared/services/{menu,order,socket}.service.ts                   cambian
core/inactivity.service.ts (y .spec.ts)                          cambian (pausa en cocina)
core/navegacion/menu.ts, la portada y app.routes.ts (y .spec.ts) cambian
```

Monorepo:

```
libs/plataforma/seguridad/manifiesto/rest.manifiesto.json        cambia (1.8.0)
libs/plataforma/seguridad/test/manifiesto-rest.spec.ts           cambia
docs/roadmap-sazonpos.md, docs/spec-context/sazonpos/README.md, docs/ops/supabase-ambientes.md   cambian
```

## RF y RNF

| ID | Cobertura |
|---|---|
| REST-RF-022 | Estaciones y asignación. Falta la salida por impresora: SP-22 |
| REST-RF-046 | Completo, en el frontend actual |
| REST-RF-047 | Completo, salvo que el mozo puede ver el aviso antes de deshacer |
| REST-RF-038 | Enruta cada plato a su estación |
| REST-RF-040 | El pedido anulado sale de cocina |
| REST-RF-048 | Solo los minutos |

Criterios del SRS: REST-CA-057, 058, 091, 096, 108, 109 y 110. El 111 se cumple en parte.

RNF propios: REST-RNF-001 (2 s, se mide en SP-27), 008, 010, 022 y 024; TR-RNF-010 (aislamiento), 025 (cobertura) y 026 (logs sin datos personales).

Las reglas de diseño del monorepo no aplican a este repo. Se verifica en tema claro, a 1280 y a 600 px, y `/cocina` también a 1920 px.

## Plan de implementación

Ramas: `cc/SP-21-estaciones-y-kds` en el restaurante y `spec-SP-21-estaciones-y-kds` en el monorepo. Los commits y los PR van al final.

1. **Manifiesto REST 1.8.0** con sus pruebas, y los permisos en `plataforma-minima.sql`.
2. **Migración** con su reversión y las entidades.
3. **Estaciones:** regla de la estación efectiva, rutas y `estacionId` en categoría y producto.
4. **Crear los platos** en los tres caminos a `confirmed`, con el Menú del Día.
5. **Marcar y deshacer**, con el estado del pedido, los insumos y los botones de Pedidos.
6. **Comandas y avisos:** consulta, los dos eventos y el recorrido silencioso al cobrar. Retirar `GET /orders/kitchen`.
7. **Carta en el frontend:** pestaña, aviso y los dos diálogos.
8. **Pantalla `/cocina`:** estación, tarjetas, marcado y deshacer.
9. **Tiempo real:** avisos, sonido, reconexión y sesión sin cierre por inactividad.
10. **Caja y mozo:** aviso antes de cobrar y retiro del aviso de «listo».
11. **Revisión local.** Pasar `code-simplifier` sobre los archivos modificados y revisar su diff. Pruebas y compilación en verde en los dos repos.
12. **Puesta en dev**, con autorización: manifiesto, migración, backend y frontend, en ese orden.
13. **Humo en dev** con Playwright, con autorización, como administrador, cocina, mozo y cajero. Los pedidos y las estaciones de prueba no se borran: las estaciones se desactivan.
14. **Cierre de documentos.** Evidencia, horas reales, estado del spec, guía de ambientes y roadmap:
    - Poner las horas de SP-21 en su fila y en el total, y «R y P» en la columna Repo.
    - Anotar en SP-22 la salida por estación y que la comanda sale de `orders.platos_de_cocina`.
    - Anotar en SP-27 la medición de REST-RNF-001, y en SP-27 y SP-29 el manifiesto 1.8.0.
    - Anotar en SP-30 la carga de estaciones del piloto.
15. **Commits y un PR por repo.** Confirmación antes de cada `git push`. CI en verde.

## Criterios de aceptación

Estaciones (pruebas automáticas):

- [x] Un producto con estación propia usa esa, y uno sin ella, la de su categoría. Una estación inactiva no cuenta.
- [x] «barra» responde 409 si ya existe «Barra» en la sucursal, y se acepta en otra sucursal.
- [x] «Causa limeña» sin estación ni en su categoría aparece en `productos-sin-estacion` (REST-CA-058).
- [x] Desactivar una estación con platos sin terminar responde 409 `ESTACION_CON_PLATOS`.
- [x] Asignar a un producto una estación de otra sucursal responde 404.
- [x] La migración sube, baja y vuelve a subir sobre PostgreSQL 16.

Platos (E2E):

- [x] Un pedido del mozo con 2 ceviches y 2 pisco sour crea un plato en «Cocina fría» y otro en «Barra», con el mismo número (REST-CA-091).
- [x] Una venta de caja y un pedido web confirmado también crean sus platos. Uno en `pending` no crea ninguno.
- [x] Un Menú del Día con entrada y bebida crea tres platos, cada uno con su estación. Un empaque no crea ninguno.
- [x] Reasignar el producto no mueve un plato ya enviado.
- [x] El primer plato en preparación deja el pedido en `preparing` y descuenta los insumos. El segundo no los descuenta otra vez.
- [x] Con un plato listo en Barra y otro pendiente en Cocina, el pedido no está listo. Al terminar el último pasa a `ready` y sale un solo `order:ready` (REST-CA-110).
- [x] Dos peticiones simultáneas sobre los dos últimos platos dejan el pedido en `ready`.
- [x] Pasar de `PENDIENTE` a `LISTO` responde 409 y no cambia ningún plato de la petición.
- [x] Deshacer a los 29 segundos devuelve el plato y el pedido, y emite `order:ready:retirado`. A los 31 responde 409.
- [x] Deshacer un pedido ya entregado responde 409 `PEDIDO_FUERA_DE_COCINA`.
- [x] «Preparar» y «Lista» en Pedidos avanzan todos los platos. Un pedido sin platos sigue funcionando igual que hoy.
- [x] Un pedido anulado o reembolsado por completo no aparece en `/cocina/comandas` (REST-CA-096).
- [x] Cobrar una mesa con platos pendientes no emite `order:ready`, emite `cocina:cambio` y los retira.
- [x] Un plato sin estación aparece al filtrar por cualquier estación.

Permisos y aislamiento (E2E, modo `PERMISOS`):

- [x] Mozo y cajero reciben 403 en `GET /cocina/comandas` y `PATCH /cocina/platos`. Cocina recibe 403 en `POST /estaciones`.
- [x] Un plato, un pedido, una estación o una atención de otra sucursal responde 404.
- [x] `cocina:cambio` de una sucursal no llega a otra, y solo lleva ids.
- [x] El manifiesto 1.8.0 tiene 108 permisos en 24 recursos.

Frontend (pruebas unitarias):

- [x] Suena con un plato nuevo de la estación elegida. No suena al abrir, al cambiar de estación ni con uno de otra.
- [x] Al reconectar se vuelve a consultar, y tres comandas perdidas aparecen en orden de llegada (REST-CA-109).
- [x] Cinco avisos seguidos hacen una sola consulta.
- [x] Un 409 al marcar muestra el mensaje y vuelve a consultar.
- [x] Sin `rest.kds.marcar` no hay botones para marcar.
- [x] Con `/cocina` abierta 31 minutos sin tocarla, la sesión sigue. En otra pantalla se cierra como hoy.
- [x] La portada de `REST_COCINA` es `/cocina`. Las demás no cambian.
- [x] `order:ready:retirado` cierra el aviso del mozo de ese pedido y no el de otro.
- [x] La caja avisa cuántos platos faltan. Si la consulta falla, se puede cobrar.

Humo en dev (Playwright, consola sin errores nuevos):

- [x] El administrador crea «Cocina» y «Barra», las asigna por categoría y ve los productos que faltan.
- [x] Con `/cocina` abierta en Barra, el mozo envía 2 pisco sour y 1 ceviche. Solo aparecen los pisco sour, sin recargar (REST-CA-057 y 108).
- [x] Cocina y Barra terminan cada una lo suyo, y el mozo recibe el aviso al terminar la segunda.
- [x] Cocina deshace un «Listo», y el aviso desaparece de la pantalla del mozo.
- [x] Con el backend detenido aparece «Sin conexión». Al encenderlo, la pantalla se actualiza sola.
- [x] El cajero cobra una mesa con un plato pendiente, ve el aviso, y la tarjeta sale de cocina.
- [x] `/cocina` se lee y se usa a 1920, 1280 y 600 px, con platos a 24 px o más y contraste de 7:1 o más.

Cierre:

- [x] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`.
- [ ] El CI de los dos PR termina en verde: #27 de `project-restaurant` y #134 de este repo.

Implementado el 2027-01-02. Horas reales: 15 h (estimado 18 h). PR #27 de `project-restaurant` y #134. Pruebas: 275 unitarias y las 17 suites E2E del backend (568), y 371 del frontend. Evidencia del humo: `docs/ops/supabase-ambientes.md`, sección 46.

## Decisiones

Del usuario (2027-01-02):

- **Sí:** marcar cada plato. **No:** un solo botón por comanda, porque no se ve qué falta. **No:** una pantalla de solo lectura.
- **Sí:** cada componente del Menú del Día va a su estación. **No:** la línea completa a la del menú, porque Barra no se entera de la bebida.
- **Sí:** un solo spec y sin cortes, aunque pase de 10 h. **No:** separar la pantalla en un SP-21b.
- **Sí:** un producto sin estación se vende, se avisa en la carta y sale en todas las pantallas. **No:** estación por defecto ni bloquear la venta.
- **Sí:** avisar antes de cobrar y retirar los platos. **No:** dejarlos hasta que alguien los marque, porque la pantalla se llenaría.
- **Sí:** tres permisos nuevos. **No:** reutilizar los de pedidos, que también tienen mozo y cajero.
- **Sí:** avisar al mozo al instante y retirar el aviso si se deshace. **No:** esperar 30 segundos en cada pedido.
- **Sí:** solo los minutos. **No:** colores ni RF-048.

Tras el humo:

- **Sí:** guardar al mozo al abrir la mesa. La pantalla envía su usuario y el servidor lo buscaba como empleado, así que la tarjeta nunca mostraba su nombre. Quien no tiene ficha de empleado en la sucursal sigue sin salir.

Supuestos informados en la conversación, sin objeción:

- **Sí:** el pedido entra a cocina al confirmarse. Uno por QR espera a que alguien lo confirme.
- **Sí:** los insumos se descuentan una vez, con el primer plato.
- **Sí:** Pedidos conserva «Preparar» y «Lista» para todos los platos.

Propuestas al redactar, para revisar antes de aprobar:

- **Sí:** tabla `orders.platos_de_cocina`. **No:** columnas en `order_items`, que es la línea cobrada y no puede representar los componentes.
- **Sí:** el producto menú es un plato más, aparte de sus componentes. Representa el plato principal.
- **Sí:** el aviso por socket solo dice que algo cambió. **No:** enviar la comanda, que llegaría a toda la sucursal.
- **Sí:** el aviso al mozo sigue siendo por pedido. Por plato es RF-050.
- **Sí:** la salida de cada estación queda para SP-22. Hoy una estación solo con impresora dejaría sus platos sin marcar y el pedido nunca estaría listo.
- **Sí:** asignar la estación usa `rest.carta.crear`, porque se guarda con el producto. El SRS pide `rest.estacion.administrar`; hoy los mismos roles tienen los dos.
- **Sí:** ocultar lo que pasa de 24 horas. Un pedido olvidado quedaría siempre primero.
- **Sí:** `/cocina` no se cierra por inactividad. **No:** pedir ingreso cada 30 minutos en una pantalla que se mira sin tocar.
- **Sí:** retirar `GET /orders/kitchen`. Nadie lo usa y daría otra versión de lo mismo.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Cocina no marca y los pedidos no llegan a «Listo» | Pedidos conserva sus botones, y cobrar la mesa los retira |
| El mozo entrega antes de que cocina deshaga | El servidor responde 409 y la pantalla lo explica |
| Falta un insumo y cocina no puede empezar | Es la regla de hoy. La pantalla muestra cuál falta, y se corrige en Inventario |
| El cajero ignora el aviso y un plato pagado no se prepara | El aviso dice que saldrá de cocina. El pedido sigue visible en Pedidos |
| Una pantalla de cocina queda con la sesión abierta | Se usa una cuenta con solo `REST_COCINA`. Salir de `/cocina` reactiva el cierre |
| `plataforma-admin` abierta en el mismo navegador cierra la sesión común | Es el riesgo anotado en SP-12. En el equipo de cocina no se abre |
| El navegador bloquea el sonido al recargar | La franja pide un toque, y el plato aparece igual |
| En dev las consultas tardan segundos y no se cumplen los 2 s | Se mide en SP-27, con la API y la base en la misma región |
| `REST_COCINA` tiene permisos sensibles, como anular pedidos | Ya está anotado para SP-23. `/cocina` no ofrece anular |
| El frontend nuevo sale antes que el manifiesto | Nadie vería «Cocina». El orden del paso 12 lo evita |

## Lo que **no** entra en este spec

- Impresión de comandas y salida por estación (SP-22).
- Semáforo, umbrales y prioridad (RF-048).
- Aviso al mozo por plato y vibración (RF-050).
- Anular un plato suelto (SP-23).
- Retirar de cocina lo devuelto en un reembolso parcial.
- Insumos de los componentes del Menú del Día.
- Sonido en la vista del mozo.
- App separada `rest-kds`.
- Staging y producción (SP-27 y SP-29).

Cada uno, si llega, va en su propio spec.
