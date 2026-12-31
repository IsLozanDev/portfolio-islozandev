# SPEC SP-15 — SazónPOS: cobro con varios medios y arqueo por medio

> **Status:** Implementado
> **Depends on:** SPEC SP-06, SPEC SP-09, SPEC SP-11, SPEC SP-12b, SPEC SP-13, SPEC SP-14
> **Date:** 2026-12-31
> **Objective:** Que una venta de caja o de mesa se cobre con uno o varios medios de pago, y que la caja se cierre comparando lo esperado con lo declarado en cada medio.

## Por qué existe este spec

Fila SP-15 de `docs/roadmap-sazonpos.md`, hallazgo P1 de caja. El código vive en `D:\Proyecto\_isLozanDev\restaurant`. Todo el cambio es de ese repo; en el monorepo solo cambian documentos.

Horas reales: 13 h. Estimado: 13 h (1 h migración; 2 h pagos y venta de caja; 2 h mesas; 1,5 h arqueo y cierre; 1,5 h reportes; 2,5 h frontend; 1,5 h pruebas; 1 h humo y cierre). El roadmap decía 10 h: no contaba el cobro atómico de mesas, el táper ni los reportes.

Lo que se encontró al leer el código (2026-12-31):

- La venta de caja y el cobro de mesa no escriben en `payments.payments`. El medio queda en `customer_info` del pedido de caja; en las mesas no queda en ningún pedido.
- `total_card_sales` suma tarjeta, Yape, Plin, transferencia y crédito.
- Cobrar una mesa guarda en varios pasos sin transacción. Un fallo a la mitad deja la venta sumada y la mesa abierta, y cobrar otra vez la suma dos veces.
- `paySession` no revisa que la mesa siga abierta: una mesa ya cobrada se puede volver a cobrar.
- El total de la mesa lo calcula el servidor, sin compararlo con el que vio el cajero. Si el mozo agregó un pedido, se registra más de lo cobrado.
- `createPayment` guarda todo pago como `pending` y busca el pedido fuera de la transacción de quien llama.
- La referencia de la transferencia y el celular de Yape se piden en pantalla y el backend no los guarda.
- El reporte consolidado suma el táper como digital, aunque se haya pagado en efectivo.
- El SRS REST no está en este equipo. Se citan los RF por su nombre en el checklist, sin criterios REST-CA.

## Alcance

**Entra:**

- Varios pagos en una venta de caja y en el cobro de una mesa.
- Una fila en `payments.payments` por pedido y pago, con su medio exacto y su caja.
- Cobro de mesa en una transacción, con aviso de los pedidos que no se pudieron entregar.
- Táper como ítem del último pedido de la mesa.
- Arqueo por medio al cerrar: esperado, declarado y diferencia, con nota obligatoria si algo no cuadra.
- Medio en el reembolso de caja.
- Retiro de «Crédito» como medio y de la ruta `POST /pos/sessions/:id/sale`, que nadie usa.
- Pago del pedido web entregado: estado `completed` y una sola transacción con la suma en la caja ONLINE.
- Excel de sesión, consolidado, historial de cierres y listado de ventas con el desglose por medio.
- Conteo de efectivo con un solo monto cuando la moneda es USD.

**Fuera de alcance (otros specs):**

- Ingresos y egresos manuales de caja (RF-053): SP-15b, recomendado antes del piloto.
- Enlazar el reembolso con su venta y con la nota de crédito: SP-19.
- Ventas a crédito y cuentas por cobrar.
- Elegir el medio real al entregar un pedido web, y el efectivo del repartidor.
- Verificar pagos de Yape, Plin o tarjeta con un proveedor (TR-PAG).
- Cierre ciego, umbral de diferencia por parámetro y PIN de supervisor.
- Dividir la cuenta por comensal y propinas.
- Comprobar los precios que envía el navegador. Sigue como pendiente antes del piloto.
- Reportes nuevos de ventas por periodo: SP-26.
- Staging y producción: SP-27 y SP-29.

## Modelo de datos

Migración `1700000000006-pagos-y-arqueo-por-medio.ts`.

### Medios de caja

| `medio_de_caja` | Etiqueta | `payment_method` (tabla y evento) |
|---|---|---|
| `cash` | Efectivo | `cash` |
| `card` | Tarjeta | `credit_card` |
| `yape` | Yape | `digital_wallet` |
| `plin` | Plin | `digital_wallet` |
| `transfer` | Transferencia | `bank_transfer` |

Viven en `src/modules/payments/medios-de-caja.ts`, la única lista del backend.

### `payments.payments` (columnas nuevas)

```sql
medio_de_caja   varchar(20) NULL CHECK (medio_de_caja IN ('cash','card','yape','plin','transfer')),
pos_session_id  uuid        NULL REFERENCES pos.pos_sessions (id)
-- índice por pos_session_id
```

- Los pagos nuevos llevan las dos. Son nulas en los pagos antiguos.
- `transaction_id` guarda la referencia que escribe el cajero, hasta 50 caracteres. No va en el evento.
- El trigger de SP-14 no cambia.

### `pos.pos_session_medios` (nueva)

```sql
session_id  uuid          NOT NULL REFERENCES pos.pos_sessions (id) ON DELETE CASCADE,
medio       varchar(20)   NOT NULL,              -- mismo CHECK
reembolsos  numeric(10,2) NOT NULL DEFAULT 0,
esperado    numeric(10,2) NULL,                  -- se fija al cerrar
declarado   numeric(10,2) NULL,                  -- se fija al cerrar
PRIMARY KEY (session_id, medio)
```

- Al abrir una caja se crea la fila de `cash`. Una sesión sin filas es anterior a este spec y se muestra con sus totales antiguos.
- Las ventas por medio no se guardan aquí: son la suma de `payments.payments` por `pos_session_id` y `medio_de_caja`.
- Esperado = ventas − reembolsos. En efectivo se suma además `opening_cash`.
- `total_sales`, `total_cash_sales`, `total_card_sales`, `total_refunds` y `transaction_count` se siguen actualizando. Una venta con tres pagos cuenta como una transacción.
- `taper_amount`, en la caja y en la mesa, deja de escribirse. Los valores antiguos se conservan para los reportes.

### Condición y reversa

- La migración falla con un mensaje claro si hay cajas `active` o `suspended`. Sus ventas no tienen filas de pago y el arqueo saldría mal.
- La reversa borra la tabla y las dos columnas. Se pierde el desglose por medio, no los pagos ni los totales.

## API del restaurante

```ts
interface PagoDto {
  medio: 'cash' | 'card' | 'yape' | 'plin' | 'transfer';
  monto: number;         // mayor que 0, dos decimales
  referencia?: string;   // hasta 50, no se admite en efectivo
}
```

| Ruta | Cambio |
|---|---|
| `POST /pos/sessions/:id/checkout` | `pagos: PagoDto[]` (1 a 10) reemplaza a `paymentMethod`, `amountReceived`, `transferRef` y `phoneConfirm` |
| `POST /tables/sessions/:id/pay` | `pagos: PagoDto[]` (0 a 10) y `taper?: { cantidad, precio }` reemplazan a `paymentMethod` y `taperAmount`. La respuesta agrega `pedidosSinEntregar` |
| `GET /pos/sessions/:id/arqueo` | Nueva, con `rest.caja.ver` y `@PermiteTerminar`. Devuelve por medio: ventas, reembolsos, esperado, declarado y diferencia |
| `POST /pos/sessions/:id/end` | Agrega `declarados: { medio, monto }[]`, sin efectivo. `closing_cash` sigue siendo el efectivo contado |
| `POST /pos/sessions/:id/refund` | `medio` obligatorio |
| `POST /pos/sessions/:id/sale` | Se retira |
| `GET /pos/sessions/history` | Cada sesión agrega `arqueo` |
| `GET /pos/reports/daily-sales` | Cada venta agrega `pagos: { medio, monto }[]`. El filtro encuentra ventas con al menos un pago de ese medio |

Errores nuevos:

| Código | HTTP | Cuándo |
|---|---|---|
| `PAGOS_NO_CUADRAN` | 400 | En caja, los pagos no suman el total |
| `TOTAL_CAMBIADO` | 409 | En mesa, los pagos no suman el total actual. Trae ese total |
| `MESA_YA_COBRADA` | 409 | La mesa ya no está abierta |
| `MESA_SIN_PEDIDOS` | 400 | La mesa no tiene pedidos activos |
| `FALTA_DECLARAR` | 400 | Falta un medio con movimientos. Trae cuáles |
| `NOTA_OBLIGATORIA` | 400 | Hay diferencia y no hay nota. Trae el arqueo |

## Archivos

Restaurante, `backend/`:

```
src/migrations/1700000000006-pagos-y-arqueo-por-medio.ts     nuevo
src/modules/payments/medios-de-caja.ts                       nuevo
src/modules/payments/reparto-de-pagos.ts (y .spec.ts)        nuevos
src/modules/payments/dto/pago.dto.ts                         nuevo
src/modules/payments/{payment.service,entities/payment.entity}.ts   cambian
src/modules/pos/entities/pos-session-medio.entity.ts         nuevo
src/modules/pos/arqueo.service.ts (y .spec.ts)               nuevos
src/modules/pos/{pos.controller,pos.service,pos-checkout.service,pos-report.service,pos.module}.ts   cambian
src/modules/pos/{dto/pos.dto,entities/pos-session.entity}.ts        cambian
src/modules/tables/{controllers,dto,services}/table-session*        cambian
src/modules/orders/services/order.service.ts                 cambia (pago del pedido web)
test/caja-y-arqueo.e2e-spec.ts                               nuevo
test/{permisos,permisos-controladores-a,permisos-controladores-b,eventos-y-auditoria,numeracion-y-parametros,organizacion}.e2e-spec.ts   cambian
```

Restaurante, `restaurant-frontend/src/app/`:

```
features/pos/components/pos-pagos/                           nuevo (.ts, .html, .spec.ts)
features/pos/dialogs/{pos-payment-modal,pos-session-close-modal}/   cambian
features/pos/components/{pos-tables,pos-sessions-history,pos-daily-sales}/   cambian
shared/models/pos.model.ts, shared/services/pos.service.ts   cambian
```

Monorepo: `docs/roadmap-sazonpos.md`, `docs/spec-context/sazonpos/README.md` y `docs/ops/supabase-ambientes.md`.

## Comportamiento

### Pagos

- Los importes se comparan en céntimos enteros.
- Un medio puede repetirse: dos personas pagan con dos tarjetas.
- El monto en efectivo es lo que se queda en la caja. Lo recibido y el vuelto los calcula la pantalla y no se envían.
- `PaymentService` lee el pedido con el `manager` de quien llama. Sin eso no ve el pedido recién creado.
- Cada pago queda `completed`, con `processed_at`, el usuario que cobró, la moneda y la caja.

### Venta de caja

- Pedido, ítems, pagos y suma en la caja se guardan en la transacción que ya existe.
- Los pedidos nuevos no escriben `paymentMethod` en `customer_info`.

### Cobro de mesa

Una transacción, con bloqueos en el orden mesa, pedidos y caja:

1. Bloquea la mesa y exige que siga abierta.
2. Bloquea sus pedidos activos, por fecha de creación.
3. Agrega el táper, si hay, como ítem «Táper / envases» del último pedido. Recalcula su subtotal, IGV y total.
4. Compara la suma de los pagos con el total.
5. Reparte los pagos: el primero cubre el primer pedido hasta agotarse, y sigue con el siguiente. Cada tramo es una fila.
6. Suma la venta en la caja y anota la caja en cada pedido.
7. Cierra la mesa y la pasa a limpieza.

Después del commit, avanza cada pedido hasta entregado. Si uno falla:

- La mesa sigue cobrada.
- El pedido queda en el último estado que alcanzó y se puede avanzar desde Pedidos.
- La respuesta lo incluye en `pedidosSinEntregar`, con número, estado y motivo.

Otras reglas:

- Si los pedidos suman 0, `pagos` va vacío y la mesa se cierra sin pagos.
- La caja se elige como hoy: la que envía la pantalla o, si no es válida, la última caja física abierta. La validez se consulta antes de sumar, sin capturar errores dentro de la transacción.

### Cierre y arqueo

- El cierre bloquea la caja, calcula el esperado, valida, guarda y audita en una transacción.
- Se declara cada medio, salvo efectivo, que tenga ventas o reembolsos. Un medio sin movimientos no se pide.
- Un declarado puede ser negativo: devolver por Yape sin ventas por Yape deja el esperado bajo cero.
- Con diferencia en cualquier medio, la nota es obligatoria. Una nota en blanco no vale.
- Si otra pestaña cobró mientras se contaba, el esperado cambia. La respuesta de error trae el arqueo nuevo y la pantalla se actualiza sin borrar lo escrito.
- La caja ONLINE se cierra sin declarar: guarda el esperado y deja el declarado nulo. Se muestra «Sin verificar».
- La auditoría `rest.caja.cerrar` conserva sus campos y agrega `medios`, con esperado, declarado y diferencia de cada uno. `efectivo_esperado` resta solo los reembolsos en efectivo.
- `rest.caja.reembolsar` agrega `medio`.

### Pedidos web

- Al entregarlo, el pago por transferencia, la suma en la caja ONLINE y el enlace con el pedido se guardan juntos.
- Si algo falla no queda nada a medias, el error va al log y el pedido sigue entregado.

### Reportes

- El Excel de sesión muestra los pagos de cada venta («Efectivo 30.00 + Yape 20.00»), el resumen por medio y un bloque de arqueo con esperado, declarado y diferencia por medio.
- El resumen por caja del consolidado cambia «Digital / Online» por una columna por medio, más «Sin clasificar» para lo antiguo.
- Una venta sin `medio_de_caja` usa el `paymentMethod` de su pedido. «Crédito» conserva su etiqueta.
- El efectivo esperado se calcula solo en `arqueo.service.ts`. Se corrigen con eso `GET /pos/reports/cash-drawer/:sessionId`, que suma textos, y la diferencia del historial.

### Pantallas

El frontend usa Angular 19 y no consume `shared/ui`. No hay pantallas nuevas y no tiene tema oscuro.

- **`pos-pagos`**, compartido por la venta de caja y las mesas: empieza con un pago en efectivo por el total. «Agregar medio» suma una línea con lo que falta. Muestra «Falta» o «Sobra», y el efectivo recibido con su vuelto. Confirmar se habilita cuando los pagos cuadran y lo recibido alcanza.
- **Mesas:** ante `TOTAL_CAMBIADO`, recarga la precuenta y avisa. Con pedidos sin entregar, muestra cuáles y por qué antes de cerrar el diálogo. Hoy un error al cobrar no muestra nada.
- **Cierre de caja:** el conteo de efectivo, una línea por cada medio con movimientos y el campo de nota cuando hay diferencia. Con USD, un solo campo reemplaza a los billetes y no se guarda desglose.
- **Historial:** «Digital» abre su detalle por medio, y la diferencia suma la de todos los medios.
- **Listado de ventas:** muestra todos los medios de la venta. «Crédito» sigue en el filtro, para las antiguas.

## RF y RNF

| ID | Cobertura |
|---|---|
| REST-RF-054 | Arqueo con desglose de efectivo y de los demás medios |
| REST-RF-055 | Cierre con diferencia por medio y nota |
| REST-RF-056 | Reportes de sesión y diario con el desglose por medio |
| REST-RF-058 | Cobro con múltiples medios. Verificarlos con un proveedor queda en TR-PAG |

RNF propios: RNF-010 (aislamiento), 013 y 112 (auditoría), 026 (la referencia no va a logs ni eventos) y 106 (outbox). Permisos nuevos: ninguno. Eventos nuevos: ninguno; `rest.pago.registrado` pasa a cubrir caja y mesas.

## Plan de implementación

`/spec-impl` pide confirmación antes de cada `git push`. Rama del restaurante: `cc/SP-15-caja-multipago-arqueo`. Los pasos 2 a 5 cambian el contrato: backend y frontend se despliegan juntos.

1. **Migración** con reversa y sus entidades. El backend actual sigue funcionando.
2. **Pagos.** Medios, reparto, `PaymentService` con la transacción de quien llama y pago del pedido web.
3. **Venta de caja con `pagos`**, junto con `pos-pagos` y el diálogo de cobro. Se retiran `/sale` y «Crédito».
4. **Cobro de mesa** en una transacción, con táper como ítem, y su pantalla.
5. **Arqueo y cierre.** `arqueo.service.ts`, `/arqueo`, `/end`, `/refund` y el diálogo de cierre.
6. **Reportes**, historial y listado de ventas.
7. **PR del restaurante.** Pasar `code-simplifier` sobre los archivos modificados y revisar su diff. Compilación, pruebas y CI en verde.
8. **Puesta en dev**, con autorización: cerrar las cajas abiertas, incluida la ONLINE, `migration:run`, y después backend y frontend.
9. **Humo en dev** con Playwright. Ventas, pagos y eventos no se borran: se pide autorización antes.
10. **Cierre.** Roadmap, checklist y `supabase-ambientes.md` con el orden de despliegue y las horas reales.

## Criterios de aceptación

Migración (PostgreSQL 16):

- [x] Con una caja abierta, la migración falla con un mensaje que lo dice y no cambia nada.
- [x] La reversa quita la tabla y las columnas, y conserva los pagos.

Venta de caja (E2E):

- [x] Una venta de 50 con 30 en efectivo y 20 por Yape deja dos pagos `completed` con su medio, su caja y su usuario.
- [x] Esa venta suma 50 a `total_sales`, 30 a `total_cash_sales`, 20 a `total_card_sales` y 1 a `transaction_count`.
- [x] Esa venta publica dos `rest.pago.registrado`, con `cash` y `digital_wallet`, sin la referencia.
- [x] Dos pagos con tarjeta en una venta dejan dos filas.
- [x] Pagos que suman 49.99 para un total de 50 responden 400 `PAGOS_NO_CUADRAN`, sin pedido ni número consumido.
- [x] El medio `credit` responde 400.
- [x] `POST /pos/sessions/:id/sale` responde 404.

Mesas (E2E):

- [x] Una mesa con pedidos de 40 y 60, pagada con 50 en efectivo y 50 con tarjeta, deja tres pagos: 40 y 10 en efectivo, y 50 con tarjeta.
- [x] La suma de los pagos de cada pedido es igual a su total.
- [x] Un táper de 2 × 1.50 agrega un ítem de 3.00 al último pedido y sube su total y su IGV. `taper_amount` queda en 0.
- [x] Si el mozo agrega un pedido antes del cobro, responde 409 `TOTAL_CAMBIADO` con el total nuevo y no cambia nada.
- [x] Dos cobros simultáneos de una mesa dejan una sola venta. El segundo responde 409 `MESA_YA_COBRADA`.
- [x] Una mesa sin pedidos activos responde 400 `MESA_SIN_PEDIDOS`.
- [x] Si falla un pago, la mesa sigue abierta, la caja no suma y el táper no se agrega.
- [x] Con un insumo sin stock, la mesa queda cobrada y cerrada, y la respuesta nombra el pedido y el motivo.
- [x] Ese pedido se entrega después sin registrar otro pago.

Arqueo (E2E y unitarias):

- [x] Con 100 de apertura, 50 en efectivo, 30 por Yape y un reembolso de 10 por Yape, el esperado es 150 en efectivo y 20 en Yape.
- [x] Cerrar sin declarar Yape responde 400 `FALTA_DECLARAR` y nombra el medio.
- [x] Declarar 18 en Yape sin nota responde 400 `NOTA_OBLIGATORIA` y la caja sigue abierta. Con nota cierra y guarda −2.
- [x] Un sobrante en efectivo y un faltante igual en Yape también exigen nota.
- [x] La auditoría del cierre lleva esperado, declarado y diferencia de cada medio, y la nota.
- [x] Cerrar sin diferencias no pide nota.
- [x] La caja ONLINE cierra sin declarar y queda con el declarado nulo.
- [x] Un reembolso sin `medio` responde 400.
- [x] Un cajero de otra sucursal recibe 404 en `/arqueo`.

Pedidos web y reportes (E2E):

- [x] Un pedido web entregado deja un pago `completed` por transferencia en la caja ONLINE.
- [x] Si falla ese pago, la caja ONLINE no suma y el pedido queda entregado.
- [x] El resumen por medio del Excel de sesión suma lo mismo que `total_sales`.
- [x] El consolidado de un día con ventas antiguas y nuevas incluye todas.
- [x] Filtrar el listado por Yape devuelve la venta pagada con efectivo y Yape.

Navegador (Playwright, Supabase dev, a 1280 y 600 px):

- [x] Una venta con efectivo y Yape se cobra desde la pantalla, con el vuelto calculado solo sobre el efectivo.
- [x] Confirmar está deshabilitado mientras falte o sobre dinero.
- [x] Una mesa con táper se cobra con dos medios y desaparece de la lista.
- [x] El cierre muestra una línea por medio, pide la nota con una diferencia y cierra.
- [x] El historial muestra el detalle por medio y descarga el Excel.
- [x] Ningún recorrido deja errores inesperados en la consola.

Frontend (unitarias):

- [x] Con moneda USD, el cierre muestra un solo campo de efectivo y no envía desglose.

Cierre:

- [x] El CI del PR termina en verde.
- [x] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`.

## Decisiones

Del usuario (2026-12-31):

- **Sí:** los pagos viven en `payments.payments`, una fila por pedido y pago. Reutiliza el evento de SP-14 y deja el detalle que necesitan SP-19 y SP-26. **No:** tabla nueva en `pos` ni solo totales por sesión.
- **Sí:** declarar el monto de cada medio. **No:** declaración opcional ni solo informativa.
- **Sí:** cobrar la mesa aunque falte stock, y avisar. Un stock mal cargado no debe detener la caja.
- **Sí:** retirar «Crédito». Sin cuentas por cobrar nadie puede registrar que el cliente pagó.
- **Sí:** el reembolso indica su medio. El enlace con la venta espera a SP-19.
- **Sí:** el táper es un ítem del último pedido. SP-17 podrá facturarlo sin un caso especial.
- **Sí:** nota obligatoria con cualquier diferencia. **No:** umbral configurable, que exige otra versión del manifiesto.
- **Sí:** columna `medio_de_caja`, y código general en el evento. **No:** ampliar el esquema del evento.
- **Sí:** en pedidos web, solo estado y transacción. **No:** pedir el medio al entregar.
- **Sí:** el cajero ve el esperado mientras cuenta. **No:** cierre ciego.
- **Sí:** un monto total con USD. **No:** lista de billetes de dólar.
- **No:** RF-053 en este spec.

Propuestas al redactar, para revisar antes de aprobar:

- **Sí:** retirar `POST /pos/sessions/:id/sale`. Suma ventas sin pago y descuadraría el arqueo. Ninguna pantalla la llama.
- **Sí:** repartir los pagos en orden y no en proporción. No hay redondeos y cada pedido cuadra al céntimo.
- **Sí:** la caja ONLINE cierra sin declarar. Se cierra desde el historial y nadie cuenta ese dinero.
- **Sí:** la migración exige cajas cerradas. Reconstruir pagos de ventas antiguas de mesa es imposible: no se guardó el medio.
- **Sí:** una referencia opcional reemplaza al celular de Yape y Plin. El número de operación sirve para cuadrar y no es un dato personal.
- **Sí:** rechazar el cobro de una mesa sin pedidos. Para eso existe «Liberar mesa».

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Un pedido agregado mientras se cobra espera el bloqueo y queda en una mesa ya cerrada | Ya puede ocurrir hoy. Aparece en Pedidos. Impedirlo exige validar la mesa al crear el pedido, y va al roadmap |
| Una pestaña con el frontend anterior no puede cobrar después del despliegue | Se despliega con las cajas cerradas y se pide recargar. La API responde 400, no guarda a medias |
| El evento informa toda tarjeta como `credit_card`, aunque sea de débito | Se documenta en la guía de operación. Hoy no hay consumidores del evento |
| El táper sube el total después de `rest.pedido.registrado`, y el evento queda con el total anterior | Los pagos llevan el monto real. Se anota para SP-26 y para futuros consumidores |
| Una mesa sin `posSessionId` válido suma a la última caja abierta, que puede ser de otro cajero | Se conserva lo actual. Cada pago guarda su usuario y su caja, así que se puede rastrear |
| Anular un pedido ya cobrado no devuelve el dinero al arqueo | Ya ocurre hoy. El cajero registra el reembolso con su medio; SP-19 los enlaza |
| El spec supera las 10 h | Si hace falta cortar, el paso 6 (reportes) puede ir a un spec aparte sin afectar el cobro ni el cierre |

## Lo que **no** entra en este spec

- Ingresos y egresos manuales de caja (RF-053).
- Reembolso enlazado a su venta y nota de crédito (SP-19).
- Ventas a crédito, propinas y división de cuenta.
- Medio real de los pedidos web y efectivo del repartidor.
- Pagos verificados con un proveedor (TR-PAG).
- Cierre ciego, umbral por parámetro y PIN de supervisor.
- Staging y producción (SP-27 y SP-29).

Cada uno, si llega, va en su propio spec.
