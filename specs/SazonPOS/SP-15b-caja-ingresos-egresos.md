# SPEC SP-15b — SazónPOS: ingresos y egresos manuales de caja

> **Status:** Implementado
> **Depends on:** SPEC SP-03, SPEC SP-09, SPEC SP-11, SPEC SP-12b, SPEC SP-14, SPEC SP-15
> **Date:** 2026-12-31
> **Objective:** Que el cajero registre el efectivo que entra o sale de su caja sin ser una venta, y que el arqueo lo cuente en lo esperado.

## Por qué existe este spec

Pendiente que dejó SP-15 en `docs/roadmap-sazonpos.md`, recomendado antes del piloto. El código vive en `D:\Proyecto\_isLozanDev\restaurant`. En el monorepo cambian el manifiesto REST, sus pruebas y documentos.

Horas reales: pendientes de que las indique el usuario.

Lo que se encontró al leer el código (2026-12-31):

- Desde SP-15, cerrar con cualquier diferencia exige una nota. Pagar a un proveedor desde la caja sale como faltante.
- El backend no tiene nada de RF-053.
- En el frontend, `recordCashTransaction`, `getCashRegisterBalance` y `openCashRegister` de `payment.service.ts` devuelven datos inventados. Nadie las usa.
- El esperado se calcula solo en `arqueo.service.ts`. El cierre, el historial y los reportes lo toman de ahí.
- `cambiarSesionActiva` y `cambiarYAuditar`, en `pos.service.ts`, ya bloquean la caja y auditan en la misma transacción. Se reutilizan.
- El SRS REST no está en este equipo. RF-053 se cita por su nombre en el checklist, sin criterios REST-CA.

## Alcance

**Entra:**

- Registrar ingresos y egresos de efectivo en una caja física abierta.
- Concepto de una lista fija, detalle obligatorio y número de comprobante opcional.
- Anular un movimiento con motivo, mientras la caja sigue abierta.
- Rechazo de un egreso mayor que el efectivo esperado.
- Permiso nuevo `rest.caja.registrar_movimiento` y manifiesto REST 1.4.0.
- Ingresos y egresos en el arqueo, el cierre, el historial, el Excel de sesión y el consolidado diario.
- Auditoría de cada registro y anulación.
- Retiro de las tres funciones simuladas del frontend.

**Fuera de alcance (otros specs):**

- Movimientos por Yape, Plin, tarjeta o transferencia.
- Foto del comprobante (TR-ARC).
- Conceptos editables por tenant (TR-CAT).
- Enlazar el egreso con una orden de compra o un proveedor.
- Traslados entre cajas y caja chica con rendición.
- Límite de monto por rol, aprobación o PIN de supervisor.
- Pantalla para el reembolso. Sigue como pendiente del roadmap.
- Staging y producción: SP-27 y SP-29.

## Modelo de datos

Migración `1700000000007-movimientos-de-caja.ts`.

### `pos.pos_session_movimientos` (nueva)

```sql
id               uuid          PRIMARY KEY,          -- lo genera la pantalla
session_id       uuid          NOT NULL REFERENCES pos.pos_sessions (id) ON DELETE CASCADE,
tipo             varchar(10)   NOT NULL,             -- 'ingreso' | 'egreso'
concepto         varchar(20)   NOT NULL,
monto            numeric(10,2) NOT NULL CHECK (monto > 0),
detalle          varchar(200)  NOT NULL CHECK (btrim(detalle) <> ''),
comprobante      varchar(50)   NULL,
registrado_por   uuid          NOT NULL REFERENCES app_auth.users (id),
registrado_en    timestamptz   NOT NULL DEFAULT now(),
anulado_por      uuid          NULL REFERENCES app_auth.users (id),
anulado_en       timestamptz   NULL,
motivo_anulacion varchar(500)  NULL
-- CHECK: el concepto corresponde al tipo
-- CHECK: los tres campos de anulación van juntos, o los tres nulos
-- índice por session_id
```

### Conceptos

| Tipo | `concepto` | Etiqueta |
|---|---|---|
| `ingreso` | `fondo_adicional` | Fondo adicional |
| `ingreso` | `otro_ingreso` | Otro ingreso |
| `egreso` | `pago_proveedor` | Pago a proveedor |
| `egreso` | `gasto_menor` | Gasto menor |
| `egreso` | `retiro_efectivo` | Retiro de efectivo |
| `egreso` | `otro_egreso` | Otro egreso |

Viven en `src/modules/pos/conceptos-de-movimiento.ts`, la única lista del backend.

### Convenciones

- El monto siempre es positivo. El signo lo da el tipo.
- Un movimiento no se edita ni se borra. Los anulados no suman.
- Efectivo esperado = apertura + ventas + ingresos − egresos − reembolsos.
- Los movimientos no cambian `total_sales`, `total_cash_sales`, `total_refunds` ni `transaction_count`.
- Una caja cerrada conserva el esperado que guardó al cerrar.

### Condición y reversa

- La migración solo agrega una tabla. No exige cerrar las cajas.
- La reversa falla con un mensaje claro si una caja `active` o `suspended` tiene movimientos sin anular: su esperado cambiaría.
- La reversa borra la tabla. Las cajas cerradas conservan su esperado, pero se pierde el detalle que lo explica.

## API del restaurante

```ts
interface RegistrarMovimientoDto {
  id: string;            // uuid que genera la pantalla
  tipo: 'ingreso' | 'egreso';
  concepto: ConceptoDeMovimiento;
  monto: number;         // mayor que 0, dos decimales
  detalle: string;       // 1 a 200, sin contar espacios de los extremos
  comprobante?: string;  // hasta 50
}
```

| Ruta | Permiso | Qué hace |
|---|---|---|
| `GET /pos/sessions/:id/movimientos` | `rest.caja.ver`, con `@PermiteTerminar` | Lista los movimientos, incluidos los anulados, del más reciente al más antiguo |
| `POST /pos/sessions/:id/movimientos` | `rest.caja.registrar_movimiento` | Registra y devuelve el movimiento |
| `POST /pos/sessions/:id/movimientos/:movimientoId/anular` | `rest.caja.registrar_movimiento` | Recibe `motivo` obligatorio, hasta 500. Devuelve el movimiento anulado |
| `GET /pos/sessions/:id/arqueo` | Sin cambio | Cada línea agrega `ingresos` y `egresos`. Son 0 fuera de efectivo |
| `GET /pos/sessions/history` | Sin cambio | `arqueo` trae los mismos campos nuevos |
| `GET /pos/reports/cash-drawer/:sessionId` | Sin cambio | Agrega `total_ingresos` y `total_egresos` |

Las dos rutas `POST` llevan `@Roles('restaurant_admin', 'manager', 'cashier')`, como las demás de caja.

Errores nuevos:

| Código | HTTP | Cuándo |
|---|---|---|
| `CONCEPTO_NO_CORRESPONDE` | 400 | El concepto es de otro tipo |
| `CAJA_SIN_EFECTIVO` | 400 | La caja es la ONLINE |
| `EFECTIVO_INSUFICIENTE` | 409 | El egreso, o la anulación de un ingreso, supera el efectivo esperado. Trae `disponible` |
| `MOVIMIENTO_REPETIDO` | 409 | El `id` ya existe con otros datos o en otra caja |
| `MOVIMIENTO_YA_ANULADO` | 409 | Se anula por segunda vez |

Una caja cerrada o suspendida responde 400, como hoy. Un movimiento de otra caja o de otra sucursal responde 404.

## Archivos

Restaurante, `backend/`:

```
src/migrations/1700000000007-movimientos-de-caja.ts          nuevo
src/modules/pos/conceptos-de-movimiento.ts                   nuevo
src/modules/pos/entities/pos-session-movimiento.entity.ts    nuevo
src/modules/pos/dto/movimiento.dto.ts                        nuevo
src/modules/pos/movimientos.service.ts (y .spec.ts)          nuevos
src/modules/pos/{arqueo.service,arqueo.service.spec}.ts      cambian
src/modules/pos/{pos.controller,pos.service,pos-report.service,pos.module}.ts   cambian
src/modules/pos/entities/index.ts                            cambia
src/plataforma/auditoria/auditoria.service.ts                cambia (dos acciones nuevas)
test/movimientos-de-caja.e2e-spec.ts                         nuevo
test/{permisos-controladores-b,caja-y-arqueo}.e2e-spec.ts    cambian
test/plataforma-minima.sql, test/sembrar-recursos.ts         cambian
```

Restaurante, `restaurant-frontend/src/app/`:

```
features/pos/dialogs/pos-movimientos-modal/                  nuevo (.ts, .html, .spec.ts)
features/pos/dialogs/pos-session-close-modal/                cambia
features/pos/components/{pos-sales,pos-sessions-history}/    cambian
shared/models/pos.model.ts, shared/services/pos.service.ts   cambian
shared/services/payment.service.ts                           cambia (retiro de lo simulado)
```

Monorepo:

```
libs/plataforma/seguridad/manifiesto/rest.manifiesto.json    1.3.0 → 1.4.0
libs/plataforma/seguridad/test/manifiesto-rest.spec.ts       versión y conteos
apps/api/test/manifiesto.cli.spec.ts                         versión y conteos
docs/ops/contrato-bd-producto.md                             acciones de auditoría
docs/ops/supabase-ambientes.md, docs/roadmap-sazonpos.md, docs/spec-context/sazonpos/README.md
```

## Comportamiento

### Registrar

En una transacción:

1. Bloquea la caja y exige que esté abierta y no sea la ONLINE.
2. Si el `id` ya existe en esa caja con los mismos datos, devuelve el guardado y termina. No suma ni audita otra vez.
3. Si es un egreso, calcula el efectivo esperado y rechaza si no alcanza. Sacar exactamente lo que hay se permite.
4. Guarda el movimiento con el usuario de la sesión.
5. Audita `rest.caja.registrar_movimiento`.

El bloqueo de la caja hace que dos egresos simultáneos se comprueben uno tras otro. Un ingreso nunca se rechaza por falta de efectivo.

### Anular

- Bloquea la caja y exige que siga abierta.
- Anular un ingreso resta efectivo. Si ese dinero ya se gastó, responde `EFECTIVO_INSUFICIENTE`.
- Audita `rest.caja.anular_movimiento` con el motivo.
- Cualquiera con el permiso puede anular, también lo que registró otro usuario.

### Auditoría

- Las dos acciones usan la entidad `SESION_CAJA` y el id de la caja.
- `despues` lleva `movimiento_id`, `tipo`, `concepto`, `monto` y `efectivo_esperado`. `antes` lleva el `efectivo_esperado` previo.
- El detalle y el comprobante no van a la auditoría ni a los logs: pueden traer nombres. Quedan en la tabla.
- `rest.caja.cerrar` agrega `ingresos` y `egresos`. Los demás campos no cambian.

### Arqueo y cierre

- `ArqueoService` suma los movimientos sin anular en la línea de efectivo. Sigue siendo el único cálculo.
- El historial consulta los movimientos de todas sus cajas en una sola consulta.
- Si otra pestaña registra un movimiento mientras se cuenta, el cierre responde con el arqueo nuevo, como con una venta.
- Las cajas sin desglose, anteriores a SP-15, muestran 0 en las dos columnas.

### Reportes

- **Excel de sesión:** el arqueo agrega «(+) Ingresos manuales» y «(-) Egresos manuales». La tabla por medio agrega las dos columnas. Una hoja nueva, «Movimientos», lista hora, tipo, concepto, detalle, comprobante, monto, usuario y estado.
- Los anulados aparecen en esa hoja con su motivo y no suman en los totales. Sin movimientos, la hoja no se crea.
- **Consolidado diario:** «Resumen por Caja» agrega «Ingresos manuales» y «Egresos manuales» después de «Total Ventas». No entran en ese total.

### Pantallas

El frontend usa Angular 19 y no consume `shared/ui`. No tiene tema oscuro. No hay pantallas nuevas, solo un diálogo.

- **Botón «Movimientos»** en la barra de la caja, junto a «Cerrar caja», con `*siPermiso="'rest.caja.registrar_movimiento'"`. A 600 px muestra solo el ícono, con su `aria-label`.
- **`pos-movimientos-modal`**, basado en el diálogo de cierre: arriba, el efectivo esperado; después, el formulario; abajo, los movimientos de la caja.
- El formulario pide tipo, concepto, monto, detalle y comprobante. Cambiar el tipo cambia los conceptos. Con un egreso mayor que el efectivo esperado, avisa y no deja registrar.
- La pantalla genera el `id` al empezar cada registro. Un reintento tras un error de red usa el mismo. Tras registrar con éxito o editar un campo, genera otro.
- Al registrar o anular se recargan la lista y el efectivo esperado. El diálogo sigue abierto.
- Anular pide el motivo en la misma fila. Los anulados se ven tachados, con su motivo.
- Si falla la carga, ofrece reintentar. Si la caja ya no está abierta, lo dice y no muestra el formulario.
- **Cierre de caja:** encima del conteo, el desglose del efectivo esperado: apertura, ventas, ingresos, egresos y reembolsos.
- **Historial:** el detalle por medio agrega las columnas «Ingresos» y «Egresos».

## RF y RNF

| ID | Cobertura |
|---|---|
| REST-RF-053 | Ingresos y egresos manuales en efectivo, con auditoría. La foto del comprobante (TR-ARC) queda pendiente |
| REST-RF-054 | El arqueo cuenta los movimientos manuales |
| REST-RF-055 | El cierre muestra cómo se llega al efectivo esperado |

RNF propios: RNF-008 (idempotencia, por el `id`), 010 (aislamiento), 013 y 112 (auditoría), 026 (sin texto libre en logs).

Permiso nuevo: `rest.caja.registrar_movimiento`, alcance `SUCURSAL`, no sensible, para `REST_ADMIN_LOCAL`, `REST_ENCARGADO` y `REST_CAJERO`. El manifiesto pasa de 103 a 104 permisos.

Eventos nuevos: ninguno.

## Plan de implementación

`/spec-impl` pide confirmación antes de cada `git push`. Rama del restaurante: `cc/SP-15b-caja-ingresos-egresos`.

1. **Manifiesto REST 1.4.0** con el permiso, los tres roles y sus pruebas. No afecta a lo desplegado.
2. **Migración** con reversa, entidad y conceptos. El backend actual sigue funcionando.
3. **Registrar, listar y anular**: `movimientos.service.ts`, DTO, rutas, auditoría y permiso en las pruebas.
4. **Arqueo y cierre** con ingresos y egresos, y el reporte `cash-drawer`. Va en el mismo PR que el paso 3.
5. **Excel** de sesión y consolidado.
6. **Diálogo de movimientos** y botón en la caja. Retiro de lo simulado.
7. **Cierre e historial** en pantalla.
8. **PR del restaurante y del monorepo.** Pasar `code-simplifier` sobre los archivos modificados y revisar su diff. Compilación, pruebas y CI en verde.
9. **Puesta en dev**, con autorización: manifiesto, `migration:run`, backend y frontend, en ese orden.
10. **Humo en dev** con Playwright, con administrador y con cajero. Movimientos y auditoría no se borran: se pide autorización antes.
11. **Cierre.** Roadmap, checklist y `supabase-ambientes.md`, con las horas reales.

## Criterios de aceptación

Manifiesto y migración:

- [x] El manifiesto 1.4.0 declara 104 permisos. Administrador, encargado y cajero tienen el nuevo; los otros cuatro roles, no.
- [x] La base rechaza un egreso con `fondo_adicional`, un monto 0 y un detalle en blanco.
- [x] La reversa falla con una caja abierta que tiene movimientos vigentes, y no cambia nada.
- [x] Con las cajas cerradas, la reversa quita la tabla y conserva el esperado de cada caja.

Registrar (E2E):

- [x] Con 100 de apertura, un ingreso de 50 y un egreso de 30 dejan el esperado en efectivo en 120.
- [x] Esos movimientos no cambian `total_sales`, `total_cash_sales` ni `transaction_count`.
- [x] Con 100 esperados, un egreso de 100.01 responde 409 `EFECTIVO_INSUFICIENTE` con `disponible` 100, y no guarda nada.
- [x] Con 100 esperados, un egreso de 100 se registra.
- [x] Con 100 esperados, dos egresos simultáneos de 80 dejan uno solo. El otro responde 409.
- [x] Repetir la petición con el mismo `id` y los mismos datos deja un movimiento y una fila de auditoría.
- [x] Repetir el `id` con otro monto responde 409 `MOVIMIENTO_REPETIDO`.
- [x] Un ingreso con concepto `pago_proveedor` responde 400 `CONCEPTO_NO_CORRESPONDE`.
- [x] La caja ONLINE responde 400 `CAJA_SIN_EFECTIVO`.
- [x] Una caja cerrada responde 400.
- [x] Un usuario sin el permiso recibe 403.
- [x] Un cajero de otra sucursal recibe 404 al listar, registrar y anular.
- [x] Si falla la auditoría, el movimiento no se guarda.

Anular (E2E):

- [x] Anular el egreso de 30 devuelve el esperado a su valor anterior. El movimiento sigue en la lista con su motivo.
- [x] Anular sin motivo responde 400.
- [x] Anular dos veces responde 409 `MOVIMIENTO_YA_ANULADO`.
- [x] Anular un ingreso cuyo dinero ya salió responde 409 `EFECTIVO_INSUFICIENTE`.
- [x] Con la caja cerrada, anular responde 400.

Cierre, auditoría y reportes (E2E y unitarias):

- [x] Con un egreso de 30 registrado, contar el esperado cierra sin pedir nota.
- [x] La auditoría del cierre lleva `ingresos` y `egresos`.
- [x] La auditoría de un registro lleva tipo, concepto y monto, y no lleva el detalle ni el comprobante.
- [x] El Excel de sesión lista los movimientos, marca los anulados y su esperado coincide con el de `/arqueo`.
- [x] El consolidado muestra ingresos y egresos por caja sin cambiar «Total Ventas».

Frontend (unitarias):

- [x] Cambiar de egreso a ingreso cambia los conceptos y limpia el elegido.
- [x] Un egreso mayor que el efectivo esperado deshabilita «Registrar».
- [x] Un reintento tras un error de red envía el mismo `id`.

Navegador (Playwright, Supabase dev, a 1280 y 600 px):

- [x] Un cajero registra un ingreso y un egreso, anula uno y ve el efectivo esperado actualizado. El recorrido completo lo hizo el administrador; el cajero registró un egreso y cerró su caja.
- [x] El cierre muestra el desglose y cierra sin nota al contar lo esperado.
- [x] El historial muestra ingresos y egresos, y descarga el Excel.
- [x] Sin el permiso, el botón «Movimientos» no aparece. Se quitó el permiso de la respuesta del perfil en el navegador; el 403 lo prueban las E2E.
- [x] Ningún recorrido deja errores inesperados en la consola.

Cierre:

- [x] El CI de los dos PR termina en verde.
- [x] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`.

## Cambios respecto a lo planeado

- No se creó `movimientos.service.spec.ts`. Las reglas dependen del bloqueo de la caja y de la transacción, y las cubren las 17 E2E de `movimientos-de-caja.e2e-spec.ts` contra PostgreSQL 16.
- También cambiaron el `README.md` del restaurante, `permisos.e2e-spec.ts`, `copiar-restaurante.e2e-spec.ts` y el nuevo `test/descargar-excel.ts`.
- El humo encontró que, a 600 px, el botón nuevo empujaba «Cerrar caja» fuera de la barra. Se oculta el título «Sistema POS» en ese ancho.
- Si se pierde la respuesta de un egreso ya guardado, el formulario puede avisar que supera el efectivo esperado. No lo registra dos veces.

## Decisiones

Del usuario (2026-12-31):

- **Sí:** solo efectivo. Es el dinero del cajón. **No:** los cinco medios, que complican el arqueo.
- **Sí:** permiso propio, también para el cajero. Un tenant puede quitárselo con un rol propio. **No:** reutilizar `rest.caja.cobrar`, que impide separar las dos cosas.
- **Sí:** rechazar un egreso mayor que el efectivo esperado. Detecta montos mal escritos. **No:** solo avisar.
- **Sí:** anular con motivo. **No:** compensar con un movimiento contrario, que infla los totales.
- **Sí:** lista fija de conceptos más un detalle. Permite totalizar. **No:** solo texto libre ni catálogo por tenant.
- **Sí:** número de comprobante como texto. **No:** foto en este spec, porque SazónPOS todavía no usa TR-ARC.
- **Sí:** anula quien puede registrar. El cajero corrige su error sin esperar. **No:** un segundo permiso.
- **Sí:** mostrar los movimientos en cierre, historial y los dos Excel. **No:** solo cierre y Excel de sesión.

Propuestas al redactar, para revisar antes de aprobar:

- **Sí:** la pantalla genera el `id`. Un doble clic o un reintento no registra dos egresos, y no hace falta otra tabla.
- **Sí:** el tope vale también al anular un ingreso. Si no, la anulación dejaría el esperado negativo.
- **Sí:** el detalle no va a la auditoría. La plataforma pide auditoría sin datos personales, y el texto libre puede traer nombres.
- **Sí:** sin evento de dominio. Hoy nadie lo consumiría y la auditoría ya deja rastro. Se agrega cuando haya contabilidad o reportes que lo pidan.
- **Sí:** permiso no sensible. Uno sensible exige segundo factor, y el cajero lo usa varias veces al día.
- **Sí:** el reembolso en efectivo sigue sin tope. Cambiarlo es de SP-19.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Un cajero registra un egreso falso para tapar un faltante | Cada movimiento guarda usuario, hora y detalle, se audita y sale en el Excel. Un tenant puede quitar el permiso al cajero |
| Un rol propio del tenant, copiado de cajero, no recibe el permiso nuevo | El manifiesto solo actualiza los roles predefinidos. Se anota en la guía de operación |
| El backend se despliega antes que el manifiesto y todos reciben 403 al registrar | El plan fija el orden. La caché de permisos dura 60 s |
| El efectivo real es mayor que el esperado y el tope impide un egreso legítimo | Se registra antes el ingreso que falta. Así queda explicado de dónde salió el dinero |
| El conteo de permisos de las pruebas del restaurante queda viejo | `plataforma-minima.sql` se actualiza en el mismo PR que las rutas |

## Lo que **no** entra en este spec

- Movimientos en medios distintos de efectivo.
- Foto del comprobante (TR-ARC) y conceptos por tenant (TR-CAT).
- Enlace con órdenes de compra o proveedores.
- Traslados entre cajas y caja chica.
- Límites por rol, aprobación y PIN de supervisor.
- Pantalla de reembolso.
- Staging y producción (SP-27 y SP-29).

Cada uno, si llega, va en su propio spec.
