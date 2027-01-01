# SPEC SP-16b — SazónPOS: unidades de insumos y recetas, y descuento de stock con conversión

> **Status:** Implementado
> **Depends on:** SPEC SP-05, SPEC SP-14, SPEC SP-16
> **Date:** 2027-01-01
> **Objective:** Que insumos y recetas usen una sola lista de unidades y que el descuento de stock convierta la cantidad de la receta a la unidad del insumo.

## Por qué existe este spec

Cierra la parte de unidades de CC-04 (REST-RF-086). El código del restaurante vive en `D:\Proyecto\_isLozanDev\restaurant`. En el monorepo solo cambian documentos.

Estimado: 7 h del desarrollador, con revisión, CI y humo, la misma medida que los demás specs de SazónPOS. SP-16 tomó 12 h y tocó los dos repos.

Horas reales: por registrar.

Lo que se encontró al leer el código y los datos de dev (2027-01-01):

- `descontarInsumos` resta el número de la receta sin mirar la unidad. Una receta con 50 `GRAMO` de un insumo en `KILO` descuenta 50 kilos.
- `calcPossiblePortions` sí convierte. Por eso la caja puede aceptar un pedido que luego falla, o descuenta de más, al pasar a cocina.
- Ese cálculo también mezcla grupos: trata 1 `LITRO` y 1 `KILO` como equivalentes, y una unidad desconocida como factor 1.
- El detalle de porciones muestra el stock del insumo con la unidad de la receta.
- `current_stock` guarda 2 decimales y los movimientos 4. Descontar 2,5 g de un insumo en kilos se pierde al redondear, y el stock no coincide con su último movimiento.
- El backend acepta cualquier texto como unidad. Sus valores por defecto son `piece` en el código y `kg` en la base, y ninguno está en la lista de la pantalla.
- El importador de Excel acepta `Kilo` y lo guarda así. De ahí salen las variantes.
- La orden de compra deja escribir una unidad, pero la tabla no la guarda. Al recibir, la cantidad se suma tal cual.
- En dev hay 1776 insumos: 11 en `Kilo` y 3 en `Lata`. El resto ya usa códigos del maestro.
- En dev hay 50 líneas de receta, todas con la misma unidad que su insumo. No hay descuentos pasados que corregir.

## Alcance

**Entra:**

- Lista única de 14 unidades en backend y frontend, con `CHECK` en la base.
- Normalización de las variantes existentes.
- Stock actual y mínimo con 4 decimales.
- Una sola conversión para el descuento, el cálculo de porciones y sus mensajes.
- Rechazo de recetas cuya unidad no se convierte a la del insumo.
- Bloqueo del cambio de unidad de un insumo en uso.
- Compras siempre en la unidad del insumo.
- Pantallas de insumo, receta, compra, recepción e importación.
- Script `datos:copiar`: normaliza las unidades del origen.

**Fuera de alcance (otros specs):**

- Equivalencias por insumo, como 1 paquete = 12 unidades o 1 taza de harina = 0,12 kg.
- Comprar en una unidad distinta de la del insumo.
- Convertir stock, costo e historial al cambiar la unidad.
- Actualizar insumos existentes al reimportar el Excel. Hoy no funciona: falta el índice único que pide el `upsert`.
- Costo de la receta y margen del plato.
- Códigos SUNAT en insumos.
- Devolver insumos al anular un pedido.
- Maestros a catálogos con vistas (CC-04 completo).
- Staging y producción: SP-27 y SP-29.

## Modelo de datos

### Unidades

| Código | Etiqueta | Grupo | Factor a la base del grupo |
|---|---|---|---|
| `KILO` | Kilogramo | Masa | 1000 |
| `GRAMO` | Gramo | Masa | 1 |
| `LIBRA` | Libra | Masa | 453,592 |
| `ONZA` | Onza | Masa | 28,3495 |
| `LITRO` | Litro | Volumen | 1000 |
| `MILILITRO` | Mililitro | Volumen | 1 |
| `TAZA` | Taza (240 ml) | Volumen | 240 |
| `CUCHA_15_ML` | Cucharada (15 ml) | Volumen | 15 |
| `CUCHA_5_ML` | Cucharadita (5 ml) | Volumen | 5 |
| `UNIDAD` | Unidad | Ninguno | — |
| `PAQUETE` | Paquete | Ninguno | — |
| `CAJA` | Caja | Ninguno | — |
| `BOTELLA` | Botella | Ninguno | — |
| `LATA` | Lata | Ninguno | — |

- Dos unidades son compatibles si son la misma o si comparten grupo.
- Las cinco últimas solo son compatibles consigo mismas.
- Los códigos son los del maestro `TIPO_UNID_MEDIDA` y los factores, los que ya usa el código.

### Migración `1700000000009-unidades-de-insumos.ts`

En este orden:

1. Normaliza `inventory.ingredients.unit` e `inventory.product_recipes.unit`, sin distinguir mayúsculas ni espacios en los extremos.
2. Falla, sin cambiar nada, si queda una unidad desconocida o una receta incompatible con su insumo. El mensaje dice cuáles.
3. Agrega los `CHECK` y cambia los tipos:

```sql
ALTER TABLE inventory.ingredients
  ALTER COLUMN unit SET DEFAULT 'KILO',
  ALTER COLUMN current_stock TYPE numeric(10,4),
  ALTER COLUMN minimum_stock TYPE numeric(10,4),
  ADD CONSTRAINT ck_unidad_de_insumo CHECK (unit IN (/* los 14 códigos */));

ALTER TABLE inventory.product_recipes
  ALTER COLUMN unit SET DEFAULT 'KILO',
  ADD CONSTRAINT ck_unidad_de_receta CHECK (unit IN (/* los 14 códigos */));
```

Equivalencias de la normalización:

| Entrada | Código |
|---|---|
| `kg` | `KILO` |
| `g` | `GRAMO` |
| `lb` | `LIBRA` |
| `oz` | `ONZA` |
| `l` | `LITRO` |
| `ml` | `MILILITRO` |
| `cup` | `TAZA` |
| `tbsp`, `cucharada` | `CUCHA_15_ML` |
| `tsp`, `cucharadita` | `CUCHA_5_ML` |
| `piece`, `pieza` | `UNIDAD` |
| `package` | `PAQUETE` |
| `box` | `CAJA` |
| `bottle` | `BOTELLA` |
| `can` | `LATA` |
| Uno de los 14, en cualquier caja (`Kilo`, `Lata`) | El mismo, en mayúsculas |

Normalizar cambia el nombre, no la cantidad. Ningún stock, costo ni receta cambia de valor.

**Reversa.** Quita los `CHECK` y restaura tipos y valores por defecto. Falla, sin cambiar nada, si algún stock o mínimo tiene más de 2 decimales. Los códigos normalizados se quedan: el código anterior los entiende.

Permisos, eventos y parámetros nuevos: ninguno. El manifiesto REST sigue en 1.5.0.

## API

| Ruta | Cambio |
|---|---|
| `POST /inventory`, `POST /inventory/ingredients` | `unit` fuera de la lista responde 400. Sin `unit`, queda `UNIDAD` |
| `PATCH /inventory/:id`, `PUT /inventory/ingredients/:id` | Igual, y 409 si cambia la unidad de un insumo en uso |
| `GET /inventory/:id` | Agrega `unidadEditable: boolean` |
| `POST /inventory/ingredients/bulk/async` | Una fila con unidad inválida va a `failed`. Las demás se importan |
| `POST`, `PUT` y `PATCH` de recetas | 400 si la unidad no es válida, no es compatible o la cantidad convertida no llega a 0,0001 |
| Crear y editar órdenes de compra | `unit` pasa a ser opcional. Si llega y no es la del insumo, responde 400 |
| Capacidad de producción | `currentStock`, `requiredPerPortion` y `unit` van en la unidad del insumo |

Los códigos antiguos, como `kg`, dejan de aceptarse en la API. El único cliente es el frontend.

## Archivos

Restaurante, `backend/src/`:

```
migrations/1700000000009-unidades-de-insumos.ts                      nuevo
common/unidades-de-insumo.ts (y .spec.ts)                            nuevos
modules/inventory/entities/ingredient.entity.ts                      cambia (sin InventoryUnit)
modules/inventory/services/{inventory,purchase-order}.service.ts     cambian
modules/inventory/controllers/inventory.controller.ts                cambia
modules/menu/entities/product-recipe.entity.ts                       cambia (escala 4)
modules/menu/services/{production,product}.service.ts                cambian
scripts/copiar-restaurante/tablas.ts                                 cambia
```

Pruebas, `backend/test/`:

```
unidades-de-insumos.e2e-spec.ts                                      nueva
permisos-controladores-b.e2e-spec.ts                                 cambia (kg → KILO)
numeracion-y-parametros.e2e-spec.ts                                  cambia (kg → KILO)
copiar-restaurante.e2e-spec.ts, sembrar-restaurante.ts               cambian
```

Restaurante, `restaurant-frontend/src/app/`:

```
core/unidades-de-insumo.ts (y .spec.ts)                              nuevos
features/inventory/inventory.utils.ts                                cambia (sin INVENTORY_UNITS)
features/inventory/services/inventory-excel.service.ts               cambia
features/inventory/components/{ingredients-tab,purchase-orders-tab}/ cambian
features/inventory/dialogs/{ingredient-dialog,import-excel-dialog}/  cambian
features/inventory/dialogs/{purchase-order-dialog,receive-order-dialog}/   cambian
features/menu/dialogs/recipe-dialog/                                 cambia
shared/models/inventory.model.ts, shared/services/inventory.service.ts     cambian
```

Monorepo: `docs/roadmap-sazonpos.md`, `docs/spec-context/sazonpos/README.md` y `docs/ops/supabase-ambientes.md`.

## Comportamiento

### Conversión

`common/unidades-de-insumo.ts` es la única lista del backend. Expone los códigos, `sonCompatibles(origen, destino)` y `convertir(cantidad, origen, destino)`.

```
cantidad en la unidad del insumo = cantidad × factor(receta) / factor(insumo)
```

- Con la misma unidad, la cantidad no cambia.
- Con unidades incompatibles, `convertir` lanza un error. Nunca asume factor 1.
- Se redondea a 4 decimales una sola vez, al final, con `redondearStock`.

### Descuento y porciones

- El descuento multiplica por las porciones, convierte y después redondea.
- El movimiento y el evento `rest.inventario.movimiento_registrado` llevan la cantidad en la unidad del insumo.
- El cálculo de porciones usa la misma conversión y redondea el cociente antes de quitar decimales. Así, 0,3 kg alcanzan para 3 porciones de 100 g.
- Los mensajes de stock insuficiente dicen la unidad: «disponible 0.04 KILO, necesario 0.05 KILO».
- El orden de bloqueo y la transacción de SP-14 no cambian.

### Cambio de unidad de un insumo

Un insumo está en uso si cumple al menos una condición:

- Su stock guardado no es 0.
- Tiene movimientos.
- Está en una receta, también como opcional.
- Está en una orden de compra, en cualquier estado.

Entonces su unidad no cambia y la API responde 409: «La unidad no se puede cambiar: el insumo ya tiene stock, movimientos, recetas o compras». La comprobación usa lo guardado, no lo que trae la petición, y bloquea la fila del insumo. Enviar la misma unidad no es un cambio.

Para corregir un insumo en uso, se crea otro con la unidad correcta y se desactiva el anterior. El nombre es único por sucursal, así que antes se renombra el anterior.

### Recetas

- La validación corre antes de borrar la receta anterior. Un 400 no la deja vacía.
- `PATCH` valida el resultado: cambiar solo el insumo también puede volver incompatible la línea.

### Pantallas

El frontend usa Angular 19 y no consume `shared/ui`. No tiene tema oscuro. No hay pantallas nuevas.

- **Insumo:** la unidad sale de la lista fija. Uno nuevo empieza en Unidad. Al editar, el campo está bloqueado hasta que `unidadEditable` sea `true`. Bloqueado, muestra: «No se puede cambiar: el insumo ya se usa».
- **Receta:** el selector ofrece solo unidades compatibles con el insumo elegido. Sin insumo, está vacío y deshabilitado. El aviso de stock insuficiente compara en la unidad del insumo.
- **Búsqueda en la receta:** ya no exige stock mínimo de 1. Hoy oculta un insumo con 0,45 kilos.
- **Compra y recepción:** la unidad se muestra como texto y sale del insumo.
- **Excel de insumos:** la plantilla usa `KILO` de ejemplo y la lista fija en `Ref_Unidades`. Al leer, `Kilo` se envía como `KILO`.

## RF y RNF

| ID | Cobertura |
|---|---|
| REST-RF-086 | Lista única de unidades, validada en pantalla, API y base |
| REST-RF-088 | El descuento por venta convierte unidades |
| REST-RF-093 | La importación valida y normaliza la unidad |

RNF propios: RNF-010 (aislamiento por sucursal) y 025 (cobertura del dominio).

## Plan de implementación

Rama del restaurante: `cc/SP-16b-unidades-de-insumos`. Los commits y los PR van al final.

1. **Unidades y conversión** en el backend, con pruebas unitarias. Nadie las usa todavía.
2. **Migración** con reversa, entidades y script `datos:copiar`, con sus pruebas.
3. **Descuento y porciones** con la conversión, y las E2E de stock.
4. **Validación en insumos e importación**, con el bloqueo por uso y `unidadEditable`.
5. **Validación en recetas y compras**, con las E2E existentes pasadas a `KILO`.
6. **Pantallas de inventario:** insumo, compra, recepción y Excel.
7. **Pantalla de receta.**
8. **Revisión local.** Pasar `code-simplifier` sobre los archivos modificados y revisar su diff. Compilación, unitarias y E2E en verde.
9. **Puesta en dev**, con autorización: `migration:run`, backend y frontend, en ese orden.
10. **Humo en dev** con Playwright, con autorización. Las ventas y los movimientos no se borran. El insumo y el plato de prueba quedan desactivados.
11. **Cierre de documentos.** Evidencia, horas reales, estado del spec, guía de ambientes y roadmap:
    - Marcar como resuelto el pendiente de la plantilla con `kg`.
    - Anotar sin spec: el `upsert` del Excel no actualiza insumos existentes.
    - Anotar sin spec: equivalencias por insumo.
12. **Commits y un PR por repo.** Confirmación antes de cada `git push`. CI en verde.

## Criterios de aceptación

Migración:

- [x] Tras migrar dev no queda ninguna unidad fuera de los 14 códigos.
- [x] `Kilo` queda en `KILO`, `Lata` en `LATA` y `kg` en `KILO`, sin cambiar stock, costo ni cantidades de receta.
- [x] La base rechaza un insumo y una receta con unidad `kg`.
- [x] Con una unidad `SACO` o una receta en `UNIDAD` de un insumo en `KILO`, la migración falla, dice cuál es y no cambia nada.
- [x] La reversa falla con un stock de 0,0025 y no cambia nada. Sin esos datos, restaura el esquema.
- [x] `datos:copiar` copia un insumo en `Kilo` como `KILO`.

Conversión y descuento (unitarias y E2E):

- [x] Un pedido de 2 porciones con 50 `GRAMO` de un insumo con 1 `KILO` deja el stock en 0,9.
- [x] El movimiento de ese pedido guarda cantidad 0,1, stock anterior 1 y stock nuevo 0,9.
- [x] Una porción con 2,5 `GRAMO` de un insumo con 1 `KILO` deja el stock en 0,9975.
- [x] Una porción con 1 `TAZA` de un insumo con 1 `LITRO` deja el stock en 0,76.
- [x] Una receta en la misma unidad que su insumo descuenta lo mismo que antes de este spec.
- [x] Con 0,3 `KILO` y 100 `GRAMO` por porción, la capacidad es 3 y un pedido de 3 deja el stock en 0.
- [x] Con 0,04 `KILO` y 50 `GRAMO` por porción, la capacidad es 0, y el detalle y el error hablan en `KILO`.
- [x] `convertir` lanza un error de `LITRO` a `KILO` y de `PAQUETE` a `UNIDAD`.

Insumos:

- [x] Crear un insumo con `kg` responde 400. Sin unidad, queda en `UNIDAD`.
- [x] Un insumo sin stock, movimientos, recetas ni compras cambia de unidad.
- [x] Con cualquiera de los cuatro usos, el cambio responde 409 y no altera el insumo.
- [x] Enviar stock 0 y otra unidad en la misma petición, con stock guardado, responde 409.
- [x] Editar otro campo de un insumo en uso, con su misma unidad, responde 200.
- [x] Una importación con una fila en `SACO` y otra en `KILO` crea la segunda e informa el error de la primera.

Recetas y compras:

- [x] Guardar `UNIDAD` para un insumo en `KILO` responde 400 y conserva la receta anterior.
- [x] Un `PATCH` que solo cambia el insumo a uno incompatible responde 400.
- [x] Guardar 0,01 `GRAMO` de un insumo en `KILO` responde 400.
- [x] Una compra con `GRAMO` para un insumo en `KILO` responde 400. Sin unidad, se crea.

Navegador (Playwright, Supabase dev, a 1280 y 600 px):

- [x] El administrador crea un insumo en kilos y un plato con 50 gramos de él. La venta pasa a cocina y el stock baja 0,05.
- [x] El selector de la receta ofrece solo gramo, kilogramo, libra y onza para ese insumo.
- [x] Al editar ese insumo, la unidad está bloqueada y se ve el motivo. En uno sin uso se puede cambiar.
- [x] La orden de compra y su recepción muestran la unidad del insumo y no dejan editarla.
- [x] La plantilla descargada se importa sin corregir la unidad de ejemplo.
- [x] Ningún recorrido deja errores inesperados en la consola.

Cierre:

- [ ] El CI de los dos PR termina en verde.
- [x] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`.

## Decisiones

Del usuario (2027-01-01):

- **Sí:** códigos del maestro `TIPO_UNID_MEDIDA`. Casi todos los datos ya los usan. **No:** códigos SUNAT. Los insumos no van en el comprobante.
- **Sí:** rechazar al guardar una receta incompatible. **No:** equivalencias por insumo en este spec.
- **Sí:** bloquear el cambio de unidad de un insumo en uso. **No:** convertirlo. El historial muestra siempre la unidad actual y quedaría mal.
- **Sí:** comprar siempre en la unidad del insumo. **No:** guardar una unidad de compra.

Propuestas al redactar, para revisar antes de aprobar:

- **Sí:** stock y mínimo con 4 decimales, como los movimientos. En kilos, llega a 0,1 g.
- **Sí:** lista fija en el código, con `CHECK` en la base. **No:** leer el maestro. Una unidad nueva necesita grupo y factor, y el maestro no los tiene.
- **Sí:** paquete, caja, botella, lata y unidad no se convierten entre sí. El código actual los trataba como iguales.
- **Sí:** mostrar capacidad y errores en la unidad del insumo. Es la que se ve en el inventario.
- **Sí:** quitar el stock mínimo de 1 en la búsqueda de la receta. Ese límite solo tiene sentido para unidades enteras.
- **Sí:** mantener el código (`KILO`) en listas e historial. Las etiquetas solo se usan en los selectores.
- **No:** tocar `inventory.inventory_items`. Está vacía y ningún servicio la usa.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Un insumo se cargó con la unidad equivocada y ya tiene stock | Se crea otro y se desactiva el anterior. Conviene revisar las unidades antes de cargar el stock del piloto (SP-30) |
| Otro ambiente tiene unidades que no están en la tabla de equivalencias | La migración falla, las nombra y no cambia nada |
| La unidad cambia justo mientras otro usuario guarda la receta | El descuento falla con un mensaje claro. No descuenta una cantidad equivocada |
| El backend anterior crea insumos en `piece` y el `CHECK` los rechaza | El plan despliega el backend justo después de migrar |
| La reversa queda bloqueada en cuanto haya stock con más de 2 decimales | Es intencional: revertir perdería cantidad |

## Lo que **no** entra en este spec

- Equivalencias por insumo.
- Unidad de compra distinta de la del insumo.
- Conversión de stock, costo e historial al cambiar la unidad.
- Actualización de insumos existentes desde el Excel.
- Costo de la receta y margen del plato.
- Códigos SUNAT en insumos.
- Devolución de insumos al anular.
- Maestros a catálogos con vistas.
- Staging y producción (SP-27 y SP-29).

Cada uno, si llega, va en su propio spec.
