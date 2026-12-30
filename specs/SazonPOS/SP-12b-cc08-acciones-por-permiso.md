# SPEC SP-12b — SazónPOS: acciones por permiso y pantallas de empleados y caja

> **Status:** Implementado
> **Depends on:** SPEC SP-04, SPEC SP-09, SPEC SP-10, SPEC SP-11, SPEC SP-12
> **Date:** 2026-12-30
> **Objective:** Que cada pantalla del restaurante ofrezca solo las acciones que el usuario puede hacer en su sucursal y que esas acciones funcionen.

## Por qué existe este spec

Segunda mitad de la fila SP-12 de `docs/roadmap-sazonpos.md` (CC-08, historia C-07). SP-12 filtra las pantallas; este filtra los botones y cierra los pendientes que el roadmap dirigía a SP-12. El código vive en `D:\Proyecto\_isLozanDev\restaurant`. El monorepo suma una función en el contrato `contrato_rest`.

Estimado: 10 h (1 h función del contrato; 1,5 h backend de empleados y disponibilidad; 2 h pantalla de empleados; 2,5 h directiva y botones; 0,5 h cierre de caja; 1 h maestros, delivery y retiros; 1,5 h humo y cierre).

Lo que se encontró al escribir (2026-12-30):

- El formulario de empleados no puede crear ni editar. Envía campos que el backend rechaza con 400 y, al crear, no envía `userId`.
- Ninguna ruta lista a los usuarios que se pueden registrar como empleados. `app_auth.users` no guarda el tenant.
- `PATCH /employees/:id` responde 200, pero no guarda sueldo, tipo de empleo ni contactos: copia nombres en `camelCase` sobre una entidad en `snake_case`.
- La pantalla compara `ACTIVE` y la API devuelve `active`. El filtro por estado responde 400, el contador da cero y nunca se ofrece «Desactivar».
- El interruptor «Disponible» de la carta usa `PATCH /menu/products/:id`, que exige `rest.carta.crear`. Cocina solo tiene `rest.carta.editar`.
- `toggle-availability` invierte el valor guardado: con la página desactualizada hace lo contrario de lo pedido.
- El diálogo de cierre de caja usa las cifras de cuando se cargó la página y no resta las devoluciones. El backend sí las resta.
- Los 16 botones de delivery solo muestran un aviso: ninguno llama al backend.
- El mozo ve «Cancelar orden» y «Liberar mesa», que exigen `rest.pedido.anular` y `rest.atencion_mesa.anular`. No tiene ninguno.
- El menú antiguo (`menu.component`), `menu-filters`, `product-table`, `preparation-process` e `items-tab` no se abren desde ninguna pantalla.

## Alcance

**Entra:**

- Directiva `*siPermiso` y su uso en carta, inventario, compras, pedidos, caja, mesas, reservas, clientes, empleados y vista del mozo.
- `contrato_rest.usuarios_sucursal` y `GET /employees/candidates`.
- Alta y edición de empleados, en pantalla y backend.
- Disponibilidad de un producto por su propia ruta, con el valor deseado.
- Cierre de caja con cifras actuales.
- Maestros y delivery en solo lectura.
- Retiro de las pantallas sin uso y del código de escritura de maestros.

**Fuera de alcance (otros specs):**

- Asignar repartidor, cambiar estados, zonas y mapa de delivery. Sin spec.
- Contactos de emergencia en la pantalla. `PATCH` los guarda, pero ninguna pantalla los muestra.
- Licencias, término con fecha y turnos de empleados.
- Invitar usuarios y asignar roles: se hace en `plataforma-admin`.
- PIN de supervisor y la anulación de pedidos al liberar una mesa: SP-23.
- Símbolos «S/» fijos y moneda desde parámetros: SP-13.
- Número de empleado único en toda la base. Se anota en el roadmap para resolverlo antes del segundo tenant.
- `status` en `PATCH /employees/:id`, que cambia el estado con `rest.empleado.editar` en vez de `rest.empleado.activar`. Se anota en el roadmap.
- Staging y producción: SP-27 y SP-29.

## Modelo de datos

Sin tablas, permisos, eventos ni manifiesto nuevos.

### Función del contrato (`db/03e_contrato_rest_usuarios.sql`)

```sql
contrato_rest.usuarios_sucursal(p_sucursal uuid) RETURNS TABLE (usuario_id uuid)
```

- Devuelve los usuarios del tenant de `app.tenant_id` con algún rol predefinido REST en esa sucursal.
- Reutiliza `accesos_usuario` por cada miembro del tenant, para no repetir las condiciones de `seg`.
- Sin `app.tenant_id`, sin suscripción REST o con una sucursal de otro tenant, devuelve cero filas.
- `SECURITY DEFINER`, `search_path` vacío, dueño `contrato_rest_dueno` y `EXECUTE` solo para `sazonpos_app`, como las demás.
- Solo entrega ids. El nombre y el correo salen de la copia local del restaurante.
- Reversa: `db/rollback/03e_contrato_rest_usuarios.sql` borra la función. El contrato pasa de 12 a 13 funciones.

### API del restaurante

| Ruta | Cambio |
|---|---|
| `GET /employees/candidates` | Nueva, con `rest.empleado.crear` y `@Roles('restaurant_admin', 'manager')`. Devuelve `{ id, nombre, email }[]` ordenado por nombre |
| `POST /employees` | Sin cambios |
| `PATCH /employees/:id` | Acepta `documentType` y `documentNumber`. Guarda todos los campos que acepta |
| `PATCH /menu/products/:id/toggle-availability` | Acepta `{ isAvailable?: boolean }`. Con valor, lo guarda; sin él, sigue invirtiendo |

`candidates` se declara antes de `:id`; si no, `GET /employees/:id` captura la ruta.

## Archivos

Monorepo:

```
db/03e_contrato_rest_usuarios.sql                    nuevo
db/rollback/03e_contrato_rest_usuarios.sql           nuevo
db/tests/03e_contrato_rest_usuarios.test.sql         nuevo
docs/ops/contrato-bd-producto.md                     cambia (función 13)
docs/ops/supabase-ambientes.md                       cambia
docs/roadmap-sazonpos.md                             cambia
docs/spec-context/sazonpos/README.md                 cambia (CC-08 y REST-RF-099)
```

Restaurante, `backend/`:

```
src/modules/employees/controllers/employee.controller.ts        cambia
src/modules/employees/services/employee.service.ts              cambia
src/modules/employees/dto/employee.dto.ts                       cambia
src/modules/employees/dto/{create,update}-employee.dto.ts       se borran si nada los importa
src/plataforma/accesos/accesos.service.ts                       cambia (usuarios de una sucursal)
src/modules/menu/controllers/product.controller.ts              cambia
src/modules/menu/services/product.service.ts                    cambia
src/modules/menu/dto/                                           cambia (DTO de disponibilidad)
test/plataforma-minima.sql                                      cambia (usuarios_sucursal)
test/permisos-controladores-{a,b}.e2e-spec.ts                   cambian
```

Restaurante, `restaurant-frontend/src/app/`:

```
shared/directives/si-permiso.directive.ts (y .spec.ts)          nuevo
features/employees/employee-form-dialog.component.*             nuevo .ts (sale de employees.component.ts) y cambia el .html
features/employees/employees.component.*                        cambian
shared/services/employees.service.ts                            cambia
features/menu/{menu-page.component,components/**,dialogs/**}    cambian (botones y disponibilidad)
shared/services/menu.service.ts                                 cambia
features/inventory/components/{alerts,ingredients,purchase-orders,suppliers}-tab/   cambian
features/{orders,customers-admin}/*.component.html              cambian
features/tables/{components,dialogs}/                           cambian
features/pos/components/{pos-sales,pos-cart,pos-tables,pos-terminal-select,pos-sessions-history}/   cambian
features/pos/dialogs/pos-session-close-modal/                   cambia
shared/services/pos.service.ts                                  cambia
features/waiter/components/waiter-table-detail/                 cambia
features/delivery/delivery.component.*                          cambian (solo lectura)
features/masters/components/{categorias,valores}-tab/           cambian (solo lectura)
core/services/masters.service.ts                                cambia (sin escritura)
features/masters/dialogs/                                       se borra
features/menu/menu.component.*                                  se borran
features/menu/components/{menu-filters,product-table,preparation-process}/   se borran
features/inventory/components/items-tab/, features/inventory/dialogs/item-dialog/   se borran
```

Antes de borrar cada archivo se comprueba que nada lo importa. Lo que solo usaban esos archivos se retira también.

## Comportamiento

### Directiva

- `*siPermiso="'rest.x.y'"` muestra el elemento si `PermisosService.tiene()` responde que sí en la sucursal activa. Con una lista, basta un permiso.
- Se porta de `libs/shared/auth`, con el mismo nombre y uso.
- Decide por permiso también en `SOMBRA`, como SP-12.
- Se combina con las condiciones que ya existen, como el estado del pedido. No las reemplaza.
- Si un menú de fila se queda sin acciones, su botón tampoco aparece.
- Una columna de acciones sin ninguna acción posible no se muestra.
- Los interruptores no se ocultan: se deshabilitan, porque muestran un estado.
- Ocultar no protege: el backend sigue decidiendo.

### Permiso de cada acción

| Pantalla | Acción | Permiso |
|---|---|---|
| Carta | Crear y editar producto, categoría y variante; asignar variantes; interruptor «Activo» | `rest.carta.crear` |
| Carta | Interruptor «Disponible» | `rest.carta.editar` |
| Carta | Eliminar producto, categoría o variante | `rest.carta.eliminar` |
| Carta | Exportar | `rest.carta.exportar` |
| Carta | Ver receta | `rest.receta.ver` |
| Carta | Agregar, quitar y guardar en la receta | `rest.receta.editar` |
| Carta | Abrir producción | `rest.produccion.ver_reportes` |
| Carta | Guardar cuotas | `rest.produccion.gestionar_cuota` |
| Inventario | Ajustar stock | `rest.inventario.ajustar_stock` |
| Insumos | Crear, editar, eliminar, exportar | `rest.insumo.crear`, `.editar`, `.eliminar`, `.exportar` |
| Insumos | Importar y descargar plantilla | `rest.insumo.importar` |
| Proveedores | Crear, editar, eliminar | `rest.proveedor.crear`, `.editar`, `.eliminar` |
| Compras | Crear, editar, eliminar | `rest.compra.crear`, `.editar`, `.eliminar` |
| Compras | Enviar y cancelar | `rest.compra.cambiar_estado` |
| Compras | Recibir | `rest.compra.recibir` |
| Pedidos | Confirmar, iniciar, listo, entregar | `rest.pedido.cambiar_estado` |
| Pedidos | Cancelar | `rest.pedido.cambiar_estado` y `rest.pedido.anular` |
| Pedidos | Exportar | `rest.reporte.exportar` |
| Caja | Abrir sesión | `rest.caja.abrir` |
| Caja | Cobrar el carrito | `rest.caja.cobrar` |
| Caja | Cerrar caja, también la Online | `rest.caja.cerrar` |
| Caja | Descargar reportes | `rest.reporte.ver_reportes` |
| Caja | Cobrar una mesa | `rest.atencion_mesa.cobrar` |
| Mesas | Crear, editar, cambiar estado | `rest.mesa.crear`, `.editar`, `.cambiar_estado` |
| Áreas | Crear, editar, desactivar | `rest.salon.crear`, `.editar`, `.activar` |
| Reservas | Confirmar y sentar | `rest.reserva.cambiar_estado` |
| Reservas | Cancelar | `rest.reserva.anular` |
| Clientes | Crear, editar, eliminar, exportar | `rest.cliente.crear`, `.editar`, `.eliminar`, `.exportar` |
| Empleados | Crear, editar, eliminar, exportar | `rest.empleado.crear`, `.editar`, `.eliminar`, `.exportar` |
| Empleados | Activar y desactivar | `rest.empleado.activar` |
| Mozo | Abrir mesa | `rest.atencion_mesa.abrir` |
| Mozo | Nuevo pedido | `rest.pedido.crear` |
| Mozo | Solicitar cuenta | `rest.atencion_mesa.editar` |
| Mozo | Cancelar orden | `rest.pedido.cambiar_estado` y `rest.pedido.anular` |
| Mozo | Liberar mesa | `rest.atencion_mesa.anular` |

- «Cancelar» exige los dos permisos porque la pantalla usa `PATCH /orders/:id/status`. Se escribe con dos `*siPermiso` anidados.
- Cerrar la caja Online y descargar en un solo botón exige `rest.caja.cerrar` y `rest.reporte.ver_reportes`.
- El botón «Descargar reporte» del diálogo de cierre también se filtra.
- Sin `rest.receta.editar`, el diálogo de receta se abre con los campos deshabilitados.
- Ver, buscar, filtrar, paginar y actualizar no se tocan: la ruta de la pantalla ya exige su permiso.
- `/admin/restaurant` no cambia: SP-12 exige para entrar el mismo permiso que piden sus formularios.

### Empleados

**Alta.** El formulario empieza con un selector que busca por nombre o correo entre los candidatos.

- Un candidato tiene rol en la sucursal activa, ya ingresó a SazónPOS y no es empleado de ella. Un empleado terminado no es candidato: se reactiva con «Activar».
- Sin candidatos, muestra: «No hay usuarios por registrar. La persona debe tener un rol en esta sucursal y haber ingresado una vez a SazónPOS».
- Con `plat.usuario.invitar` en `administracion`, agrega el enlace «Invitar usuario» a `plataforma-admin`.
- Si la lista no carga, muestra el error y «Reintentar».

**Campos.**

| Campo | Alta | Edición |
|---|---|---|
| Usuario (nombre y correo) | Se elige | Solo lectura |
| Número de empleado y fecha de ingreso | Se ingresan | Solo lectura: `PATCH` no los acepta |
| Tipo y número de documento | Sí | Sí |
| Cargo, área, tipo de empleo y notas | Sí | Sí |
| Tarifa por hora y sueldo anual | Con `rest.empleado.editar_remuneracion` | Con `rest.empleado.editar_remuneracion` |

- Se quitan nombre, apellido, teléfono, fecha de nacimiento, correo, contraseña y rol.
- En la edición, con `plat.rol.gestionar`, aparece «Cambiar rol» hacia `plataforma-admin`.
- Sin el permiso de remuneración, los dos campos no se ven ni se envían.
- El sueldo llega como texto (`decimal`) y se envía como número.
- Un campo opcional vaciado en la edición se envía como `null` y borra el valor.
- El diálogo se cierra solo si el backend guardó. Con un error, conserva lo escrito y muestra el mensaje.

**Estados.** La pantalla usa los valores de la API: `active`, `inactive`, `on_leave` y `terminated`.

**Backend.** `updateEmployee` asigna columna por columna. Un campo ausente no cambia; `null` borra los opcionales. `GET /employees/candidates` lee sin caché, en una transacción con `app.tenant_id`.

### Disponibilidad

El interruptor «Disponible» llama a `toggle-availability` con el valor nuevo. Si falla, vuelve a su posición y avisa. «Activo» sigue en `PATCH /menu/products/:id`.

### Cierre de caja

1. Al abrir el diálogo se pide `GET /pos/sessions/:id` y se muestra «Cargando».
2. Con la respuesta, se muestran ventas y efectivo esperado: apertura más ventas en efectivo menos devoluciones.
3. Si la consulta falla, no se muestran cifras ni se puede confirmar. Hay «Reintentar» y «Cancelar».
4. Si la caja ya está cerrada, lo dice y vuelve al selector de caja al aceptar.

`verifySession()` borra la caja local ante cualquier error de red. El diálogo no la usa: un corte no debe hacer perder la caja abierta.

Un cobro hecho desde otro equipo mientras se cuenta no se refleja en el diálogo. El backend calcula la diferencia con las cifras del momento del cierre.

### Maestros y delivery

- Maestros: listas, búsqueda y «Ver valores». Sin crear, editar ni activar.
- Delivery: listas, filtros y contadores. Sin columnas de acciones, sin los 16 botones y sin el recuadro del mapa, que nunca carga uno.

### Pantalla tipo y diseño

El frontend del restaurante usa Angular 19, no consume `shared/ui` y no tiene tema oscuro. Se conserva el estilo de cada pantalla, y el formulario de empleados sigue como diálogo. Se verifica a 600 px de ancho.

## RF, criterios y RNF

| ID | Cobertura |
|---|---|
| REST-RF-010 | Acciones por permiso en la sucursal activa. Completa lo de SP-12 |
| REST-RF-099 | Registrar empleados a partir de un usuario de la plataforma |

RNF propios: RNF-010 (aislamiento de los candidatos), RNF-011 (el sueldo no se muestra ni se envía sin permiso) y RNF-012 (el backend decide aunque el botón esté oculto).

## Plan de implementación

SP-12 debe estar implementado. `/spec-impl` pide confirmación antes de cada `git push`. Rama del restaurante: `cc/SP-12b-acciones-por-permiso`.

1. **Contrato.** `03e` con reversa y prueba, y la guía. PR del monorepo.
2. **Aplicar en Supabase dev** con `pnpm db:up:remoto`, después del CI en verde. El backend actual no usa la función: nada cambia.
3. **Backend.** `candidates`, `PATCH /employees/:id` y disponibilidad, con sus pruebas. El frontend actual sigue igual.
4. **Retiros.** Pantallas sin uso, escritura de maestros y botones de delivery. Reduce lo que hay que filtrar después.
5. **Directiva y botones.** `*siPermiso` con sus pruebas, y luego pantalla por pantalla según la tabla.
6. **Empleados.** Formulario, estados y sueldo.
7. **Disponibilidad y cierre de caja.**
8. **PR del restaurante.** Pasar `code-simplifier` sobre los archivos modificados y revisar su diff. Compilación, pruebas y CI en verde.
9. **Humo en dev** con Playwright y los usuarios de prueba existentes. Registrar un empleado y abrir una caja crean datos que no se borran: se pide autorización, y el empleado se da de baja por estado. El usuario ingresa las claves.
10. **Cierre.** Roadmap (horas, pendientes cerrados, número de empleado, `status` en `PATCH` y pantalla de delivery sin spec), checklist y `supabase-ambientes.md` con el orden: contrato, backend, frontend.

## Criterios de aceptación

Contrato (SQL, CI con PostgreSQL 16):

- [x] `usuarios_sucursal` devuelve a quien tiene rol REST en la sucursal por alcance de tenant, empresa, sucursal o unidad.
- [x] No devuelve a quien solo tiene rol en otra sucursal, tiene la asignación revocada, la membresía inactiva o solo un rol propio del tenant.
- [x] Con una sucursal de otro tenant, o sin `app.tenant_id`, devuelve cero filas.
- [x] Solo `sazonpos_app` puede ejecutarla, y la reversa la elimina.

Backend (E2E):

- [x] `GET /employees/candidates` excluye a quien no ingresó, a quien ya es empleado de la sucursal y a los usuarios de otro tenant.
- [x] Sin `rest.empleado.crear`, en modo `PERMISOS`, responde 403 `SIN_PERMISO`.
- [x] Registrar a un candidato responde 201 y deja de aparecer en la lista.
- [x] `PATCH /employees/:id` guarda documento, cargo, área, tipo de empleo, sueldo, contactos y notas. Se comprueba con un `GET` posterior.
- [x] Un campo ausente conserva su valor, y `null` borra un campo opcional.
- [x] `PATCH` con sueldo y sin `rest.empleado.editar_remuneracion` responde 403 y no guarda nada.
- [x] `toggle-availability` con `isAvailable: false`, llamado dos veces, deja `false`. Sin cuerpo, invierte.

Frontend (unitarias, Karma):

- [x] `*siPermiso` muestra, oculta y acepta lista. Reacciona si cambian los permisos.
- [x] Con los permisos del mozo, el detalle de mesa muestra «Nuevo pedido» y «Solicitar cuenta», y no «Cancelar orden» ni «Liberar mesa».
- [x] Con los permisos de cocina, la carta permite «Disponible», deshabilita «Activo» y no muestra crear, editar ni eliminar.
- [x] Una fila sin acciones posibles no muestra el botón de su menú.
- [x] El alta envía `userId` y ningún campo personal. Sin permiso de remuneración, no envía sueldo.
- [x] Un empleado `active` ofrece «Desactivar», y uno `inactive`, «Activar».
- [x] El efectivo esperado es apertura más efectivo menos devoluciones, también si los importes llegan como texto.
- [x] Si falla la consulta al abrir el cierre, «Confirmar» no está disponible y la caja sigue en el navegador.

Navegador (Playwright, dev):

- [x] El administrador registra a un usuario como empleado, lo edita, recarga y ve los cambios.
- [x] El filtro por estado de empleados devuelve resultados sin error.
- [x] Con la caja abierta en una pestaña, se cobra una mesa en efectivo desde otra. Al abrir el cierre en la primera, el esperado incluye ese cobro.
- [x] Mozo, cocina y cajero recorren sus pantallas y usan sus acciones visibles sin ningún 403.
- [x] Maestros y delivery no muestran acciones de escritura.
- [x] El formulario de empleados y el cierre de caja se ven completos a 600 px de ancho.
- [x] Ningún recorrido deja errores en la consola.

Cierre:

- [x] Cada acción de la tabla usa el permiso que exige su ruta en el backend. Se revisa contra los `@Permiso` de los controladores.
- [x] El CI de los dos PR termina en verde.
- [x] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`.

## Decisiones

- **Sí:** ocultar los botones sin permiso. Decisión del usuario. Deshabilitarlos llenaría la vista del mozo de acciones que no puede usar.
- **Sí:** deshabilitar los interruptores en vez de ocultarlos. Decisión del usuario. Informan si el producto está activo o disponible.
- **Sí:** función nueva del contrato para los candidatos. Decisión del usuario. La copia local no distingue tenants.
- **No:** buscar al usuario por correo exacto. Obliga a conocer el correo con el que ingresó.
- **Sí:** devolver solo ids desde el contrato. El correo y el nombre ya están en la copia local de quien ingresó, y así no salen datos de quien nunca entró.
- **Sí:** reutilizar `accesos_usuario` dentro de la función. Es la misma regla con la que `POST /employees` acepta al usuario. Un tenant tiene pocos miembros.
- **Sí:** corregir también `PATCH /employees/:id`. Decisión del usuario. Con solo la pantalla, el tipo de empleo seguiría sin guardarse.
- **Sí:** quitar los datos personales y el rol del formulario. Decisión del usuario. Se administran en la plataforma.
- **No:** contactos de emergencia en la pantalla. Decisión del usuario.
- **Sí:** disponibilidad con el valor deseado. Decisión del usuario. Repetir la llamada da el mismo resultado.
- **Sí:** impedir el cierre sin cifras actuales. Decisión del usuario. Sin servidor, el cierre tampoco se guardaría.
- **Sí:** quitar las acciones simuladas de delivery. Decisión del usuario. Conectarlas suma entre 4 y 6 h y merece su spec.
- **Sí:** borrar las pantallas sin uso. Decisión del usuario.
- **No:** compartir la directiva desde `libs/shared/auth`. El restaurante es otro repo, con Angular 19.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| En `SOMBRA` decide `@Roles`: un botón visible por permiso puede responder 403 | El humo recorre mozo, cocina y cajero. Las diferencias quedan en el log del backend y se anotan para SP-30 |
| La tabla de permisos y el backend se separan con el tiempo | Un permiso de más oculta un botón y uno de menos da 403. Nunca abre acceso |
| Se despliega el backend antes que `03e` | Solo falla `GET /employees/candidates`. El orden queda en `supabase-ambientes.md` |
| Se borra un archivo que otro usa | La compilación falla. Los retiros van en su propio commit |
| El número de empleado choca con el de otro tenant y responde 409 | Ya pasaba. Con un solo tenant vendiendo no se nota. Queda en el roadmap |

## Lo que **no** entra en este spec

- Pantalla funcional de delivery.
- Contactos de emergencia, licencias y turnos.
- PIN de supervisor (SP-23).
- Parámetros `rest.*` y símbolos «S/» fijos (SP-13).
- Número de empleado por sucursal o tenant.
- Retiro de `@Roles` (después de SP-30).
- Staging y producción (SP-27 y SP-29).

Cada uno, si llega, va en su propio spec.
