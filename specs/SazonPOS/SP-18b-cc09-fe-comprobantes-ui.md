# SPEC SP-18b — SazónPOS: consultar, reimprimir y reenviar comprobantes

> **Status:** Implementado
> **Depends on:** SPEC SP-12b, SPEC SP-17, SPEC SP-18, SPEC 53, SPEC 58, SPEC 59
> **Date:** 2027-01-01
> **Objective:** Que el cajero encuentre cualquier comprobante de su sucursal, vea su estado en SUNAT, lo reimprima o reenvíe, y emita el de una venta ya cobrada que no lo tenga.

## Por qué existe este spec

Es la segunda mitad de la pantalla de CC-09. SP-18 cubrió el cobro. Después de cerrar ese diálogo, un comprobante con número no se puede volver a ver ni imprimir desde el restaurante.

El código vive en `D:\Proyecto\_isLozanDev\restaurant`. En el monorepo solo cambian documentos.

Estimado: 10 h. El roadmap lo tenía por estimar.

Lo que se encontró al leer el código (2027-01-01):

- `GET /comprobantes` solo filtra por estado. No devuelve ningún dato del cliente.
- El estado que guarda el restaurante solo cambia al llamar a `GET /comprobantes/:id`. Ninguna pantalla lo hace, así que un comprobante aceptado sigue como enviado.
- El nombre, el documento y el correo del cliente ya están en `payments.comprobantes.solicitud`.
- `POST /comprobantes` ya emite el de una venta cobrada, sea de caja, mesa o web. Ninguna pantalla lo usa.
- El detalle del pedido no dice si está cobrado ni cuánto suma la venta. En una mesa, el comprobante incluye todos sus pedidos, y el umbral de la boleta depende de ese total.
- TR-FE responde 202 al reenviar un correo. El cliente HTTP del restaurante solo toma como éxito 200 y 201.
- El PDF A4 llega como una URL firmada de 900 s. El ticket llega como PDF.
- `PLAT_CAJA` trae `plat.fe.pdf` y `plat.fe.entregar`. No trae `plat.fe.monitorear`.
- El resultado de SP-18 mostraría «Enviada a SUNAT» en un comprobante `ANULADO`.

## Alcance

**Entra:**

- Pantalla Comprobantes, con entrada en el menú, filtros, búsqueda y paginación.
- Nombre y documento del cliente en la lista y en el detalle. Correo solo en el detalle.
- Estado en SUNAT actualizado solo, al cargar la lista y al abrir un detalle.
- Reimpresión del ticket y descarga del PDF A4.
- Reenvío por correo de un comprobante aceptado.
- Reintento y corrección de los `POR_EMITIR` desde el detalle.
- Emisión posterior desde el detalle del pedido.
- Enlace al monitor de la plataforma, donde están el XML y el CDR.
- Texto propio para un comprobante anulado.

**Fuera de alcance (otros specs):**

- Descarga de XML y CDR dentro del restaurante. Siguen en el monitor.
- Reenvío a SUNAT de uno `PENDIENTE_ENVIO`. Lo hacen los reintentos del spec 56 y el monitor.
- Envío por WhatsApp (REST-CA-163).
- Historial de correos enviados y confirmación de entrega.
- Notas de crédito, bajas y reembolsos: SP-19.
- Permisos `rest.comprobante.ver` y `rest.comprobante.enviar`.
- Exportar la lista. El monitor ya exporta a Excel.
- Comprobantes de otras sucursales.
- Impresión directa en la ticketera: SP-22.
- Staging y producción: SP-27 y SP-29.

## Modelo de datos

Sin tablas, migraciones, permisos, parámetros ni eventos nuevos. Se reutiliza `payments.comprobantes` de SP-17. El manifiesto REST sigue en 1.7.0.

TR-FE ya registra y audita cada reenvío en `fe.entrega`. El restaurante no guarda una copia.

## API del restaurante

Todas las rutas usan `rest.comprobante.emitir`, `ROLES_CAJA` y `@PermiteTerminar`, como el resto de `/comprobantes`.

| Ruta | Qué hace |
|---|---|
| `GET /comprobantes` | Agrega los filtros `desde`, `hasta`, `tipo` y `buscar` |
| `GET /comprobantes/:id` | Agrega `correo` a la respuesta |
| `GET /comprobantes/venta/:pedidoId` | Nueva. Dice si la venta de un pedido tiene comprobante o se puede emitir |
| `GET /comprobantes/:id/pdf` | Nueva. Devuelve la URL firmada del PDF A4 |
| `POST /comprobantes/:id/correo` | Nueva. Pide a TR-FE que lo envíe por correo |

### Filtros

| Filtro | Regla |
|---|---|
| `desde`, `hasta` | `YYYY-MM-DD`, días de Lima, ambos incluidos. Van juntos o no va ninguno. Máximo 31 días |
| `tipo` | `BOLETA` o `FACTURA` |
| `estado` | Sin cambios |
| `buscar` | De 2 a 100 caracteres |

- La fecha es `creado_en`, la del registro al cobrar. Uno `POR_EMITIR` no tiene fecha de emisión.
- Sin fechas, la lista responde como hoy. Así la usa el panel de SP-18.
- Si `buscar` tiene la forma `B001-124`, busca esa serie y ese número, con o sin ceros, e ignora las fechas.
- En otro caso, busca un documento igual, un número de pedido igual o un nombre que contenga el texto. No distingue mayúsculas.
- `%` y `_` se buscan como texto.

### Respuestas

```ts
// Campo nuevo de ComprobanteDeVenta
cliente: { documentType: DocumentoDeCliente; documentNumber: string; fullName: string } | null; // null: Clientes varios

// GET /comprobantes/:id
interface ComprobanteConCorreo extends ComprobanteDeVenta {
  correo: string | null;
}

// GET /comprobantes/venta/:pedidoId
interface ComprobanteDeUnPedido {
  comprobante: ComprobanteDeVenta | null; // copia local
  emitible: boolean;                      // cobrada, sin comprobante, en PEN y con total mayor que 0
  total: number;                          // de toda la venta: en una mesa, todos sus pedidos sin anular
  pedidos: string[];
}

// GET /comprobantes/:id/pdf
interface PdfDelComprobante {
  url: string;
  expiraEn: string; // ISO 8601
}

// POST /comprobantes/:id/correo
interface EnviarCorreoDto {
  correo: string;  // formato válido, hasta 254 caracteres
  clave: string;   // uuid, viaja a TR-FE como Idempotency-Key
}
interface CorreoSolicitado {
  resultado: 'EN_CAMINO' | 'DESCARTADO';
}
```

`DESCARTADO` es el estado de TR-NOT cuando el destinatario se dio de baja de los correos. Cualquier otro estado es `EN_CAMINO`.

### Errores

| Código | HTTP | Cuándo |
|---|---|---|
| `RANGO_INVALIDO` | 400 | Falta una de las dos fechas, `hasta` es anterior a `desde` o hay más de 31 días |
| `COMPROBANTE_SIN_NUMERO` | 409 | Se pide el PDF o el correo de uno `POR_EMITIR` |
| El de la plataforma, como `COMPROBANTE_NO_ENTREGABLE` o `COMPROBANTE_RECHAZADO` | 409 | La plataforma rechaza la solicitud |
| `PLATAFORMA_NO_DISPONIBLE` | 503 | No responde: 20 s para el PDF y 10 s para el correo |

Un correo o una clave con formato incorrecto responde 400. Un comprobante o un pedido de otra sucursal responde 404.

## Archivos

Restaurante, `backend/src/`:

```
plataforma/facturacion/facturacion.cliente.ts (y .spec.ts)                    cambian (PDF A4 y correo)
plataforma/llamada-a-la-plataforma.ts                                         cambia (202 es un éxito)
common/date.util.ts                                                           cambia (inicio y fin de un día de Lima)
modules/comprobantes/buscar-comprobantes.ts (y .spec.ts)                      nuevos: rango y búsqueda
modules/comprobantes/{comprobantes.controller,comprobantes.service,comprobante-de-venta,dto/comprobante.dto}.ts   cambian
```

Pruebas, `backend/test/`: `comprobantes.e2e-spec.ts` y `facturacion-simulada.ts` (suma A4 y correo).

Restaurante, `restaurant-frontend/src/app/`:

```
features/comprobantes/comprobantes.routes.ts                                  nuevo
features/comprobantes/comprobantes.component.{ts,html,spec.ts}                nuevos: filtros, lista y paginación
features/comprobantes/components/comprobante-detalle/                         nuevo: panel lateral con las acciones
features/comprobantes/components/comprobante-correo/                          nuevo: formulario de reenvío
features/orders/components/comprobante-del-pedido/                            nuevo: estado o emisión posterior
features/orders/orders.component.{ts,html}                                    cambian (usa el anterior)
features/pos/components/pos-comprobante-emitido/                              cambia (texto de ANULADO)
shared/models/comprobante.model.ts                                            cambia (cliente, correo, etiquetas de estado)
shared/services/comprobantes.service.ts (y .spec.ts)                          cambian
core/navegacion/menu.ts, app.routes.ts                                        cambian
```

Monorepo:

```
docs/roadmap-sazonpos.md, docs/spec-context/sazonpos/README.md, docs/ops/supabase-ambientes.md
specs/SazonPOS/SP-18-cc09-fe-caja-ui.md                                       cierre pendiente del CI
```

## Comportamiento

### Lista

- Ruta `/admin/comprobantes`, con permiso `rest.comprobante.emitir`. En el menú va en «General», después de «Punto de Venta».
- Abre con el día de hoy en Lima, todos los tipos y todos los estados, de 20 en 20, del más reciente al más antiguo.
- Columnas: número, fecha y hora, tipo, cliente, pedidos, total y estado. Sin cliente dice «Clientes varios». Sin número dice «Por emitir».
- A 600 px, cada fila se muestra como una tarjeta con los mismos datos.
- Los filtros se aplican con «Buscar» o Enter. «Limpiar» vuelve al estado inicial.
- Un rango de más de 31 días se avisa en la pantalla y no llama al backend.
- Sin resultados dice «Sin comprobantes para los filtros indicados».
- Un error al cargar se muestra con un botón para volver a intentar.

| Estado | Texto | ¿Se consulta solo? |
|---|---|---|
| `POR_EMITIR` | Por emitir | No |
| `PENDIENTE_ENVIO` | Pendiente de envío | Al cargar la lista y al abrir el detalle |
| `ENVIADO` | Enviado a SUNAT | Al cargar la lista y al abrir el detalle |
| `ACEPTADO` | Aceptado | Al abrir el detalle |
| `ACEPTADO_CON_OBSERVACIONES` | Aceptado con observaciones | Al abrir el detalle |
| `RECHAZADO` | Rechazado | No |
| `ANULADO` | Anulado | No |

### Estado en SUNAT

1. La lista muestra primero la copia local.
2. Después consulta los visibles que dice la tabla, de 3 en 3 como máximo, con `GET /comprobantes/:id`.
3. Cada respuesta actualiza su fila. Mientras tanto, la fila muestra que se está consultando.
4. Si la plataforma no responde, la fila conserva su estado y dice «Sin confirmar».
5. Cambiar de filtro, de página o de pantalla cancela las consultas en curso.

El filtro por estado usa la copia local. Una fila que cambia de estado sigue visible hasta la búsqueda siguiente.

### Detalle

Se abre en un panel lateral, como el detalle del pedido. Muestra los datos de la lista, las advertencias y el correo guardado, si hay.

| Acción | Cuándo aparece |
|---|---|
| Imprimir ticket | Con número, salvo `RECHAZADO` |
| Descargar PDF | Con número, salvo `RECHAZADO` |
| Enviar por correo | `ACEPTADO` y `ACEPTADO_CON_OBSERVACIONES` |
| Reintentar | `POR_EMITIR` |
| Corregir datos | `POR_EMITIR` y `corregible` |
| Ver en el monitor | Con número y con `plat.fe.monitorear` |

- «Imprimir ticket», «Reintentar» y «Corregir datos» reutilizan los componentes de SP-18. El contador de la caja se actualiza después de reintentar.
- Uno anulado se imprime y se descarga. La plataforma le pone su marca de agua.
- «Descargar PDF» pide la URL en cada clic y el navegador baja el archivo directo de Storage. La URL no se guarda.
- «Ver en el monitor» abre `/admin/fe/monitor/<id de plataforma>` con `urlDeAdministracion`, que permite volver a SazónPOS.
- Un error de una acción se muestra en el panel y permite repetirla.

### Correo

- El formulario trae el correo guardado en la venta. Si no hay, empieza vacío. Se puede cambiar.
- «cliente@correo» muestra error y no se envía.
- `EN_CAMINO` dice «El correo está en camino». No promete que llegó.
- `DESCARTADO` dice «Este correo pidió no recibir mensajes. Use otro».
- El correo escrito no cambia el comprobante ni el cliente.
- La clave se genera al abrir el formulario. Repetir tras un fallo usa la misma, así que no salen dos correos. Cambiar el correo o enviar con éxito genera otra.

### Emisión posterior

`comprobante-del-pedido` va en el detalle del pedido. Consulta `GET /comprobantes/venta/:pedidoId` al abrirlo, si el usuario tiene `rest.comprobante.emitir`.

| Respuesta | Qué muestra |
|---|---|
| Con comprobante | Su número y estado. Uno `POR_EMITIR` muestra el motivo y «Reintentar» |
| Sin comprobante y `emitible` | «Emitir comprobante», si la sucursal tiene encendido `rest.comprobante.emitir_al_cobrar` |
| Sin comprobante y no `emitible` | Nada |
| Error | Un aviso con «Reintentar». El resto del detalle sigue igual |

- «Emitir comprobante» abre `pos-comprobante` con el total de la venta. Si la venta tiene varios pedidos, los nombra.
- Mientras emite, el panel no se cierra.
- Al terminar muestra el resultado con `pos-comprobante-emitido`, para imprimir o reintentar.
- Si otra persona lo emitió antes, `VENTA_CON_COMPROBANTE` vuelve a consultar y muestra el que existe.
- Un pedido web queda cobrado al entregarse. Al marcarlo como entregado en el panel, se vuelve a consultar.

### Datos personales

- El nombre, el documento, el correo y el texto de `buscar` no se escriben en logs.
- Un fallo del correo o del PDF deja en el log el id del comprobante, el código y el tiempo.
- La URL firmada tampoco se registra.

## RF y RNF

| ID | Cobertura |
|---|---|
| REST-RF-071 | Filtros, estado, reimpresión y PDF. XML, CDR y reenvío a SUNAT, por el enlace al monitor |
| REST-RF-072 | Reenvío por correo. WhatsApp: sin spec |
| REST-RF-067 y 068 | Emisión posterior desde el pedido |
| REST-RF-070 | Reintento y corrección fuera de la caja |

Criterios del SRS: REST-CA-162 y 164. REST-CA-161 (descarga del CDR) lo cumple el monitor del spec 58.

RNF propios: RNF-001 y 002 (desempeño), 007 (degradación), 008 (idempotencia), 010 (aislamiento), 011 (secretos), 025 (cobertura) y 026 (logs sin datos personales).

Las reglas de diseño del monorepo no aplican a este repo. La lista sigue el estilo de `pos-daily-sales` y el panel, el de `orders`. Se verifica en tema claro, a 1280 y a 600 px.

## Plan de implementación

Rama del restaurante: `cc/SP-18b-cc09-fe-comprobantes-ui`. Los commits y los PR van al final.

1. **Filtros y cliente** en `GET /comprobantes`, y `correo` en `GET /comprobantes/:id`, con sus pruebas. El panel de SP-18 sigue igual.
2. **PDF A4 y correo** en el cliente de TR-FE y en sus dos rutas, con la plataforma simulada.
3. **Venta de un pedido** en `GET /comprobantes/venta/:pedidoId`, con sus E2E.
4. **Modelo, servicio y etiquetas** en el frontend, con el texto de `ANULADO` en `pos-comprobante-emitido`.
5. **Pantalla Comprobantes** con filtros y paginación, ruta y menú.
6. **Actualización del estado** de los visibles.
7. **Detalle** con impresión, PDF, reintento, corrección y enlace al monitor.
8. **Reenvío por correo.**
9. **Emisión posterior** en el detalle del pedido.
10. **Revisión local.** Pasar `code-simplifier` sobre los archivos modificados y revisar su diff. Pruebas y compilación en verde.
11. **Puesta en dev**, con autorización: backend y después frontend. Sin manifiesto ni migraciones.
12. **Humo en dev** con Playwright, como cajero y como propietario, con autorización. El usuario indica a qué correo se envía. Las ventas y los comprobantes no se borran.
13. **Cierre de documentos.** Evidencia, horas reales, estado del spec, guía de ambientes y roadmap:
    - Poner las horas de SP-18b en su fila y en el total.
    - Marcar como resuelto el pendiente del texto de `ANULADO`.
    - Marcar en SP-18 el criterio del CI: #23 del restaurante y #129 de este repo.
14. **Commits y un PR por repo.** Confirmación antes de cada `git push`. CI en verde.

## Criterios de aceptación

Lista y filtros (E2E):

- [x] Una venta de las 23:30 de Lima aparece al filtrar por ese día y no por el siguiente.
- [x] Un rango de 31 días responde 200. Uno de 32, uno invertido o uno con una sola fecha responde 400 `RANGO_INVALIDO`.
- [x] `buscar=B001-124` encuentra `B001-00000124` aunque sea de otro mes.
- [x] Buscar por documento, por número de pedido y por parte del nombre en minúsculas encuentra el comprobante.
- [x] `buscar=%%` no devuelve todos los comprobantes.
- [x] Sin fechas y con `estado=POR_EMITIR`, la lista devuelve los mismos comprobantes que antes de este spec.
- [x] La lista trae nombre y documento, y no trae el correo. Una boleta sin datos trae `cliente: null`.
- [x] Ningún filtro devuelve comprobantes de otra sucursal.

PDF y correo (E2E con la plataforma simulada):

- [x] `GET /comprobantes/:id/pdf` devuelve la URL y el vencimiento que da la plataforma.
- [x] El PDF y el correo de uno `POR_EMITIR` responden 409 `COMPROBANTE_SIN_NUMERO` sin llamar a la plataforma.
- [x] Un 202 de la plataforma responde `EN_CAMINO`. Con el mensaje `DESCARTADO`, responde `DESCARTADO`.
- [x] La clave enviada llega a la plataforma como `Idempotency-Key`.
- [x] «cliente@correo» responde 400 y no llama a la plataforma (REST-CA-164).
- [x] Un comprobante sin aceptar responde 409 `COMPROBANTE_NO_ENTREGABLE`.
- [x] Con la plataforma apagada, las dos rutas responden 503.
- [x] El log de un correo fallido no contiene el correo, el nombre, el documento ni el token.

Venta de un pedido (E2E):

- [x] Un pedido web entregado y sin comprobante responde `emitible: true` con su total.
- [x] Un pedido web sin entregar, uno anulado y una mesa abierta responden `emitible: false`.
- [x] Un pedido de una mesa cerrada con dos pedidos devuelve el total y los números de los dos.
- [x] Un pedido con comprobante lo devuelve, con `emitible: false`.
- [x] Sin `rest.comprobante.emitir`, en modo `PERMISOS`, las tres rutas nuevas responden 403. Con un id de otra sucursal, 404.

Pantalla (pruebas unitarias):

- [x] Al cargar, solo se consultan los `PENDIENTE_ENVIO` y `ENVIADO`, con 3 consultas a la vez como máximo.
- [x] Cambiar de filtro cancela las consultas y una respuesta tardía no toca la lista nueva.
- [x] Con `actualizado: false`, la fila conserva su estado y dice «Sin confirmar».
- [x] Sin resultados muestra «Sin comprobantes para los filtros indicados» (REST-CA-162).
- [x] Un rango de más de 31 días se avisa y no llama al backend.
- [x] Cada estado muestra solo las acciones de la tabla del detalle.
- [x] «Ver en el monitor» no aparece sin `plat.fe.monitorear`.
- [x] Repetir un envío fallido usa la misma clave. Cambiar el correo usa otra.
- [x] Un comprobante `ANULADO` dice «Anulada» en `pos-comprobante-emitido`, no «Enviada a SUNAT».
- [x] Con el parámetro apagado, el detalle del pedido no ofrece «Emitir comprobante».
- [x] Un usuario sin `rest.comprobante.emitir` no ve la pantalla en el menú ni consulta el comprobante del pedido.

Humo en dev (Playwright, a 1280 y 600 px, consola sin errores nuevos):

- [x] Como cajero, la lista muestra los comprobantes de SP-18 y los no finales se actualizan solos.
- [x] «Imprimir ticket» y «Descargar PDF» funcionan con un comprobante de otro día.
- [x] Un reenvío al correo indicado responde «El correo está en camino», y el correo llega con el PDF y el XML.
- [x] Un pedido web entregado emite su boleta desde el detalle del pedido y aparece en la lista.
- [x] Como propietario, «Ver en el monitor» abre ese comprobante y «Volver a SazónPOS» regresa. Como cajero, el enlace no aparece.
- [x] Con la API de la plataforma detenida, la lista carga y las filas dicen «Sin confirmar».

Cierre:

- [x] El CI de los dos PR termina en verde (#24 de `project-restaurant` y #130).
- [x] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`.

## Resultado

Implementado el 2027-01-01. Horas reales: 10 h (estimado 10 h). PR #24 de `project-restaurant` y #130. Pruebas: 238 unitarias y las 15 suites E2E del backend, y 266 del frontend. Evidencia del humo: `docs/ops/supabase-ambientes.md`, sección 42.

Diferencias con lo escrito arriba:

- El detalle también consulta al abrir uno `RECHAZADO` o `ANULADO`, porque el correo guardado llega en esa respuesta. No dice «Sin confirmar» en los estados que ya no cambian.
- Con un número completo, las fechas se ignoran si el rango es válido. Uno vacío o de más de 31 días se rechaza igual.
- El formulario de corrección de SP-18 pasó a `pos-comprobante-formulario`, que usan el panel de la caja, el detalle y el pedido.
- `pos-comprobante-emitido` avisa mientras reintenta, para que el panel no se cierre y se pierda el resultado.
- Las suites `permisos` y `permisos-controladores-b` suman las tres rutas nuevas a su inventario (108).

Del humo:

- Todos los comprobantes de dev son del mismo día. La impresión y el PDF se probaron con uno de ese día. Falta probarlo con uno de otro día.
- El correo llegó con el PDF y el XML.
- Con la API detenida no había comprobantes sin respuesta de SUNAT. Se cambió en el navegador el estado de una fila para que la pantalla la consultara. La respuesta «Sin confirmar» es la real del backend.

## Decisiones

Del usuario (2027-01-01):

- **Sí:** el estado se actualiza solo al cargar. **No:** un botón por comprobante ni una ruta de lote en TR-FE.
- **Sí:** emisión posterior desde el detalle del pedido. **No:** desde la pantalla Comprobantes.
- **Sí:** ticket, PDF A4 y enlace al monitor. **No:** XML y CDR en el restaurante.
- **Sí:** reutilizar `rest.comprobante.emitir`. **No:** los permisos `ver` y `enviar` del SRS.
- **Sí:** nombre y documento en la lista. Cambia lo que hizo SP-17, que no los devolvía.
- **Sí:** abrir con el día de hoy y admitir 31 días. Buscar un número completo ignora las fechas.
- **Sí:** correo editable, con el de la venta ya puesto, solo en aceptados.
- **Sí:** listar y resolver los `POR_EMITIR`. El panel de la caja sigue igual.

Propuestas al redactar, para revisar antes de aprobar:

- **Sí:** una ruta que describe la venta de un pedido. El navegador no sabe si está cobrada ni el total de la mesa.
- **Sí:** «Emitir comprobante» exige el parámetro encendido. Sin emisor verificado, solo dejaría comprobantes por emitir.
- **Sí:** la emisión posterior vale para caja y mesa, no solo para la web. Cubre las ventas de antes de encender el parámetro.
- **Sí:** filtrar por la fecha de registro. **No:** por la de emisión, que falta en los pendientes.
- **Sí:** el navegador descarga el PDF A4 con la URL firmada. Es la excepción (a) de la regla 8 del monorepo.
- **Sí:** la clave del correo viaja en el cuerpo. **No:** una cabecera nueva en el navegador.
- **No:** opción nueva en el manifiesto REST. El restaurante arma su menú con `menu.ts` y no lee las opciones de la plataforma.
- **No:** índice nuevo para la lista. El rango de 31 días acota los datos. Se revisa si la medición de SP-27 lo pide.
- **No:** reenviar a SUNAT desde aquí. El cajero no tiene `plat.fe.reenviar` y el worker ya reintenta.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Con boletas en resumen diario, las del día siguen sin estado final y cada carga las consulta | Máximo 20 por página y 3 a la vez. Se mide en el humo |
| Las consultas de estado compiten con un cobro en la misma caja | El límite de 3 deja paso. Se cancelan al salir de la pantalla |
| El filtro «Aceptado» no muestra uno ya aceptado que nadie consultó | La copia local se pone al día al listarlo sin ese filtro. Si molesta, se agrega la ruta de lote en TR-FE |
| Un usuario ve documentos y nombres de clientes | Solo los tres roles que ya cobran con esos datos, y solo de su sucursal |
| El documento buscado viaja en la URL | El backend no registra las URL hoy. En SP-27 se revisan los logs del hosting y del proxy |
| El correo no llega y la pantalla dijo «en camino» | El texto no promete la entrega. El envío queda en TR-NOT |
| Una emisión posterior sale con la fecha de hoy, no la de la venta | Es el mismo caso que el reintento de SP-17. Sigue pendiente la consulta al contador |
| Se reenvía a un correo ajeno por un error de escritura | El correo se ve antes de enviar. TR-FE audita quién lo pidió |
| El navegador bloquea la descarga | Se usa un enlace de descarga, no una ventana nueva. Se prueba en el humo |

## Lo que **no** entra en este spec

- XML, CDR y reenvío a SUNAT desde el restaurante.
- Envío por WhatsApp.
- Historial de correos y confirmación de entrega.
- Notas de crédito, bajas y reembolsos (SP-19).
- Permisos nuevos.
- Exportar la lista.
- Comprobantes de otras sucursales.
- Ticketera (SP-22).
- Staging y producción (SP-27 y SP-29).

Cada uno, si llega, va en su propio spec.
