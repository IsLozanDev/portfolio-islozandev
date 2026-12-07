# SPEC 58b — Facturación electrónica: nota de crédito manual desde el detalle del monitor

> **Status:** Implementado
> **Depends on:** SPEC 58, SPEC 57, SPEC 54, SPEC 15b, SPEC 15c, SPEC 15d
> **Date:** 2026-12-06
> **Objective:** Permitir al encargado de facturación emitir, desde el detalle del monitor, una nota de crédito de cualquier tipo soportado (01 a 07 y 09) sobre una factura o boleta aceptada, en un panel lateral que arma las líneas a partir de las del comprobante origen y valida el saldo antes de enviar (UI de TR-RF-055).

## Por qué existe este spec

Sale de partir la parte C del R2-08 (ver Decisiones del 58): el usuario pidió la nota de crédito manual con todos los tipos y editor de líneas, que no cabía en el 58. Este spec monta la acción «Nota de crédito» en el lugar que el 58 deja en la barra del detalle. No tiene fila en `docs/roadmap-specs.md` todavía.

Estimado: 7-8 h (1,5 h de back y manifiesto, 1 h de modelos y utilidades, 3 h de panel y editor, 0,5 h de acción y MFA, 1 h de verificación). El canvas ya está hecho. Si pasa de 10 h, se recorta en este orden: (1) la NC 05 (descuento por ítem) queda fuera del selector, (2) la NC 03 (corrección) queda fuera del selector.

Lo que hay en el código hoy (revisado al redactar):

- API del 54: `POST /v1/fe/comprobantes/:id/notas-credito` con cabecera `Idempotency-Key` (uuid) y cuerpo `{ tipo_nota, motivo, serie?, lineas? }`. `motivo` de 5 a 250 caracteres. `lineas` obligatorias salvo en las NC 01, 02 y 06, que copian las del origen y las rechazan si vienen; NC 03 con monto 0. Responde 201 con `ComprobanteEmitidoDto` (`comprobante_id`, `serie`, `numero`, `numero_formateado`, `estado`, `totales`) o 200 si la clave se repite con el mismo contenido. Permiso `plat.fe.nota_credito`, sensible (aal2).
- Errores del 54: 400 `SOLICITUD_INVALIDA` y `DATOS_COMPROBANTE_INVALIDOS`; 404 `COMPROBANTE_NO_ENCONTRADO` y `EMISOR_NO_ENCONTRADO`; 409 `ORIGEN_NO_ACEPTADO`, `EMISOR_NO_HABILITADO` e `IDEMPOTENCIA_CONFLICTO`; 422 `TIPO_NOTA_NO_SOPORTADO`, `NOTA_SOBRE_NOTA`, `MONTO_SUPERA_SALDO`, `NOTA_TOTAL_CON_NOTAS_PREVIAS`, `SERIE_NOTA_NO_CONFIGURADA`, `SERIE_NO_CORRESPONDE`, `SERIE_AMBIGUA` y `CODIGO_SUNAT_INVALIDO`.
- Dominio del 54 (`domain/nota/tipo-nota.ts`): `TIPOS_NOTA_CREDITO_SOPORTADOS` (01-07 y 09), `TIPOS_NC_TOTALES` (01, 02, 06), `TIPO_NC_CORRECCION` (03) y `DESCRIPCION_TIPO_NOTA`. `calcularSaldo` en `domain/nota/saldo.ts`: total − NC + ND, sin las rechazadas.
- Detalle del monitor (57), `GET /v1/fe/monitor/comprobantes/:id` con `plat.fe.monitorear`: no trae líneas, saldo ni tasa de IGV. Esos datos solo están en `GET /v1/fe/comprobantes/:id`, que pide `plat.fe.emitir`.
- Manifiesto PLAT `1.43.0`. `PLAT_ENCARGADO_FACTURACION` no tiene `plat.fe.nota_credito` ni `plat.fe.emitir`.
- Paso por MFA en el front: `sesion.contexto()?.mfaVigente` y la ruta `CONFIG_AUTH.rutas.mfa` con retorno (patrón de `auditoria-lista`, 20c). El interceptor de `shared/auth` lleva a MFA ante 401 `MFA_REQUERIDA`.
- `PanelLateralService` (`shared/ui`): ancho fijo `min(480px, 100vw)`.

## Alcance

**Entra:**

- **Back, detalle del monitor (57).** `GET /v1/fe/monitor/comprobantes/:id` suma tres campos:
  - `lineas`: las del comprobante, con la forma de `LineaDetalleDto` (`orden`, `codigo`, `descripcion`, `unidad`, `cantidad`, `valor_unitario`, `afectacion_igv`, `valor_venta`, `igv`, `precio_unitario`).
  - `saldo`: de una factura o boleta, con `calcularSaldo` y `notasDe`, como `ConsultarComprobante`. `null` en una nota.
  - `tasa_igv`: la tasa aplicada (`'0.1800'`), para la vista previa del total.
  Mismo permiso y mismo alcance por sucursal que hoy. La lista y la exportación no cambian.
- **Manifiesto PLAT** (versión menor siguiente a la del 58): `PLAT_ENCARGADO_FACTURACION` recibe `plat.fe.nota_credito`.
- **Acción «Nota de crédito»** en la barra del detalle del 58 (ícono `receipt`, botón con borde). Se muestra con `plat.fe.nota_credito`, tipo `FACTURA` o `BOLETA`, y estado `ACEPTADO` o `ACEPTADO_CON_OBSERVACIONES`.
  - Sin MFA vigente, va a la ruta de MFA con retorno `/admin/fe/monitor/:id?accion=nota-credito`. Al volver, el detalle abre el panel y quita el parámetro de la URL (`replaceUrl`).
  - El «Emitir NC 01» del aviso `PLAZO_BAJA_VENCIDO` del 58 usa el mismo camino con `&tipo=01`, y el panel abre con la NC 01 elegida.
- **Panel lateral «Nota de crédito»** (`PanelLateralService`, ancho estándar de 480 px):
  - **Encabezado:** «Nota de crédito» y «Modifica la factura F001-00000098 · Cliente SAC».
  - **Origen:** total del comprobante y saldo disponible.
  - **Tipo:** select con los ocho tipos, «07 · Devolución por ítem». Por defecto 07, o el de `?tipo=`. Si el saldo es menor que el total, 01, 02 y 06 quedan deshabilitados, con la ayuda «Las anulaciones y la devolución total no están disponibles: el comprobante ya tiene notas de crédito.».
  - **Motivo:** obligatorio, de 5 a 250 caracteres, con contador.
  - **Líneas, según la forma del tipo:**
    - *Total* (01, 02, 06): franja informativa «La nota repite las N líneas de la factura y la anula por completo» y la lista de líneas solo de lectura. No envía `lineas`.
    - *Devolución por ítem* (07): las líneas del origen con casilla. Al marcar una, aparece un selector de cantidad de 1 a la cantidad del origen. Envía las marcadas con la cantidad elegida y el resto de datos del origen.
    - *Descuento por ítem* (05): las líneas del origen con casilla. Al marcar una, aparece «Descuento sin IGV (S/)», mayor que 0 y no mayor que el valor de venta de la línea. Envía cantidad 1 y valor unitario igual al descuento, con la descripción y la afectación del origen.
    - *Corrección* (03): las líneas del origen con casilla. Al marcar una, aparece «Descripción correcta». Envía la descripción nueva con la cantidad del origen y valor unitario 0. La ayuda dice que la corrección va con monto 0.
    - *Línea libre* (04, 09): «Descripción» y «Monto sin IGV (S/)», mayor que 0. Envía una línea con unidad `ZZ`, cantidad 1 y valor unitario igual al monto. La afectación es la del origen si tiene una sola. Si tiene varias, aparece un select con las afectaciones que trae el origen.
  - **Totales en vivo:** valor de venta, IGV con `tasa_igv` (solo sobre afectación 10) y total de la nota. Si el total supera el saldo, el total se pinta en error, aparece la franja «El monto supera el saldo disponible del comprobante (S/ 120,00)» y «Emitir nota» se deshabilita. En las formas por ítem, también se deshabilita si no hay líneas marcadas.
  - **Pie:** «Se envía a SUNAT al emitir.», «Cancelar» y «Emitir nota».
- **Emisión:**
  - **Clave de idempotencia:** se genera con `crypto.randomUUID()` al pulsar «Emitir nota». Se reusa solo si el intento anterior falló por red (status 0) o 5xx y el cuerpo no cambió.
  - **201 o 200:** aviso «Nota de crédito FC01-00000012 emitida», cierre del panel y navegación a `/admin/fe/monitor/:idDeLaNota`.
  - **4xx:** el panel sigue abierto con lo editado y una franja de error arriba del cuerpo con el mensaje en español del código.
  - **`SERIE_AMBIGUA`:** además, aparece el campo «Serie de la nota» (texto, con la letra F o B del origen) y se reintenta con `serie`.
  - **401 `MFA_REQUERIDA`** (el MFA venció con el panel abierto): lo atiende el interceptor de `shared/auth` y lo editado se pierde.
- **Mensajes en español** para cada código del 54 que puede devolver la emisión.
- **Canvas** «Vitrina · Diseño UI», página «58b · Nota de crédito» (ya diseñada al redactar): NC 07 con líneas del origen, NC 01 total, NC 04 con línea libre, monto mayor que el saldo con tipos totales bloqueados, NC 03 en oscuro y el panel a 600 px. Es la referencia visual.
- **Verificación** con Playwright en claro, oscuro y 600 px.

**No entra:**

- Nota de débito manual.
- Líneas nuevas que no estén en el origen, o cambiar la unidad o la afectación de una línea del origen.
- Elegir la serie de la nota sin que el back la pida (selector de series de TR-SEQ).
- Borrador del panel, ni recuperar lo editado si el MFA vence a mitad.
- Que la acción «Nota de crédito» aparezca en la lista del monitor o en otras pantallas.
- Panel lateral más ancho en `shared/ui`.

## Base de código reutilizada

| Pieza | Qué se hace |
| --- | --- |
| `comprobantes-ui` (62, 58) | Lib destino. `monitor-detalle` suma la acción; `solicitar.ts`, `error-fe.ts`, `PERMISOS_FE_UI`. |
| `consultar-comprobante.ts` (54) | Mismo cálculo de saldo (`calcularSaldo` + `notasDe`) en el detalle del monitor. |
| `LineaDetalleDto` (`comprobantes.dto.ts`) | Se reusa en `ComprobanteMonitorDetalleDto`. |
| `domain/nota/tipo-nota.ts` (54) | Fuente de los tipos y sus nombres; el front repite códigos y nombres en su modelo, porque no importa el dominio del back. |
| `PanelLateralService`, `vit-acciones-formulario`, `AvisosService` (`shared/ui`) | Panel, pie y aviso de éxito. |
| `auditoria-lista` (20c) | Paso por MFA con retorno. |

## Modelo de datos

No hay tablas, migraciones ni eventos nuevos.

### Back: `libs/plataforma/comprobantes/src/`

| Archivo | Cambio |
| --- | --- |
| `application/ports/lectura-monitor.ts` | `ComprobanteMonitorDetalle` suma `lineas` (tipo de línea de lectura) y `tasaIgv`. |
| `infrastructure/typeorm/lectura-monitor.typeorm.ts` | `detalle()` lee las líneas del comprobante (ordenadas por `orden`) y la tasa, con `QueryBuilder` dentro del mismo alcance. |
| `application/monitor/consultar-comprobante-monitor.ts` | Calcula `saldo` para factura y boleta con `calcularSaldo` y `RepositorioComprobantes.notasDe`; `null` en notas. |
| `interface/monitor.dto.ts` | `ComprobanteMonitorDetalleDto` suma `lineas: LineaDetalleDto[]`, `saldo: string \| null` y `tasa_igv: string`, con su OpenAPI. |

### Manifiesto PLAT

`PLAT_ENCARGADO_FACTURACION.permisos` suma `plat.fe.nota_credito`; versión menor siguiente. Si `manifiesto.aplicar.spec.ts` cuenta permisos de roles, se actualiza.

### Front: `libs/plataforma/comprobantes-ui/src/lib/`

| Carpeta | Archivo | Contiene |
| --- | --- | --- |
| `models/` | `nota-credito.ts` | `TIPOS_NOTA_CREDITO` (código, nombre, forma), `FormaNotaCredito` (`TOTAL`, `DEVOLUCION`, `DESCUENTO`, `CORRECCION`, `LIBRE`), `TIPO_NOTA_POR_DEFECTO = '07'`, `LARGO_MINIMO_MOTIVO_NOTA = 5`, `LARGO_MAXIMO_MOTIVO_NOTA = 250`, `UNIDAD_LINEA_LIBRE = 'ZZ'`, `SolicitudNotaCredito` y su mapeo al cuerpo del 54. |
| `models/` | `comprobante-monitor.ts` | `DetalleMonitor` suma `lineas`, `saldo` y `tasaIgv`, con su mapeo. |
| `models/` | `mensajes-nota-credito.ts` | Textos del panel y mensaje por código de error. |
| `models/` | `permisos-fe.ts` | Suma `notaCredito`. |
| `services/` | `notas-credito.cliente.ts` | `emitirNotaCredito(comprobanteId, solicitud, claveIdempotencia)`. |
| `utils/` | `tipos-nota-disponibles.ts` | Tipos habilitados según saldo y total. |
| `utils/` | `armar-nota-credito.ts` | Líneas a enviar según la forma y la selección, totales de la vista previa y validez (`motivo`, líneas marcadas, saldo). |
| `components/` | `panel-nota-credito/` | El panel: tipo, motivo, totales, errores, emisión. |
| `components/` | `lineas-nota/` | Editor de líneas por forma (casillas, cantidad, descuento, descripción y línea libre). |
| `pages/` | `monitor-detalle/` | Acción «Nota de crédito», paso por MFA, `?accion=nota-credito&tipo=` y navegación a la nota emitida. |

`index.ts` no cambia.

## Plan de implementación

1. **Canvas.** La página «58b · Nota de crédito» ya existe; solo se ajusta si el spec cambia antes de implementarse.
2. **Back.** Puerto, adaptador, caso de uso y DTO del detalle del monitor con `lineas`, `saldo` y `tasa_igv`. Pruebas:
   - de aplicación: saldo de una factura con una NC previa, y `null` en una nota;
   - de integración del adaptador: líneas en orden y alcance por sucursal intacto (otra sucursal sigue en 404).
3. **Manifiesto.** `plat.fe.nota_credito` para el encargado; versión siguiente; prueba del manifiesto al día.
4. **Modelos, cliente y utilidades** con pruebas:
   - armado por forma: 01 sin líneas; 07 con la cantidad elegida; 05 con cantidad 1 y valor igual al descuento; 03 con valor 0; 04 con unidad `ZZ`;
   - totales con IGV solo sobre afectación 10;
   - tipos totales deshabilitados con saldo menor que el total;
   - inválido sin líneas marcadas, con total mayor que el saldo o con motivo fuera de 5-250.
5. **Panel y editor de líneas** según el canvas, en claro, oscuro y 600 px.
6. **Acción en el detalle.** Botón según permiso, tipo y estado; paso por MFA con `?accion=nota-credito`; `?tipo=01` desde el aviso de plazo de baja; emisión con clave de idempotencia; aviso y navegación al detalle de la nota; errores en el panel; `SERIE_AMBIGUA` con campo de serie.
7. **Cierre:**
   - `code-simplifier` sobre los archivos tocados;
   - manifiesto aplicado en Supabase dev;
   - verificación con Playwright (abajo);
   - `npx nx run-many -t lint test -p comprobantes comprobantes-ui seguridad plataforma-admin`.

### Verificación con Playwright

Con `nx serve` de `api` y `plataforma-admin`, sesión de `PLAT_ENCARGADO_FACTURACION` con aal2 y, en dev, una factura aceptada por el simulador con tres líneas:

- emitir una NC 07 de una línea y comprobar que abre el detalle de la nota;
- intentar una NC 07 por encima del nuevo saldo y comprobar que «Emitir nota» queda deshabilitado;
- comprobar que 01, 02 y 06 aparecen bloqueados;
- entrar con aal1 y comprobar que pasa por MFA y vuelve con el panel abierto.

Revisar la consola sin errores y tomar capturas del panel en claro, oscuro y 600 px.

## Criterios de aceptación

- [ ] `GET /v1/fe/monitor/comprobantes/:id` de una factura trae `lineas`, `saldo` y `tasa_igv`; el de una nota trae `saldo: null`; OpenAPI los documenta.
- [ ] Con `plat.fe.nota_credito`, una factura o boleta aceptada (o aceptada con observaciones) muestra «Nota de crédito»; una rechazada, pendiente, anulada o una nota no la muestra; sin el permiso no aparece.
- [ ] `PLAT_ENCARGADO_FACTURACION` tiene `plat.fe.nota_credito` después de aplicar el manifiesto.
- [ ] Sin MFA vigente, «Nota de crédito» lleva a MFA y al volver el panel está abierto y la URL ya no tiene `accion`.
- [ ] Desde el aviso de plazo de baja vencido del 58, «Emitir NC 01» abre el panel con la NC 01 elegida.
- [ ] TR-RF-055 (UI): con una NC 07 de 2 de 8 unidades a S/ 22,00 sin IGV, el panel muestra valor de venta S/ 44,00, IGV S/ 7,92 y total S/ 51,92, y el cuerpo enviado lleva esa línea con cantidad 2.
- [ ] Una NC 01 se envía sin `lineas` y el panel muestra las líneas del origen solo de lectura.
- [ ] Una NC 03 envía valor unitario 0 con la descripción corregida; una NC 04 envía una línea `ZZ` de cantidad 1 con el monto escrito.
- [ ] Con saldo menor que el total, 01, 02 y 06 están deshabilitados en el select con su ayuda.
- [ ] Si el total de la nota supera el saldo, aparece el mensaje de saldo y «Emitir nota» está deshabilitado; sin líneas marcadas en 05, 07 o 03, también.
- [ ] Al emitir, aparece «Nota de crédito <serie-número> emitida» y se abre el detalle de la nota en el monitor.
- [ ] Un 4xx deja el panel abierto con lo editado y el mensaje en español del código; `SERIE_AMBIGUA` muestra el campo de serie y el reintento lo envía.
- [ ] Reintentar tras un error de red con el mismo contenido reusa la `Idempotency-Key`; cambiar el contenido genera otra.
- [ ] El panel se ve bien en tema claro y oscuro y a 600 px, solo con tokens de color, y usa `PanelLateralService`.
- [ ] La consola del navegador no tiene errores en los recorridos de la verificación.
- [ ] `comprobantes-ui` sigue la estructura de libs Angular de `CLAUDE.md`.
- [ ] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`.
- [ ] `npx nx run-many -t lint test -p comprobantes comprobantes-ui seguridad plataforma-admin` verde; `nx affected` verde en el CI del PR.

## Decisiones

- **Sí:** líneas y saldo en el detalle del monitor (57) y `plat.fe.nota_credito` para el encargado. Decisión del usuario. Ningún rol necesita `plat.fe.emitir` para corregir desde el monitor, y el panel no hace una segunda llamada.
- **Sí:** `tasa_igv` en el mismo detalle. Sin ella, la vista previa del total tendría que repetir el 18 % en el front.
- **Sí:** las líneas parten del origen; no se agregan líneas nuevas. Decisión del usuario. Lo que SUNAT acepta en una NC es corregir lo emitido, y escribir líneas a mano invita a errores.
- **Sí:** línea libre con descripción y monto para 04 y 09, unidad `ZZ` y cantidad 1. Decisión del usuario.
- **Sí:** serie automática; el campo de serie solo aparece ante `SERIE_AMBIGUA`. Decisión del usuario.
- **Sí:** al emitir, ir al detalle de la nota nueva. Decisión del usuario. Ahí se ve si SUNAT la acepta.
- **Sí:** MFA al abrir el panel, no al emitir. Decisión del usuario. Así no se pierde lo editado.
- **No:** nota de débito en este spec. Decisión del usuario.
- **Sí:** canvas antes del spec. Decisión del usuario, y regla de `CLAUDE.md`: el editor de líneas no calza en ninguna pantalla tipo.
- **Sí:** panel del ancho estándar (480 px) con las líneas como tarjetas apiladas. Ensanchar el panel tocaba `shared/ui` y todas sus pantallas; en 480 px caben la casilla, la descripción y un control por línea.
- **Sí:** validar el saldo en el front además del back. El usuario ve el problema antes de enviar; el 422 `MONTO_SUPERA_SALDO` queda como red si otra nota entra entre la carga y el envío.
- **Sí:** tipos y nombres de NC repetidos en el modelo del front. `comprobantes-ui` no puede importar el dominio del back; son ocho códigos del catálogo 09, estables.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| La vista previa del IGV difiere del cálculo del back por redondeo | Al implementar se copia la regla de redondeo del cálculo del 51. La vista previa es informativa: el back manda y el detalle de la nota muestra el total real. |
| Otra nota sobre el mismo origen entra mientras el panel está abierto | El back bloquea la fila del origen y responde `MONTO_SUPERA_SALDO` o `NOTA_TOTAL_CON_NOTAS_PREVIAS`; el panel muestra el mensaje y «Actualizar» del detalle recarga el saldo. |
| El MFA vence con el panel abierto y se pierde lo editado | Ventana corta (el MFA se pide al abrir). Queda fuera de alcance guardar borrador. |
| El cambio al detalle del 57 rompe consumidores del DTO | Solo suma campos; el único consumidor es el 58. |
| Choque de versión del manifiesto con el 58 u otro spec de la ola | El segundo PR se rebasa y toma la versión siguiente. |
| Sin factura aceptada con varias líneas en dev | Se emite una con el simulador del 50 antes de la verificación. |

## Lo que **no** entra en este spec

- Nota de débito manual.
- Líneas nuevas o cambio de unidad o afectación.
- Selector de serie de TR-SEQ.
- Borrador del panel.
- La acción fuera del detalle del monitor.
- Panel lateral ancho en `shared/ui`.

Cada uno, si llega, va en su propio spec.
