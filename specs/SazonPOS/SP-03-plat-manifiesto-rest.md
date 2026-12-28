# SPEC SP-03 — Plataforma: manifiesto del producto REST en TR-SEG

> **Status:** Implementado
> **Depends on:** SPEC 06, SPEC 07 (fila del roadmap; no tiene archivo en `specs/R0-R1`), SPEC 12
> **Date:** 2026-12-28
> **Objective:** Dejar el producto REST declarado en TR-SEG (permisos, roles predefinidos y menú de SazónPOS cargados con el CLI del manifiesto), con el menú de `mi-contexto` separado por producto y el propietario de un tenant REST habilitado desde el alta.

## Por qué existe este spec

Fila SP-03 de `docs/roadmap-sazonpos.md`, frente P (monorepo). El paquete de contexto `sp-base-compartida-org.md` no está escrito: este spec se redactó contra el código y contra `datos/matriz.json` del zip del control de cambios (RFC CC-02).

Sin el catálogo REST en `seg`, SP-06 no puede asignar roles a los usuarios migrados y SP-09 no tiene permisos que exigir.

Estimado: 10 h (3 h manifiesto REST, mapa de roles legados y sus pruebas; 1 h `PLAT_CAJA`; 3 h menú por producto: migración, función, caso de uso y endpoint; 1,5 h alta con rol inicial; 1,5 h aplicación en dev y cierre). El roadmap decía 8 h; las 2 h de más son el filtro del menú.

Estado del repo al escribir (2026-12-28, rama `spec-SP-01-linea-base-repo`, `main` en `282d58b`):

- El manifiesto admite un segundo producto tal como está. `Manifiesto.leer` no asume PLAT y `ManifiestoRepositorioTypeOrm` hace upsert de `seg.producto`. Resuelve el «por verificar» del roadmap.
- `seg.producto` ya tiene la fila `REST` («SazónPOS»), sembrada por `db/02n_seg_productos_sitio.sql`. Al aplicar el manifiesto, el nombre pasa a ser el del manifiesto.
- `Manifiesto.leer` exige que todo permiso empiece por el prefijo del producto y que roles y opciones referencien solo permisos del mismo manifiesto. Un rol REST no puede listar `plat.*`.
- `Asignacion` rechaza otorgar un rol en un alcance menor al `alcance_minimo` de sus permisos. `plat.fe.emitir`, `plat.identidad.validar`, `plat.persona.registrar` y `plat.catalogo.leer` son TENANT.
- `seg.permisos_efectivos` ya filtra los permisos no PLAT por suscripción vigente (`PRUEBA` o `ACTIVA`). `seg.menu_usuario` no distingue producto: devuelve toda opción con algún permiso efectivo.
- `ResolverPermisos` guarda en caché `{ permisos, menu }` con una sola clave por consulta; la usa también el guard `@Permiso`.
- El alta (`apps/api/src/org/alta-tenant.ts`) ya recibe `producto_codigo` y crea la suscripción. `InvitarPropietario.registrar` admite `rolesAdicionales` con alcance TENANT, pero el alta no pasa ninguno.
- `plat.manifiesto.json` está en la versión `1.53.0`. `plat.fe.emitir` solo lo tiene `PLAT_PROPIETARIO`.
- `matriz.json`: 127 permisos (101 `rest.*` en 19 recursos, 26 `plat.*` en 5), 7 roles, 4 módulos, 16 opciones. Los 26 `plat.*` usan códigos que no existen en el manifiesto real (`plat.usuario.ver`, `plat.rol.crear`…).

## Alcance

**Entra:**

- `rest.manifiesto.json`: 103 permisos `rest.*` en 21 recursos, 7 roles predefinidos, 3 módulos y 17 opciones (3 raíces y 14 pantallas).
- `rest.roles-legados.json`: equivalencia rol legado del restaurante → rol REST, para SP-06 y SP-07.
- Rol nuevo `PLAT_CAJA` en `plat.manifiesto.json` (versión `1.54.0`).
- Menú por producto: `seg.menu_usuario` devuelve el producto de cada opción y `GET /v1/seg/mi-contexto` acepta `?producto=`; sin parámetro responde solo PLAT.
- Alta de tenant: con producto REST, el propietario recibe además `REST_ADMIN_LOCAL` en alcance TENANT.
- Aplicación en Supabase dev: migración y los dos manifiestos.
- Actualizar la fila SP-03 de `docs/roadmap-sazonpos.md` (conteos reales) y el checklist de `docs/spec-context/sazonpos/README.md`.

**Fuera de alcance (otros specs):**

- Crear tenants, sucursales o usuarios del restaurante y asignarles roles: SP-06 y SP-07.
- `@Permiso`, `@SucursalActiva` y el guard en el backend del restaurante: SP-09 a SP-11.
- Que el frontend del restaurante pida `?producto=REST` y pinte el menú: SP-12.
- Cómo exige el restaurante los permisos sensibles (aal2 o PIN de supervisor): SP-09 y SP-23.
- Parámetros, eventos y reportes de REST en el manifiesto: SP-13 y SP-14. Las secciones van vacías.
- Referencias cruzadas entre productos en el manifiesto y bajar alcances mínimos de `plat.fe.*`: descartado (ver Decisiones).
- Rol PLAT que agrupe seguridad, configuración y facturación para el administrador del local: descartado; se usan los tres roles que ya existen.
- Filtrar los permisos efectivos por producto: no cambia; ya los filtra la suscripción.
- Cambios en `plataforma-admin` o `shared/shell`: ninguno. No hay UI en este spec.
- Quitar la lista fija `PRODUCTOS` de `org` y el `CHECK` de `org.suscripcion`: REST ya está en ambos.

## Base de código reutilizada

- `Manifiesto`, `AplicarManifiesto`, `ManifiestoRepositorioTypeOrm` y el CLI `pnpm manifiesto:aplicar`: se usan sin cambios.
- `InvitarPropietario.registrar(identidad, invitadoPor, rolesAdicionales)`: se usa sin cambios. Si el rol no existe, conserva su comportamiento actual y el alta se revierte.
- `datos/matriz.json` del zip (`SazonPOS_Control_Cambios_SQL_Codigo_y_Mermaid.zip`): base de permisos, roles y menú. Cambia lo que indica el modelo de datos. `sql/11_cc02_seguridad.sql` no se usa: inserta directo en `seg` y salta el manifiesto.
- `libs/plataforma/seguridad/test/menu-plat.spec.ts` y `test/support/entorno.ts`: patrón de las pruebas nuevas con base real.

## Modelo de datos

### Archivos nuevos

```
libs/plataforma/seguridad/manifiesto/rest.manifiesto.json
libs/plataforma/seguridad/manifiesto/rest.roles-legados.json
libs/plataforma/seguridad/test/manifiesto-rest.spec.ts
libs/plataforma/seguridad/test/menu-rest.spec.ts
db/02y_seg_menu_por_producto.sql
db/rollback/02y_seg_menu_por_producto.sql
db/tests/02y_seg_menu_por_producto.test.sql
apps/api/src/org/rol-inicial-por-producto.ts
```

### `rest.manifiesto.json`

Cabecera: `producto_codigo: "REST"`, `nombre: "SazónPOS"`, `version: "1.0.0"`. `parametros`, `indicadores` y `reportes` son arreglos vacíos. Sin sección `eventos`.

**Permisos (103).** Los 101 `rest.*` de la matriz, con su descripción y su marca `sensible`, más dos nuevos. Todos con `alcance_minimo: "SUCURSAL"`.

| Recurso | Acciones |
|---|---|
| `atencion_mesa` | abrir, anular, cerrar, cobrar, editar, ver |
| `caja` | abrir, cerrar, cobrar, reembolsar (sensible), ver |
| `carta` | crear, editar, eliminar, exportar, ver, ver_reportes |
| `cliente` | activar, crear, editar, eliminar, exportar, ver, ver_reportes |
| `compra` | cambiar_estado, crear, editar, eliminar, recibir, ver, ver_reportes |
| `delivery` | cambiar_estado, crear, editar, ver, ver_reportes |
| `empleado` | activar, crear, editar, editar_remuneracion (sensible), eliminar, exportar, ver |
| `insumo` | crear, editar, eliminar, exportar, importar, ver, ver_reportes |
| `inventario` | ajustar_stock (sensible), crear, editar, eliminar, ver, ver_reportes |
| `mesa` | cambiar_estado, crear, editar, ver |
| `pago` | anular (sensible), cobrar, editar, reembolsar (sensible), ver, ver_reportes |
| `pedido` | anular (sensible), cambiar_estado, crear, editar, eliminar (sensible), ver |
| `produccion` | confirmar, gestionar_cuota, ver, ver_reportes |
| `proveedor` | crear, editar, eliminar, ver |
| `receta` | crear, editar, eliminar, ver |
| `reporte` | exportar, ver, ver_reportes |
| `reserva` | anular, cambiar_estado, crear, ver |
| `salon` | activar, crear, editar, ver |
| `terminal` | cambiar_estado, crear, editar, operar, ver, ver_reportes |
| `restaurante` (nuevo) | editar — «Modificar los datos del restaurante» |
| `maestro` (nuevo) | ver — «Ver maestros» |

**Roles predefinidos (7).** Código con prefijo `REST_`: el índice `ux_rol_codigo` es único entre todos los predefinidos, sin importar el producto. La matriz rol × permiso `rest.*` es la de `matriz.json`. Los dos permisos nuevos heredan los roles del `plat.*` que reemplazan.

| Código | Nombre | Permisos | Recibe de los nuevos |
|---|---|---|---|
| `REST_ADMIN_LOCAL` | Administrador de restaurante | 103 | `restaurante.editar`, `maestro.ver` |
| `REST_ENCARGADO` | Encargado / gerente de local | 101 | `restaurante.editar`, `maestro.ver` |
| `REST_CAJERO` | Cajero | 41 | `maestro.ver` |
| `REST_MOZO` | Mozo | 13 | `maestro.ver` |
| `REST_COCINA` | Cocina / barra | 19 | `maestro.ver` |
| `REST_REPARTIDOR` | Repartidor | 4 | `maestro.ver` |
| `REST_PERSONAL` | Personal (consulta) | 1 | `maestro.ver` |

**Módulos (3)** y **opciones (17).** Códigos de módulo en minúsculas, como PLAT. Cada módulo tiene una opción raíz (`padre: null`, sin ruta ni permisos), como PLAT. Las pantallas conservan código, nombre, ruta y permiso de la matriz. El módulo `SEGURIDAD` de la matriz desaparece: queda vacío.

| Módulo (orden) | Raíz | Opción | Ruta | Permiso |
|---|---|---|---|---|
| `general` (1) | `rest.general` | `rest.dashboard` | `/admin/dashboard` | `rest.reporte.ver_reportes` |
| | | `rest.pedidos` | `/admin/orders` | `rest.pedido.ver` |
| | | `rest.pedidos_historial` | `/admin/orders/history` | `rest.pedido.ver` |
| | | `rest.caja` | `/admin/pos` | `rest.caja.ver` |
| | | `rest.caja_historial` | `/admin/pos/historial` | `rest.reporte.ver_reportes` |
| `operaciones` (2) | `rest.operaciones` | `rest.carta` | `/admin/menu` | `rest.carta.editar` |
| | | `rest.carta_categorias` | `/admin/menu/categories` | `rest.carta.editar` |
| | | `rest.inventario` | `/admin/inventory` | `rest.inventario.ver` |
| | | `rest.delivery` | `/admin/delivery` | `rest.delivery.ver` |
| | | `rest.mesas` | `/admin/tables` | `rest.salon.editar` |
| `administracion` (3) | `rest.administracion` | `rest.empleados` | `/admin/employees` | `rest.empleado.editar` |
| | | `rest.clientes` | `/admin/customers` | `rest.cliente.ver` |
| | | `rest.restaurante` | `/admin/restaurant` | `rest.restaurante.editar` |
| | | `rest.maestros` | `/admin/masters` | `rest.maestro.ver` |

El orden dentro de cada módulo es el de la tabla. Ícono: el nombre de Material que hoy usa la entrada con esa misma ruta en `restaurant-frontend/src/app/layouts/main-layout/main-layout.component.ts` (repo `D:\Proyecto\_isLozanDev\restaurant`); las raíces toman el ícono del grupo equivalente. Si una ruta no está en ese menú, `null`.

### `rest.roles-legados.json`

```json
{
  "equivalencias": {
    "admin": "REST_ADMIN_LOCAL",
    "restaurant_admin": "REST_ADMIN_LOCAL",
    "ADMIN_RESTAURANTE": "REST_ADMIN_LOCAL",
    "manager": "REST_ENCARGADO",
    "GERENTE": "REST_ENCARGADO",
    "cashier": "REST_CAJERO",
    "CAJERO": "REST_CAJERO",
    "waiter": "REST_MOZO",
    "mesero": "REST_MOZO",
    "kitchen_staff": "REST_COCINA",
    "kitchen": "REST_COCINA",
    "PERSONAL_COCINA": "REST_COCINA",
    "driver": "REST_REPARTIDOR",
    "delivery_driver": "REST_REPARTIDOR",
    "REPARTIDOR": "REST_REPARTIDOR",
    "employee": "REST_PERSONAL"
  },
  "sin_rol_rest": ["customer", "super_admin"]
}
```

`customer` no es personal del local y `super_admin` es operador de la plataforma: ninguno recibe rol REST. Qué se hace con ellos lo decide SP-07.

### `plat.manifiesto.json`

Versión `1.53.0` → `1.54.0`. Rol nuevo; no se agregan permisos ni opciones.

| Código | Nombre | Permisos |
|---|---|---|
| `PLAT_CAJA` | Caja de comercio | `plat.sesion.contexto`, `plat.fe.emitir`, `plat.fe.consultar`, `plat.fe.pdf`, `plat.fe.entregar`, `plat.identidad.validar`, `plat.identidad.consultar`, `plat.persona.leer`, `plat.persona.registrar`, `plat.catalogo.leer` |

Se asigna en alcance TENANT (lo exigen sus permisos). Un cajero queda con dos asignaciones: `REST_CAJERO` en su sucursal y `PLAT_CAJA` en el tenant.

### Menú por producto

Migración `db/02y_seg_menu_por_producto.sql`: reemplaza `seg.menu_usuario` (mismos cuatro parámetros) para que devuelva una columna más, `producto_codigo`, tomada de `seg.modulo`. Agregar una columna a `RETURNS TABLE` exige `DROP FUNCTION` y `CREATE`; el rollback restaura la definición de `01b_seg_autorizacion.sql`. No cambia ninguna tabla.

Cambios en `libs/plataforma/seguridad`:

- `OpcionMenu` (`application/ports/permisos.port.ts`) gana `producto: string`.
- `PermisosSqlRepositorio.menu` mapea la columna nueva. Sigue siendo SQL crudo: llama a una función de base de datos (regla 11).
- `ObtenerMiContexto.ejecutar` recibe `productoMenu` y devuelve solo las opciones de ese producto. El filtro va en el caso de uso, no en la consulta: la clave de caché de `ResolverPermisos` no cambia.
- Una opción leída de la caché sin `producto` (entrada anterior al despliegue) se trata como PLAT.
- `MiContextoController`: `@Query('producto')` opcional. Formato `^[A-Z]{2,5}$`; si no cumple, 400 `PRODUCTO_INVALIDO`. Ausente equivale a `PLAT`. Constante `PRODUCTO_MENU_POR_DEFECTO = 'PLAT'`. `@ApiQuery` en OpenAPI.
- `MiContextoDto.menu` no cambia de forma: `producto` no se expone.
- `permisos` de la respuesta no se filtra por producto.

### Alta de tenant

`apps/api/src/org/rol-inicial-por-producto.ts`: constante `ROL_INICIAL_POR_PRODUCTO: Partial<Record<ProductoCodigo, string>>` con `REST: 'REST_ADMIN_LOCAL'`. `AltaTenant` pasa ese rol en `rolesAdicionales` a `invitarPropietario.registrar`; un producto sin entrada no pasa ninguno.

### Permisos, eventos y endpoints

- Endpoints nuevos: ninguno. `GET /v1/seg/mi-contexto` gana un parámetro de consulta y sigue sin `@Permiso` (decisión del spec 06).
- Permisos PLAT nuevos: ninguno. Eventos nuevos: ninguno; el alta sigue publicando por outbox los eventos de asignación que ya publica `InvitarPropietario`, uno más por el rol adicional.

## Plan de implementación

1. Escribir `rest.manifiesto.json` desde `matriz.json` con los cambios del modelo de datos. Agregar `manifiesto-rest.spec.ts`: `Manifiesto.leer` lo acepta y los conteos coinciden con las tablas de este spec.
2. Escribir `rest.roles-legados.json` y, en la misma prueba, exigir que cada destino exista en `roles_predefinidos` y que ningún legado esté a la vez en `equivalencias` y en `sin_rol_rest`.
3. Agregar `PLAT_CAJA` a `plat.manifiesto.json` y subir la versión a `1.54.0`. Ajustar las pruebas `manifiesto-plat.spec.ts` que cuenten roles.
4. Crear la migración `02y`, su rollback y `db/tests/02y_seg_menu_por_producto.test.sql`. Actualizar `db/tests/01b_seg_autorizacion.test.sql` y `menu-plat.spec.ts` si dependen de las columnas de la función.
5. Agregar `producto` a `OpcionMenu` y al mapeo de `PermisosSqlRepositorio.menu`. Ajustar los dobles de prueba.
6. Filtrar por producto en `ObtenerMiContexto` (incluido el camino de soporte) y agregar el parámetro al controlador con su validación y OpenAPI. Pruebas en `mi-contexto.spec.ts`.
7. Agregar `menu-rest.spec.ts` (base real): con PLAT y REST aplicados, cubre los criterios de menú y de suscripción.
8. Crear `rol-inicial-por-producto.ts` y usarlo en `AltaTenant`. Pruebas del alta con REST y con otro producto.
9. Extender `apps/api/test/manifiesto.cli.spec.ts`: el CLI aplica `rest.manifiesto.json` y la segunda corrida no escribe nada.
10. Pasar `code-simplifier:code-simplifier` sobre los archivos modificados y revisar su diff.
11. Verificación local: `npx nx run-many -t lint test -p seguridad api` (confirmar antes los nombres de proyecto con `nx show projects`).
12. Supabase dev: `pnpm db:up:remoto`; luego `pnpm manifiesto:aplicar:remoto libs/plataforma/seguridad/manifiesto/plat.manifiesto.json` y lo mismo con `rest.manifiesto.json`.
13. Actualizar la fila SP-03 de `docs/roadmap-sazonpos.md` (103 permisos en 21 recursos, 7 roles, 3 módulos, 14 pantallas, `PLAT_CAJA`, menú por producto, 10 h) y marcar SP-03 en `docs/spec-context/sazonpos/README.md`.

## Criterios de aceptación

Manifiesto REST:

- [x] `Manifiesto.leer(rest.manifiesto.json)` no lanza error.
- [x] Tiene 103 permisos en 21 recursos, todos con prefijo `rest.` y `alcance_minimo` SUCURSAL.
- [x] Exactamente 7 permisos son sensibles: `rest.caja.reembolsar`, `rest.empleado.editar_remuneracion`, `rest.inventario.ajustar_stock`, `rest.pago.anular`, `rest.pago.reembolsar`, `rest.pedido.anular`, `rest.pedido.eliminar`.
- [x] Tiene 7 roles con los conteos de la tabla (103, 101, 41, 13, 19, 4, 1) y ninguno referencia `plat.*`.
- [x] Tiene 3 módulos y 17 opciones; las 14 pantallas tienen ruta y exactamente un permiso, y las 3 raíces no tienen ruta ni permisos.
- [x] No existen las opciones `rest.usuarios` ni `rest.roles`.
- [x] Dado el manifiesto REST ya aplicado, cuando el CLI lo aplica otra vez, entonces sale con 0 y no escribe cambios (TR-CA-023).
- [x] Cada valor de `equivalencias` en `rest.roles-legados.json` es un código de `roles_predefinidos`.

`PLAT_CAJA`:

- [x] `plat.manifiesto.json` está en `1.54.0` y `PLAT_CAJA` tiene exactamente los 10 permisos de la tabla.
- [x] `PLAT_CAJA` no tiene `plat.fe.nota_credito`, `plat.fe.baja` ni `plat.fe.configurar`.
- [x] Dado un miembro con `PLAT_CAJA` en alcance TENANT, sus permisos efectivos incluyen `plat.fe.emitir`.

Menú por producto:

- [x] Dado un usuario con `REST_MOZO` en una sucursal de un tenant con suscripción REST activa, cuando pide `GET /v1/seg/mi-contexto?producto=REST`, entonces `menu` trae solo opciones `rest.*`, incluidas `rest.pedidos` y la raíz `rest.general`.
- [x] Dado el mismo usuario, cuando pide `mi-contexto` sin parámetro, entonces `menu` no trae ninguna opción `rest.*`.
- [x] Dado un usuario con `PLAT_PROPIETARIO` y `REST_ADMIN_LOCAL`, cuando pide `mi-contexto` sin parámetro, entonces `menu` es el mismo que antes de este spec (solo opciones `plat.*`).
- [x] Dado el mismo usuario, con `?producto=REST` el `menu` trae las 17 opciones REST y ninguna `plat.*`.
- [x] En los dos casos anteriores `permisos` trae tanto `plat.*` como `rest.*`.
- [x] `?producto=rest` y `?producto=TOOLONG` responden 400 `PRODUCTO_INVALIDO`.
- [x] Dado un tenant sin suscripción REST vigente y un usuario con `REST_MOZO`, sus permisos efectivos no incluyen ningún `rest.*` y su menú REST está vacío.
- [x] Un usuario del tenant A no recibe en su menú ni en sus permisos nada derivado de asignaciones del tenant B (RNF-010).
- [ ] La migración `02y` se aplica y se revierte en PostgreSQL 16; tras el rollback, `seg.menu_usuario` devuelve las 7 columnas originales.

Alta:

- [x] Dada un alta con `producto_codigo = REST`, el propietario queda con dos asignaciones de alcance TENANT: `PLAT_PROPIETARIO` y `REST_ADMIN_LOCAL`.
- [x] Dada un alta con `producto_codigo = PSI`, el propietario queda solo con `PLAT_PROPIETARIO`.
- [x] Dada un alta REST cuando `REST_ADMIN_LOCAL` no existe en `seg.rol`, el alta falla y no queda tenant, suscripción ni membresía.

Cierre:

- [x] En Supabase dev, `seg.manifiesto_aplicado` tiene `REST 1.0.0` y `PLAT 1.54.0` como vigentes, y `seg.rol` tiene los 7 roles `REST_*` y `PLAT_CAJA` con `tenant_id` nulo.
- [x] `npx nx run-many -t lint test` de los proyectos tocados termina en verde.
- [x] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`.
- [x] `docs/roadmap-sazonpos.md` y el checklist reflejan los conteos reales y el estado de SP-03.

Sin verificación con Playwright: este spec no toca ninguna app Angular.

## Decisiones

- **Sí:** el manifiesto REST declara solo `rest.*` y los permisos de plataforma llegan por roles PLAT aparte. No toca el dominio del manifiesto ni los alcances de TR-FE.
- **No:** permitir que un rol REST referencie `plat.*`. Obligaba a bajar a SUCURSAL el alcance mínimo de `plat.fe.emitir`, `plat.identidad.validar` y `plat.persona.*`, que son de specs ya implementados.
- **No:** cargar los 26 `plat.*` de la matriz. Sus códigos no existen en el manifiesto real y usuarios, roles y perfiles se administran en `plataforma-admin`.
- **Sí:** un solo rol PLAT nuevo, `PLAT_CAJA`, sin nota de crédito ni baja (sensibles). Sirve a cualquier producto con caja.
- **No:** `PLAT_ADMIN_COMERCIO`. El administrador del local usa `PLAT_ADMIN_SEGURIDAD`, `PLAT_ADMIN_CONFIGURACION` y `PLAT_ENCARGADO_FACTURACION`; el propietario ya tiene `PLAT_PROPIETARIO`.
- **Sí:** retirar `rest.usuarios` y `rest.roles` del menú y conservar `rest.restaurante` y `rest.maestros` con permisos `rest.*` nuevos.
- **Sí:** los 7 sensibles de la matriz se cargan como sensibles. El mecanismo con que el restaurante los exige es de SP-09 y SP-23.
- **Sí:** todos los `rest.*` con alcance mínimo SUCURSAL, como el generador del zip. El restaurante es la sucursal (CC-01).
- **Sí:** códigos de rol con prefijo `REST_`. `ux_rol_codigo` es único entre predefinidos de todos los productos y PLAT ya usa `PLAT_`.
- **Sí:** opción raíz por módulo, como PLAT. `OpcionMenu` no lleva el módulo, así que el agrupador tiene que ser una opción.
- **Sí:** filtro del menú en este spec. Aplicar el manifiesto REST sin él mostraría rutas del restaurante en el shell de `plataforma-admin`.
- **Sí:** sin parámetro, `mi-contexto` responde solo PLAT. `plataforma-admin` no cambia y ningún cliente recibe por descuido el menú de otro producto.
- **No:** sin parámetro = todos los productos. Exigía tocar `shared/shell` y dejaba la fuga para el cliente que olvide el parámetro.
- **Sí:** filtrar en `ObtenerMiContexto` sobre el menú completo en caché. Filtrar en SQL obligaba a meter el producto en la clave de caché que comparte el guard `@Permiso`.
- **No:** validar `?producto=` contra `seg.producto`. Un producto con formato válido y sin opciones devuelve menú vacío; no justifica una consulta más.
- **Sí:** el propietario de un tenant REST recibe `REST_ADMIN_LOCAL` en el alta. Entra al POS sin pasos manuales.
- **Sí:** mapa producto → rol inicial en `apps/api`, donde vive la orquestación del alta. `org` no conoce roles de `seg`.
- **Sí:** mapa de roles legados como archivo de datos con prueba. SP-06 y SP-07 lo leen en vez de transcribir una tabla.
- **No:** un generador que regenere el manifiesto desde `matriz.json`. La matriz vive fuera del repo y desde este spec la fuente de verdad es `rest.manifiesto.json`.
- **No:** usar `sql/11_cc02_seguridad.sql` del zip. Inserta directo en `seg`, sin versión ni hash de manifiesto.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Entradas de caché anteriores al despliegue sin `producto` en las opciones | Se tratan como PLAT; antes de este spec todas las opciones eran PLAT. Vencen con `TTL_PERMISOS_SEG` |
| Alta de tenant REST en un ambiente donde no se aplicó el manifiesto REST | El alta falla y revierte (criterio de aceptación). El paso 12 lo aplica en dev; staging y producción lo aplican en SP-27 y SP-29 |
| Un cajero recibe `REST_CAJERO` y no `PLAT_CAJA`: cobra pero no emite | SP-06 y SP-07 asignan los dos roles juntos; queda anotado como contrato para esos specs |
| Los 7 sensibles exigen aal2 a cajero y cocina si SP-09 copia la regla de la plataforma tal cual | Decisión abierta de SP-09 y SP-23 (PIN de supervisor); cambiar la marca es una versión nueva del manifiesto |
| `DROP FUNCTION seg.menu_usuario` con la API en marcha | La migración hace `DROP` y `CREATE` en una transacción; `tools/migrar` ya corre cada archivo así |
| Los nombres legados reales difieren de los de la matriz (octubre) | SP-06 contrasta `rest.roles-legados.json` con los roles de la base real antes de migrar |

## Lo que **no** entra en este spec

- Asignar roles REST o `PLAT_CAJA` a usuarios reales (SP-06, SP-07).
- Guard y decoradores de permisos en el backend del restaurante (SP-09 a SP-11).
- Menú y shell del frontend del restaurante (SP-12).
- Parámetros, eventos y reportes de REST (SP-13, SP-14).
- Referencias entre productos en el manifiesto y cambios de alcance en `plat.*`.
- Cambios en `plataforma-admin` o `shared/shell`.

Cada uno, si llega, va en su propio spec.
