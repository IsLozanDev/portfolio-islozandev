# SPEC SP-17 — SazónPOS: boleta o factura electrónica al cobrar

> **Status:** Implementado
> **Depends on:** SPEC SP-03, SPEC SP-04, SPEC SP-13, SPEC SP-15, SPEC SP-16, SPEC 51, SPEC 52, SPEC 54, SPEC 56
> **Date:** 2027-01-01
> **Objective:** Que una venta cobrada emita su boleta o factura por TR-FE, por el importe exacto que se cobró, sin que un fallo de la plataforma o de SUNAT impida cobrar.

## Por qué existe este spec

Es la parte de backend de CC-09 (R2-13). El código del restaurante vive en `D:\Proyecto\_isLozanDev\restaurant`. En el monorepo cambian TR-FE, el manifiesto REST y documentos.

Estimado: 14 h. El roadmap decía 10 h, sin el cambio en TR-FE.

Horas reales: 14 h.

Lo que se encontró al leer el código y los datos de dev (2027-01-01):

- **El redondeo de TR-FE no cuadra con precios que incluyen IGV.** Recibe el valor sin IGV con 4 decimales y redondea por línea. Cinco líneas de 3 × 0.60 suman 9.00 en la caja y 9.05 en TR-FE, que responde 422 `TOTAL_NO_COINCIDE`. En una simulación con precios al azar y tasa de 18 %, falla cerca del 8 % de las ventas de 5 líneas y el 26 % de las de 12.
- Los reintentos del spec 56 van de la plataforma a SUNAT. Si la API de la plataforma no responde, el comprobante no existe ni tiene número.
- El backend del restaurante no llama hoy a ninguna API HTTP de la plataforma.
- El total de la caja lo envía el navegador y nadie lo compara con la suma de las líneas.
- La línea vendida guarda `20`, pero no si es por la Amazonía o por el producto. Las leyendas 2001 y 2002 dependen de eso.
- El pendiente del roadmap dice `PATCH`, pero la ruta es `PUT /orders/:id`. Ninguna pantalla la usa.
- En dev, `rincon-del-blady` tiene las series `B001` y `F001`. No tiene emisor y nadie tiene el rol `PLAT_CAJA`.

## Alcance

**Entra:**

- TR-FE acepta el precio con IGV en cada línea, en comprobantes y en notas.
- Cliente HTTP de TR-FE en el restaurante, con el token del usuario.
- Emisión al cobrar en caja y en mesa. La mesa da un solo comprobante con todos sus pedidos.
- Emisión posterior de una venta ya cobrada, incluido un pedido web.
- Reintento manual de lo que quedó sin emitir, sin duplicar.
- Copia local del comprobante: número, estado, advertencias y último error.
- Consulta del estado en SUNAT, a pedido.
- Leyendas 2001 y 2002.
- Permiso `rest.comprobante.emitir` y manifiesto REST 1.6.0.
- `PUT /orders/:id` deja de aceptar ítems y montos.

**Fuera de alcance (otros specs):**

- Pantallas, búsqueda de RUC y DNI, impresión y envío por correo: SP-18.
- Bloquear la factura a un RUC no activo o no habido: SP-18.
- Notas de crédito, bajas y reembolsos: SP-19.
- Certificado y emisor real del piloto: SP-20.
- Reintento automático cuando la API de la plataforma no responde.
- Serie por terminal. TR-FE usa la única activa de la sucursal.
- Ventas en dólares, operaciones gratuitas, ICBPER y descuentos.
- División de cuenta: una mesa da un comprobante.
- Validar en el servidor el precio que envía el navegador.
- Staging y producción: SP-27 y SP-29.

## Modelo de datos

### Restaurante: migración `1700000000010-comprobantes.ts`

```sql
CREATE TABLE payments.comprobantes (
  id                         uuid PRIMARY KEY,            -- también es la Idempotency-Key
  restaurant_id              uuid NOT NULL REFERENCES core.restaurants (id),
  tipo                       varchar(7)  NOT NULL,        -- CHECK: 'BOLETA' | 'FACTURA'
  estado                     varchar(26) NOT NULL DEFAULT 'POR_EMITIR',
  total                      numeric(10,2) NOT NULL,      -- CHECK: > 0
  solicitud                  jsonb NOT NULL,              -- el cuerpo exacto que se envía a TR-FE
  comprobante_plataforma_id  uuid UNIQUE,
  serie                      varchar(4),
  numero                     bigint,
  advertencias               jsonb NOT NULL DEFAULT '[]',
  resultado_incierto         boolean NOT NULL DEFAULT false,
  intentos                   integer NOT NULL DEFAULT 0,
  ultimo_intento_en          timestamptz,
  ultimo_error_codigo        varchar(60),
  ultimo_error_mensaje       varchar(500),
  estado_consultado_en       timestamptz,
  creado_por                 uuid NOT NULL REFERENCES app_auth.users (id),
  creado_en                  timestamptz NOT NULL DEFAULT now(),
  emitido_en                 timestamptz
);
CREATE INDEX ix_comprobante_por_emitir
  ON payments.comprobantes (restaurant_id, creado_en) WHERE estado = 'POR_EMITIR';

ALTER TABLE orders.orders
  ADD COLUMN comprobante_id       uuid REFERENCES payments.comprobantes (id),
  ADD COLUMN exoneracion_amazonia boolean NOT NULL DEFAULT false;
CREATE INDEX ix_pedido_comprobante ON orders.orders (comprobante_id);
```

- `estado` admite `POR_EMITIR` y los estados de TR-FE: `PENDIENTE_ENVIO`, `ENVIADO`, `ACEPTADO`, `ACEPTADO_CON_OBSERVACIONES`, `RECHAZADO` y `ANULADO`.
- Un `CHECK` exige que `POR_EMITIR` no tenga id de plataforma, serie, número ni `emitido_en`, y que los demás estados tengan los cuatro.
- `solicitud` lleva documento y nombre del cliente, como ya los lleva el pedido. No se escribe en logs, eventos ni auditoría.
- `exoneracion_amazonia` copia el parámetro de la sucursal al crear el pedido. Los pedidos anteriores quedan en `false`.
- `anon` y `authenticated` no tienen acceso. `sazonpos_app` recibe lectura y escritura por los privilegios por defecto.

**Reversa.** Falla, sin cambiar nada, si hay algún comprobante. Sin ellos, quita las columnas y la tabla.

### Plataforma

Sin migración. `fe.comprobante_linea` ya guarda valor unitario, precio unitario, valor de venta e IGV.

### Permiso

| Código | Alcance mínimo | Sensible | Roles |
|---|---|---|---|
| `rest.comprobante.emitir` | `SUCURSAL` | No | `REST_ADMIN_LOCAL`, `REST_ENCARGADO`, `REST_CAJERO` |

El manifiesto pasa a 105 permisos en 22 recursos. Para emitir, el usuario necesita además `plat.fe.emitir`, que da el rol `PLAT_CAJA`.

Eventos y parámetros nuevos: ninguno. TR-FE ya publica `cpe.emitido` y audita la emisión.

### Entorno del restaurante

`PLATAFORMA_API_URL`, obligatoria: la URL de la API con `/v1`. Solo admite `http` si el host es local.

## API

### TR-FE

Cada línea acepta `precio_unitario`, con IGV y hasta 4 decimales. Una línea lleva `valor_unitario` o `precio_unitario`, nunca los dos. Con ninguno o con ambos responde 400 `SOLICITUD_INVALIDA`. Vale para `POST /v1/fe/comprobantes` y las notas de crédito y débito.

### Restaurante

| Ruta | Permiso | Qué hace |
|---|---|---|
| `POST /pos/sessions/:id/checkout` | `rest.caja.cobrar` | Acepta `comprobante`, opcional. La respuesta agrega `comprobante` |
| `POST /tables/sessions/:id/pay` | `rest.atencion_mesa.cobrar` | Igual |
| `POST /comprobantes` | `rest.comprobante.emitir` | Emite el de una venta cobrada: `pedidoId` y los datos del comprobante |
| `POST /comprobantes/:id/reintentar` | `rest.comprobante.emitir` | Reintenta uno `POR_EMITIR`. Acepta datos corregidos, opcionales |
| `GET /comprobantes/:id` | `rest.comprobante.emitir` | Consulta el estado en TR-FE, lo guarda y lo devuelve |
| `GET /comprobantes` | `rest.comprobante.emitir` | Lista de la sucursal, paginada, con filtro por `estado` |
| `PUT /orders/:id` | Sin cambios | 400 si trae `items` o cualquier monto |

Las cuatro rutas de `/comprobantes` y el cobro de mesa funcionan con la sucursal no operativa (`@PermiteTerminar`).

Datos del comprobante:

```ts
interface ComprobanteSolicitadoDto {
  tipo: 'BOLETA' | 'FACTURA';
  adquirente?: {
    documentType: DocumentoDeCliente; // dni | foreign_card | ruc | passport
    documentNumber: string;
    fullName: string;
    email?: string;
  };
}
```

Respuesta:

```ts
interface ComprobanteDeVenta {
  id: string;
  tipo: 'BOLETA' | 'FACTURA';
  estado: EstadoDeComprobante;
  numero: string | null;           // «B001-00000124»
  comprobantePlataformaId: string | null;
  total: number;
  advertencias: { codigo: string; mensaje: string }[];
  error: { codigo: string; mensaje: string } | null;
  actualizado: boolean;            // false si no se pudo consultar a TR-FE
}
```

Errores **antes de cobrar**. La venta no se guarda:

| Código | HTTP | Cuándo |
|---|---|---|
| `FACTURA_REQUIERE_RUC` | 400 | Factura sin un RUC con dígito verificador válido |
| `BOLETA_REQUIERE_ADQUIRENTE` | 400 | Boleta sobre el umbral sin documento y nombre |
| `DOCUMENTO_INVALIDO` | 400 | DNI sin 8 dígitos, o RUC, carné o pasaporte con formato incorrecto |
| `LINEAS_NO_CUADRAN` | 400 | Las líneas no suman el total cobrado |
| `MONEDA_NO_FACTURABLE` | 400 | La moneda de la sucursal no es PEN |
| `VENTA_SIN_IMPORTE` | 400 | El total es 0 |

`POST /comprobantes` y el reintento responden además:

| Código | HTTP | Cuándo |
|---|---|---|
| `VENTA_NO_COBRADA` | 409 | El pedido está anulado o sus pagos no cubren el total |
| `VENTA_CON_COMPROBANTE` | 409 | La venta ya tiene uno, en cualquier estado |
| `COMPROBANTE_YA_EMITIDO` | 409 | Se reintenta uno que ya tiene número |
| `EMISION_EN_CURSO` | 409 | Hubo un intento hace menos de 30 s y no se sabe su resultado |
| `CORRECCION_NO_PERMITIDA` | 409 | Llegan datos corregidos y el resultado anterior es incierto |

Un pedido o comprobante de otra sucursal responde 404.

## Archivos

Restaurante, `backend/src/`:

```
migrations/1700000000010-comprobantes.ts                             nuevo
config/entorno.ts                                                    cambia
plataforma/facturacion/facturacion.cliente.ts (y .spec.ts)           nuevos
plataforma/facturacion/facturacion.module.ts                         nuevo
plataforma/sesion/token-de-sesion.decorator.ts                       nuevo
plataforma/parametros/parametros.service.ts                          cambia (umbral de boleta)
modules/comprobantes/comprobantes.{module,controller,service}.ts     nuevos
modules/comprobantes/armar-solicitud.ts (y .spec.ts)                 nuevos
modules/comprobantes/validar-adquirente.ts (y .spec.ts)              nuevos
modules/comprobantes/comprobante-de-venta.ts                         nuevo (respuesta)
modules/comprobantes/dto/comprobante.dto.ts                          nuevo
modules/comprobantes/entities/comprobante.entity.ts                  nuevo
modules/pos/{pos-checkout.service,pos.controller,pos.module,dto/pos.dto}.ts      cambian
modules/tables/services/table-sessions.service.ts                    cambia
modules/tables/{controllers/table-sessions.controller,dto/table-session.dto,tables.module}.ts   cambian
modules/orders/{entities/order.entity,dto/update-order.dto,services/order.service}.ts           cambian
app.module.ts, ../.env.example                                       cambian
```

Pruebas, `backend/test/`: `comprobantes.e2e-spec.ts` y `facturacion-simulada.ts` (nuevas), y `plataforma-minima.sql`.

Monorepo:

```
libs/plataforma/comprobantes/src/domain/comprobante/{dinero,linea-comprobante}.ts          cambian
libs/plataforma/comprobantes/src/application/{solicitud-emision,solicitud-nota}.ts         cambian
libs/plataforma/comprobantes/src/application/ports/comprobante.port.ts                     cambia
libs/plataforma/comprobantes/src/interface/{comprobantes.controller,comprobantes.dto}.ts   cambian
libs/plataforma/comprobantes/test/                                                         cambia
libs/plataforma/seguridad/manifiesto/rest.manifiesto.json                                  1.5.0 → 1.6.0
libs/plataforma/seguridad/test/manifiesto-rest.spec.ts, apps/api/test/manifiesto.cli.spec.ts
docs/roadmap-sazonpos.md, docs/spec-context/sazonpos/README.md
docs/ops/supabase-ambientes.md, docs/ops/contrato-bd-producto.md
```

## Comportamiento

### Línea con precio en TR-FE

```
importe        = redondear2(cantidad × precio_unitario)
valor de venta = redondear2(importe / (1 + tasa))      si es gravada; si no, el importe
IGV            = importe − valor de venta              si es gravada; si no, 0
valor unitario = redondear4(precio_unitario / (1 + tasa))
```

- La suma de las líneas es siempre el importe cobrado.
- Con `valor_unitario`, el cálculo no cambia.
- El precio entra en la huella de idempotencia solo si se envió. Las solicitudes anteriores conservan la suya.

### Solicitud

- Una línea por ítem vendido, con su nombre, `unidadSunat`, `afectacionIgv` y precio con IGV.
- Un pedido con costo de envío agrega la línea «Delivery», en `NIU`. Su afectación es `20` si el pedido tiene `exoneracion_amazonia`; si no, `10`.
- Una línea con precio 0 no va en el comprobante.
- Leyendas: solo cuentan los pedidos con `exoneracion_amazonia`. `2001` si alguna línea `20` es `NIU`, y `2002` si alguna es `ZZ`.
- El táper de una mesa usa la exoneración de su pedido, no el parámetro del momento.
- `forma_pago` es `CONTADO`, `moneda` es `PEN`, `total_esperado` es lo cobrado y `origen` es `REST` con el id del comprobante local.
- La empresa sale de `contexto_sucursal`. No se envía serie.

Adquirente:

- **Caja:** si no se envía, es el cliente de la venta, que ya es obligatorio.
- **Mesa y pedido web:** si no se envía, la boleta va a «Clientes varios» hasta el umbral.
- El umbral sale de `plat.fe.boleta_monto_identificacion`, con `contrato_rest.parametro`.

### Emisión

1. Valida los datos del comprobante antes de cobrar.
2. En la transacción del cobro guarda el comprobante `POR_EMITIR` y lo enlaza con sus pedidos.
3. Fuera de la transacción, marca `resultado_incierto`, suma un intento y llama a TR-FE. El límite de espera es 10 s.
4. Guarda el resultado:

| Respuesta de TR-FE | Estado | ¿Incierto? |
|---|---|---|
| 200 o 201 | El que devuelve, con serie, número y advertencias | No |
| 400, 409 o 422 con `codigo` | `POR_EMITIR`, con su código y mensaje | No: no se emitió |
| Otro 4xx (401, 403, 429…) | `POR_EMITIR`, con su código y mensaje | Conserva la duda que hubiera de un intento anterior |
| 5xx, corte, límite de espera o cuerpo ilegible | `POR_EMITIR`, con `PLATAFORMA_NO_DISPONIBLE` | Sí |

- El cobro responde 200 en todos los casos. Ningún error de este paso llega a la caja como fallo del cobro.
- El reintento usa la misma clave y la misma `solicitud`. Si TR-FE ya lo había emitido, devuelve el mismo número.
- Una corrección reemplaza tipo y adquirente, y vuelve a armar la solicitud. No se admite con resultado incierto: el comprobante puede existir. Ese rechazo va antes que `EMISION_EN_CURSO`, porque esperar no lo resuelve.
- El intento se reserva con la fila bloqueada. Dos reintentos simultáneos no envían a la vez.
- La llamada lleva el token de la petición, `X-Sucursal-Id` e `Idempotency-Key`. El token no se guarda ni se registra.
- El log de un fallo lleva el id del comprobante, el código y el tiempo. No lleva datos del cliente.

### Venta posterior

- Un pedido está cobrado si no está anulado y sus pagos `COMPLETED` cubren su total.
- Si el pedido es de una mesa, el comprobante incluye todos sus pedidos sin anular. La mesa debe estar cerrada.
- Los pedidos se bloquean al enlazarlos. Dos emisiones simultáneas de la misma venta dejan un solo comprobante.

### Estado en SUNAT

- `GET /comprobantes/:id` consulta a TR-FE si el comprobante ya tiene id de plataforma.
- Si la consulta falla, responde 200 con la copia local y `actualizado: false`.
- La lista no consulta a TR-FE.

## RF y RNF

| ID | Cobertura |
|---|---|
| REST-RF-067 | Boleta al cobrar, con umbral. Impresión y DNI: SP-18 |
| REST-RF-068 | Factura con RUC válido. Consulta y bloqueo: SP-18 |
| REST-RF-070 | La venta se cobra sin SUNAT. Reenvío y alerta de plazo son del spec 56 |
| REST-RF-005 | Usa las series de la sucursal. La serie por terminal no se cubre |
| TR-RF-053 a 056 | Línea con precio que incluye IGV |
| REST-RN-001, 028 y TR-RN-021 | Umbral, numeración de TR-FE y redondeo |

Criterios del SRS: REST-CA-152, 153, 155 y 159. REST-CA-154 y 156 son de SP-18.

RNF propios: RNF-001 (desempeño), 007 (degradación), 008 (idempotencia), 010 (aislamiento), 011 (secretos), 025 (cobertura) y 026 (logs sin datos personales).

## Plan de implementación

Rama del restaurante: `cc/SP-17-cc09-fe-emision-caja`. Los commits y los PR van al final.

1. **Precio con IGV en el dominio de TR-FE**, con sus pruebas. Nadie lo envía todavía.
2. **Precio en la API de TR-FE**, en comprobantes y notas, con la huella y OpenAPI.
3. **Manifiesto REST 1.6.0** y sus pruebas.
4. **Migración del restaurante** con reversa y entidades. Los pedidos nuevos guardan `exoneracion_amazonia`.
5. **Cierre de `PUT /orders/:id`** a ítems y montos.
6. **Solicitud y validaciones** como funciones puras, con pruebas unitarias.
7. **Cliente de TR-FE** y `PLATAFORMA_API_URL`, probado contra un servidor HTTP local simulado.
8. **Emisión, reintento, consulta y lista** en `/comprobantes`, con sus E2E.
9. **Cobro en caja y en mesa** con comprobante, con sus E2E.
10. **Revisión local.** Pasar `code-simplifier` sobre los archivos modificados y revisar su diff. Lint, pruebas y compilación en verde.
11. **Prueba en la beta de SUNAT** de una boleta con precios que incluyen IGV, con `sunat-beta.humo.spec.ts`.
12. **Puesta en dev**, con autorización: API y worker, manifiesto, `migration:run` y backend, en ese orden. Después, en `plataforma-admin`:
    - Emisor `SIMULADO` verificado para `rincon-del-blady`.
    - Rol `PLAT_CAJA` para el cajero.
13. **Humo en dev**, con autorización. Las ventas y los comprobantes no se borran.
14. **Cierre de documentos.** Evidencia, horas reales, estado del spec, guía de ambientes y roadmap:
    - Marcar como resuelto el pendiente de `PATCH`, que era `PUT`.
    - Anotar para SP-18 el bloqueo por RUC, la boleta por defecto y el aviso de comprobantes por emitir.
    - Anotar para SP-19 la anulación de una venta con comprobante.
    - Anotar para SP-27 y SP-30 `PLATAFORMA_API_URL` y el rol `PLAT_CAJA`.
15. **Commits y un PR por repo.** Confirmación antes de cada `git push`. CI en verde.

## Criterios de aceptación

TR-FE:

- [x] Cinco líneas gravadas de 3 × 0.60 con `precio_unitario` y tasa de 18 % dan total 9.00, y cada una, valor 1.53 e IGV 0.27.
- [x] En 10 000 ventas generadas con las tasas de 18 %, 15 % y 10,5 %, el total es siempre el importe cobrado.
- [x] Una línea exonerada con `precio_unitario` 50 guarda valor de venta 50 e IGV 0.
- [x] Una línea con los dos importes, o con ninguno, responde 400 y no consume número.
- [x] Una solicitud con `valor_unitario` da los mismos montos y la misma huella que antes.
- [x] Una nota de crédito parcial acepta `precio_unitario` y su total es exacto.
- [x] La beta de SUNAT acepta una boleta con esas líneas. Sin observaciones.

Cobro (E2E con TR-FE simulado):

- [x] Cobrar en caja con `BOLETA` responde 200 con el número, y el pedido queda enlazado.
- [x] Cobrar sin `comprobante` responde lo mismo que antes y no llama a TR-FE.
- [x] Una mesa con dos pedidos y un táper genera un comprobante con todas las líneas y el total pagado.
- [x] Una factura con DNI, o con un RUC de dígito incorrecto, responde 400 y no guarda la venta.
- [x] Una boleta de mesa de 700.00 sin adquirente se emite. Con 700.01 responde 400 y la mesa sigue abierta.
- [x] Un total de caja que no suma las líneas responde 400 `LINEAS_NO_CUADRAN` si se pide comprobante.
- [x] Con TR-FE apagado, el cobro responde 200, los pagos quedan guardados y el comprobante queda `POR_EMITIR`.
- [x] Con TR-FE sin responder, el cobro termina en menos de 12 s.
- [x] Un 409 `EMISOR_NO_HABILITADO` o un 403 de TR-FE no impide cobrar, y el código queda guardado.

Reintento y emisión posterior:

- [x] Si TR-FE emitió pero la respuesta se perdió, el reintento devuelve ese número y no crea otro.
- [x] Tras un 422, el reintento con datos corregidos emite.
- [x] Tras un resultado incierto, enviar datos corregidos responde 409 `CORRECCION_NO_PERMITIDA`.
- [x] Dos reintentos simultáneos llaman a TR-FE una sola vez; el otro responde 409.
- [x] Un pedido web entregado y cobrado se factura, con la línea «Delivery» si tuvo costo.
- [x] Un pedido sin cobrar o anulado responde 409 `VENTA_NO_COBRADA`.
- [x] Una venta con comprobante responde 409 `VENTA_CON_COMPROBANTE`, también con dos peticiones a la vez.
- [x] Un comprobante de otra sucursal responde 404, al consultarlo y al reintentarlo.
- [x] Sin `rest.comprobante.emitir`, en modo `PERMISOS`, las cuatro rutas responden 403.

Estado, leyendas y pedidos:

- [x] Al pasar a `ACEPTADO` en TR-FE, `GET /comprobantes/:id` lo devuelve y lo guarda.
- [x] Con TR-FE apagado, esa ruta responde 200 con `actualizado: false`.
- [x] Una venta con la exoneración activa envía `2001`, `2002` o ambas, según las unidades de sus líneas.
- [x] Un producto exonerado vendido sin la exoneración activa no envía leyendas.
- [x] `PUT /orders/:id` con `items` o `taxAmount` responde 400. Con `notes`, guarda.

Migración y seguridad:

- [x] La reversa falla con un comprobante guardado y no cambia nada. Sin comprobantes, restaura el esquema.
- [x] El manifiesto 1.6.0 tiene 105 permisos en 22 recursos.
- [x] El backend no arranca sin `PLATAFORMA_API_URL`, ni con `http` hacia un host remoto.
- [x] En un cobro con error, el log no contiene el token, el documento ni el nombre del cliente.

Humo en dev (por la API, con el token de un cajero real):

- [x] Una venta de caja con boleta obtiene el número siguiente de `B001`, y el monitor de la plataforma la muestra aceptada por el total cobrado.
- [x] Una mesa con factura a un RUC obtiene número de `F001`.
- [x] Con la API de la plataforma detenida, la venta se cobra. Al encenderla, el reintento obtiene número.
- [x] La pantalla actual de caja cobra sin comprobante y sin errores en la consola (Playwright).

Cierre:

- [x] El CI de los dos PR termina en verde (#22 de `project-restaurant` y #128).
- [x] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`.

## Decisiones

Del usuario (2027-01-01):

- **Sí:** TR-FE acepta el precio con IGV, en este spec. **No:** un spec aparte ni aceptar céntimos de diferencia.
- **Sí:** reintenta un usuario con sesión. **No:** un proceso automático. Exigiría una credencial de servicio en la plataforma.
- **Sí:** sin `comprobante` en el cobro, no se emite. SP-18 lo enviará siempre, con boleta por defecto.
- **Sí:** caja y mesa al cobrar, y pedido web a pedido.
- **Sí:** guardar la advertencia de un RUC no activo o no habido. SP-18 lo bloquea antes de cobrar (REST-RN-002).
- **Sí:** rechazar ítems y montos al editar un pedido. **No:** retirar la ruta ni recalcular.
- **Sí:** consultar el estado a pedido. **No:** una función nueva en `contrato_rest`.
- **Sí:** permiso nuevo `rest.comprobante.emitir`.

Propuestas al redactar, para revisar antes de aprobar:

- **Sí:** la clave de idempotencia es el id del comprobante local. El roadmap decía el id de la venta, pero una mesa tiene varios pedidos.
- **Sí:** guardar la solicitud exacta. Un reintento con otro contenido daría `IDEMPOTENCIA_CONFLICTO`.
- **Sí:** validar antes de cobrar lo que se puede saber sin llamar a la plataforma. Corregirlo después, con el cliente ya ido, es difícil.
- **Sí:** emitir al cobrar solo pide el permiso de cobrar. El nuevo es para las rutas de `/comprobantes`. TR-FE exige el suyo en los dos casos.
- **Sí:** `comprobante_id` en el pedido. **No:** una tabla intermedia. Un pedido tiene un comprobante.
- **Sí:** la exoneración se guarda en el pedido, no en la línea. En un local exonerado, la leyenda también alcanza a un producto exonerado de por sí.
- **Sí:** el precio con IGV también en las notas. SP-19 tendría el mismo problema de redondeo.
- **Sí:** esperar a TR-FE hasta 10 s en el cobro. La caja necesita el número para imprimir.
- **Sí:** `PLATAFORMA_API_URL` obligatoria. Sin ella, todos los comprobantes quedarían por emitir sin que nadie lo note.
- **Sí:** emisor `SIMULADO` en el humo de dev. La aceptación de SUNAT se prueba aparte, en la beta.

Precisiones de la implementación (2027-01-01):

- Un 401, 403 o 429 sale antes de que TR-FE busque la clave. No descarta que un intento anterior sí emitiera, así que no levanta la duda.
- El reintento recibe los datos corregidos en `correccion`, con la misma forma que `comprobante`.
- En la emisión posterior y en la corrección, sin adquirente se usa el cliente de la venta si el pedido guarda su documento.
- El carné de extranjería se valida como 6 a 12 letras o números. Es un formato supuesto, por confirmar con el contador.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Un comprobante queda por emitir y nadie lo reintenta | La lista filtra por estado. SP-18 debe mostrar el aviso en la caja |
| Un reintento de otro día sale con la fecha de ese día, no la de la venta | TR-FE fecha al emitir. El aviso de SP-18 reduce la demora. Se consulta al contador |
| SUNAT observa el valor unitario de 4 decimales frente al valor de venta | Se prueba en la beta antes de la puesta en dev |
| Se anula una venta que ya tiene comprobante | SP-17 no lo impide ni emite nota. Se resuelve en SP-19, antes del piloto |
| El cajero no tiene `PLAT_CAJA` | La venta se cobra y el error guardado dice `SIN_PERMISO`. Se asigna en la puesta en dev y en SP-30 |
| Una mesa abierta antes del despliegue en un local exonerado guarda `exoneracion_amazonia = false` | Su táper sale gravado. Se despliega con las mesas cerradas |
| La plataforma lenta demora cada cobro | Límite de 10 s. En el humo, con la API local y la base en `us-west-2`, emitir tardó 8,2 y 8,8 s: queda cerca. Se vuelve a medir en staging (SP-27) |
| `PLAT_CAJA` solo se asigna a todo el tenant: `plat.fe.emitir` tiene alcance mínimo `TENANT` | Con varias sucursales, un cajero puede emitir por otra si llama a la plataforma. Se resuelve antes del piloto (SP-30) |
| Las líneas en 0 quedan fuera del comprobante | Una entrega gratuita se declara de otra forma y TR-FE no la soporta. Se trata con las cortesías, en SP-24 |
| El IGV del pedido difiere en céntimos del IGV del comprobante | El total coincide. El dato tributario es el del comprobante |
| El restaurante se despliega antes que TR-FE y envía un campo que no conoce | El plan fija el orden. TR-FE respondería 400 y la venta quedaría por emitir |

## Lo que **no** entra en este spec

- Pantallas, consulta de RUC y DNI, impresión y correo (SP-18).
- Bloqueo por estado o condición del RUC (SP-18).
- Notas de crédito, bajas y reembolsos (SP-19).
- Emisor real y certificado (SP-20).
- Reintento automático con credencial de servicio.
- Serie por terminal.
- Dólares, gratuitas, ICBPER, descuentos y división de cuenta.
- Precio validado en el servidor.
- Staging y producción (SP-27 y SP-29).

Cada uno, si llega, va en su propio spec.
