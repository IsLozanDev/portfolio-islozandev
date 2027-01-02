# SPEC SP-19 — SazónPOS: reembolso enlazado a su venta, con nota de crédito

> **Status:** Implementado
> **Depends on:** SPEC SP-03, SPEC SP-14, SPEC SP-15, SPEC SP-15b, SPEC SP-17, SPEC SP-18b, SPEC 54
> **Date:** 2027-01-01
> **Objective:** Que devolver el dinero de una venta, completa o por platos, quede enlazado con ella, salga del arqueo y emita su nota de crédito si tenía boleta o factura.

## Por qué existe este spec

Cierra el backend de CC-09 y el pendiente de SP-17 que bloquea el piloto: hoy se anula una venta con comprobante y no sale ninguna nota.

El código vive en `D:\Proyecto\_isLozanDev\restaurant`. En el monorepo cambian el manifiesto PLAT, sus pruebas y documentos.

Estimado: 12 h. El roadmap decía 7 h para todo. El usuario lo partió en SP-19 (backend) y SP-19b (pantallas).

Lo que se encontró al leer el código (2027-01-01):

- **Anular no mira los pagos.** Una venta de caja queda `CONFIRMED`, así que se puede anular ya cobrada y con boleta. El dinero no sale del arqueo.
- **`DELIVERED → REFUNDED` no mueve dinero.** Lo permite `PATCH /orders/:id/status` con solo `rest.pedido.cambiar_estado`.
- **El reembolso actual va suelto.** `POST /pos/sessions/:id/refund` resta un monto de la caja, sin venta, sin tope y sin revisar el efectivo. Ninguna pantalla lo usa.
- **La nota exige segundo factor.** `plat.fe.nota_credito` es sensible: pide aal2 con menos de 900 s. `PLAT_CAJA` no lo tiene. Lo tienen el propietario y `PLAT_ENCARGADO_FACTURACION`, que además configura el emisor.
- **Un 401 repite la petición.** El interceptor del restaurante renueva el token y la envía otra vez. El 401 por falta de segundo factor no puede llegar así al navegador.
- **Las consultas de pagos no filtran por tipo.** `ventasPorMedio`, `pagosPorPedido` y el reporte de caja contarían un reembolso como venta.
- **El reporte de caja excluye los pedidos `refunded`.** Las ventas de la sesión sí los suman, así que el Excel avisaría una diferencia.
- `rest.pago.registrado` ya admite `refund` y `partial_refund`, y `rest.pedido.estado_cambiado` ya admite `refunded`.
- Las notas de TR-FE ya aceptan `precio_unitario` con IGV (SP-17).
- Dar de alta un tenant solo crea las series `B001` y `F001`. Las de nota se crean a mano.

## Alcance

**Entra:**

- Reembolso total o por platos y cantidades de una venta de caja, mesa o web.
- Nota de crédito 01, 06 o 07 antes de registrar el dinero, si la venta tiene comprobante.
- Salida del dinero por una caja abierta, con uno o varios medios, y su efecto en el arqueo.
- Reintento de un reembolso cuyo resultado no se conoce, sin duplicar la nota ni el dinero.
- Nota nueva cuando SUNAT rechaza la anterior.
- Consulta de lo que se puede reembolsar de una venta y de sus reembolsos.
- Pedido en `REFUNDED` cuando se devuelve completo, con sus cuotas del día si no se entregó.
- Rechazo al anular un pedido cobrado y al emitir el comprobante de una venta con reembolsos.
- Retiro de `POST /pos/sessions/:id/refund` y del paso manual a `REFUNDED`.
- Rol `PLAT_SUPERVISOR_CAJA` en el manifiesto PLAT 1.55.0.

**Fuera de alcance (otros specs):**

- Pantallas de reembolso, paso por el segundo factor, impresión y correo de la nota: SP-19b.
- PIN de supervisor y registro de quién autoriza: SP-23.
- Comunicación de baja. El restaurante usa siempre la nota de crédito.
- Notas por descuento o por monto libre (04, 05 y 09), de corrección (03) y de débito.
- Devolución automática por pasarela, Yape o Plin (TR-PAG).
- Anular un reembolso ya registrado.
- Reponer los insumos ya descontados.
- Emitir una boleta por lo que quedó de una venta reembolsada en parte.
- Staging y producción: SP-27 y SP-29.

## Modelo de datos

### Restaurante: migración `1700000000011-reembolsos.ts`

```sql
CREATE TABLE payments.reembolsos (
  id              uuid PRIMARY KEY,           -- lo genera quien llama: repetir la petición no devuelve dos veces
  restaurant_id   uuid NOT NULL REFERENCES core.restaurants (id),
  pos_session_id  uuid NOT NULL REFERENCES pos.pos_sessions (id),
  comprobante_id  uuid REFERENCES payments.comprobantes (id),
  estado          varchar(10) NOT NULL,       -- CHECK: 'EN_PROCESO' | 'REGISTRADO' | 'DESCARTADO'
  total           numeric(10,2) NOT NULL,     -- CHECK: > 0
  motivo          varchar(250) NOT NULL,      -- CHECK: de 5 a 250 caracteres
  medios          jsonb NOT NULL,             -- [{ medio, monto }]
  creado_por      uuid NOT NULL REFERENCES app_auth.users (id),
  creado_en       timestamptz NOT NULL DEFAULT now(),
  registrado_en   timestamptz                 -- CHECK: solo si estado = 'REGISTRADO'
);

CREATE TABLE payments.reembolso_lineas (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reembolso_id  uuid NOT NULL REFERENCES payments.reembolsos (id),
  pedido_id     uuid NOT NULL REFERENCES orders.orders (id),
  item_id       uuid REFERENCES orders.order_items (id),   -- nulo: el costo de envío
  cantidad      integer NOT NULL,             -- CHECK: > 0
  importe       numeric(10,2) NOT NULL        -- CHECK: > 0, con IGV
);

CREATE TABLE payments.notas_de_credito (
  id                         uuid PRIMARY KEY,            -- también es la Idempotency-Key
  reembolso_id               uuid NOT NULL REFERENCES payments.reembolsos (id),
  tipo_nota                  char(2) NOT NULL,            -- CHECK: '01' | '06' | '07'
  estado                     varchar(26) NOT NULL DEFAULT 'POR_EMITIR',
  solicitud                  jsonb NOT NULL,              -- el cuerpo exacto que se envía a TR-FE
  comprobante_plataforma_id  uuid UNIQUE,
  serie                      varchar(4),
  numero                     bigint,
  resultado_incierto         boolean NOT NULL DEFAULT false,
  intentos                   integer NOT NULL DEFAULT 0,
  ultimo_intento_en          timestamptz,
  ultimo_error_codigo        varchar(60),
  ultimo_error_mensaje       varchar(500),
  estado_consultado_en       timestamptz,
  creado_en                  timestamptz NOT NULL DEFAULT now(),
  emitido_en                 timestamptz
);
CREATE UNIQUE INDEX ux_nota_vigente ON payments.notas_de_credito (reembolso_id) WHERE estado <> 'RECHAZADO';

ALTER TABLE payments.payments
  ADD COLUMN reembolso_id uuid REFERENCES payments.reembolsos (id);
```

- Además, un índice por cada clave foránea que se consulta: `pedido_id` y `reembolso_id` en las líneas, `comprobante_id` en los reembolsos y `reembolso_id` en los pagos.
- `estado` de la nota admite los mismos valores que `payments.comprobantes`, con el mismo `CHECK` de número.
- `solicitud` no lleva datos del cliente: TR-FE los copia del comprobante.
- El dinero devuelto se guarda en `payments.payments`, una fila por pedido y medio, con `payment_type` `refund` si el reembolso cubre toda la venta o `partial_refund` si no. El monto es positivo.
- `anon` y `authenticated` no tienen acceso. `sazonpos_app` recibe lectura y escritura por los privilegios por defecto.

| Estado | Qué significa | ¿Cuenta como devuelto? |
|---|---|---|
| `EN_PROCESO` | La nota pudo emitirse, o se emitió y falta registrar el dinero | Sí, para que nadie lo devuelva dos veces |
| `REGISTRADO` | El dinero salió de la caja | Sí |
| `DESCARTADO` | La plataforma rechazó la nota. No se movió nada | No |

**Reversa.** Falla, sin cambiar nada, si hay algún reembolso. Sin ellos, quita la columna y las tres tablas.

### Plataforma: manifiesto PLAT 1.55.0

Rol nuevo `PLAT_SUPERVISOR_CAJA`, «Supervisor de caja»: los diez permisos de `PLAT_CAJA` más `plat.fe.nota_credito`. Sin migración ni permisos nuevos.

El manifiesto REST sigue en 1.7.0. Se reutiliza `rest.caja.reembolsar`, que ya tienen administrador, encargado y cajero.

| Quién | Venta sin comprobante | Venta con comprobante |
|---|---|---|
| Cajero (`REST_CAJERO` y `PLAT_CAJA`) | Puede | 403 `NOTA_NO_PERMITIDA` |
| Encargado (`REST_ENCARGADO` y `PLAT_SUPERVISOR_CAJA`) | Puede | Puede, con segundo factor reciente |
| Propietario (`PLAT_PROPIETARIO`) | Puede | Puede, con segundo factor reciente |

Eventos y parámetros nuevos: ninguno.

## API del restaurante

Todas usan `rest.caja.reembolsar`, `ROLES_CAJA` y `@PermiteTerminar`.

| Ruta | Qué hace |
|---|---|
| `GET /reembolsos/venta/:pedidoId` | Lo que se puede devolver de la venta y sus reembolsos |
| `POST /reembolsos` | Reembolsa todo o parte |
| `GET /reembolsos/:id` | El reembolso, con el estado de su nota consultado en TR-FE |
| `POST /reembolsos/:id/reintentar` | Termina uno `EN_PROCESO` |
| `POST /reembolsos/:id/nota` | Emite otra nota si SUNAT rechazó la anterior |
| `POST /pos/sessions/:id/refund` | Se retira: 404 |
| `PATCH /orders/:id/cancel`, `PATCH /orders/:id/status`, `PUT /orders/:id` | 409 `PEDIDO_COBRADO` al anular uno con pagos |
| `PATCH /orders/:id/status` | 400 con `refunded`, desde cualquier estado |
| `POST /comprobantes` | 409 `VENTA_CON_REEMBOLSO` si la venta tiene reembolsos que cuentan |
| `GET /comprobantes/venta/:pedidoId` | `emitible: false` en ese caso |

```ts
interface RegistrarReembolsoDto {
  id: string;                          // uuid
  pedidoId: string;                    // cualquiera de la venta
  cajaId: string;
  motivo: string;                      // de 5 a 250 caracteres
  lineas?: LineaPorReembolsar[];       // sin líneas: todo lo que queda
  medios: { medio: MedioDeCaja; monto: number }[];
  tipoDeNota?: '01' | '06';            // solo si cubre toda la venta; por defecto '01'
}
interface LineaPorReembolsar {
  pedidoId: string;
  itemId: string | null;               // nulo: el costo de envío, con cantidad 1
  cantidad: number;
}
interface ReintentarReembolsoDto {
  cajaId: string;                      // puede ser otra si la primera ya cerró
}

interface ReembolsoDeVenta {
  id: string;
  estado: 'EN_PROCESO' | 'REGISTRADO' | 'DESCARTADO';
  total: number;
  motivo: string;
  medios: { medio: MedioDeCaja; monto: number }[];
  lineas: { pedidoId: string; itemId: string | null; nombre: string; cantidad: number; importe: number }[];
  nota: NotaDeReembolso | null;        // la más reciente
  registradoPor: string;
  creadoEn: string;
}
interface NotaDeReembolso {
  id: string;
  tipoDeNota: '01' | '06' | '07';
  estado: EstadoDeComprobante;
  numero: string | null;               // «BC01-00000010»
  comprobantePlataformaId: string | null;
  error: { codigo: string; mensaje: string } | null;
  actualizado: boolean;                // false si no se pudo consultar a TR-FE
}

// GET /reembolsos/venta/:pedidoId
interface VentaReembolsable {
  comprobante: ComprobanteDeVenta | null;
  requiereNota: boolean;
  pagado: number;
  reembolsado: number;
  lineas: { pedidoId: string; itemId: string | null; nombre: string; precio: number; vendida: number; disponible: number }[];
  medios: { medio: MedioDeCaja; maximo: number }[];   // el efectivo, hasta todo lo que queda
  bloqueo: { codigo: string; mensaje: string } | null; // por qué no se puede, si no se puede
  reembolsos: ReembolsoDeVenta[];
}
```

Errores antes de llamar a la plataforma. No se guarda nada:

| Código | HTTP | Cuándo |
|---|---|---|
| `VENTA_NO_COBRADA` | 409 | La venta no tiene pagos, está anulada o es una mesa abierta |
| `COMPROBANTE_POR_EMITIR` | 409 | Su comprobante no tiene número. Primero se emite |
| `NADA_POR_REEMBOLSAR` | 409 | Ya se devolvió todo |
| `REEMBOLSO_EN_PROCESO` | 409 | La venta tiene otro sin terminar |
| `REEMBOLSO_REPETIDO` | 409 | Ese `id` ya existe con otros datos, o está `DESCARTADO` |
| `LINEA_NO_REEMBOLSABLE` | 400 | La línea no es de la venta, no tiene precio o se repite |
| `CANTIDAD_NO_DISPONIBLE` | 400 | Se pide más de lo que queda |
| `MONTO_SUPERA_LO_PAGADO` | 400 | Las líneas suman más de lo que queda pagado |
| `MEDIOS_NO_CUADRAN` | 400 | Los medios no suman el total del reembolso, o uno se repite |
| `MEDIO_NO_PERMITIDO` | 400 | Un medio distinto del efectivo supera lo que se pagó con él |
| `EFECTIVO_INSUFICIENTE` | 409 | La caja debería tener menos efectivo |
| `CAJA_ONLINE` | 400 | La caja de pedidos web no entrega dinero |

Una caja cerrada responde 400, como hoy. Un pedido, una caja o un reembolso de otra sucursal responde 404.

Respuestas de la plataforma:

| TR-FE responde | El restaurante responde | Reembolso |
|---|---|---|
| 200 o 201 | 201 con la nota y su número | `REGISTRADO` |
| 401 `MFA_REQUERIDA` | 403 `SEGUNDO_FACTOR_REQUERIDO` | `DESCARTADO` |
| 403 | 403 `NOTA_NO_PERMITIDA` | `DESCARTADO` |
| Otro 4xx, como `ORIGEN_NO_ACEPTADO` o `SERIE_NOTA_NO_CONFIGURADA` | 409 con ese código y su mensaje | `DESCARTADO` |
| 5xx, corte, límite de espera o cuerpo ilegible | 201 con `estado: 'EN_PROCESO'` | `EN_PROCESO` |

En un reintento con resultado incierto, un 401, 403, 404 o 429 no descarta el reembolso: TR-FE puede responderlo sin haber buscado la clave.

## Archivos

Restaurante, `backend/src/`:

```
migrations/1700000000011-reembolsos.ts                                        nuevo
modules/reembolsos/reembolsos.{module,controller}.ts                          nuevos
modules/reembolsos/reembolsos.service.ts                                      nuevo: reserva, nota y registro
modules/reembolsos/venta-reembolsable.ts (y .spec.ts)                         nuevos: lo que queda por línea, pedido y medio
modules/reembolsos/armar-nota.ts (y .spec.ts)                                 nuevos: tipo de nota y líneas
modules/reembolsos/reembolso-de-venta.ts                                      nuevo (respuesta)
modules/reembolsos/dto/reembolso.dto.ts                                       nuevo
modules/reembolsos/entities/{reembolso,reembolso-linea,nota-de-credito}.entity.ts   nuevos
plataforma/facturacion/facturacion.cliente.ts (y .spec.ts)                    cambian (emitir una nota)
plataforma/auditoria/auditoria.service.ts                                     cambia (entidad REEMBOLSO)
modules/comprobantes/comprobantes.service.ts                                  cambia (venta con reembolso)
modules/orders/services/order.service.ts, controllers/order.controller.ts     cambian
modules/payments/payment.service.ts, entities/payment.entity.ts               cambian (pagos y reembolsos por separado)
modules/pos/{pos.controller,pos.service,pos-report.service,dto/pos.dto}.ts    cambian
app.module.ts                                                                 cambia
```

Pruebas, `backend/test/`: `reembolsos.e2e-spec.ts` (nueva). Cambian `facturacion-simulada.ts`, `caja-y-arqueo`, `eventos-y-auditoria`, `permisos-controladores-b` y `comprobantes`.

Monorepo:

```
libs/plataforma/seguridad/manifiesto/plat.manifiesto.json                     1.54.0 → 1.55.0
libs/plataforma/seguridad/test/manifiesto-caja.spec.ts                        cambia (rol nuevo)
libs/plataforma/*/test/ (las otras 14 pruebas que citan 1.54.0)               cambian (versión)
docs/roadmap-sazonpos.md, docs/spec-context/sazonpos/README.md, docs/ops/supabase-ambientes.md
specs/SazonPOS/SP-18b-cc09-fe-comprobantes-ui.md                              cierre pendiente del CI
```

## Comportamiento

### Qué se puede devolver

- La venta es el pedido o, si es de una mesa, todos sus pedidos sin anular. Es la misma regla de SP-17.
- De cada línea queda lo vendido menos lo que ya cuenta como devuelto. El envío es una línea de cantidad 1.
- Una línea con precio 0 no se reembolsa.
- El importe de una línea es su precio con IGV por la cantidad.
- Sin `lineas`, el total es lo pagado menos lo devuelto. Así una venta sin comprobante cuyo total no suma sus líneas se devuelve por lo que se cobró.
- Cada medio distinto del efectivo se devuelve hasta lo que se pagó con él. El efectivo puede cubrir todo.
- Una venta cuyos pagos no guardaron el medio solo se devuelve en efectivo.

### Tipo de nota

| Caso | Nota | Líneas |
|---|---|---|
| Cubre toda la venta y no hay otra nota vigente | `01`, o `06` si se pide | No se envían: TR-FE copia las del comprobante |
| Cualquier otro, incluido lo último que quedaba | `07` | Las devueltas, con nombre, unidad, afectación y precio con IGV |

- El motivo del reembolso es el de la nota.
- No se envía serie: TR-FE usa la única activa con la letra del comprobante.
- Con el comprobante `RECHAZADO` o `ANULADO` no hay nada que acreditar. Se reembolsa sin nota.

### Reembolso sin nota

Una sola transacción guarda el reembolso, sus líneas, sus pagos, el arqueo, el estado del pedido y la auditoría. Nace `REGISTRADO`.

### Reembolso con nota

1. Con la venta y la caja bloqueadas, valida todo y guarda el reembolso `EN_PROCESO` con su nota `POR_EMITIR`.
2. Fuera de la transacción, marca `resultado_incierto`, suma un intento y pide la nota con el token del usuario. El límite de espera es 10 s.
3. Si TR-FE la emite, guarda su número.
4. En otra transacción registra el dinero, el estado del pedido y la auditoría, y pasa a `REGISTRADO`.
5. Si TR-FE la rechaza, pasa a `DESCARTADO`.

- Los bloqueos siguen el orden del cobro: mesa, pedidos y caja.
- El número se guarda antes que el dinero. Si falla el paso 4, el reembolso sigue `EN_PROCESO` con su nota emitida.
- El efectivo se comprueba en el paso 1. En el 4 ya no se rechaza: la nota existe.
- Con `ORIGEN_NO_ACEPTADO`, se actualiza la copia local del comprobante. Si resultó `RECHAZADO` o `ANULADO`, el siguiente intento va sin nota.

### Reintento

- Solo vale para uno `EN_PROCESO`. En otro estado responde 409 `REEMBOLSO_TERMINADO`.
- Si la nota ya tiene número, no llama a TR-FE y solo registra el dinero.
- Si no, usa la misma clave y la misma `solicitud`. TR-FE devuelve la nota si ya la había emitido.
- Dentro de los 30 s de un intento sin respuesta responde 409 `EMISION_EN_CURSO`.
- `cajaId` reemplaza a la caja del reembolso. Debe estar abierta. Aquí tampoco se rechaza por falta de efectivo.

### Nota nueva tras un rechazo de SUNAT

- `POST /reembolsos/:id/nota` exige un reembolso `REGISTRADO` cuya última nota esté `RECHAZADO`, o `POR_EMITIR` por un intento anterior de esta misma ruta. En otro caso responde 409 `NOTA_VIGENTE`.
- Crea otra nota con clave nueva, y el mismo tipo, motivo y líneas. No mueve dinero.
- Si TR-FE la rechaza, queda `POR_EMITIR` con su error y el reembolso sigue `REGISTRADO`. La misma ruta la reintenta con su clave.
- La nota rechazada se conserva.

### Pedido y cuotas

- Un pedido pasa a `REFUNDED` cuando todas sus líneas con precio están devueltas, o cuando a la venta no le queda saldo por devolver (una venta con descuento). Antes, conserva su estado.
- Si estaba entre `CONFIRMED` y `OUT_FOR_DELIVERY`, repone las cuotas del día, igual que una anulación. Si estaba entregado, no.
- `GET /orders/kitchen` ya no lo devuelve.
- Solo un reembolso lleva a `REFUNDED`.

### Anulación

- Un pedido con pagos `COMPLETED` no se anula: «El pedido ya está cobrado. Registre un reembolso». Vale con y sin comprobante (REST-CA-097).
- Liberar una mesa no cambia: sus pedidos todavía no tienen pagos.
- Un pedido web sin entregar tampoco los tiene, así que se anula como hoy.

### Arqueo y reportes

- El reembolso suma a `pos_session_medios.reembolsos` y a `total_refunds` de la caja que entrega el dinero, aunque otra haya cobrado la venta.
- Las ventas de una caja no bajan por un reembolso. `ventasPorMedio` y `pagosPorPedido` cuentan solo `payment_type = 'payment'`.
- El reporte de caja y las ventas del día incluyen los pedidos `refunded` con el estado «Reembolsado». Así las ventas cuadran con la sesión.

### Auditoría, eventos y logs

- La acción sigue siendo `rest.caja.reembolsar`, ahora con entidad `REEMBOLSO`. Lleva pedidos, caja, medios, total, motivo y número de nota. Se guarda con el dinero.
- Una nota nueva se audita como `rest.caja.reemitir_nota`.
- Cada pago devuelto publica `rest.pago.registrado`, y cada pedido completo, `rest.pedido.estado_cambiado`. TR-FE publica y audita la nota.
- El log de un fallo lleva el id del reembolso, el código y el tiempo. No lleva el motivo, el token ni datos del cliente.

## RF y RNF

| ID | Cobertura |
|---|---|
| REST-RF-066 | Reembolso total o parcial, por el mismo medio o en efectivo. Pantalla: SP-19b. PIN: SP-23. Pasarela: TR-PAG |
| REST-RF-069 | Notas 01, 06 y 07. Nota 04: sin spec |
| REST-RF-040 | Solo se anula un pedido sin pagos |
| REST-RF-056 y 058 | Los reembolsos por medio siguen en el arqueo |
| REST-RN-009 y TR-RN-009 | Nota en vez de modificar el comprobante. Segundo factor para emitirla |

Criterios del SRS: REST-CA-097, 150, 151, 157 y 158.

RNF propios: RNF-001 (desempeño), 007 (degradación), 008 (idempotencia), 010 (aislamiento), 011 (secretos), 013 (auditoría), 025 (cobertura) y 026 (logs sin datos personales).

## Plan de implementación

Rama del restaurante: `cc/SP-19-cc09-nota-credito-reembolso`. Los commits y los PR van al final.

1. **Manifiesto PLAT 1.55.0** con `PLAT_SUPERVISOR_CAJA` y sus pruebas.
2. **Pagos y reembolsos por separado** en `ventasPorMedio`, `pagosPorPedido` y los reportes. Nada cambia todavía en los montos.
3. **Migración** con reversa y entidades.
4. **Venta reembolsable** como funciones puras, con pruebas unitarias, y `GET /reembolsos/venta/:pedidoId`.
5. **Reembolso sin nota**, con arqueo, pedido, cuotas, auditoría y sus E2E.
6. **Retiro de la ruta anterior** y del paso manual a `REFUNDED`. Las pruebas de arqueo y auditoría pasan a la ruta nueva.
7. **Anulación de un pedido cobrado** y emisión de una venta con reembolso: rechazos y E2E.
8. **Nota en el cliente de TR-FE** y `armar-nota`, con la plataforma simulada.
9. **Reembolso con nota**, reintento y nota nueva, con sus E2E.
10. **Revisión local.** Pasar `code-simplifier` sobre los archivos modificados y revisar su diff. Lint del monorepo, pruebas y compilación de los dos repos en verde.
11. **Puesta en dev**, con autorización: manifiesto PLAT, `migration:run` y backend, en ese orden. Después, en `plataforma-admin`:
    - Series de nota `BC01` y `FC01` en `PRINCIPAL`.
    - Rol `PLAT_SUPERVISOR_CAJA` para un encargado con segundo factor.
12. **Humo en dev** por la API, con autorización. Los reembolsos y las notas no se borran. Incluye el pendiente de SP-18b: imprimir y descargar un comprobante de otro día.
13. **Cierre de documentos.** Evidencia, horas reales, estado del spec, guía de ambientes y roadmap:
    - Poner las horas de SP-19 en su fila y en el total, y agregar la fila SP-19b.
    - Marcar como resueltos los pendientes de SP-15 y SP-17 sobre reembolsos y anulaciones.
    - Anotar para SP-27, SP-29 y SP-30 las series de nota y el rol del encargado.
    - Marcar en SP-18b el criterio del CI: #24 del restaurante y #130 de este repo.
14. **Commits y un PR por repo.** Confirmación antes de cada `git push`. CI en verde.

## Criterios de aceptación

Reembolso sin comprobante (E2E):

- [x] Devolver todo en efectivo responde `REGISTRADO`, baja el efectivo esperado en ese monto y deja el pedido en `REFUNDED`.
- [x] Una venta pagada con 50 en efectivo y 30 por Yape se devuelve con los mismos medios, y el arqueo muestra cada reembolso en el suyo.
- [x] Devolver 40 por Yape de esa venta responde 400 `MEDIO_NO_PERMITIDO`. Devolver los 80 en efectivo se acepta.
- [x] Devolver 1 de 3 unidades deja 2 disponibles y el pedido conserva su estado. Pedir 3 más responde 400 `CANTIDAD_NO_DISPONIBLE`.
- [x] Un reembolso por encima de lo pagado se rechaza y no guarda nada (REST-CA-151).
- [x] Sin efectivo suficiente en la caja responde 409 `EFECTIVO_INSUFICIENTE`.
- [x] Una venta de otra caja ya cerrada, y una web, se devuelven desde la caja abierta. Las ventas de la caja original no cambian.
- [x] Repetir la petición con el mismo `id` devuelve el mismo reembolso y no mueve dinero otra vez. Con otros datos responde 409.
- [x] Dos peticiones simultáneas por toda la venta registran un solo reembolso.
- [x] Si la auditoría falla, no queda reembolso, pago ni cambio en la caja.

Reembolso con comprobante (E2E con TR-FE simulado):

- [x] Una boleta aceptada devuelta completa envía la nota `01` sin líneas y guarda su número (REST-CA-157).
- [x] De una boleta de 80.00, devolver un plato de 30.00 en efectivo envía la nota `07` por 30.00 y registra la salida en la caja (REST-CA-150).
- [x] Devolver después lo que quedaba envía otra nota `07`, no `01`, y el pedido pasa a `REFUNDED`.
- [x] Una mesa con dos pedidos devuelta completa genera una sola nota, y los dos pedidos pasan a `REFUNDED`.
- [x] Un 422 `MONTO_SUPERA_SALDO` responde 409 con ese código y no mueve dinero (REST-CA-158).
- [x] Un 401 `MFA_REQUERIDA` responde 403 `SEGUNDO_FACTOR_REQUERIDO`, y un 403, `NOTA_NO_PERMITIDA`. En los dos casos la caja no cambia.
- [x] Tras un rechazo, el mismo reembolso con otro `id` se registra.
- [x] Con el comprobante `POR_EMITIR` responde 409 `COMPROBANTE_POR_EMITIR` sin llamar a TR-FE.
- [x] Con el comprobante `RECHAZADO` o `ANULADO`, se registra sin nota.

Resultado incierto:

- [x] Con TR-FE apagado, responde `EN_PROCESO`, la caja no cambia y otro reembolso de esa venta responde 409 `REEMBOLSO_EN_PROCESO`.
- [x] Si TR-FE emitió y la respuesta se perdió, el reintento guarda ese número, registra el dinero una vez y no crea otra nota.
- [x] Si la caja cerró antes de registrar el dinero, el reintento con otra caja abierta lo registra sin llamar a TR-FE.
- [x] Dos reintentos simultáneos registran el dinero una sola vez.
- [x] Un 403 en un reintento incierto deja el reembolso `EN_PROCESO`.

Nota rechazada por SUNAT:

- [x] Al pasar la nota a `RECHAZADO` en TR-FE, `GET /reembolsos/:id` lo muestra.
- [x] `POST /reembolsos/:id/nota` emite otra con clave y número nuevos, y los totales de la caja no cambian.
- [x] Con la nota aceptada o pendiente, esa ruta responde 409 `NOTA_VIGENTE`.

Pedidos, emisión y reportes:

- [x] Anular un pedido cobrado responde 409 `PEDIDO_COBRADO` por las tres rutas, con y sin comprobante. Uno sin pagos se anula como antes.
- [x] Devolver completo un pedido `CONFIRMED` repone sus cuotas y lo quita de `GET /orders/kitchen`. Uno `DELIVERED` no las repone.
- [x] `PATCH /orders/:id/status` con `refunded` responde 400.
- [x] Una venta sin comprobante devuelta en parte responde `emitible: false` y 409 `VENTA_CON_REEMBOLSO` al emitir.
- [x] `POST /pos/sessions/:id/refund` responde 404.
- [x] El Excel de una caja con una venta devuelta la muestra como «Reembolsado» y no avisa diferencia con la sesión.

Seguridad y migración:

- [x] Sin `rest.caja.reembolsar`, en modo `PERMISOS`, las cinco rutas responden 403. Con un id de otra sucursal, 404.
- [x] Cada reembolso deja en la auditoría al usuario, el motivo, la caja, los medios y el número de nota.
- [x] El log de un reembolso fallido no contiene el token, el motivo ni datos del cliente.
- [x] La reversa falla con un reembolso guardado y no cambia nada. Sin reembolsos, restaura el esquema.
- [x] `PLAT_SUPERVISOR_CAJA` tiene once permisos, y `PLAT_CAJA` sigue sin ninguno sensible.

Humo en dev (por la API, con tokens reales y emisor `SIMULADO`):

- [x] Un encargado con segundo factor devuelve un plato de una boleta, y el monitor de la plataforma muestra la nota `BC01` por ese importe.
- [x] El mismo encargado devuelve completa una factura, con nota `FC01`.
- [x] Un cajero recibe 403 en una venta con boleta, y devuelve una sin comprobante.
- [x] Con la API de la plataforma detenida, el reembolso queda `EN_PROCESO`. Al encenderla, el reintento lo registra.
- [x] El cierre de esa caja cuadra con los reembolsos hechos.
- [x] La caja actual cobra y cierra sin errores nuevos en la consola (Playwright).
- [x] «Imprimir ticket» y «Descargar PDF» funcionan con un comprobante de otro día (pendiente de SP-18b).

Cierre:

- [x] El CI de los dos PR termina en verde.
- [x] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`.

## Decisiones

Del usuario (2027-01-01):

- **Sí:** SP-19 para el backend y SP-19b para las pantallas. **No:** un solo spec ni partir por función.
- **Sí:** una venta con comprobante la reembolsa quien puede emitir la nota. **No:** que el cajero devuelva y otro emita después, ni dar el permiso a `PLAT_CAJA`.
- **Sí:** reembolso total y por platos. **No:** monto libre.
- **Sí:** anular un pedido cobrado se rechaza. **No:** que anular reembolse solo. Cocina también puede anular y movería dinero.
- **Sí:** primero la nota y después el dinero. **No:** el orden del cobro. Podría quedar dinero devuelto con una nota imposible de emitir.
- **Sí:** rol nuevo `PLAT_SUPERVISOR_CAJA`. **No:** `PLAT_ENCARGADO_FACTURACION`, que configura el emisor.
- **Sí:** sale de la caja abierta, por el mismo medio o en efectivo. **No:** solo efectivo ni solo la caja que cobró.
- **Sí:** retirar `POST /pos/sessions/:id/refund`. Una salida sin venta es un egreso de caja (SP-15b).
- **Sí:** un pedido devuelto antes de entregarse sale de cocina y repone cuotas.
- **Sí:** la nota rechazada se vuelve a emitir desde el reembolso. **No:** resolverla en el monitor, donde no quedaría enlazada.
- **Sí:** una venta con reembolsos ya no emite comprobante. **No:** emitir por lo que quedó.

Del usuario, al cerrar (2027-01-02):

- **Sí:** sin saldo por devolver, el pedido queda `REFUNDED` aunque sobren líneas. Con un descuento seguía en cocina y no admitía otro reembolso.
- **Sí:** anular un pedido ya reembolsado responde 409 `PEDIDO_COBRADO` con «El pedido ya está reembolsado».

Propuestas al redactar, para revisar antes de aprobar:

- **Sí:** nota de crédito siempre, sin comunicación de baja. Una baja tiene plazo de días y el spec 55 ya lo decidió así.
- **Sí:** `01` por defecto en una devolución completa, como pide REST-CA-157. Quien llama puede pedir `06`.
- **Sí:** reutilizar `rest.caja.reembolsar`. **No:** `rest.reembolso.registrar` ni `rest.comprobante.nota_credito` del SRS. El segundo control lo hace la plataforma.
- **Sí:** responder 403 cuando falta el segundo factor. Con un 401, el navegador repetiría la petición.
- **Sí:** el dinero devuelto vive en `payments.payments`. El evento y el reporte de medios ya existen.
- **Sí:** las notas en su propia tabla. **No:** en `payments.comprobantes`, que la pantalla de SP-18b lista como ventas.
- **Sí:** un solo reembolso `EN_PROCESO` por venta. Evita cruzar saldos con una nota sin confirmar.
- **Sí:** los pedidos devueltos aparecen en los reportes. La venta existió, y el reembolso se ve aparte.
- **Sí:** reembolsar funciona con la sucursal no operativa, igual que cobrar una mesa y cerrar la caja.
- **No:** comprobar antes si el usuario puede emitir la nota. TR-FE lo decide y, si la rechaza, nada se movió.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Sin la plataforma no se reembolsa una venta con comprobante | Es el costo de la decisión. El reembolso queda `EN_PROCESO` y se reintenta |
| Una boleta recién emitida todavía no está aceptada | TR-FE responde `ORIGEN_NO_ACEPTADO`. El envío es individual y suele tardar poco. Se mide en el humo |
| La sucursal no tiene serie de nota | El rechazo lo dice. La puesta en dev crea `BC01` y `FC01`. Se anota para SP-27 y SP-29 |
| Alguien emitió una nota en el monitor y el restaurante no lo sabe | TR-FE valida el saldo y rechaza. No se mueve dinero |
| La nota se emite y el encargado abandona el reembolso `EN_PROCESO` | `GET /reembolsos/venta/:pedidoId` lo muestra. SP-19b debe avisarlo en la caja |
| Entre la nota y el registro sale efectivo por otro lado | El esperado puede quedar negativo. El cierre lo muestra como diferencia con su nota |
| Emitir tarda cerca del límite: 8 a 9 s en dev | Un límite superado se resuelve con el reintento. Se mide en staging (SP-27) |
| Hasta SP-19b, nadie reembolsa desde una pantalla y anular una venta cobrada da error | Hoy tampoco hay pantalla. Antes del piloto deben estar los dos specs |
| `PLAT_SUPERVISOR_CAJA` solo se asigna a todo el tenant | El mismo caso de `PLAT_CAJA`. Se resuelve en SP-30 |
| El encargado no tiene segundo factor configurado | Lo configura en la plataforma antes del piloto. Se anota para SP-30 |
| Una venta exonerada por la Amazonía se devuelve en parte | TR-FE no recibe leyendas en las notas. Se consulta al contador antes del primer cliente de la zona |

## Lo que **no** entra en este spec

- Pantallas, segundo factor en el navegador, impresión y correo de la nota (SP-19b).
- PIN de supervisor (SP-23).
- Comunicación de baja.
- Notas 03, 04, 05 y 09, y notas de débito.
- Devolución por pasarela.
- Anular un reembolso.
- Reponer insumos.
- Comprobante por el resto de una venta devuelta en parte.
- Staging y producción (SP-27 y SP-29).

Cada uno, si llega, va en su propio spec.
