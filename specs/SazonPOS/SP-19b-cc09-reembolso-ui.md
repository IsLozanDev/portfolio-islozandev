# SPEC SP-19b — SazónPOS: pantallas de reembolso y nota de crédito

> **Status:** Implementado
> **Depends on:** SPEC SP-08, SPEC SP-12b, SPEC SP-15, SPEC SP-18, SPEC SP-18b, SPEC SP-19, SPEC 53, SPEC 54, SPEC 59
> **Date:** 2027-01-02
> **Objective:** Que la caja devuelva una venta completa o por platos desde la pantalla, con su segundo factor si lleva nota de crédito, y termine los reembolsos que quedaron a medias.

## Por qué existe este spec

SP-19 dejó el reembolso solo en la API. Desde entonces un pedido cobrado ya no se anula, así que hoy nadie puede devolver dinero desde una pantalla. Bloquea el piloto.

El código vive en `D:\Proyecto\_isLozanDev\restaurant`. En el monorepo solo cambian documentos.

Estimado: 12 h. Pasa el tope de 10 h. Si se alarga, el corte es el panel «Reembolsos por resolver» (pasos 2 y 9), que iría a un SP-19c antes del piloto.

Lo que se encontró al leer el código (2027-01-02):

- **No hay una lista de reembolsos.** Solo se consultan por venta o por id.
- **La nota no se puede imprimir, descargar ni enviar** desde el restaurante. TR-FE ya lo permite para cualquier comprobante.
- **Un comprobante no dice el id de sus pedidos**, solo sus números. El reembolso necesita el id.
- **El perfil no trae `plat.fe.nota_credito`.** La pantalla no puede saber si el usuario puede emitir la nota.
- **El segundo factor vence a los 15 minutos** y se verifica en la página de la plataforma. Salir hacia ella borra lo escrito.
- **El token dice cuándo se verificó.** Supabase lo entrega en `currentAuthenticationMethods`, así que se puede comprobar antes de pedir la nota.
- **La caja abierta se recuerda por navegador.** Un encargado en otro equipo no tiene ninguna.
- **La pantalla Pedidos no conoce «reembolsado».** Muestra `refunded` y ofrece «Cancelar orden».
- **El error al cambiar el estado de un pedido se pierde.** `OrderService.updateOrderStatus` lo convierte en `false`, así que el 409 `PEDIDO_COBRADO` no se ve.
- **La nota copia al cliente del comprobante, con su correo.** Si la venta tenía correo, TR-FE la envía sola al aceptarse.

## Alcance

**Entra:**

- Panel de reembolso, que se abre desde el detalle del pedido, el detalle del comprobante y la caja.
- Devolución de toda la venta o de platos y cantidades, con uno o varios medios y una caja abierta de la sucursal.
- Paso por el segundo factor antes de llenar el formulario, con regreso a la misma venta.
- Aviso a quien no puede emitir la nota.
- Historial de reembolsos de la venta, con reintento y nota nueva.
- Ticket, PDF A4 y correo de la nota de crédito.
- Botón y panel «Reembolsos por resolver» en la caja.
- En Pedidos: estado «Reembolsada», sin «Cancelar orden» en uno reembolsado, mensaje al cancelar uno cobrado e «Ingresos» sin los reembolsados por completo.

**Fuera de alcance (otros specs):**

- PIN de supervisor y registro de quién autoriza: SP-23.
- Elegir la nota 06. La pantalla usa siempre 01 al devolver todo.
- Guardar un borrador del formulario.
- Restar los reembolsos parciales en «Ingresos».
- Reembolsar desde el Listado de Ventas.
- Lista histórica de reembolsos con filtros.
- XML y CDR de la nota: siguen en el monitor.
- Impresión directa en la ticketera: SP-22.
- Devolución por pasarela (TR-PAG).
- Staging y producción: SP-27 y SP-29.

## Modelo de datos

Sin tablas, migraciones, permisos, parámetros ni eventos nuevos. Se reutilizan `payments.reembolsos`, `payments.reembolso_lineas` y `payments.notas_de_credito` de SP-19. El manifiesto REST sigue en 1.7.0 y el PLAT en 1.55.0.

`plat.fe.nota_credito` se suma a `PERMISOS_DE_ADMINISTRACION`, la lista de permisos `plat.*` que el perfil informa por sucursal. Solo decide qué se muestra: la plataforma lo exige aparte.

## API del restaurante

Las rutas nuevas usan `rest.caja.reembolsar`, `ROLES_CAJA` y `@PermiteTerminar`, como el resto de `/reembolsos`.

| Ruta | Qué hace |
|---|---|
| `GET /reembolsos?filtro=&page=&limit=` | Nueva. Lista los de la sucursal según el filtro |
| `GET /reembolsos/:id/nota/ticket` | Nueva. PDF de 80 mm de la última nota |
| `GET /reembolsos/:id/nota/pdf` | Nueva. URL firmada del PDF A4 |
| `POST /reembolsos/:id/nota/correo` | Nueva. Pide a TR-FE que la envíe |
| `GET /comprobantes`, `GET /comprobantes/:id` y las demás que devuelven un `ComprobanteDeVenta` | Agregan `pedidoId` |
| `GET /auth/profile` | `administracion` puede traer `plat.fe.nota_credito` |

### Lista

| Filtro | Qué trae | Orden |
|---|---|---|
| `POR_RESOLVER` | Los `EN_PROCESO`, y los `REGISTRADO` cuya última nota está `RECHAZADO` o `POR_EMITIR` | Del más antiguo al más reciente |
| `SIN_RESPUESTA` | Los `REGISTRADO` cuya última nota está `PENDIENTE_ENVIO` o `ENVIADO` | Del más antiguo al más reciente |

`filtro` es obligatorio. `limit` va de 1 a 50 y vale 20 por defecto. Usa la copia local y no llama a la plataforma.

```ts
// GET /reembolsos
interface PaginaDeReembolsos {
  reembolsos: ReembolsoListado[];
  total: number;
}
interface ReembolsoListado extends ReembolsoDeVenta {
  pedidoId: string;      // uno de la venta, para abrir el panel
  pedidos: string[];     // los números de los pedidos devueltos
}

// Campo nuevo de ComprobanteDeVenta
pedidoId: string | null; // el primero de sus pedidos
```

El PDF, el correo y sus respuestas son los de SP-18b: `PdfDelComprobante`, `EnviarCorreoDto` y `CorreoSolicitado`.

### Errores

| Código | HTTP | Cuándo |
|---|---|---|
| `NOTA_SIN_NUMERO` | 409 | Se pide el ticket, el PDF o el correo y el reembolso no tiene una nota con número |
| El de la plataforma, como `COMPROBANTE_NO_ENTREGABLE` | 409 | La plataforma rechaza la solicitud |
| `PLATAFORMA_NO_DISPONIBLE` | 503 | No responde: 20 s para los PDF y 10 s para el correo |

Un filtro, un correo o una clave con formato incorrecto responde 400. Un reembolso de otra sucursal responde 404.

## Archivos

Restaurante, `backend/src/`:

```
modules/reembolsos/reembolsos.controller.ts                                   cambia (lista y nota)
modules/reembolsos/reembolsos-por-resolver.service.ts                         nuevo: la lista con sus dos filtros
modules/reembolsos/documento-de-nota.service.ts                               nuevo: ticket, PDF y correo de la nota
modules/reembolsos/{reembolso-de-venta,reembolsos.service,dto/reembolso.dto,reembolsos.module}.ts   cambian
modules/comprobantes/documentos-emitidos.service.ts                           nuevo: ticket, PDF y correo; sale de comprobantes.service y lo usan los dos módulos
modules/comprobantes/{comprobantes.service,comprobante-de-venta}.ts           cambian (pedidoId)
plataforma/accesos/administracion.service.ts                                  cambia (plat.fe.nota_credito)
```

Pruebas, `backend/test/`: cambian `reembolsos`, `comprobantes`, `sesion` y los inventarios de `permisos` y `permisos-controladores-b`.

Restaurante, `restaurant-frontend/src/app/`:

```
features/reembolsos/components/reembolso-panel/                               nuevo: panel lateral, decide qué mostrar
features/reembolsos/components/reembolso-formulario/                          nuevo: platos, medios, caja y motivo
features/reembolsos/components/reembolso-registrado/                          nuevo: un reembolso, su nota y sus acciones
features/reembolsos/components/caja-del-reembolso/                            nuevo: elegir la caja, en el formulario y en el reintento
features/reembolsos/components/reembolsos-de-venta/                           nuevo: resumen y botón, en los dos detalles
features/reembolsos/dialogs/reembolsos-por-resolver/                          nuevo: lista de la caja
features/reembolsos/calcular-reembolso.ts (y .spec.ts)                        nuevos: total y reparto por medio
features/reembolsos/panel-de-reembolso.service.ts (y .spec.ts)                nuevos: abre y cierra por la URL
shared/models/reembolso.model.ts                                              nuevo
shared/services/reembolsos.service.ts (y .spec.ts)                            nuevos
core/respuesta-de-archivo.ts                                                  nuevo: lee el error de un PDF, sale de comprobantes.service
shared/services/comprobantes.service.ts                                       cambia
shared/services/pos.service.ts                                                cambia (cajas abiertas de la sucursal)
shared/services/order.service.ts                                              cambia (ya no oculta el error)
shared/models/comprobante.model.ts                                            cambia (pedidoId)
core/auth.service.ts (y .spec.ts)                                             cambian (minutos del segundo factor)
features/comprobantes/components/comprobante-correo/                          cambia (recibe qué enviar)
features/comprobantes/components/comprobante-detalle/                         cambia
features/comprobantes/comprobantes.component.{ts,html}                        cambian (muestra el panel)
features/orders/orders.component.{ts,html}                                    cambian
features/pos/pos.component.{ts,html}                                          cambian
```

Monorepo:

```
docs/roadmap-sazonpos.md, docs/spec-context/sazonpos/README.md, docs/ops/supabase-ambientes.md
specs/SazonPOS/SP-19-cc09-nota-credito-reembolso.md                           cierre pendiente del CI
```

## Comportamiento

### Dónde se abre

`reembolsos-de-venta` va en el detalle del pedido y en el del comprobante con número, si el usuario tiene `rest.caja.reembolsar`. Consulta `GET /reembolsos/venta/:pedidoId`.

| Respuesta | Qué muestra |
|---|---|
| `bloqueo` `VENTA_NO_COBRADA` y sin reembolsos | Nada |
| Se puede reembolsar y no requiere nota | «Reembolsar» |
| Requiere nota y el usuario tiene `plat.fe.nota_credito` | «Reembolsar» |
| Requiere nota y el usuario no lo tiene | «Esta venta tiene comprobante: la reembolsa un encargado», sin botón |
| Otro `bloqueo`, sin reembolsos | El mensaje del bloqueo |
| Ya tiene reembolsos | Cuánto se devolvió y «Ver reembolsos». Si queda saldo, también la fila que corresponda |
| Error | Un aviso con «Reintentar». El resto del detalle sigue igual |

Una venta con un reembolso `DESCARTADO` y ningún otro se trata como si no tuviera.

### El panel y la URL

- El panel se abre con el parámetro `reembolso=<pedidoId>` en `/admin/orders`, `/admin/comprobantes` o `/admin/pos`. Cerrar el panel lo quita.
- Así, al volver del segundo factor o al recargar, se abre en la misma venta. No depende de la lista que esté cargada.
- Un valor que no es un uuid se ignora.
- Mientras se envía una petición, el panel no se cierra.
- Al registrar un reembolso, la pantalla de atrás se actualiza: el pedido, el comprobante o los contadores de la caja.

### Segundo factor

1. Hace falta si se va a emitir una nota: en un reembolso con `requiereNota`, en el reintento de uno sin número y en una nota nueva. Un reintento que solo registra el dinero no lo pide.
2. `AuthService` calcula los minutos que le quedan: 15 menos los que pasaron desde la última verificación. Sin segundo factor en la sesión son 0.
3. Con menos de 5 minutos, el panel no muestra el formulario ni la acción. Muestra «Para emitir la nota de crédito confirme su segundo factor» y «Verificar».
4. «Verificar» usa `urlDeSegundoFactor` con la URL actual. La plataforma pide el código, o lo configura si el usuario no tiene uno, y regresa.
5. Al volver, el panel abre la misma venta con el formulario vacío.
6. Si aun así el backend responde `SEGUNDO_FACTOR_REQUERIDO`, se muestra el mismo aviso. No se movió nada y el formulario se llena otra vez.

No se redirige solo: el usuario siempre pulsa «Verificar».

### Formulario

**Platos.** Abre con «Toda la venta» elegido. «Solo algunos platos» muestra las líneas con cantidad disponible, cada una con un contador de 0 a `disponible`. El envío es una línea más.

- Con «Toda la venta», la petición no lleva `lineas`, y el total es `pagado` menos `reembolsado`.
- Con «Solo algunos platos», el total es la suma de precio por cantidad. Lleva las líneas aunque se elijan todas.
- Si ya hubo una devolución parcial, la primera opción dice «Todo lo que queda».
- Si la venta es de una mesa con varios pedidos, las líneas se agrupan por pedido.
- Un total mayor que lo que queda por devolver se avisa y no se envía. Pasa en ventas con descuento.

**Medios.** Solo aparecen los de `medios`, cada uno con su máximo.

- La propuesta inicial reparte el total entre los medios con los que se pagó, en el orden de `medios` y sin el efectivo. Lo que falte va en efectivo.
- El reparto se recalcula al cambiar el total, hasta que el usuario edita un monto. «Volver a repartir» recupera la propuesta.
- Muestra cuánto falta o sobra. No se envía si no cuadra o si un medio supera su máximo.
- Un medio en 0 no se envía.
- Para Yape, Plin, tarjeta y transferencia dice «Devuelva el dinero por ese medio: el sistema solo lo registra».

**Caja.** Viene puesta la de este navegador, si sigue abierta. Si no, se elige entre las abiertas de la sucursal.

- La caja de pedidos web no aparece.
- Sin ninguna abierta dice «Abra una caja para reembolsar» y no deja enviar.

**Motivo.** Obligatorio, de 5 a 250 caracteres sin contar los espacios de los extremos. Si lleva nota, avisa que el cliente lo verá en ella.

**Confirmación.** «Reembolsar S/ 30.00» pide confirmar con el total, los medios, la caja y si emite nota. No se puede deshacer.

### Envío

- El `id` del reembolso se genera al abrir el formulario.
- Mientras espera dice «Emitiendo la nota y registrando el reembolso…». En dev tardó hasta 18 s.

| Respuesta | Qué hace la pantalla |
|---|---|
| `REGISTRADO` | Muestra el reembolso con su nota, para imprimirla o enviarla |
| `EN_PROCESO` | Dice que el dinero todavía no se registró, que no lo entregue y que reintente |
| `SEGUNDO_FACTOR_REQUERIDO` | Aviso con «Verificar» |
| `EFECTIVO_INSUFICIENTE`, `MEDIO_NO_PERMITIDO` u otro 4xx | Muestra el mensaje y conserva lo escrito. El siguiente envío usa otro `id` |
| `REEMBOLSO_EN_PROCESO`, `NADA_POR_REEMBOLSAR`, `CANTIDAD_NO_DISPONIBLE`, `REEMBOLSO_REPETIDO` | Además vuelve a consultar la venta: otra persona la cambió |
| Sin respuesta o 5xx | Dice que no se sabe si se registró. El formulario se bloquea y «Comprobar» repite la misma petición con el mismo `id` |

El dinero se entrega solo con `REGISTRADO`. Los textos lo dicen así.

### Un reembolso ya hecho

`reembolso-registrado` muestra el total, los medios, los platos, el motivo, quién lo hizo, la fecha y su nota. Uno `DESCARTADO` no se muestra.

| Estado | Acciones |
|---|---|
| `EN_PROCESO` | «Reintentar», con la caja elegida como en el formulario |
| `REGISTRADO` sin nota | Ninguna |
| `REGISTRADO`, nota con número y no rechazada | «Imprimir ticket» y «Descargar PDF» |
| Además, nota `ACEPTADO` o `ACEPTADO_CON_OBSERVACIONES` | «Enviar por correo» |
| `REGISTRADO`, nota `RECHAZADO` | «Emitir otra nota». Dice que el dinero ya se devolvió |
| `REGISTRADO`, nota `POR_EMITIR` | El motivo del fallo y «Emitir otra nota» |

- Al abrir el panel se consulta `GET /reembolsos/:id` de cada uno cuya nota está `PENDIENTE_ENVIO` o `ENVIADO`. Si no se puede confirmar, dice «Sin confirmar».
- Antes de «Emitir otra nota» se vuelve a consultar el reembolso, porque otra persona pudo emitirla.
- «Reintentar» y «Emitir otra nota» no aparecen si falta `plat.fe.nota_credito` y la acción emite una nota. En su lugar dice que lo resuelve un encargado.
- `EMISION_EN_CURSO` muestra su mensaje y permite repetir.
- `REEMBOLSO_TERMINADO` y `NOTA_VIGENTE` vuelven a consultar: alguien ya lo resolvió.
- «Enviar por correo» reutiliza `comprobante-correo`. Trae el correo de la venta, si el comprobante lo tiene, y avisa que la nota ya se envía sola a ese correo.

### Reembolsos por resolver

- En la caja, junto a «comprobantes por emitir», aparece «N reembolsos por resolver» si hay alguno. Lo ve quien tiene `rest.caja.reembolsar`.
- El contador usa `filtro=POR_RESOLVER`. Se actualiza al entrar al Punto de Venta, al cambiar de pestaña y al terminar un reembolso.
- Al entrar al Punto de Venta también se piden los 20 más antiguos `SIN_RESPUESTA` y se consulta cada uno, de 3 en 3. Así se conoce un rechazo de SUNAT. Después se actualiza el contador. Salir de la pantalla cancela las consultas.
- El botón abre una lista con la fecha, los pedidos, el total y qué falta: «Falta registrar el dinero», «SUNAT rechazó la nota» o «La nota no se emitió».
- «Resolver» cierra la lista y abre el panel de esa venta.
- Una falla al consultar no muestra un contador ni interrumpe la caja.

### Pantalla Pedidos

- `refunded` se muestra como «Reembolsada», en gris, y se puede filtrar.
- Uno reembolsado no ofrece «Cancelar orden», ni en la lista ni en el detalle.
- Si el cambio de estado falla, se muestra el mensaje del backend. Con `PEDIDO_COBRADO` dice «El pedido ya está cobrado. Registre un reembolso» y el detalle sigue abierto.
- «Ingresos» no suma los anulados ni los reembolsados. Uno devuelto en parte sigue sumando completo.

### Datos personales

- El motivo, el correo y la URL firmada no se escriben en logs, ni en el backend ni en la consola.
- Un fallo del ticket, del PDF o del correo deja en el log el id del reembolso, el código y el tiempo.
- La URL del panel solo lleva el id del pedido.

## RF y RNF

| ID | Cobertura |
|---|---|
| REST-RF-066 | Pantalla del reembolso total o parcial, por el mismo medio o en efectivo. PIN: SP-23. Pasarela: TR-PAG |
| REST-RF-069 | Emisión, reintento, impresión y envío de las notas 01 y 07. Nota 06: solo por la API |
| REST-RF-071 y 072 | Impresión y correo de la nota |
| REST-RN-009 y TR-RN-009 | Segundo factor para emitir la nota |

Criterios del SRS: REST-CA-150, 151, 157 y 158, ahora desde la pantalla.

RNF propios: RNF-001 y 002 (desempeño), 007 (degradación), 008 (idempotencia), 010 (aislamiento), 011 (secretos), 025 (cobertura) y 026 (logs sin datos personales).

Las reglas de diseño del monorepo no aplican a este repo. El panel sigue el estilo de `comprobante-detalle`, y la lista, el de `pos-comprobantes-por-emitir`. Se verifica en tema claro, a 1280 y a 600 px.

## Plan de implementación

Rama del restaurante: `cc/SP-19b-cc09-reembolso-ui`. Los commits y los PR van al final.

1. **`pedidoId` y permiso.** `pedidoId` en los comprobantes y `plat.fe.nota_credito` en el perfil, con sus pruebas.
2. **Lista de reembolsos** con sus dos filtros y sus E2E.
3. **Ticket, PDF y correo de la nota**, con la plataforma simulada.
4. **Pantalla Pedidos.** Estado, filtro, cancelar, ingresos y el error que se ocultaba.
5. **Modelo, servicio y cálculo** en el frontend, con pruebas unitarias del total y del reparto por medio.
6. **Panel con el historial** de una venta, abierto por la URL desde el pedido y el comprobante.
7. **Formulario y envío** de un reembolso sin nota.
8. **Segundo factor y nota.** Aviso, regreso, reembolso con nota, reintento, nota nueva, impresión y correo.
9. **Reembolsos por resolver** en la caja.
10. **Revisión local.** Pasar `code-simplifier` sobre los archivos modificados y revisar su diff. Pruebas y compilación en verde.
11. **Puesta en dev**, con autorización: backend y después frontend. Sin manifiesto ni migraciones. Devolver `PLAT_SUPERVISOR_CAJA` al cajero de prueba, que conserva su segundo factor.
12. **Humo en dev** con Playwright, como cajero, como encargado y como propietario, con autorización. El usuario indica a qué correo se envía la nota. Los reembolsos y las notas no se borran. Al terminar se le quita el rol al cajero de prueba.
13. **Cierre de documentos.** Evidencia, horas reales, estado del spec, guía de ambientes y roadmap:
    - Poner las horas de SP-19b en su fila y en el total.
    - Marcar como resueltos los pendientes de SP-15 y SP-19 sobre la pantalla de reembolso.
    - Marcar en SP-19 el criterio del CI: #25 del restaurante y #131 de este repo.
14. **Commits y un PR por repo.** Confirmación antes de cada `git push`. CI en verde.

## Criterios de aceptación

Backend (E2E):

- [x] `filtro=POR_RESOLVER` trae uno `EN_PROCESO`, uno con la nota `RECHAZADO` y uno `REGISTRADO` con la nota `POR_EMITIR`. No trae uno `DESCARTADO`, uno sin nota ni uno con la nota aceptada.
- [x] Un reembolso con una nota rechazada y otra posterior aceptada no aparece en `POR_RESOLVER`.
- [x] `filtro=SIN_RESPUESTA` trae solo los que tienen la última nota `PENDIENTE_ENVIO` o `ENVIADO`.
- [x] La lista no llama a la plataforma y no trae reembolsos de otra sucursal. Sin `filtro` responde 400.
- [x] El ticket y el PDF de una nota devuelven lo que da la plataforma para esa nota, no para la boleta.
- [x] El ticket, el PDF y el correo de un reembolso sin nota con número responden 409 `NOTA_SIN_NUMERO` sin llamar a la plataforma.
- [x] La clave del correo de una nota llega a la plataforma como `Idempotency-Key`. «cliente@correo» responde 400.
- [x] Con la plataforma apagada, las tres rutas de la nota responden 503, y el log no contiene el correo, la URL ni el token.
- [x] Sin `rest.caja.reembolsar`, en modo `PERMISOS`, las cuatro rutas nuevas responden 403. Las de la nota, con un id de otra sucursal, 404.
- [x] `GET /comprobantes` trae `pedidoId`, y en una mesa es uno de sus pedidos.
- [x] El perfil de un encargado trae `plat.fe.nota_credito` en `administracion`. El de un cajero, no.

Formulario (pruebas unitarias):

- [x] Con «Toda la venta», la petición no lleva `lineas`. Con platos elegidos, lleva solo los que tienen cantidad.
- [x] Una venta de 80 pagada con 50 en efectivo y 30 por Yape propone 30 por Yape y 50 en efectivo. Al devolver 40, propone 30 por Yape y 10 en efectivo.
- [x] Un monto editado no cambia al modificar los platos, y el botón queda deshabilitado mientras no cuadre.
- [x] Un medio por encima de su máximo no se envía.
- [x] Sin caja en este navegador se elige entre las abiertas. Sin ninguna, no se puede enviar.
- [x] Un motivo con menos de 5 caracteres, sin contar los espacios de los extremos, no se envía.
- [x] Tras un 4xx, el siguiente envío lleva otro `id` y conserva lo escrito.
- [x] Sin respuesta, «Comprobar» envía el mismo cuerpo con el mismo `id`.
- [x] Mientras se envía, el panel no se cierra y no sale una segunda petición.

Segundo factor y permisos (pruebas unitarias):

- [x] Con el factor verificado hace 11 minutos, una venta con boleta muestra «Verificar» y no el formulario. Con 9 minutos, muestra el formulario.
- [x] Una venta sin comprobante no pide el segundo factor.
- [x] «Verificar» lleva a la plataforma con una URL de regreso que contiene `reembolso=<pedidoId>`.
- [x] Abrir una pantalla con ese parámetro muestra el panel de esa venta, aunque el pedido no esté en la lista.
- [x] `SEGUNDO_FACTOR_REQUERIDO` muestra el aviso y no cierra la sesión.
- [x] Sin `plat.fe.nota_credito`, una venta con boleta muestra el aviso del encargado y ningún botón. Una sin comprobante muestra «Reembolsar».
- [x] Reintentar uno cuya nota ya tiene número no pide el segundo factor.

Estados, caja y pedidos (pruebas unitarias):

- [x] Cada estado de un reembolso muestra solo las acciones de su tabla. Uno `DESCARTADO` no aparece.
- [x] `EN_PROCESO` dice que no se entregue el dinero.
- [x] El contador de la caja no aparece con 0 ni si la consulta falla.
- [x] Al entrar al Punto de Venta se consultan como máximo 20 notas sin respuesta, de 3 en 3. Salir las cancela.
- [x] Un pedido `refunded` dice «Reembolsada», no ofrece «Cancelar orden» y no suma en «Ingresos».
- [x] Cancelar un pedido cobrado muestra «El pedido ya está cobrado. Registre un reembolso».

Humo en dev (Playwright, a 1280 y 600 px, consola sin errores nuevos):

- [x] Como cajero, una venta sin comprobante se devuelve completa desde el detalle del pedido, y el cierre de caja muestra el reembolso.
- [x] Como cajero, el detalle de una boleta muestra el aviso del encargado.
- [x] Como encargado, al abrir el reembolso de una boleta se pasa por el segundo factor y se vuelve a la misma venta. Un plato se devuelve con nota 07 (REST-CA-150).
- [x] Una factura se devuelve completa desde la pantalla Comprobantes, con nota 01 (REST-CA-157).
- [x] La nota se imprime, se descarga y llega por correo a la dirección indicada.
- [x] Con la API de la plataforma detenida, el reembolso queda `EN_PROCESO` y la caja muestra «1 reembolso por resolver». Al encenderla, «Reintentar» lo registra y el botón desaparece.
- [x] Como propietario, en un navegador sin caja, el reembolso ofrece las cajas abiertas de la sucursal.

Cierre:

- [x] El CI de los dos PR termina en verde: #26 de `project-restaurant` y #132 de este repo.
- [x] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`.

## Decisiones

Del usuario (2027-01-02):

- **Sí:** el reembolso se abre desde el pedido y desde el comprobante. **No:** solo desde el pedido, porque Pedidos carga pocos. Tampoco desde el Listado de Ventas.
- **Sí:** elegir entre las cajas abiertas de la sucursal. **No:** solo la de este navegador.
- **Sí:** pedir el segundo factor al abrir el panel. **No:** guardar un borrador para pedirlo al final.
- **Sí:** la caja avisa los `EN_PROCESO` y las notas rechazadas. **No:** solo los `EN_PROCESO`.
- **Sí:** ticket, PDF A4 y correo de la nota. El roadmap no pedía el A4.
- **Sí:** siempre nota 01 al devolver todo. **No:** un selector entre 01 y 06. La caja no decide un código tributario.
- **Sí:** un aviso a quien no puede emitir la nota. **No:** ocultar el botón sin explicación.
- **Sí:** corregir en Pedidos el estado, el botón de cancelar y los ingresos de los reembolsados por completo. **No:** ingresos netos exactos.

Propuestas al redactar, para revisar antes de aprobar:

- **Sí:** el panel se abre por un parámetro de la URL. Sobrevive a la salida hacia la plataforma sin guardar nada en el navegador.
- **Sí:** pedir el factor si le quedan menos de 5 minutos. Deja tiempo para llenar el formulario y para la emisión.
- **Sí:** «Verificar» lo pulsa el usuario. **No:** redirigir solo. Con el reloj del equipo mal puesto, el navegador entraría en un ciclo.
- **Sí:** proponer primero los medios distintos del efectivo. Devuelve por donde se pagó y conserva el efectivo de la caja.
- **Sí:** leer los rechazos de SUNAT al entrar al Punto de Venta. **No:** una tarea en el backend, que no tiene el token de un usuario para llamar a TR-FE.
- **Sí:** rutas de la nota bajo `/reembolsos/:id/nota`. **No:** mezclarlas en `/comprobantes`, que lista ventas.
- **Sí:** quien termina un `EN_PROCESO` con la nota ya emitida puede ser un cajero. Solo falta registrar el dinero.
- **No:** canvas ni pantalla tipo del monorepo. Este repo conserva su estilo, como en SP-18b.

Cambios al implementar, para revisar al final:

- **Sí:** `documentos-emitidos.service.ts` en lugar de `fallo-de-la-plataforma.ts`. El ticket, el PDF y el correo son iguales para un comprobante y una nota, así que se comparte todo y no solo el manejo del fallo.
- **Sí:** cada línea de `GET /reembolsos/venta/:pedidoId` agrega `pedido`, el número de su pedido. Sin él no se pueden agrupar las líneas de una mesa.
- **Sí:** la elección de la caja va en su propio componente, porque también la usa «Reintentar».
- **Sí:** «Hacer otro reembolso» se oculta hasta volver a consultar la venta. En el humo aparecía deshabilitado tras cada reembolso.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| El cajero entrega el dinero con el reembolso `EN_PROCESO` | El texto dice que no lo entregue. Si ya lo hizo, el reintento lo registra y el contador de la caja lo recuerda |
| El factor vence mientras se llena el formulario | El margen es de 5 minutos. Si vence, nada se movió y se llena otra vez |
| El reloj del equipo está adelantado y siempre pide verificar | El aviso pide revisar la hora del equipo si sigue apareciendo tras verificar |
| El encargado usa el equipo del cajero y deja su sesión abierta | Es el riesgo de hoy. El cierre por inactividad lo acota. Se resuelve con el PIN de SP-23 |
| Se elige la caja de otra persona | La confirmación nombra la caja. El reembolso queda auditado con su autor |
| Una nota sin respuesta más allá de las 20 más antiguas | Se consultan en la siguiente entrada a la caja. Con resumen diario pueden acumularse: se mide en SP-27 |
| Nadie entra al Punto de Venta y un rechazo no se ve | El panel de la venta y el monitor también lo muestran |
| Consultar las notas compite con un cobro | De 3 en 3, una sola vez por entrada y se cancela al salir |
| El correo manual repite el automático | El formulario avisa que la nota se envía sola al correo de la venta |
| El reembolso con nota tarda de 13 a 18 s en dev | La espera tiene su mensaje. Si se corta, queda `EN_PROCESO`. Se mide en SP-27 |

## Lo que **no** entra en este spec

- PIN de supervisor (SP-23).
- Nota 06 desde la pantalla.
- Borrador del formulario.
- Ingresos netos de reembolsos parciales.
- Reembolso desde el Listado de Ventas.
- Lista histórica de reembolsos.
- XML y CDR de la nota en el restaurante.
- Ticketera (SP-22).
- Devolución por pasarela (TR-PAG).
- Staging y producción (SP-27 y SP-29).

Cada uno, si llega, va en su propio spec.
