# SPEC SP-18 — SazónPOS: elegir boleta o factura al cobrar

> **Status:** Implementado
> **Depends on:** SPEC SP-12b, SPEC SP-13, SPEC SP-15, SPEC SP-17, SPEC 28, SPEC 53, SPEC 59
> **Date:** 2027-01-01
> **Objective:** Que el cajero cobre en caja o en mesa con boleta o factura, imprima el ticket y resuelva los comprobantes que quedaron por emitir, sin salir de la caja.

## Por qué existe este spec

Es la parte de pantalla de CC-09. SP-17 dejó la emisión en el backend y ninguna pantalla la usa. El código vive en `D:\Proyecto\_isLozanDev\restaurant`. En el monorepo cambian el manifiesto REST, sus pruebas y documentos.

Estimado: 12 h. El roadmap decía 8 h para todo CC-09 en pantalla. El usuario lo partió en SP-18 y SP-18b.

Horas reales: 11 h.

Lo que se encontró al leer el código (2027-01-01):

- La caja exige documento, nombre y teléfono en toda venta. `PosCheckoutDto` también. REST-CA-152 pide boleta sin documento.
- El restaurante no consulta RUC ni DNI en la plataforma. Solo busca entre sus propios clientes.
- «Imprimir ticket» muestra «función próximamente».
- Al cobrar una mesa, el diálogo se cierra y no muestra ningún resultado.
- Los dos diálogos de cobro se pueden cerrar mientras la petición está en curso. Con emisión, en dev tardó 14,7 s en caja y 29,2 s en mesa.
- Sin emisor habilitado, enviar siempre el comprobante dejaría cada venta `POR_EMITIR`.
- `GET /comprobantes` no dice de qué pedido es cada uno ni si admite corrección.
- Si `RestaurantConfigService` no carga, usa valores por defecto sin avisar.
- `PLAT_CAJA` ya trae `plat.identidad.consultar` y `plat.fe.pdf`. No trae `plat.fe.monitorear`.
- Este frontend es Angular 19 con Tailwind 3. No usa `shared/ui` ni tiene tema oscuro.

## Alcance

**Entra:**

- Parámetro `rest.comprobante.emitir_al_cobrar` por sucursal, apagado por defecto, y manifiesto REST 1.7.0.
- Boleta o factura al cobrar en caja y en mesa. Boleta por defecto.
- Cliente opcional en la caja, salvo en delivery.
- Búsqueda de RUC y DNI en TR-IDN, por el backend del restaurante.
- Bloqueo de la factura a un RUC que no esté ACTIVO y HABIDO, en pantalla y en el backend.
- Correo opcional del cliente. La plataforma le envía el PDF y el XML cuando SUNAT acepta.
- Resultado del comprobante después de cobrar e impresión del ticket de 80 mm desde el navegador.
- Contador de comprobantes por emitir y panel para reintentar o corregir.

**Fuera de alcance (otros specs):**

- Pantalla Comprobantes, con filtros, reimpresión y estado en SUNAT: SP-18b.
- Reenvío por correo, emisión posterior de un pedido web y enlace al monitor: SP-18b.
- Descarga de XML y CDR: siguen en el monitor de la plataforma. Su enlace es de SP-18b.
- Envío por WhatsApp (REST-CA-163).
- Notas de crédito, bajas y reembolsos: SP-19.
- Impresión directa en la ticketera y cajón: SP-22.
- Ticket de venta sin comprobante. El botón actual no cambia con el parámetro apagado.
- Aviso de pendientes al cerrar la caja.
- Guardar la dirección fiscal del RUC en el cliente.
- Reducir el tiempo de emisión: se mide en SP-27.
- Staging y producción: SP-27 y SP-29.

## Modelo de datos

Sin tablas ni migraciones. Se reutilizan `payments.comprobantes` y `orders.orders` de SP-17.

### Parámetro

| Código | Tipo | Defecto | Alcance máximo |
|---|---|---|---|
| `rest.comprobante.emitir_al_cobrar` | `BOOLEANO` | `false` | `SUCURSAL` |

- Se puede declarar en la cuenta o en la empresa; la sucursal hereda. Se edita en `plataforma-admin`, Parámetros.
- El manifiesto pasa a 1.7.0 con 6 parámetros. Siguen 105 permisos en 22 recursos.

Permisos, eventos y auditoría nuevos: ninguno. TR-IDN registra cada consulta en su bitácora.

### Pedido de caja

- Con cliente, guarda lo mismo que hoy.
- Sin cliente y con adquirente, guarda su nombre y su documento en `customer_name` y `customer_info`. No registra un cliente.
- Sin ninguno de los dos, `customer_name` queda en nulo.

## API del restaurante

| Ruta | Permiso | Qué hace |
|---|---|---|
| `GET /comprobantes/identidad/:tipo/:numero` | `rest.comprobante.emitir` | Nueva. Consulta un `dni` o `ruc` en TR-IDN |
| `GET /comprobantes/:id/ticket` | `rest.comprobante.emitir` | Nueva. Devuelve el PDF de 80 mm |
| `POST /pos/sessions/:id/checkout` | Sin cambios | `customer` pasa a opcional, salvo en delivery |
| `POST /tables/sessions/:id/pay` | Sin cambios | Exige `comprobante` con el parámetro encendido |
| `POST /comprobantes` y `POST /comprobantes/:id/reintentar` | Sin cambios | Comprueban el RUC de una factura |
| `GET /comprobantes` y demás respuestas | Sin cambios | `ComprobanteDeVenta` agrega tres campos |
| `GET /public/restaurant/:id` | Pública | Agrega `emitirAlCobrar` y `umbralDeBoleta` |

Las dos rutas nuevas llevan `@PermiteTerminar`.

```ts
interface IdentidadConsultada {
  resultado: 'ENCONTRADO' | 'NO_ENCONTRADO' | 'NO_DISPONIBLE';
  nombre: string | null;          // nombres y apellidos, o razón social
  direccionFiscal: string | null; // solo RUC
  aptoParaFactura: boolean;       // false en un DNI
  motivoNoApto: string | null;    // «Condición NO HABIDO»
}

// Campos nuevos de ComprobanteDeVenta
pedidos: string[];    // números de pedido, en orden
creadoEn: string;     // ISO 8601
corregible: boolean;  // POR_EMITIR y sin resultado incierto
```

- `NO_DISPONIBLE` reúne la caída del proveedor, la cuota agotada, el límite de espera y la falta de permiso en la plataforma. La ruta responde 200.
- Un número con formato incorrecto responde 400 `DOCUMENTO_INVALIDO` y no llama a la plataforma.
- La llamada a TR-IDN lleva `motivo=EMISION_COMPROBANTE`, `producto=REST`, el token del usuario y `X-Sucursal-Id`. Su límite de espera es 10 s, igual que el de la emisión.

Errores nuevos **antes de cobrar**. La venta no se guarda:

| Código | HTTP | Cuándo |
|---|---|---|
| `RUC_NO_APTO` | 400 | El RUC no está ACTIVO y HABIDO, o no figura en el padrón. El mensaje dice el motivo |
| `CLIENTE_REQUERIDO` | 400 | Delivery sin `customer` |
| `COMPROBANTE_REQUERIDO` | 400 | Parámetro encendido, moneda PEN, total mayor que 0 y cobro sin `comprobante` |

Errores del ticket:

| Código | HTTP | Cuándo |
|---|---|---|
| `COMPROBANTE_SIN_NUMERO` | 409 | Está `POR_EMITIR` |
| El de la plataforma, como `COMPROBANTE_RECHAZADO` | 409 | La plataforma rechaza la solicitud |
| `PLATAFORMA_NO_DISPONIBLE` | 503 | No responde en 20 s |

Un comprobante de otra sucursal responde 404.

## Archivos

Restaurante, `backend/src/`:

```
plataforma/identidad/identidad.cliente.ts (y .spec.ts), identidad.module.ts       nuevos
plataforma/facturacion/facturacion.cliente.ts (y .spec.ts)                       cambian (ticket)
plataforma/parametros/parametros.service.ts (y .spec.ts)                         cambian
modules/comprobantes/verificar-ruc.service.ts (y .spec.ts)                       nuevos
modules/comprobantes/{comprobantes.controller,comprobantes.service,comprobantes.module,comprobante-de-venta}.ts   cambian
modules/pos/{pos-checkout.service,dto/pos.dto}.ts                                cambian
modules/tables/services/table-sessions.service.ts                                cambia
modules/core/{controllers/public-restaurant.controller,services/restaurant.service,entities/restaurant.entity}.ts   cambian
```

Pruebas, `backend/test/`: `comprobantes.e2e-spec.ts`, `facturacion-simulada.ts` (suma identidad y ticket) y `plataforma-minima.sql`.

Restaurante, `restaurant-frontend/src/app/`:

```
shared/models/comprobante.model.ts                                   nuevo
shared/services/comprobantes.service.ts (y .spec.ts)                 nuevos
core/documento-de-cliente.ts (y .spec.ts)                            cambia (validación de DNI y RUC)
features/pos/components/pos-comprobante/                             nuevo: tipo, documento, nombre y correo
features/pos/components/pos-contacto/                                nuevo: teléfono, dirección y mesa
features/pos/components/pos-comprobante-emitido/                     nuevo: resultado, imprimir y reintentar
features/pos/dialogs/pos-comprobantes-por-emitir/                    nuevo: panel de pendientes
features/pos/dialogs/pos-payment-modal/                              cambia
features/pos/components/{pos-tables,pos-sales}/                      cambian
features/pos/pos.component.{ts,html}                                 cambian (contador)
shared/models/pos.model.ts, shared/services/{pos.service,restaurant-config.service}.ts   cambian
```

`pos-customer-form` no cambia: lo usa la caja con el parámetro apagado.

Monorepo:

```
libs/plataforma/seguridad/manifiesto/rest.manifiesto.json            1.6.0 → 1.7.0
libs/plataforma/seguridad/test/manifiesto-rest.spec.ts               versión y conteo
libs/plataforma/parametros/test/manifiesto-rest.spec.ts              parámetro nuevo
apps/api/test/manifiesto.cli.spec.ts                                 versión
docs/roadmap-sazonpos.md, docs/spec-context/sazonpos/README.md, docs/ops/supabase-ambientes.md
specs/SazonPOS/SP-17-cc09-fe-emision-caja.md                         cierre pendiente del CI
```

## Comportamiento

### Cuándo se pide el comprobante

- Se pide con el parámetro encendido, moneda PEN y total mayor que 0.
- Con el parámetro apagado, la caja y la mesa cobran como hoy, con las mismas pantallas.
- Ante `COMPROBANTE_REQUERIDO`, la pantalla vuelve a cargar la configuración y muestra el selector. Cubre una caja abierta antes de encender el parámetro.

### Datos del comprobante

`pos-comprobante` recibe el total y entrega la solicitud lista, o nulo mientras falte algo. Lo usan la caja, la mesa y la corrección.

- **Boleta:** es la opción inicial. Hasta el umbral, el documento es opcional y la pantalla dice «Sin datos: sale a Clientes varios».
- **Boleta sobre el umbral:** exige documento y nombre, e indica el importe del umbral.
- **Factura:** fija el documento en RUC y exige razón social.
- Un documento a medio escribir bloquea el cobro. Borrarlo vuelve a la boleta sin datos.
- El correo aparece al completar un documento válido. «cliente@correo» no se acepta.
- En la mesa, el total incluye el táper. Si al agregarlo se supera el umbral, se piden los datos.

Datos de contacto, solo en la caja:

- **Delivery:** documento, nombre, teléfono y dirección, como hoy.
- **Mesa y para llevar:** el teléfono es opcional. Con documento, nombre y teléfono se envía `customer` y se registra o reutiliza el cliente. Sin teléfono, solo se envía el adquirente.

### Búsqueda

La pantalla busca al completar 8 dígitos de un DNI o 11 de un RUC con dígito verificador correcto:

1. En los clientes del restaurante, como hoy. De ahí salen el teléfono y la dirección.
2. En TR-IDN, siempre si es una factura. En una boleta, solo si el paso 1 no encontró a nadie.

El carné de extranjería y el pasaporte no se consultan: el nombre se escribe.

| Resultado | Boleta | Factura |
|---|---|---|
| `ENCONTRADO` y apto | Completa el nombre, editable | Completa la razón social, no editable |
| `ENCONTRADO` y no apto | Completa el nombre | Muestra el motivo y bloquea el cobro |
| `NO_ENCONTRADO` | Nombre a mano | «El RUC no figura en SUNAT». Bloquea el cobro |
| `NO_DISPONIBLE` | Nombre a mano | «No se pudo verificar el RUC». Razón social a mano y deja cobrar |

Cambiar de número o de tipo descarta la respuesta anterior, aunque llegue tarde.

### Comprobación en el backend

`verificar-ruc.service.ts` actúa en toda factura: al cobrar, en la emisión posterior y en la corrección.

1. Valida primero lo que no necesita a la plataforma: formato, umbral y suma de líneas.
2. Consulta el RUC fuera de la transacción.
3. Si no es apto o no figura, responde `RUC_NO_APTO`.
4. Si es apto, la factura usa la razón social consultada, no la enviada.
5. Si la consulta no está disponible, sigue con la razón social enviada. Deja un aviso en el log, sin el RUC ni el nombre.

Un reintento sin corrección no vuelve a consultar: la solicitud guardada no cambia.

### Cobro y resultado

- Mientras se cobra, el diálogo no se cierra con la «X», con Escape ni con un clic fuera. El botón dice «Cobrando y emitiendo…».
- La caja muestra el resultado en «¡Venta registrada!».
- La mesa muestra un diálogo «Mesa cobrada» con el comprobante y, si los hay, los pedidos sin entregar.

| Estado | Qué muestra | Acciones |
|---|---|---|
| Con número | «Boleta B001-00000124» y «Enviada a SUNAT». Con las advertencias, si hay | Imprimir |
| `POR_EMITIR` | «La venta está cobrada. El comprobante quedó por emitir» y el motivo | Reintentar |
| `RECHAZADO` | «SUNAT rechazó el comprobante» | Ninguna |

### Impresión

- «Imprimir» pide el ticket, lo carga en un `iframe` oculto y abre el diálogo de impresión del navegador.
- Si el navegador no deja imprimir desde el `iframe`, abre el PDF en otra pestaña.
- Mientras llega, el botón queda deshabilitado. Un error se muestra y permite volver a intentar.
- La URL temporal del PDF se libera al cerrar el diálogo.

### Comprobantes por emitir

- El contador va en la barra de pestañas de la caja, visible en Caja y en Mesas. Aparece solo si hay pendientes y el usuario tiene `rest.comprobante.emitir`.
- Se actualiza al entrar, al cambiar de pestaña, después de cada cobro y después de cada acción del panel. No hay consulta periódica.
- El panel lista los de la sucursal, del más reciente al más antiguo, de 20 en 20: pedidos, fecha, tipo, total y motivo.
- «Reintentar» está siempre. «Corregir datos» aparece solo si `corregible`, y abre `pos-comprobante` con el total de la venta.
- El formulario de corrección empieza vacío: la API no devuelve los datos del cliente.
- Al obtener número, la fila muestra el resultado con «Imprimir» hasta cerrar el panel.
- Ante `EMISION_EN_CURSO`, muestra el mensaje del backend y conserva la fila.

## RF y RNF

| ID | Cobertura |
|---|---|
| REST-RF-067 | Elección de boleta, umbral, DNI consultado e impresión |
| REST-RF-068 | Factura con RUC consultado, bloqueo y correo |
| REST-RF-070 | Aviso y reintento de lo que quedó sin emitir |
| REST-RF-071 | No se cubre: SP-18b |
| REST-RF-072 | Correo al emitir. Reenvío: SP-18b. WhatsApp: sin spec |
| REST-RN-001 y 002 | Umbral y RUC ACTIVO y HABIDO |

Criterios del SRS: REST-CA-152 a 156 y 164.

RNF propios: RNF-001 (desempeño), 007 (degradación), 010 (aislamiento), 011 (secretos), 025 (cobertura) y 026 (logs sin datos personales).

Las reglas de diseño del monorepo (`shared/ui`, tokens, tema oscuro) no aplican a este repo. Los diálogos siguen el estilo de `pos-movimientos-modal`. Se verifica en tema claro, a 1280 y a 600 px.

## Plan de implementación

Rama del restaurante: `cc/SP-18-cc09-fe-caja-ui`. Los commits y los PR van al final.

1. **Manifiesto REST 1.7.0** y sus pruebas. Nadie lee el parámetro todavía.
2. **Parámetro y umbral** en `ParametrosService` y en `GET /public/restaurant/:id`.
3. **Cliente de TR-IDN** y `GET /comprobantes/identidad/:tipo/:numero`, con la plataforma simulada.
4. **Comprobación del RUC** en el cobro, la emisión posterior y la corrección, con sus E2E.
5. **Cliente opcional**, `CLIENTE_REQUERIDO` y `COMPROBANTE_REQUERIDO`, con sus E2E.
6. **Ticket y campos nuevos** de `ComprobanteDeVenta`, con sus E2E.
7. **Modelo, servicio y `pos-comprobante`** en el frontend, con pruebas unitarias. Ninguna pantalla lo usa todavía.
8. **Cobro en caja** con comprobante, contacto, resultado e impresión.
9. **Cobro en mesa** con lo mismo.
10. **Contador y panel** de comprobantes por emitir.
11. **Revisión local.** Pasar `code-simplifier` sobre los archivos modificados y revisar su diff. Lint, pruebas y compilación en verde en los dos repos.
12. **Puesta en dev**, con autorización: manifiesto, backend y frontend, en ese orden. Después, encender el parámetro en la sucursal principal de `rincon-del-blady`.
13. **Humo en dev** con Playwright y el cajero real, con autorización. Las ventas y los comprobantes no se borran.
14. **Cierre de documentos.** Evidencia, horas reales, estado del spec, guía de ambientes y roadmap:
    - Agregar la fila SP-18b y su dependencia de SP-18.
    - Marcar en SP-17 el criterio del CI y anotar sus PR: #22 del restaurante y #128 de este repo.
    - Anotar para SP-30 que el parámetro se enciende cuando el emisor está verificado.
15. **Commits y un PR por repo.** Confirmación antes de cada `git push`. CI en verde.

## Criterios de aceptación

Parámetro y manifiesto:

- [x] El manifiesto 1.7.0 tiene 6 parámetros, 105 permisos y 22 recursos.
- [x] Con el parámetro apagado, la caja y la mesa muestran las pantallas de hoy y el cobro no llama a la plataforma.
- [x] Con el parámetro encendido, cobrar 10.00 sin `comprobante` responde 400 `COMPROBANTE_REQUERIDO` y no guarda la venta.
- [x] Con el parámetro encendido, una mesa de cortesía con total 0 se cierra sin comprobante.

Identidad (E2E con la plataforma simulada):

- [x] Un DNI existente devuelve `ENCONTRADO` con nombres y apellidos.
- [x] Un RUC NO HABIDO devuelve `aptoParaFactura: false` y «Condición NO HABIDO».
- [x] Con la plataforma apagada, con 429 y con 403, la ruta responde 200 `NO_DISPONIBLE`.
- [x] Un RUC con dígito verificador incorrecto responde 400 y no llama a la plataforma.
- [x] Sin `rest.comprobante.emitir`, en modo `PERMISOS`, las dos rutas nuevas responden 403.

Cobro (E2E):

- [x] Una venta para llevar de 85.00 sin cliente ni adquirente emite boleta y no registra ningún cliente.
- [x] La misma venta por 700.01 responde 400 `BOLETA_REQUIERE_ADQUIRENTE`.
- [x] Un delivery sin `customer` responde 400 `CLIENTE_REQUERIDO`.
- [x] Una venta con adquirente y sin `customer` guarda su nombre y documento en el pedido.
- [x] Una factura a un RUC NO HABIDO responde 400 `RUC_NO_APTO` en caja y en mesa, y no guarda nada.
- [x] Una factura a un RUC apto lleva la razón social consultada, aunque se envíe otra.
- [x] Con la consulta caída, la factura se emite con la razón social enviada.
- [x] Corregir un pendiente a factura con un RUC no apto responde 400 y no gasta el intento.
- [x] El correo enviado al cobrar llega en la solicitud a TR-FE.
- [x] El log de una consulta fallida no contiene el documento, el nombre ni el token.

Ticket y lista (E2E):

- [x] `GET /comprobantes/:id/ticket` responde `application/pdf` con los bytes de la plataforma.
- [x] Uno `POR_EMITIR` responde 409 `COMPROBANTE_SIN_NUMERO`, y uno de otra sucursal, 404.
- [x] La lista trae los números de pedido, la fecha y `corregible: false` si el resultado es incierto.

Pantalla (pruebas unitarias):

- [x] La boleta es la opción inicial y permite cobrar sin datos hasta el umbral.
- [x] En mesa, un táper que pasa el total de 700.00 a 701.50 exige documento y nombre.
- [x] Con factura, un RUC no apto deshabilita el cobro y muestra el motivo.
- [x] Con `NO_DISPONIBLE`, la razón social es editable y el cobro se habilita al completarla.
- [x] Una respuesta tardía de un número anterior no cambia el nombre.
- [x] «cliente@correo» muestra error y bloquea el cobro.
- [x] Durante el cobro, el diálogo no se cierra con la «X», con Escape ni con un clic fuera.
- [x] «Corregir datos» no aparece si `corregible` es falso.

Humo en dev (Playwright, a 1280 y 600 px, consola sin errores):

- [x] Una venta de caja sin datos obtiene número de `B001` y lo muestra.
- [x] El DNI `45781236` completa «Juana Quispe Mamani» con el proveedor de prueba.
- [x] El RUC `20456789120` muestra «Condición NO HABIDO» y no deja cobrar con factura.
- [x] Una mesa con factura al RUC `20512345671` obtiene número de `F001` y muestra el resultado.
- [x] «Imprimir» carga el PDF del ticket y llama a la impresión del navegador.
- [x] Con la API de la plataforma detenida, la venta se cobra y el contador muestra 1 en Caja y en Mesas. Al encenderla, «Reintentar» obtiene número y el contador desaparece.

Cierre:

- [x] El CI de los dos PR termina en verde.
- [x] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`.

## Evidencia y diferencias

Pruebas locales (2027-01-01): backend, 223 unitarias; frontend, 221 unitarias y build de producción; E2E de comprobantes 43, caja y arqueo 25 y permisos 96 y 14. Las otras 11 suites E2E pasaron antes de la simplificación y de los últimos arreglos, y no se repitieron. En el monorepo, las pruebas de integración se omiten sin PostgreSQL: las corre el CI. El detalle del humo está en `docs/ops/supabase-ambientes.md`.

El humo se hizo dos veces: como propietario y como cajero (`REST_CAJERO` y `PLAT_CAJA`). Fue distinto de lo previsto en estos puntos:

- La búsqueda por DNI, el RUC no habido y el parámetro apagado se vieron solo como propietario.
- La consola muestra un 404 por cada documento que no es de un cliente del restaurante. Es la respuesta de `GET /customers/document`, anterior a este spec. No hubo otros errores.
- La llamada a imprimir se comprobó con un sustituto. El papel lo prueba el usuario.
- Con el parámetro apagado, solo se miró la caja. La mesa la cubre su prueba unitaria.

Diferencias con este spec:

- En la mesa, la emisión posterior y la corrección, la suma de líneas se valida después de consultar el RUC, dentro de la transacción.
- El diálogo tampoco se cierra durante el cobro con el parámetro apagado.
- `plataforma/llamada-a-la-plataforma.ts` es nuevo y no estaba en la lista. `pos-sales` no necesitó cambios.
- El lint del restaurante no corre: `eslint` no está instalado en ese repo.

## Decisiones

Del usuario (2027-01-01):

- **Sí:** partir en SP-18 (cobro) y SP-18b (pantalla Comprobantes). **No:** un solo spec ni partir por canal.
- **Sí:** cliente opcional en caja hasta el umbral. **No:** mantener documento, nombre y teléfono obligatorios.
- **Sí:** permitir la factura con aviso si la consulta no responde o no hay cuota. **No:** bloquearla ni facturar después.
- **Sí:** parámetro por sucursal, apagado por defecto. Precisa lo que decidió SP-17: «enviar siempre» vale con el parámetro encendido. **No:** una opción «Sin comprobante» para el cajero.
- **Sí:** botón «Imprimir». **No:** abrir el diálogo solo.
- **Sí:** comprobar el RUC en pantalla y en el backend.
- **Sí:** contador y panel con reintento y corrección. **No:** aviso al cerrar la caja.
- **Sí:** correo opcional al cobrar.

Propuestas al redactar, para revisar antes de aprobar:

- **Sí:** el backend exige el comprobante con el parámetro encendido. Sin eso, una caja con la configuración sin cargar vendería sin emitir y nadie lo notaría.
- **Sí:** el navegador consulta por el backend del restaurante. **No:** llamar directo a la API de la plataforma. Las reglas del cobro quedan en un solo lugar y no hace falta CORS.
- **Sí:** un RUC que no figura en el padrón bloquea la factura. El SRS no lo dice. No es lo mismo que una consulta caída.
- **Sí:** la factura usa la razón social consultada. El SRS solo permite editarla si la consulta no está disponible.
- **Sí:** el teléfono es opcional en mesa y para llevar. Sin él no se registra al cliente, porque hoy su registro lo necesita.
- **Sí:** buscar primero en los clientes propios. Una boleta a un cliente conocido no gasta cuota.
- **Sí:** las rutas nuevas usan `rest.comprobante.emitir`. Los tres roles que cobran ya lo tienen.
- **Sí:** el umbral va en la ruta pública junto a la tasa de IGV. Es un dato normativo.
- **No:** consultar el estado en SUNAT desde el resultado. La respuesta tarda y el cajero ya puede imprimir.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| La comprobación del RUC suma hasta 10 s al cobro | La pantalla ya lo consultó y la plataforma responde de su caché. Se mide en el humo y en staging (SP-27) |
| El cajero cree que se colgó y recarga a mitad del cobro | El diálogo no se cierra y el botón dice qué pasa. Si recarga, la venta está en el listado y el comprobante, en el panel si quedó pendiente |
| La consulta tarda más de 10 s y una factura sale a un RUC no habido | Se acepta con la decisión de permitir con aviso. TR-FE guarda su advertencia (SP-17) |
| Se enciende el parámetro sin emisor verificado | Las ventas se cobran y el contador crece con el motivo. La guía pide verificar el emisor antes |
| Se despliega el backend antes que el manifiesto | `ParametrosService` falla si falta el parámetro. El plan fija el orden |
| El `iframe` no imprime en algún navegador | Abre el PDF en otra pestaña. SP-22 lo reemplaza con la ticketera |
| El PDF se genera en el primer pedido y tarda | Límite de 20 s y botón para volver a intentar. En dev se mide en el humo |
| Playwright no puede ver el diálogo de impresión | Se comprueba que el PDF carga y que se llama a imprimir. El papel lo prueba el usuario |
| El proveedor de identidad de dev es de prueba | Solo conoce los documentos del spec 28. La consulta real se prueba en staging (SP-27) |

## Lo que **no** entra en este spec

- Pantalla Comprobantes, reimpresión, reenvío, emisión posterior y enlace al monitor (SP-18b).
- Envío por WhatsApp.
- Notas de crédito, bajas y reembolsos (SP-19).
- Ticketera y cajón (SP-22).
- Ticket de venta sin comprobante.
- Aviso al cerrar la caja.
- Dirección fiscal en el cliente.
- Staging y producción (SP-27 y SP-29).

Cada uno, si llega, va en su propio spec.
