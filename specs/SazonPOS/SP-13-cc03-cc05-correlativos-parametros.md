# SPEC SP-13 — SazónPOS: correlativos y parámetros de la plataforma

> **Status:** Implementado
> **Depends on:** SPEC 09, SPEC 10, SPEC 51, SPEC 60, SPEC SP-04, SPEC SP-06, SPEC SP-09, SPEC SP-11, SPEC SP-12
> **Date:** 2026-12-30
> **Objective:** Que el restaurante numere sus pedidos y compras y tome moneda, IGV y delivery desde la plataforma, por sucursal.

## Por qué existe este spec

Fila SP-13 de `docs/roadmap-sazonpos.md` (CC-03 y CC-05, historia C-02). El código del restaurante vive en `D:\Proyecto\_isLozanDev\restaurant`. El monorepo suma dos tipos de serie, tres funciones del contrato y cuatro parámetros.

Estimado: 13 h (2 h tipos de serie; 2 h contrato; 0,5 h manifiesto; 3 h numeración en el backend; 2 h parámetros e IGV en el backend; 2 h frontend; 1,5 h humo y cierre). Supera el tope de 10 h por decisión del usuario.

Lo que se encontró al escribir (2026-12-30):

- El número de pedido se calcula por sucursal con `MAX + 1`, pero `orders_order_number_key` lo exige único en toda la base. El primer pedido del día de una segunda sucursal responde 500.
- Con las órdenes de compra pasa lo mismo. Además, `COUNT + 1` repite un número si se borró una orden.
- La venta de caja lleva un número al azar (`POS-20261230-JZ96M3Q`).
- El pedido y sus ítems se guardan sin transacción.
- `POST /orders` cobra S/ 5 fijos por delivery. El restaurante de dev tiene configurados S/ 8 y un mínimo de S/ 30 que nadie valida.
- El IGV es 18 % fijo en dos archivos, y dos cálculos del reporte repiten `18 / 118`.
- FE ya toma la tasa del catálogo `TASA_IGV` según el régimen del emisor (spec 51).
- La pestaña «Configuraciones» responde 200 y no guarda.
- Hay unas 80 líneas con «S/» escrito, en 22 archivos del frontend.
- El código de sucursal no sirve como nombre de serie: `HUMO-SP12` tiene guion y la serie solo admite de 1 a 10 letras o dígitos.

## Alcance

**Entra:**

- Tipos de serie `PEDIDO` y `ORDEN_COMPRA` en TR-SEQ, visibles en la pantalla Series.
- Funciones `crear_series_sucursal`, `siguiente_numero_sucursal` y `tasa_igv` en `contrato_rest`.
- Creación de las dos series al crear el restaurante y un script para los que ya existen.
- Número de pedidos, ventas de caja y órdenes de compra dentro de la transacción que los guarda.
- Número único por restaurante, no en toda la base.
- Parámetros `rest.*` de moneda y delivery.
- IGV según el régimen de la empresa, en pedidos, caja y reportes.
- Símbolo de moneda desde el parámetro en las pantallas y los Excel.
- Retiro de la pestaña «Configuraciones» y enlace «Parámetros» a `plataforma-admin`.

**Fuera de alcance (otros specs):**

- Cobrar delivery en la caja. Sin spec.
- Validar el radio al crear un pedido. Sin spec.
- Arqueo en dólares: los billetes y monedas siguen siendo de soles. Sin spec.
- Precios sin IGV incluido.
- Umbral de diferencia de caja (SP-15), límites de descuento (SP-24), ICBPER (SP-16), recargo, propinas y stock negativo.
- Tiempo de preparación, contra entrega y horario de delivery (resto de REST-RF-082).
- Estaciones y comandas de REST-RF-038 (SP-21 y SP-22) y su clave de idempotencia.
- Series de comprobantes: SP-17.
- Confiar en el `unitPrice` del navegador. Pendiente del roadmap, sin spec.
- Borrar las columnas antiguas de `core.restaurants`.
- Número de empleado único en toda la base.
- Staging y producción: SP-27 y SP-29.

## Modelo de datos

### Tipos de serie (`db/03f_seq_series_internas.sql`)

- El `CHECK` de `seq.serie.tipo` suma `PEDIDO` y `ORDEN_COMPRA`.
- Los dos exigen `sucursal_id` y no admiten `unidad_id`.
- Índice único `ux_serie_interna_sucursal` en `(tenant_id, sucursal_id, tipo)` para esos dos tipos: una sola serie de cada uno por sucursal.
- Reversa: borra las series de los dos tipos y restaura el `CHECK`. Antes se vuelve al backend anterior, que calcula el número desde los pedidos guardados.

| Tipo | Serie | Reinicio | Dígitos |
|---|---|---|---|
| `PEDIDO` | `P001`, `P002`… por empresa | `DIARIO`, en la zona de la sucursal | 4 |
| `ORDEN_COMPRA` | `C001`, `C002`… por empresa | `NUNCA` | 4 |

El código de la serie es interno: no aparece en el número del pedido.

### Contrato (`db/03g_contrato_rest_numeracion.sql`)

```sql
contrato_rest.crear_series_sucursal(p_sucursal uuid, p_usuario uuid,
  p_ultimo_pedido bigint DEFAULT 0, p_ultima_compra bigint DEFAULT 0) RETURNS void
contrato_rest.siguiente_numero_sucursal(p_sucursal uuid, p_tipo varchar)
  RETURNS TABLE (numero bigint, digitos smallint, fecha date)
contrato_rest.tasa_igv(p_sucursal uuid, p_fecha date DEFAULT NULL) RETURNS numeric
```

- **`crear_series_sucursal`** crea la serie que falte y deja igual la que exista. Publica `serie.creada` en el outbox por cada una, con el mismo payload que TR-SEQ. Bloquea por empresa mientras elige el código, para que dos altas simultáneas no tomen el mismo.
- **`siguiente_numero_sucursal`** solo acepta `PEDIDO` y `ORDEN_COMPRA`; otro tipo da `TIPO_NO_PERMITIDO` (`22023`). Bloquea la fila y después lee la hora con `clock_timestamp()`. Con `now()`, dos ventas a medianoche podrían reiniciar la serie dos veces.
- `fecha` es el día local de la sucursal con el que se numeró. El número se arma con ella.
- **`tasa_igv`** toma `fe.emisor.regimen_igv` de la empresa, o `GENERAL` si no hay emisor, y busca su tasa vigente en `TASA_IGV`. Sin fecha usa la de hoy en `America/Lima`, como FE. Devuelve `0.18` o `0.105`, y `NULL` si no hay tasa vigente.
- Las tres usan `app.tenant_id`. Las dos primeras dan `TENANT_SIN_REST` o `SUCURSAL_AJENA`, como las demás escrituras. `tasa_igv` devuelve `NULL` con una sucursal ajena.
- Mismas reglas de dueño, `search_path` y `EXECUTE` que el resto. El dueño recibe `INSERT` en `seq.serie` y `SELECT` solo en `tenant_id`, `empresa_id` y `regimen_igv` de `fe.emisor`.
- El contrato pasa de 13 a 16 funciones.

### Parámetros (`rest.manifiesto.json` 1.2.0)

| Código | Tipo | Defecto | Alcance máximo | Valores |
|---|---|---|---|---|
| `rest.general.moneda` | TEXTO | `PEN` | EMPRESA | `PEN` o `USD` |
| `rest.delivery.tarifa` | NUMERO | 0 | SUCURSAL | 0 o más |
| `rest.delivery.pedido_minimo` | NUMERO | 0 | SUCURSAL | 0 o más |
| `rest.delivery.radio_m` | NUMERO | 5000 | SUCURSAL | Entero de 0 a 30000 |

Se administran en la pantalla Parámetros de `plataforma-admin`, con `plat.parametro.editar`. Sin permisos nuevos.

### Base del restaurante (`1700000000004-numeracion-por-sucursal.ts`)

- `orders.orders`: se quita `orders_order_number_key` y se crea `ux_pedido_restaurante_numero (restaurant_id, order_number)`.
- `inventory.purchase_orders`: se quita `purchase_orders_order_number_key` y se crea `ux_compra_restaurante_numero (restaurant_id, order_number)`.
- La reversa restaura las dos restricciones. Falla si dos sucursales ya comparten un número.
- `currency`, `tax_rate`, `delivery_fee`, `minimum_order` y `delivery_radius` de `core.restaurants` se conservan sin uso.

### API del restaurante

| Ruta | Cambio |
|---|---|
| `POST /restaurants` | Crea también las dos series. Deja de aceptar moneda, impuesto y delivery |
| `PATCH /restaurants/:id` | Deja de aceptar esos campos |
| `PATCH /restaurants/:id/delivery-settings` | Se retira: ninguna pantalla la usa |
| `GET /public/restaurant/:id` | Mismos campos. `currency`, `deliveryFee` y `minimumOrder` salen de parámetros; `taxRate`, de `tasa_igv`, en porcentaje |
| `POST /orders` y `POST /orders/public/qr` | Tarifa y mínimo de parámetros |
| `POST` de cobro de caja | Calcula el IGV en el servidor e ignora el `igv` recibido |

`GET /restaurants/:id` y su resumen entregan los mismos campos que hoy, con los valores de la plataforma.

## Archivos

Monorepo:

```
db/03f_seq_series_internas.sql, db/03g_contrato_rest_numeracion.sql      nuevos (con rollback/ y tests/)
tools/migrar/test/db-esquemas.test.mjs                                   cambia (16 funciones y privilegios)
libs/plataforma/correlativos/src/domain/{tipos,serie}.ts                 cambian
libs/plataforma/correlativos/src/infrastructure/event-schemas.ts         cambia
libs/plataforma/correlativos/src/interface/series.controller.ts          cambia
libs/plataforma/admin-cliente/src/lib/models/{serie,mensajes-series}.ts  cambian
libs/plataforma/seguridad/manifiesto/rest.manifiesto.json                cambia (1.2.0)
libs/plataforma/seguridad/test/manifiesto-rest.spec.ts                   cambia
docs/ops/contrato-bd-producto.md, docs/ops/supabase-ambientes.md         cambian
docs/roadmap-sazonpos.md, docs/spec-context/sazonpos/README.md           cambian
```

Restaurante, `backend/`:

```
src/plataforma/correlativos/correlativo.service.ts (y .spec.ts)          nuevos
src/plataforma/parametros/parametros.service.ts (y .spec.ts)             nuevos
src/scripts/crear-series.ts                                              nuevo (`npm run series:crear`)
src/migrations/1700000000004-numeracion-por-sucursal.ts                  nuevo
src/common/tax.util.ts, src/common/excel.service.ts                      cambian
src/modules/core/{controllers,dto,entities,services}/                    cambian
src/modules/orders/services/order.service.ts                             cambia
src/modules/orders/services/order-customer-integration.service.ts        se borra (nadie lo llama)
src/modules/orders/orders.module.ts                                      cambia
src/modules/inventory/services/purchase-order.service.ts                 cambia
src/modules/pos/{pos-checkout,pos-report}.service.ts                     cambian
src/plataforma/accesos/administracion.service.ts                         cambia (`plat.parametro.editar`)
test/plataforma-minima.sql, test/sembrar-recursos.ts                     cambian
test/numeracion-y-parametros.e2e-spec.ts                                 nuevo
```

Restaurante, `restaurant-frontend/src/app/`:

```
core/tax.util.ts                                                         cambia (la tasa llega como argumento)
core/navegacion/enlaces-administracion.ts                                cambia («Parámetros»)
shared/services/{restaurant-config,pos,restaurant}.service.ts            cambian
features/restaurant/restaurant.component.*                               cambian (sin la pestaña)
features/{customer,customers-admin,delivery,employees,inventory,menu,pos,waiter}/**   cambian (símbolo)
```

## Comportamiento

### Numeración

| Documento | Formato | Serie |
|---|---|---|
| Pedido (mozo, QR, API) | `20261230-0007` | `PEDIDO` |
| Venta de caja | `POS-20261230-0008` | `PEDIDO`, el mismo contador |
| Orden de compra | `PO-202612-0004` | `ORDEN_COMPRA` |

- Los números anteriores no cambian.
- El tenant sale de `contexto_sucursal`, no de la sesión: el pedido por QR no tiene sesión.
- El número se pide justo antes de insertar, en la misma transacción que guarda el documento y sus ítems. Si algo falla, el número no se consume.
- En el pedido, el total de la mesa se suma en esa transacción. Las estadísticas del cliente quedan fuera, como hoy: si fallan, solo se registra un aviso.
- El reintento por número repetido se retira.
- Si la serie no existe o está inactiva, responde 409 con `SERIE_NO_DISPONIBLE` y el mensaje «La sucursal no tiene activa su numeración. Avise al administrador».
- Un número borrado no se reutiliza.

### Alta de series

- `POST /restaurants` inserta el restaurante y crea las series en una sola transacción, con el usuario que llama.
- `npm run series:crear -- --usuario <uuid>` recorre los restaurantes y crea las que falten. Parte del mayor número de pedido de hoy, en la zona de la sucursal, y del mayor correlativo de sus órdenes de compra. Repetirlo no cambia nada.
- La API y el formulario de Series de la plataforma no permiten crear estos dos tipos. La lista los muestra y permite activarlos y desactivarlos.

### Parámetros e IGV

- `ParametrosService.deSucursal(sucursalId)` lee los cuatro parámetros y la tasa en una transacción. Sin caché: se usa una vez por pedido o por carga de página.
- Un pedido de delivery suma `rest.delivery.tarifa`. Si su subtotal no llega a `rest.delivery.pedido_minimo`, responde 400 con `PEDIDO_BAJO_MINIMO` y el monto mínimo.
- Los demás tipos de pedido no cambian. La caja no cobra delivery.
- El IGV se extrae del total, que ya lo incluye: `total × tasa / (1 + tasa)`. En delivery, el total incluye la tarifa.
- Si `tasa_igv` devuelve `NULL`, se usa la tasa general de 18 % y se registra un aviso. El total no depende de la tasa, así que la venta no se detiene.
- Los reportes usan el IGV guardado en cada pedido. Para los envases de mesa, que no son un pedido, usan la tasa de la fecha de la sesión.
- Los títulos dicen «IGV», sin porcentaje. El carrito muestra la tasa actual: «IGV incluido (18 %)».

### Moneda

- Las pantallas usan `RestaurantConfigService.currencySymbol()`, que ya existe. Los Excel usan el mismo símbolo.
- Cambiar la moneda no convierte precios ni ventas anteriores: solo cambia el símbolo.
- Las etiquetas de billetes y monedas del arqueo siguen en soles.

### Pantalla del restaurante

- Quedan «Información General», «Horarios de Atención», «Características» y «Estadísticas».
- «Parámetros» se agrega a los enlaces de administración, hacia `/admin/parametros`, con `plat.parametro.editar`.
- El frontend usa Angular 19 y no consume `shared/ui`. No hay pantallas nuevas: se conserva el estilo actual y se verifica a 600 px de ancho. No tiene tema oscuro.
- En `plataforma-admin`, Series suma dos etiquetas («Pedido» y «Orden de compra») a su lista actual. Se verifica en claro, oscuro y a 600 px.

## RF, criterios y RNF

| ID | Cobertura |
|---|---|
| REST-RF-004 | Parámetros con herencia sucursal, empresa y tenant. Parcial: moneda y delivery |
| REST-RF-038 | Numeración del pedido |
| REST-RF-082 | Radio, tarifa y pedido mínimo. Parcial |
| REST-RF-095 | Correlativo de la orden de compra por sucursal |
| REST-RN-003 | IGV con la tasa vigente de la empresa |
| REST-CA-010, 012 | Con `rest.delivery.tarifa` en vez del umbral de caja |
| REST-CA-185 | Radio de 45 km rechazado, máximo 30 km |

Eventos: `serie.creada`, ya existente, con dos valores más en `tipo`.

RNF propios: RNF-010 (aislamiento), TR-RNF-103 (sin duplicados ni huecos) y REST-RNF-018 (mismo IGV en el pedido y el comprobante).

## Plan de implementación

`/spec-impl` pide confirmación antes de cada `git push`. Rama del restaurante: `cc/SP-13-correlativos-parametros`.

1. **Tipos de serie.** `03f` con reversa y prueba, dominio, API, esquema del evento y etiquetas.
2. **Contrato.** `03g` con reversa y prueba, privilegios y guía.
3. **Manifiesto REST 1.2.0** con los cuatro parámetros. PR del monorepo.
4. **Aplicar en Supabase dev**, con el CI en verde: `pnpm db:up:remoto` y `pnpm manifiesto:aplicar:remoto`. El backend actual no usa nada de esto.
5. **Backend, numeración.** `CorrelativoService`, transacciones, migración, script y alta del restaurante, con pruebas. Las semillas E2E dejan de usar números al azar.
6. **Backend, parámetros e IGV.** `ParametrosService`, pedido, caja, reportes y rutas.
7. **Frontend.** Tasa y símbolo, retiro de la pestaña y enlace.
8. **PR del restaurante.** Pasar `code-simplifier` sobre los archivos modificados y revisar su diff. Compilación, pruebas y CI en verde.
9. **Puesta en dev,** con autorización. Con el backend detenido: `migration:run`, `series:crear` y backend nuevo. Luego se cargan en `plataforma-admin` los valores del restaurante principal: tarifa 8, mínimo 30 y radio 10000.
10. **Humo en dev** con Playwright. Los pedidos y ventas de prueba no se borran: se pide autorización antes.
11. **Cierre.** Roadmap, checklist y `supabase-ambientes.md` con el orden de despliegue.

## Criterios de aceptación

Contrato y series (SQL, CI con PostgreSQL 16):

- [x] `crear_series_sucursal` crea las dos series. Repetirla no crea otras ni cambia su último número.
- [x] Dos sucursales de una empresa reciben códigos distintos.
- [x] Un código de sucursal con guion no impide crear las series.
- [x] Cada serie creada deja un evento `serie.creada` en el outbox.
- [x] La serie `PEDIDO` reinicia en 1 al cambiar el día en la zona de la sucursal, no en UTC.
- [x] 50 transacciones simultáneas obtienen números consecutivos, sin duplicados ni huecos.
- [x] Una transacción revertida no consume el número.
- [x] Con una sucursal de otro tenant, las escrituras dan `SUCURSAL_AJENA` y `tasa_igv` da `NULL`.
- [x] `tasa_igv` devuelve `0.18` sin emisor y `0.105` con régimen reducido el 2026-12-31.
- [x] `sazonpos_app` ejecuta 16 funciones y no puede leer `fe.emisor` ni `seq.serie`.
- [x] Las dos reversas dejan la base como estaba.

Plataforma (unitarias):

- [x] `POST /v1/seq/series` rechaza `PEDIDO` y `ORDEN_COMPRA`, y el formulario no los ofrece.
- [x] La lista de series los muestra y los filtra.
- [x] El manifiesto rechaza una moneda distinta de `PEN` o `USD` y un radio de 45000.

Backend (E2E):

- [x] El primer pedido del día de dos sucursales termina en `-0001` en las dos y responde 201.
- [x] Lo mismo ocurre con la primera orden de compra.
- [x] Un pedido y una venta de caja seguidos reciben números consecutivos.
- [x] Un pedido por QR, sin sesión, recibe su número.
- [x] Si falla el guardado de los ítems, no queda el pedido y el siguiente usa ese número.
- [x] Borrar una orden de compra no hace que la siguiente repita un número.
- [x] Con la serie inactiva, `POST /orders` responde 409 `SERIE_NO_DISPONIBLE`.
- [x] `POST /restaurants` deja creadas las dos series. Si fallan, no queda el restaurante.
- [x] `series:crear` continúa desde el último número de hoy.
- [x] Un delivery cobra la tarifa de su sucursal, y uno bajo el mínimo responde 400 `PEDIDO_BAJO_MINIMO`.
- [x] Con régimen reducido, un pedido de S/ 110,50 guarda S/ 10,50 de IGV.
- [x] El cobro de caja guarda el IGV calculado aunque el navegador envíe otro.
- [x] El reporte de una sesión suma el IGV guardado en sus pedidos.
- [x] Ningún archivo de `src/modules` lee las cinco columnas antiguas de `core.restaurants`.

Frontend (unitarias y búsqueda):

- [x] Con moneda `USD`, el carrito y el cobro muestran `$`.
- [x] Con tasa 10,5, el carrito muestra «IGV incluido (10.5 %)» y su monto.
- [x] «S/» solo aparece en `CURRENCY_SYMBOLS` y en las etiquetas de billetes y monedas.

Navegador (Playwright, dev):

- [x] Un pedido del mozo y una venta de caja muestran números consecutivos.
- [x] Una orden de compra nueva continúa la numeración anterior.
- [x] Cambiar la tarifa de una sucursal en `plataforma-admin` se refleja en `GET /public/restaurant/:id`. Restablecerla devuelve el valor heredado.
- [x] La pantalla del restaurante no tiene «Configuraciones», y las otras pestañas funcionan a 600 px.
- [x] El propietario ve el enlace «Parámetros» y lo abre; el cajero no lo ve.
- [x] La lista de Series se ve completa en claro, oscuro y a 600 px.
- [x] Ningún recorrido deja errores en la consola.

Cierre:

- [x] El CI de los dos PR termina en verde.
- [x] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`.

## Decisiones

- **Sí:** un solo spec. Decisión del usuario, con 13 h estimadas. Se propuso partirlo en correlativos y parámetros.
- **Sí:** crear las series con el restaurante. Decisión del usuario. Nadie tiene que acordarse.
- **No:** crearlas con el primer pedido. El pedido por QR no tiene usuario, y la serie exige quién la creó.
- **Sí:** buscar la serie por sucursal y no por su código. El código de sucursal no siempre es válido como serie.
- **Sí:** impedir crear estos tipos a mano. Dos series de pedido en una sucursal harían ambigua la numeración.
- **Sí:** un contador para pedidos y ventas de caja, con el prefijo `POS-`. Decisión del usuario. Los reportes distinguen las ventas de caja por ese prefijo.
- **Sí:** conservar el formato `PO-AAAAMM-`. El SRS muestra `OC-0034`, pero cambiarlo mezclaría dos formatos.
- **No:** lectura dual. Decisión del usuario. Solo hay un restaurante en uso, en dev, y dos fuentes confunden.
- **Sí:** IGV desde el régimen del emisor. Decisión del usuario. Un parámetro aparte podría no coincidir con el comprobante.
- **No:** parámetro «precios incluyen IGV». Decisión del usuario. Todos los cálculos suponen que sí.
- **Sí:** tarifa y mínimo solo en `POST /orders`. Decisión del usuario. Cobrarlos en la caja cambia lo que paga el cliente.
- **Sí:** moneda `PEN` o `USD`, editable. Decisión del usuario. Se propuso dejarla fija en `PEN`.
- **Sí:** retirar la pestaña completa. Decisión del usuario. Ningún código usa el resto de sus campos.
- **No:** caché de parámetros. Son pocas lecturas y un cambio debe verse enseguida.
- **Sí:** seguir vendiendo si no hay tasa vigente. El precio final no cambia, y el aviso queda en el log.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| La tasa reducida vence el 2026-12-31 y el catálogo no tiene la de 2027 | Resuelto en la ampliación: `03h` carga el 15 % |
| La serie bloquea a los demás pedidos de la sucursal hasta el commit | El número se pide justo antes de insertar, y no hay llamadas externas en la transacción |
| Alguien desactiva la serie `PEDIDO` y la sucursal deja de vender | Respuesta 409 con mensaje claro. Se reactiva en la pantalla Series |
| Un cliente elige USD y arquea con billetes de soles | Queda en el roadmap. El piloto opera en soles |
| Se despliega el backend antes que las series | Todo pedido responde 409. El orden queda en `supabase-ambientes.md` |
| Al agregar unas 80 sustituciones se cambia un importe | Solo se toca el símbolo. Las pruebas unitarias y el humo revisan carrito, cobro y mesa |

## Ampliación (2026-12-30)

El usuario pidió resolver aquí los problemas que aparecieron al implementar:

- **Tasa de IGV de 2027.** `03h_cat_tasa_igv_2027.sql` agrega `REDUCIDO_RESTAURANTES_2027` con 15 %, vigente todo 2027. Son 12 % de IGV (Ley 32219, art. 4) y 3 % de IPM (Ley 32387); SUNAT publica el total. Va como ítem aparte porque el código es único y actualizar el de 2026 borraría su tasa. FE y `tasa_igv` buscan el código del régimen o `<régimen>_<año>`. La ley no prevé el régimen para 2028.
- **Venta y caja.** El pedido de caja y la suma en su sesión se guardan en la misma transacción. Ventas, devoluciones y cierre bloquean la fila de la sesión: dos ventas simultáneas ya no se pisan.
- **Moneda del pago.** `payments.payments` guarda la moneda de la sucursal, no siempre `PEN`.
- **Radio de delivery.** El aviso y el tiempo estimado usaban metros como si fueran kilómetros.
- **«Características» del restaurante.** Respondía bien sin guardar: el frontend enviaba el cuerpo sin `settings`.

## Lo que **no** entra en este spec

- Delivery en la caja y validación del radio.
- Arqueo en otra moneda.
- Parámetros de caja, descuentos, ICBPER, recargo, propinas y stock negativo.
- Series de comprobantes (SP-17).
- Eventos y auditoría del restaurante (SP-14).
- Borrado de las columnas antiguas.
- Staging y producción (SP-27 y SP-29).

Cada uno, si llega, va en su propio spec.
