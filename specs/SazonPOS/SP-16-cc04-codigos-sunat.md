# SPEC SP-16 — SazónPOS: códigos SUNAT, IGV por línea y exoneración de la Amazonía

> **Status:** Implementado
> **Depends on:** SPEC SP-03, SPEC SP-04, SPEC SP-13, SPEC SP-15, SPEC 48, SPEC 51, SPEC 51b, SPEC 53, SPEC 54
> **Date:** 2026-12-31
> **Objective:** Que cada línea vendida guarde su unidad y su afectación de IGV según el producto y el local, para que SP-17 emita el comprobante correcto.

## Por qué existe este spec

Es el CC-04 mínimo del roadmap y lo necesita SP-17. El código del restaurante vive en `D:\Proyecto\_isLozanDev\restaurant`. En el monorepo cambian TR-FE, el manifiesto REST y documentos.

Estimado: 12 h. El roadmap decía 6 h, sin IGV por línea, Amazonía ni leyendas.

Horas reales: 12 h.

Lo que se encontró al leer el código (2026-12-31):

- `menu.products` y `orders.order_items` no tienen unidad ni afectación.
- El IGV se extrae del total, como si todo fuera gravado, en `pos-checkout.service.ts`, `order.service.ts`, `table-sessions.service.ts` y el carrito de la caja.
- TR-FE ya calcula el IGV por línea según la afectación. Solo emite la leyenda 1000 del catálogo 52.
- TR-FE no soporta ICBPER. Los empaques de la semilla son un táper biodegradable y una bolsa de papel.
- El zip de CC-04 propone `BX`, `PK`, `BO` y `CA`. No están en el catálogo 03 cargado en la plataforma, y TR-FE los rechazaría.
- `customers.personas` solo admite DNI, RUC y carné de extranjería, por un `CHECK`.

## Cuándo se exonera el IGV

Hay dos motivos distintos, y no se mezclan:

| Motivo | Depende de | Cómo se declara |
|---|---|---|
| El producto | La naturaleza del producto | Campo «Afectación del IGV» del producto |
| La Amazonía | La empresa y el lugar de la venta | Parámetro de la sucursal |

### Exoneración de la Amazonía

Base: Ley 27037, artículos 3, 11, 13.1 y 19, y artículo 2 de su reglamento, citado en el Informe SUNAT 041-2026-7T0000.

| Caso | IGV |
|---|---|
| Empresa que cumple los requisitos y vende en un local de la zona | Exonerado |
| La misma empresa, en un local fuera de la zona | Gravado |
| Empresa con domicilio fiscal en Lima y un local en Iquitos | Gravado |
| Empresa fuera de la Amazonía | Gravado |

- **Requisitos, todos a la vez:**
  1. Domicilio fiscal en la Amazonía, en el mismo lugar que la sede central.
  2. Inscripción en una oficina registral de la Amazonía, si es persona jurídica.
  3. Al menos el 70 % de los activos fijos en la Amazonía.
  4. Ninguna producción fuera de la Amazonía.
- Si falla uno, el beneficio se pierde desde el mes siguiente y por el resto del año.
- **Zona:** Loreto, Madre de Dios, Ucayali, Amazonas y San Martín completos. También provincias y distritos sueltos de Ayacucho, Cajamarca, Cusco, Huánuco, Junín, Pasco, Puno, Huancavelica, La Libertad y Piura.
- **Plazo:** el artículo 19 da 50 años y la ley rige desde el 1 de enero de 1999. Los plazos de 2028 y 2029 son de la importación de bienes.
- Cumplir los requisitos lo decide y lo declara el contribuyente. El sistema no lo comprueba.

### Regla

La afectación de una línea se decide al vender, en este orden:

1. El producto es inafecto (`30`) o exonerado (`20`): la línea lleva ese código.
2. El producto es gravado (`10`) y la sucursal tiene activa la exoneración: la línea lleva `20`.
3. En los demás casos, la línea lleva `10`.

Los empaques y el táper se tratan como un producto gravado. El costo de delivery sigue la misma regla, aunque no tenga línea.

## Alcance

**Entra:**

- Unidad SUNAT y afectación de IGV en productos, en su formulario y en el Excel de la carta.
- Copia de las dos en cada línea vendida, incluidos empaques y táper.
- IGV calculado solo sobre lo gravado, en caja, pedidos, mesas y carrito.
- Parámetro `rest.impuestos.exoneracion_amazonia` y manifiesto REST 1.5.0.
- Leyendas 2001 y 2002 en TR-FE: API, XML, representación impresa y notas.
- Pasaporte como documento del cliente, en la caja y en el formulario de clientes.
- Traducción del documento del cliente al código que pide TR-FE.

**Fuera de alcance (otros specs):**

- Emitir el comprobante desde la caja y enviar las leyendas: SP-17.
- Unidades de insumos y recetas, y el descuento de stock que no convierte unidades: SP-16b.
- ICBPER. Necesita antes un spec de plataforma que lo agregue a TR-FE.
- Comprobar el ubigeo de la sucursal contra la zona.
- Otras afectaciones: gratuitas, IVAP y exportación.
- Descuentos por línea: SP-24.
- Pasaporte en la carta QR y en empleados.
- Maestros a catálogos con vistas, y CC-06.
- Staging y producción: SP-27 y SP-29.

## Modelo de datos

### Restaurante: migración `1700000000008-codigos-sunat.ts`

```sql
ALTER TABLE menu.products
  ADD COLUMN unidad_sunat   varchar(3) NOT NULL DEFAULT 'NIU',  -- CHECK: 'NIU' | 'ZZ'
  ADD COLUMN afectacion_igv varchar(2) NOT NULL DEFAULT '10';   -- CHECK: '10' | '20' | '30'

ALTER TABLE orders.order_items
  ADD COLUMN unidad_sunat   varchar(3) NOT NULL DEFAULT 'NIU',  -- mismos CHECK
  ADD COLUMN afectacion_igv varchar(2) NOT NULL DEFAULT '10';
```

En `customers.personas`, `personas_document_type_check` y `chk_persona_document_consistency` admiten `passport` para una persona natural. Un `CHECK` nuevo exige de 6 a 12 letras o números.

| Código | Etiqueta en pantalla |
|---|---|
| `NIU` | Unidad |
| `ZZ` | Servicio |
| `10` | Gravado |
| `20` | Exonerado |
| `30` | Inafecto |

Los productos y las líneas existentes quedan en `NIU` y `10`. Es como se calculó su IGV.

**Reversa.** Quita las columnas y restaura los `CHECK`. Falla con un mensaje claro, sin cambiar nada, en dos casos:

- Hay productos o líneas con una unidad o afectación distinta del valor por defecto.
- Hay clientes con pasaporte.

### Plataforma: migración `db/03i_fe_leyendas.sql`

```sql
ALTER TABLE fe.comprobante
  ADD COLUMN leyendas varchar(4)[] NOT NULL DEFAULT '{}';  -- CHECK: contenido en {'2001','2002'}
```

El trigger `fe.proteger_comprobante` ya impide cambiarla después de emitir. La reversa falla si hay comprobantes con leyendas.

### Parámetro

| Código | Tipo | Defecto | Alcance máximo |
|---|---|---|---|
| `rest.impuestos.exoneracion_amazonia` | `BOOLEANO` | `false` | `SUCURSAL` |

- Descripción: «La empresa cumple los requisitos de la Ley 27037 y este local está en la Amazonía. Se declara por sucursal: a nivel de cuenta o de empresa no tiene efecto».
- El restaurante solo lo toma como activo si `contrato_rest.parametro` devuelve `true` con `origen = 'SUCURSAL'`. Así, activarlo para toda la empresa no exonera un local de Lima.
- Se cambia en la pantalla de parámetros de `plataforma-admin` (spec 61).

Permisos y eventos nuevos: ninguno. El manifiesto sigue en 104 permisos.

## API

### Restaurante

| Ruta | Cambio |
|---|---|
| `POST /products` y `PATCH /products/:id` | Aceptan `unidadSunat` y `afectacionIgv`, opcionales. Otro valor responde 400 |
| Lecturas de productos | Devuelven los dos campos |
| `GET /public/restaurant/:id` | Agrega `exoneracionAmazonia: boolean`. `taxRate` no cambia |
| `POST` de cobro en caja y de clientes | `documentType` acepta `passport` |

El cliente no envía la afectación al vender. La decide el backend.

### TR-FE

`POST /v1/fe/comprobantes` acepta `leyendas`, opcional: una lista sin repetidos de `2001` y `2002`.

| Código | HTTP | Cuándo |
|---|---|---|
| `LEYENDA_NO_CORRESPONDE` | 422 | Hay leyendas y ninguna línea es exonerada |

Un valor fuera de la lista responde 400. La consulta del comprobante devuelve `leyendas`.

## Archivos

Restaurante, `backend/src/`:

```
migrations/1700000000008-codigos-sunat.ts                            nuevo
common/codigos-sunat.ts (y .spec.ts)                                 nuevos
common/tax.util.ts (y .spec.ts)                                      cambian
modules/menu/{entities/product.entity,dto/product.dto}.ts            cambian
modules/menu/services/product.service.ts                             cambia (Excel)
modules/orders/entities/order-item.entity.ts                         cambia
modules/orders/services/order.service.ts                             cambia
modules/pos/{pos-checkout.service,dto/pos.dto}.ts                    cambian
modules/tables/services/table-sessions.service.ts                    cambia
modules/customers/entities/persona.entity.ts                         cambia
modules/customers/services/customer.service.ts                       cambia
modules/core/controllers/public-restaurant.controller.ts             cambia
modules/core/{services/restaurant.service,entities/restaurant.entity}.ts   cambian
plataforma/parametros/parametros.service.ts                          cambia
```

Pruebas: `backend/test/codigos-sunat-e-igv.e2e-spec.ts` (nueva) y `plataforma-minima.sql`.

Restaurante, `restaurant-frontend/src/app/`:

```
core/tax.util.ts                                                     cambia
features/menu/dialogs/product-dialog/                                cambia
features/pos/components/{pos-cart,pos-customer-form}/                cambian
features/customers-admin/                                            cambia
shared/models/{menu,pos}.model.ts                                    cambian
shared/services/{pos,menu,restaurant-config}.service.ts              cambian
```

Monorepo:

```
db/03i_fe_leyendas.sql, db/rollback/03i_…, db/tests/03i_….test.sql   nuevos
libs/plataforma/comprobantes/src/domain/comprobante/leyendas.ts      nuevo
libs/plataforma/comprobantes/src/domain/{errores,documento-electronico}.ts         cambian
libs/plataforma/comprobantes/src/domain/comprobante/{comprobante,documento-desde-comprobante}.ts   cambian
libs/plataforma/comprobantes/src/domain/representacion/armar-representacion.ts     cambia
libs/plataforma/comprobantes/src/application/{solicitud-emision,emitir-comprobante,vista-comprobante}.ts   cambian
libs/plataforma/comprobantes/src/application/ports/comprobante.port.ts             cambia
libs/plataforma/comprobantes/src/infrastructure/sunat/ubl/{invoice-ubl,nota-ubl}.ts   cambian
libs/plataforma/comprobantes/src/infrastructure/typeorm/{entidades-comprobante,mapeo-comprobante}.ts   cambian
libs/plataforma/comprobantes/src/interface/{comprobantes.controller,comprobantes.dto}.ts   cambian
libs/plataforma/seguridad/manifiesto/rest.manifiesto.json            1.4.0 → 1.5.0
libs/plataforma/seguridad/test/manifiesto-rest.spec.ts, apps/api/test/manifiesto.cli.spec.ts
docs/roadmap-sazonpos.md, docs/spec-context/sazonpos/README.md, docs/ops/supabase-ambientes.md
```

## Comportamiento

### Códigos y afectación

- `common/codigos-sunat.ts` es la única lista del backend: unidades, afectaciones, valores por defecto y `afectacionDeVenta(afectacionDelProducto, exoneracionAmazonia)`.
- También traduce el documento del cliente al código interno de `TIPO_DOC_IDENTIDAD`, que es el que pide TR-FE:

| Restaurante | TR-FE | SUNAT (cat. 06) |
|---|---|---|
| `dni` | `DNI` | 1 |
| `foreign_card` | `CE` | 4 |
| `ruc` | `RUC` | 6 |
| `passport` | `PASAPORTE` | 7 |

### IGV de una venta

```
IGV = extraerIgv(total − importe no gravado, tasa)
```

- El importe no gravado suma las líneas con `20` o `30`. Con la exoneración activa, suma también el costo de delivery.
- Si el resultado de la resta es negativo, el IGV es 0.
- Con todo gravado, el IGV es idéntico al de hoy.
- El precio al público no cambia. En un local exonerado, el cliente paga lo mismo y el IGV es 0.
- Al agregar el táper a una mesa, se recalcula el IGV del último pedido con todas sus líneas.
- Las líneas ya vendidas no cambian si después se edita el producto o el parámetro.
- El parámetro se lee en la misma consulta que los demás parámetros de la sucursal.
- Los reportes y el evento `rest.pedido.registrado` ya leen `tax_amount`. No cambian.
- El táper de las mesas anteriores a SP-15 se sigue informando como gravado.

El comprobante de SP-17 redondea por línea. Puede diferir en céntimos del IGV del pedido, no en el total.

### Leyendas en TR-FE

- Textos del catálogo 52:
  - `2001`: BIENES TRANSFERIDOS EN LA AMAZONÍA REGIÓN SELVA PARA SER CONSUMIDOS EN LA MISMA
  - `2002`: SERVICIOS PRESTADOS EN LA AMAZONÍA REGIÓN SELVA PARA SER CONSUMIDOS EN LA MISMA
- En el XML, cada una es un `cbc:Note` con su `languageLocaleID`, después de la 1000.
- En la representación impresa van después del monto en letras.
- Una nota de crédito o débito copia las de su comprobante, si alguna de sus líneas es exonerada.
- Entran en la huella de idempotencia solo si se enviaron. Las solicitudes anteriores conservan la suya.
- SP-17 las enviará así: `2001` si hay líneas `NIU` exoneradas por la Amazonía, `2002` si las hay `ZZ`.

### Pantallas

El frontend usa Angular 19 y no consume `shared/ui`. No tiene tema oscuro. No hay pantallas nuevas.

- **Producto:** en la sección de precio, dos listas: «Unidad» y «Afectación del IGV». Un producto nuevo empieza en Unidad y Gravado. Una ayuda dice: «La exoneración de la Amazonía se configura por sucursal, no aquí».
- **Carrito:** la línea de IGV usa la misma regla que el backend. Con la exoneración activa muestra «Exonerado de IGV (Amazonía)» en vez del monto. Un carrito guardado sin afectación se trata como gravado.
- **Cliente en caja y formulario de clientes:** opción «Pasaporte», de 6 a 12 letras o números. Se guarda en mayúsculas. La búsqueda empieza con 6 caracteres si es pasaporte.
- **Excel de la carta:** la hoja «Resumen» agrega «Unidad SUNAT» y «Afectación IGV».

## RF y RNF

| ID | Cobertura |
|---|---|
| REST-RF-015 | El producto tiene unidad y afectación de IGV |
| REST-RF-086 | Sin cambios. La normalización de unidades de insumos va en SP-16b |
| REST-RF-067 y 068 | Prepara los datos de boleta y factura. La emisión es de SP-17 |
| TR-RF-053 a 056 y 061 | Leyendas en comprobantes, notas y representación impresa |

RNF propios: RNF-008 (la huella no cambia para solicitudes anteriores), 010 (aislamiento) y 025 (cobertura del dominio).

## Plan de implementación

`/spec-impl` pide confirmación antes de cada `git push`. Rama del restaurante: `cc/SP-16-cc04-codigos-sunat`.

1. **Leyendas en la base y el dominio de TR-FE:** `03i`, reversa, prueba SQL, `leyendas.ts` y el error nuevo. Nadie las envía todavía.
2. **Leyendas en la API, el XML, las notas y la representación impresa**, con sus pruebas.
3. **Manifiesto REST 1.5.0** con el parámetro y sus pruebas.
4. **Migración del restaurante** con reversa y entidades. El backend actual sigue funcionando por los valores por defecto.
5. **Códigos, regla e IGV:** `codigos-sunat.ts`, `tax.util.ts` y el parámetro en `ParametrosService`.
6. **Ventas:** copia en las líneas e IGV en caja, pedidos y mesas, con las E2E.
7. **Productos y clientes:** DTO, validación, Excel y pasaporte en el backend.
8. **Pantallas:** producto, carrito, cliente en caja y formulario de clientes.
9. **PR del restaurante y del monorepo.** Pasar `code-simplifier` sobre los archivos modificados y revisar su diff. Compilación, pruebas y CI en verde.
10. **Puesta en dev**, con autorización: `db:up:remoto`, API y worker, manifiesto, `migration:run`, backend y frontend, en ese orden.
11. **Humo en dev** con Playwright y una boleta con leyenda 2002 en la beta de SUNAT. Las ventas no se borran: se pide autorización antes. Al terminar, el parámetro vuelve a `false`.
12. **Cierre.** Horas reales, checklist, `supabase-ambientes.md` y el roadmap:
    - Agregar SP-16b.
    - Quitar ICBPER de SP-16 y SP-20, y anotar su spec de plataforma como pendiente.
    - Anotar que un contador debe confirmar la exoneración antes del primer cliente de la Amazonía.

## Criterios de aceptación

Migraciones y manifiesto:

- [x] Tras migrar, todos los productos y líneas existentes tienen `NIU` y `10`, y ningún `tax_amount` cambió.
- [x] La base rechaza la afectación `40`, la unidad `BX` y un pasaporte de 5 caracteres.
- [x] La reversa del restaurante falla con una línea en `20` o un cliente con pasaporte, y no cambia nada.
- [x] Sin esos datos, la reversa deja el esquema como estaba.
- [x] `03i` se aplica, se revierte y se vuelve a aplicar en PostgreSQL 16.
- [x] El manifiesto 1.5.0 tiene 5 parámetros y 104 permisos.

Afectación e IGV (unitarias y E2E, tasa 18 %):

- [x] Una venta de 118 con todo gravado guarda IGV 18.
- [x] Una venta de 118 gravados y 50 exonerados guarda total 168 e IGV 18.
- [x] Un producto inafecto guarda `30`, también con la exoneración activa.
- [x] Con la exoneración activa, un producto gravado guarda `20` y el IGV de la venta es 0. El total no cambia.
- [x] Con el parámetro en `true` a nivel de empresa, la venta sigue gravada.
- [x] Con dos sucursales de una empresa y el parámetro activo en una, solo esa vende exonerado.
- [x] Un pedido de delivery en una sucursal exonerada guarda IGV 0, incluido el costo de envío.
- [x] Un empaque en caja y un táper en mesa guardan `10`, o `20` con la exoneración activa.
- [x] Agregar un táper gravado de 1.18 a un pedido con 50 exonerados deja el IGV en 0.18.
- [x] Cambiar la afectación de un producto no cambia las líneas ya vendidas.
- [x] Crear un producto con afectación `21` responde 400.
- [x] Si la petición de cobro trae una afectación, no altera la que decide el backend.

Clientes:

- [x] Se cobra a un cliente nuevo con pasaporte `AB123456` y queda como persona natural.
- [x] Un RUC con persona natural y un pasaporte con persona jurídica responden 400.
- [x] Los cuatro tipos de documento se traducen al código de TR-FE de la tabla.

Leyendas en TR-FE:

- [x] Una boleta exonerada con `2002` lleva en el XML las notas 1000 y 2002, en ese orden.
- [x] La representación impresa muestra el texto de la leyenda.
- [x] Enviar `2001` con todas las líneas gravadas responde 422 `LEYENDA_NO_CORRESPONDE` y no consume número.
- [x] Enviar `2007` responde 400.
- [x] La nota de crédito de esa boleta lleva la misma leyenda.
- [x] Una solicitud sin leyendas produce la misma huella que antes de este spec.
- [x] La beta de SUNAT acepta una boleta exonerada con `2002`. Si devuelve observaciones, quedan anotadas.

Navegador (Playwright, Supabase dev, a 1280 y 600 px):

- [x] El administrador cambia la afectación de un producto, la ve al reabrirlo y la restaura.
- [x] El carrito con un producto gravado y uno exonerado muestra el mismo IGV que guarda el backend.
- [x] Con la exoneración activa en la sucursal, el carrito muestra «Exonerado de IGV (Amazonía)».
- [x] La caja acepta un pasaporte y encuentra al cliente en la segunda venta.
- [x] Ningún recorrido deja errores inesperados en la consola.

Cierre:

- [x] En dev, `NIU`, `ZZ`, `10`, `20` y `30` están vigentes en los catálogos de la plataforma, y las tres afectaciones son onerosas.
- [x] El CI de los dos PR termina en verde.
- [x] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`.

## Decisiones

Del usuario (2026-12-31):

- **Sí:** corregir el IGV por línea ahora, y distinguir cuándo se exonera y cuándo no, con la Amazonía incluida. **No:** solo guardar el código.
- **Sí:** declarar la Amazonía con un parámetro por sucursal. No exige tablas nuevas. **No:** exigir además el ubigeo ni ponerlo en el régimen del emisor.
- **Sí:** incluir las leyendas 2001 y 2002 en este spec. **No:** un spec de plataforma aparte.
- **Sí:** copiar unidad y afectación en la línea. La nota de crédito usa lo que se vendió. **No:** leerlas del producto al emitir.
- **Sí:** normalizar insumos y recetas, en SP-16b. **No:** todo en un solo spec.
- **Sí:** agregar pasaporte. Permite una boleta con nombre a un turista.
- **No:** ICBPER. TR-FE no lo soporta.

Propuestas al redactar, para revisar antes de aprobar:

- **Sí:** el parámetro solo vale a nivel de sucursal. Heredarlo de la empresa exoneraría locales fuera de la zona.
- **Sí:** solo `NIU` y `ZZ`. Las cantidades de venta son enteras y nada se vende por peso.
- **Sí:** solo `10`, `20` y `30`. Son las onerosas que emite TR-FE.
- **Sí:** mantener el precio al público con la exoneración activa. Bajarlo es una decisión comercial del restaurante.
- **Sí:** listas fijas en el código, con `CHECK` en la base. **No:** leer el catálogo en cada venta. Son cinco códigos estables y TR-FE los valida al emitir.
- **Sí:** quien llama a TR-FE envía las leyendas. TR-FE no sabe por qué una línea es exonerada.
- **Sí:** la traducción del documento queda lista aquí, aunque la use SP-17. El roadmap la pone en este spec.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Se activa la exoneración sin cumplir los requisitos y se deja de cobrar IGV | Apagada por defecto, se activa local por local y su descripción nombra la ley. El contador confirma antes del primer cliente de la zona |
| Se pierde el beneficio a mitad de año y nadie apaga el parámetro | No hay fecha de fin ni aviso. Se anota en la guía de operación |
| La comida puede ser bien o servicio para SUNAT, y eso cambia la leyenda | La unidad del producto decide entre 2001 y 2002. Se consulta al contador |
| Un producto de la carta se marca exonerado por error | El valor inicial es Gravado y la ayuda explica la diferencia |
| `PATCH` de un pedido acepta `items` y `taxAmount` del cliente y no aplica la regla | Ninguna pantalla lo usa. Queda como pendiente del roadmap, antes de SP-17 |
| Un descuento en una venta mixta rebaja solo la parte gravada | Hoy la caja no tiene descuentos. SP-24 define cómo se reparte |
| La API nueva de TR-FE se despliega antes que `03i` y falla al emitir | El plan fija el orden |

## Lo que **no** entra en este spec

- Emisión desde la caja (SP-17).
- Unidades de insumos y recetas, y el error al descontar stock (SP-16b).
- ICBPER.
- Validación del ubigeo contra la zona.
- Operaciones gratuitas, IVAP y exportación.
- Descuentos por línea (SP-24).
- Pasaporte en la carta QR y en empleados.
- Staging y producción (SP-27 y SP-29).

Cada uno, si llega, va en su propio spec.
