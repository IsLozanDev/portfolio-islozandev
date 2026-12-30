# SPEC SP-12 — SazónPOS: sucursal activa y menú por permiso

> **Status:** Implementado
> **Depends on:** SPEC SP-08, SPEC SP-09, SPEC SP-11, SPEC 13
> **Date:** 2026-12-30
> **Objective:** Que el personal trabaje en una sucursal elegida y vea solo las pantallas que sus permisos `rest.*` le dan en ella.

## Por qué existe este spec

Fila SP-12 de `docs/roadmap-sazonpos.md`: CC-08, historia C-07. El código vive sobre todo en `D:\Proyecto\_isLozanDev\restaurant` (frontend Angular 19 y backend NestJS). El monorepo suma un cambio en `shared/auth`. El paquete `sp-permisos-y-shell.md` no está escrito: este spec se redactó contra el código de los dos repos y el manifiesto REST 1.1.0.

La fila se parte en dos por decisión del usuario. Este spec trae el shell. **SP-12b** trae los botones por permiso y los pendientes de pantallas.

Estimado: 10 h (1 h actividad común; 1,5 h perfil; 2,5 h sucursal activa, cabecera y selector; 2 h permisos, guards y menú; 1 h enlaces de administración y retiros; 0,5 h moneda; 1,5 h humo y cierre).

Lo que se encontró al escribir (2026-12-30):

- El frontend no envía `X-Sucursal-Id`. Quien tiene varias sucursales recibe 400 `SIN_SUCURSAL` en las rutas por id.
- `RestauranteActivoService` usa el restaurante del primer rol, sin forma de cambiarlo.
- El menú y los guards usan listas de roles que no coinciden: el encargado ve «Menú», pero `AdminGuard` lo rechaza.
- «Pedidos → Historial» y «Menú → Categorías» llevan a rutas que no existen y terminan en el inicio público. También los accesos rápidos del dashboard y dos enlaces del historial de cajas.
- El título de la barra superior no cambia al navegar: se calcula una sola vez.
- `RestaurantConfigService` lee siempre `environment.defaultRestaurantId`, también con sesión.
- La caja recuerda el terminal y la sesión en `localStorage` sin distinguir la sucursal.
- El mozo no tiene shell: `/waiter` usa su propia cabecera.
- `GET /v1/seg/mi-contexto` no devuelve permisos `rest.*` con la suscripción vencida. No sirve para que el cajero cierre su caja.

## Alcance

**Entra:**

- `GET /auth/profile` con sucursales, permisos y secciones de administración.
- Sucursal activa: recordada por usuario, pantalla para elegir y selector en el shell y en la vista del mozo.
- Cabecera `X-Sucursal-Id` en las peticiones HTTP y en el SSE de importación.
- Aviso de sucursal no operativa.
- Menú, accesos rápidos, guards y portada por permiso.
- Enlaces a `plataforma-admin` según los permisos `plat.*` del usuario.
- Retiro de las pantallas de usuarios y roles.
- Moneda y datos del restaurante activo.
- Última actividad compartida entre SazónPOS y las apps de la plataforma.
- Retiro de los datos de ejemplo del shell y corrección de los enlaces rotos.

**Fuera de alcance (otros specs):**

- SP-12b: botones por permiso (`*siPermiso`), «cancelar» del mozo, formulario de empleados, botones de maestros y diálogo de cierre de caja con cifras viejas.
- SP-13: moneda desde `rest.*` y los «S/» fijos del código (unas 80 líneas en 22 archivos).
- Traducciones: el idioma sigue fijo en `es-PE`.
- Pantalla para crear el restaurante de una sucursal nueva. Hoy se hace por API.
- Leer `plat.sesion.minutos_inactividad`: el plazo sigue en 30 minutos.
- Restaurante de las páginas públicas y de la carta QR: siguen con `defaultRestaurantId`.
- Dejar de aceptar `restaurantId` en la petición, y retirar `@Roles`: después de SP-30.
- Botón de ayuda del CC-08.
- Staging y producción: SP-27 y SP-29.

## Modelo de datos

Sin tablas, migraciones, eventos, permisos ni manifiesto nuevos.

### `GET /auth/profile` (backend del restaurante)

Se conservan los campos actuales. Se agrega:

```ts
sucursales: {
  id: string;
  nombre: string;            // core.restaurants.name
  operativa: boolean;
  permisos: string[];        // rest.*
  administracion: string[];  // plat.* de la lista de abajo
}[];
```

- `operativa` y `permisos` salen de los accesos que ya carga la sesión, así que coinciden con lo que aplica el guard.
- `administracion` sale de `contrato_rest.permisos_efectivos`, en una sola consulta para todas las sucursales y dentro de una transacción con `app.tenant_id`. Solo devuelve estos seis: `plat.usuario.invitar`, `plat.rol.gestionar`, `plat.organizacion.consultar`, `plat.serie.gestionar`, `plat.fe.configurar` y `plat.fe.monitorear`.
- En una sucursal inactiva, `administracion` va vacío: `permisos_efectivos` no devuelve nada para ella. Con la suscripción vencida sí llega.
- Si esa consulta falla, `administracion` va vacío y queda un aviso en el log. El ingreso no depende de ella.
- Una sucursal sin restaurante no aparece. Si el usuario no tiene ninguna otra, la respuesta es 403 «No tiene acceso a este restaurante».
- Orden: las operativas primero y luego por nombre.

### Almacenamiento en el navegador

| Clave | Uso |
|---|---|
| `localStorage` `sazonpos.sucursal:<usuarioId>` | Última sucursal usada |
| `localStorage` `pos_terminal:<sucursalId>`, `pos_session:<sucursalId>` | Reemplazan a `pos_terminal` y `pos_session`, que se borran al arrancar |
| Cookie `vitrina-ultima-actividad` | Milisegundos de la última actividad. Reemplaza a `vitrina.auth.ultima-actividad` de `localStorage` en `shared/auth` |

La cookie usa las opciones de la cookie de sesión: `path=/`, `SameSite=Lax`, `Secure` solo en HTTPS y `domain` si hay `dominioCookie`. No lleva datos del usuario.

## Archivos

Monorepo:

```
libs/shared/auth/src/lib/services/inactividad.service.ts          cambia (cookie)
libs/shared/auth/src/lib/services/inactividad.service.spec.ts     cambia
libs/shared/auth/src/lib/config/provide-auth.spec.ts              cambia
docs/roadmap-sazonpos.md                                          cambia (SP-12, SP-12b y horas de SP-11)
docs/spec-context/sazonpos/README.md                              cambia
docs/ops/supabase-ambientes.md                                    cambia (sección 32)
```

Restaurante, `backend/`:

```
src/modules/auth/controllers/auth.controller.ts                   cambia
src/plataforma/accesos/administracion.service.ts                  nuevo (permisos plat.* por sucursal)
src/plataforma/accesos/administracion.service.spec.ts             nuevo
src/plataforma/accesos/accesos.module.ts                          cambia
test/plataforma-minima.sql                                        cambia (permisos_efectivos)
test/sesion.e2e-spec.ts                                           cambia
```

Restaurante, `restaurant-frontend/src/app/`:

```
core/restaurante-activo.service.ts                                cambia
core/permisos.service.ts                                          nuevo
core/navegacion/menu.ts                                           nuevo (opciones, rutas y permisos)
core/navegacion/portada.service.ts                                nuevo
core/navegacion/enlaces-administracion.ts                         nuevo
core/{auth,inactivity}.service.ts                                 cambian
core/sesion/destino-tras-ingreso.service.ts                       cambia
core/**/*.spec.ts                                                 nuevos y cambian
shared/components/selector-sucursal/selector-sucursal.component.* nuevo
shared/components/aviso-sucursal/aviso-sucursal.component.*       nuevo
features/auth/elegir-sucursal/elegir-sucursal.component.*         nuevo
features/auth/auth.routes.ts, app.routes.ts                       cambian
shared/guards/auth.guard.ts, shared/interceptors/auth.interceptor.ts   cambian
layouts/main-layout/main-layout.component.*                       cambian
features/waiter/components/waiter-floor/waiter-floor.component.*  cambian (selector y aviso)
features/pos/pos.routes.ts                                        cambia
features/pos/components/{pos-daily-sales,pos-sessions-history}/   cambian (enlaces)
features/dashboard/dashboard-new.component.*                      cambian (enlaces)
features/employees/employees.component.ts                         cambia (sin GET /roles)
shared/services/{inventory,pos,restaurant-config,import-progress}.service.ts   cambian
features/{users-admin,roles-admin}/                               se borran
core/services/{users-admin,roles-admin}.service.ts                se borran
../../../README.md                                                cambia
```

## Comportamiento

### Sucursal activa

`RestauranteActivoService` conserva `id`, que ya usan unas quince pantallas. Se resuelve así, al tener el perfil:

1. La única sucursal del usuario.
2. La recordada, si sigue en el perfil. Vale también si no está operativa: puede tener una caja por cerrar.
3. Ninguna: el guard lleva a `/auth/sucursal?returnUrl=<ruta>`.

**`/auth/sucursal`** lista las sucursales con su nombre. Las no operativas llevan la etiqueta «No operativa», pero se pueden elegir. Al elegir, se recuerda y se sigue a `returnUrl` o a la portada. Exige sesión y perfil. Con una sola sucursal no se muestra.

**Selector.** Está en la barra superior del shell y en la cabecera de `/waiter`. Con una sucursal muestra solo el nombre. Al cambiar:

1. Si hay productos en el carrito o ventas en espera, pide confirmar: «Se perderá la venta sin cobrar. ¿Cambiar de sucursal?».
2. Recuerda la nueva sucursal y recarga la app en su portada.

La caja abierta sigue abierta en el servidor. Al volver a la primera sucursal, el navegador la retoma con sus claves `pos_*:<sucursalId>`.

Otra pestaña ya abierta sigue en su sucursal hasta que se recargue.

### Cabecera

- El interceptor agrega `X-Sucursal-Id` a las URL de `environment.apiUrl` cuando hay sesión y sucursal activa.
- `GET /auth/profile` va siempre sin ella: con una sucursal que ya no es suya, el perfil respondería 403.
- `watchJobStream` la agrega a mano, porque usa `fetch`.
- La API de la plataforma, Supabase y terceros no la reciben.
- Ante un 403 `SUCURSAL_AJENA`, se olvidan el perfil y la sucursal recordada, y se va a `/auth/sucursal`. Si queda una sola sucursal, sigue directo a la portada.

### Sucursal no operativa

El shell y `/waiter` muestran una franja fija: «La suscripción venció o la sucursal está inactiva. Solo puede cobrar las mesas abiertas y cerrar la caja.» El menú no cambia. Cada acción la sigue decidiendo el backend.

### Permisos y pantallas

- `PermisosService.tiene(permiso)` mira los permisos de la sucursal activa. Con una lista, basta uno.
- Las opciones, sus rutas y sus permisos viven en `core/navegacion/menu.ts`. De ahí salen el menú, los guards, los accesos rápidos y el título de la barra.
- La regla es la misma en `SOMBRA` y en `PERMISOS`.

| Ruta | Permiso | Grupo del menú |
|---|---|---|
| `/admin/dashboard` | `rest.reporte.ver_reportes` | General |
| `/admin/orders` | `rest.pedido.ver` | General |
| `/admin/pos` | `rest.caja.ver` | General |
| `/admin/pos/historial` | `rest.reporte.ver_reportes` | General |
| `/admin/pos/ventas` | `rest.reporte.ver` | Sin opción: se abre desde el historial |
| `/admin/menu` | `rest.carta.editar` | Operaciones |
| `/admin/inventory` | `rest.inventario.ver` | Operaciones |
| `/admin/delivery` | `rest.delivery.ver` | Operaciones |
| `/admin/tables` | `rest.salon.editar` | Operaciones |
| `/admin/employees` | `rest.empleado.editar` | Administración |
| `/admin/customers` | `rest.cliente.ver` | Administración |
| `/admin/restaurant` | `rest.restaurante.editar` | Administración |
| `/admin/masters` | `rest.maestro.ver` | Administración |
| `/waiter` y sus hijas | `rest.atencion_mesa.abrir` | Pie: «Vista Mozo» |

Son los permisos de las opciones del manifiesto REST; `/admin/pos/ventas` usa el de su ruta en el backend. No pasan al menú «Historial de pedidos» ni «Categorías», porque sus rutas no existen. Las subopciones que repetían la misma ruta se retiran.

**Portada.** El dashboard si puede verlo; si no, `/waiter`; si no, su primera opción del menú. La usan el ingreso, el cambio de sucursal, `/admin` y los guards cuando falta el permiso. Si no puede ver ninguna pantalla, va a `/auth/acceso?motivo=sin-acceso`.

**Guards.** `AuthGuard`, `AdminGuard`, `EmployeeGuard` y `WaiterGuard` se reemplazan por uno que recibe el permiso. Conserva los pasos de SP-08 (sesión, segundo factor y perfil) y agrega sucursal y permiso.

Lo que cambia por rol:

| Rol | Gana | Pierde |
|---|---|---|
| Encargado | Carta, inventario, mesas, empleados, clientes, restaurante y maestros | — |
| Cajero | Inventario, clientes, maestros y «Vista Mozo» | Entregas |
| Mozo | Clientes y maestros | Dashboard |
| Cocina | Carta, inventario y maestros | Dashboard, caja y entregas |
| Repartidor | Maestros | Dashboard, pedidos y caja |
| Personal | Maestros | Dashboard, pedidos, caja y entregas |

### Enlaces de administración

El grupo «Plataforma» del menú muestra los enlaces cuyo permiso está en `administracion`:

| Enlace | Destino en `plataforma-admin` | Permiso |
|---|---|---|
| Usuarios | `/admin/usuarios` | `plat.usuario.invitar` |
| Roles | `/admin/roles` | `plat.rol.gestionar` |
| Sucursales | `/admin/sucursales` | `plat.organizacion.consultar` |
| Series | `/admin/series` | `plat.serie.gestionar` |
| Emisor electrónico | `/admin/fe/emisores` | `plat.fe.configurar` |
| Monitor de comprobantes | `/admin/fe/monitor` | `plat.fe.monitorear` |

- Abren en la misma pestaña, con `?volverA=<URL actual>`. La plataforma ya muestra «Volver a SazónPOS».
- Si hay venta sin cobrar, piden la misma confirmación que el selector.
- Sin ningún permiso, el grupo no aparece.
- Las rutas `/admin/users` y `/admin/roles` desaparecen y llevan a la portada.

### Shell

- La campana muestra solo los avisos de importación de insumos. Sin avisos dice «Sin notificaciones».
- «Pedidos» pierde el número fijo, en el menú y en los accesos rápidos.
- El título y el ícono de la barra cambian al navegar.
- El rol que se muestra es el de la sucursal activa.
- Accesos rápidos y «Configurar Restaurante» se filtran con los mismos permisos.
- Enlaces corregidos: «Nueva Orden» del dashboard va a `/admin/pos`; «Inventario» y «Empleados», a sus rutas de `/admin`; «Ventas» y su regreso, a `/admin/pos/ventas` y `/admin/pos/historial`.
- En el dashboard, los accesos sin permiso no se muestran.

### Moneda y datos del restaurante

`RestaurantConfigService` pide `GET /public/restaurant/:id` del restaurante activo. Sin sesión, o antes de tener perfil, usa `defaultRestaurantId`, como hoy. La moneda sale de ahí. SP-13 cambia solo ese servicio.

### Actividad común

- `InactividadService` (`shared/auth`) e `InactivityService` (SazónPOS) escriben y leen la misma cookie.
- Cada app escribe como máximo cada 30 s.
- Antes de cerrar, compara con la actividad más reciente de cualquiera de las apps. Solo cierra si pasaron 30 minutos en todas.
- Si la cookie no se puede leer, cada app sigue con su propia actividad.
- Aplica también a `plataforma-consola`, que usa la misma lib.

### Pantalla tipo y diseño

El frontend del restaurante usa Angular 19 y no consume `shared/ui`. No parte de una pantalla tipo del canvas ni tiene tema oscuro. `/auth/sucursal` sigue el estilo de `/auth/acceso`. Se verifica a 600 px de ancho.

## RF, criterios y RNF

| ID | Cobertura |
|---|---|
| REST-RF-009 | La administración de usuarios pasa a `plataforma-admin`, con enlace desde el menú |
| REST-RF-010 | Menú y pantallas por permiso en la sucursal activa. Los botones llegan con SP-12b |

RNF propios: RNF-010 (aislamiento), RNF-012 (OWASP ASVS 2, sin redirección abierta) y TR-RNF-014 (inactividad).

## Plan de implementación

`/spec-impl` pide confirmación antes de cada `git push`. Rama del restaurante: `cc/SP-12-shell-minimo`.

1. **Monorepo.** Roadmap: partir la fila en SP-12 y SP-12b, y registrar las 11 h reales de SP-11. Actividad en la cookie, con sus pruebas. Abrir el PR.
2. **Perfil.** `administracion.service.ts`, el campo `sucursales` y sus pruebas. El frontend actual sigue funcionando.
3. **Sucursal activa.** `RestauranteActivoService`, `/auth/sucursal`, cabecera, SSE y `SUCURSAL_AJENA`. Con una sola sucursal nada cambia en pantalla.
4. **Permisos y navegación.** `PermisosService`, `menu.ts`, portada y guard por permiso. El shell toma el menú de `menu.ts`.
5. **Selector y aviso.** En el shell y en `/waiter`, con las claves de caja por sucursal.
6. **Administración y retiros.** Enlaces a la plataforma. Borrar usuarios y roles, y la llamada a `GET /roles` de empleados.
7. **Limpieza del shell.** Datos de ejemplo, título y enlaces rotos.
8. **Moneda y actividad.** `RestaurantConfigService` e `InactivityService`.
9. **PR del restaurante.** Pasar `code-simplifier` sobre los archivos modificados y revisar su diff. Compilación, pruebas y CI en verde. Actualizar el README.
10. **Humo en dev** con Playwright y el tenant `rincon-del-blady`. Hace falta una segunda sucursal con su restaurante, creada con autorización del usuario. No se puede borrar: al terminar se inactiva. El usuario ingresa las claves.
11. **Cierre.** Roadmap, checklist (CC-08) y sección 32 de `supabase-ambientes.md`, que levanta el aviso de no desplegar a usuarios con varias sucursales.

## Criterios de aceptación

Monorepo (unitarias):

- [x] Con la cookie actualizada hace menos de 30 minutos por otra app, `InactividadService` no cierra la sesión.
- [x] Sin actividad en ninguna durante 30 minutos, la cierra.
- [x] La cookie lleva `domain` solo si hay `dominioCookie`, y `Secure` solo en HTTPS.
- [x] `npx nx run-many -t lint test -p shared-auth` pasa, con el nombre confirmado con `nx show projects`.

Backend (E2E):

- [x] El perfil de un administrador de A que es cajero en B trae las dos sucursales, cada una con sus permisos.
- [x] Con la suscripción vencida, el perfil trae `operativa: false` y conserva los permisos `rest.*`.
- [x] `administracion` trae solo permisos de la lista de seis. Un cajero con `PLAT_CAJA` lo recibe vacío.
- [x] Si `permisos_efectivos` falla, el perfil responde 200 con `administracion` vacío.
- [x] Una sucursal sin restaurante no aparece en el perfil.

Frontend (unitarias, Karma):

- [x] Con una sucursal se usa esa. Con varias, la recordada. Sin recordada válida, el guard va a `/auth/sucursal`.
- [x] Dos usuarios del mismo navegador no comparten la sucursal recordada.
- [x] La cabecera va a `environment.apiUrl` y al SSE. No va a `/auth/profile`, a la plataforma ni a terceros.
- [x] Un 403 `SUCURSAL_AJENA` lleva a `/auth/sucursal`. Un 403 `SIN_PERMISO` no mueve al usuario.
- [x] Toda ruta de `/admin` y `/waiter` tiene en su guard el permiso de la tabla.
- [x] Toda opción del menú apunta a una ruta que existe.
- [x] La portada de los siete roles predefinidos es: dashboard para administrador, encargado y cajero; `/waiter` para el mozo; pedidos para cocina; entregas para el repartidor; maestros para el personal.
- [x] Sin permiso, el guard lleva a la portada, sin ciclos.
- [x] Cambiar de sucursal con carrito o ventas en espera pide confirmar. Al cancelar, no cambia nada.
- [x] El terminal y la caja guardados en A no aparecen en B, y siguen al volver a A.
- [x] `RestaurantConfigService` pide el restaurante activo con sesión, y `defaultRestaurantId` sin ella.

Navegador (Playwright, dev):

- [x] Un usuario con dos sucursales elige una, abre caja, cambia a la otra y no ve esa caja. Al volver, la retoma y la cierra.
- [x] Con dos sucursales, abrir y cerrar caja, cobrar una mesa e importar insumos no responden `SIN_SUCURSAL`.
- [x] Al recargar, sigue en la última sucursal usada.
- [x] El mozo ve el nombre de su sucursal en `/waiter`, y el cajero entra a «Vista Mozo». (El rol mozo se probó con la API simulada; en dev, con el cajero.)
- [x] El propietario abre «Usuarios», llega a `plataforma-admin` y regresa con «Volver a SazónPOS». El cajero no ve el grupo «Plataforma».
- [x] Con la sucursal inactiva se ve la franja y el cajero cierra su caja.
- [x] El título de la barra cambia al navegar, y no quedan notificaciones ni números de ejemplo.
- [x] Con la caja en uso y `plataforma-admin` abierta sin tocar, la sesión sigue tras vencer el plazo. Se prueba adelantando el reloj del navegador, no esperando 30 minutos.
- [x] `/auth/sucursal`, el selector y la franja se ven completos a 600 px de ancho.
- [ ] La carta QR y `/customer` abren sin sesión. Ningún recorrido deja errores en la consola. (La carta y `/customer`, cumplido. Los errores, no: con el cajero, Inventario pide insumos y compras que su rol no ve y recibe 403; con el propietario, Entregas falla con `orders(...).filter is not a function`, un defecto anterior. Ver el cierre en el roadmap.)

Cierre:

- [x] El CI de los dos PR termina en verde.
- [x] `git grep -nE "tieneAlgunRol|ROLES_DE_|users-admin|roles-admin"` no encuentra nada en `restaurant-frontend/src`.
- [x] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`.

## Decisiones

- **Sí:** partir en SP-12 y SP-12b. Decisión del usuario. Junto pasaba de 10 h y tocaba casi todas las pantallas.
- **Sí:** permisos y sucursales desde el backend del restaurante. Decisión del usuario. Son los que aplica el guard y siguen llegando con la suscripción vencida.
- **No:** `GET /v1/seg/mi-contexto?producto=REST`, como preveía el roadmap. Sin permisos `rest.*` al vencer, el cajero no vería su caja, y el shell dependería de dos API.
- **Sí:** menú en el código, con los permisos del manifiesto. Un cambio de menú exige desplegar, y ya lo exigía porque las rutas viven ahí.
- **Sí:** recordar la última sucursal y pedirla la primera vez. Decisión del usuario.
- **No:** empezar en la primera operativa. Se podría vender en el local equivocado.
- **Sí:** recargar al cambiar de sucursal. Decisión del usuario. Diez pantallas leen el restaurante una sola vez; una olvidada mostraría datos de la otra.
- **No:** bloquear el cambio con caja abierta. La caja se conserva por sucursal y se retoma.
- **Sí:** moneda del restaurante activo. Decisión del usuario. Los parámetros `rest.*` llegan con SP-13.
- **Sí:** última actividad en una cookie común. Decisión del usuario. `localStorage` es por origen y no llega a la otra app.
- **Sí:** enlaces según permisos `plat.*`. Decisión del usuario. El contrato ya los devuelve para esto (SP-04).
- **Sí:** `plat.fe.configurar` para el emisor. `plat.fe.consultar` lo tiene todo cajero con `PLAT_CAJA`.
- **Sí:** quitar los datos de ejemplo. Decisión del usuario.
- **Sí:** decidir por permiso también en `SOMBRA`. Dos reglas en el frontend obligarían a cambiarlo de nuevo en SP-30.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Hasta SP-12b, cocina, cajero y encargado llegan a pantallas con botones que responden 403 | El backend bloquea igual. SP-12b va justo después y antes de SP-27 |
| En `SOMBRA`, `@Roles` rechaza lecturas que el permiso admite, y una pantalla sale con partes vacías | El humo recorre las pantallas nuevas de cada rol. El backend ya deja un aviso en el log por cada caso |
| Se despliega el frontend antes que el backend | Sin `sucursales` en el perfil nadie entra. El orden queda en `supabase-ambientes.md`: primero el backend |
| Un permiso quitado sigue en el menú hasta recargar | El backend responde 403 en 60 s como máximo |
| La cookie de actividad no se comparte sin dominio común | Solo afecta a `*.vercel.app`, donde la sesión tampoco se comparte. SP-27 usa un mismo dominio |
| La segunda sucursal de dev queda para siempre | Se avisa al pedir autorización y se inactiva al terminar |

## Lo que **no** entra en este spec

- Botones por permiso, empleados, maestros y cierre de caja (SP-12b).
- Parámetros `rest.*` y símbolos «S/» fijos (SP-13).
- Traducciones.
- Pantalla para crear restaurantes.
- Retiro de `@Roles` (después de SP-30).
- Staging y producción (SP-27 y SP-29).

Cada uno, si llega, va en su propio spec.
