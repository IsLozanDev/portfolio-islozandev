# SPEC SP-08 — SazónPOS: el frontend ingresa con la sesión de la plataforma

> **Status:** Implementado
> **Depends on:** SPEC SP-07, SPEC 13, SPEC 14, SPEC 18b
> **Date:** 2026-12-30
> **Objective:** Que el personal del restaurante ingrese a SazónPOS con su cuenta de la plataforma, con correo o Google, y comparta la sesión con `plataforma-admin`.

## Por qué existe este spec

Fila SP-08 de `docs/roadmap-sazonpos.md`: CC-10, historia C-03, U-06. Desde SP-07 el backend solo acepta el token de Supabase Auth, así que hoy nadie puede ingresar al frontend. El código vive sobre todo en `D:\Proyecto\_isLozanDev\restaurant\restaurant-frontend` (Angular 19, zone.js, Karma). El monorepo suma un cambio en la página de MFA. El paquete `sp-auth-supabase.md` no está escrito: este spec se redactó contra el código de los dos repos.

Estimado: 10 h (1 h monorepo; 2,5 h sesión, interceptor y arranque; 1,5 h ingreso, callback y estados de acceso; 1 h guards; 1 h restaurante activo; 0,5 h socket y SSE; 1 h zona del comensal; 1,5 h dev, humo y cierre). El roadmap decía 8 h y solo repo R.

Lo que se encontró al escribir (2026-12-30):

- El token ya no trae roles ni restaurantes. Cinco archivos los leen decodificándolo: `login`, `waiter.guard`, `main-layout`, `menu.service` y `production.service`.
- `validateToken()` cierra la sesión ante cualquier error, incluida una caída del backend.
- El interceptor cierra la sesión ante el primer 401, sin renovar.
- La página `/auth/mfa` de la plataforma solo vuelve a rutas internas.
- `plataforma-admin` y el restaurante usan el puerto 4200, y las dos API el 3000. No se pueden levantar juntos.
- Las cookies no distinguen puerto: dos apps en `127.0.0.1` comparten la sesión sin tocar el archivo hosts.
- El carrito del comensal solo sirve para pedir con cuenta. La carta QR tiene su propio carrito.

## Alcance

**Entra:**

- Monorepo: `/auth/mfa` acepta volver a una app de la lista blanca del ambiente.
- Cliente de Supabase Auth en el restaurante, con la misma cookie que `plataforma-admin`.
- Ingreso con correo y contraseña por la API de la plataforma, y con Google.
- Página de callback y página de estado de acceso (sin acceso y sin conexión).
- Delegación a la plataforma: segundo factor y recuperación de clave.
- Renovación del token, interceptor nuevo y reconexión de Socket.IO.
- Guards con los roles de `GET /auth/profile`.
- Restaurante de la sesión en las pantallas del personal.
- Retiro de lo que exige cuenta de comensal, de MSAL y del login social.
- Puertos y entorno para levantar las dos apps y las dos API juntas en dev.

**Fuera de alcance (otros specs):**

- `X-Sucursal-Id`, caché de permisos y exigencia de aal2 en el backend: SP-09.
- Selector de sucursal, menú por permiso, enlace «Administración» y retiro de las pantallas de usuarios y roles: SP-12.
- Formulario de empleados: SP-12.
- Botón de Microsoft: el proveedor sigue pendiente en Supabase.
- Cuenta del comensal: TR-POR, después del piloto.
- Dominios con cookie compartida en staging y producción: SP-27 y SP-29.
- Restaurante de las páginas públicas: siguen con `environment.defaultRestaurantId`.
- Notificaciones de ejemplo del menú superior y otros defectos visuales existentes.

## Modelo de datos

Sin tablas, migraciones, eventos ni permisos nuevos.

### Entorno del restaurante (`src/environments/`)

```ts
plataforma: {
  supabaseUrl: string;
  supabasePublishableKey: string;  // pública, pensada para el navegador
  apiUrl: string;                  // API de la plataforma; '/v1' en dev, por proxy
  adminUrl: string;                // origen de plataforma-admin, sin barra final
  dominioCookie: string;           // vacío en dev: la cookie es del host
}
```

- Entra en `environment.ts` y en `environment.prod.ts`. En este último va vacío hasta SP-29.
- Salen `googleOAuthClientId`, `microsoftOAuthClientId` y `microsoftOAuthTenantId`.

### Almacenamiento en el navegador

| Clave | Cambio |
|---|---|
| Cookie `sb-<project_ref>-auth-token` | La escribe `@supabase/ssr`, con las mismas opciones que `shared/auth`: `path=/`, `SameSite=Lax`, `Secure` solo en HTTPS y `domain` si hay `dominioCookie` |
| `restaurant_token`, `restaurant_refresh_token`, `restaurant_user` | Se borran al arrancar y no se vuelven a escribir |

El perfil vive solo en memoria y se pide de nuevo al recargar.

### Monorepo: `ConfigAuth`

`origenesDeRetorno?: readonly string[]`, vacío por defecto. `plataforma-admin` lo llena con las claves de `environment.origenesVolverA`, así hay una sola lista por ambiente. En dev se agrega `'http://127.0.0.1:4202': 'SazónPOS'`.

## Archivos

Monorepo:

```
libs/shared/auth/src/lib/config/config.ts                    cambia (origenesDeRetorno)
libs/shared/auth-ui/src/lib/pages/mfa/mfa.page.ts            cambia
apps/plataforma-admin/src/app/app.config.ts                  cambia
apps/plataforma-admin/src/environments/environment.ts        cambia
libs/shared/auth*/src/**/*.spec.ts, src/testing/             cambian
supabase/config.toml                                         cambia (redirect de 4202)
docs/ops/supabase-ambientes.md                               cambia (sección 28)
docs/roadmap-sazonpos.md                                     cambia
docs/spec-context/sazonpos/README.md                         cambia
```

Restaurante (`restaurant-frontend/src/app/` salvo indicación):

```
core/sesion/supabase.cliente.ts                       nuevo
core/sesion/errores-ingreso.ts                        nuevo (código → mensaje)
core/sesion/retorno.ts                                nuevo (valida returnUrl; URL de MFA)
core/restaurante-activo.service.ts                    nuevo
core/**/*.spec.ts                                     nuevos
features/auth/callback/callback.component.*           nuevo
features/auth/estado-acceso/estado-acceso.component.* nuevo
core/auth.service.ts                                  cambia
core/inactivity.service.ts                            cambia (motivo en la URL)
features/auth/auth.routes.ts, features/auth/login/    cambian
features/auth/{forgot-password,reset-password}/       se borran
shared/guards/{auth,waiter}.guard.ts                  cambian
shared/interceptors/auth.interceptor.ts               cambia
shared/services/{socket,inventory,menu,production,order,pos,restaurant}.service.ts   cambian
layouts/{main-layout,customer-layout}/                cambian
features/{waiter,tables,pos,menu,employees,customers-admin}/   cambian (solo el id del restaurante)
features/customer/{home,menu}/                        cambian
features/customer/{cart,checkout,orders,profile,reservations,customer-login,customer-profile-complete}/   se borran
shared/guards/customer-profile.guard.ts, shared/services/cart.service.ts, shared/types/google-gis.d.ts, core/oauth.service.ts   se borran
app.config.ts, app.routes.ts                          cambian
src/environments/environment{,.prod}.ts               cambian
proxy.conf.json, angular.json, package.json, package-lock.json   nuevo y cambian (raíz de restaurant-frontend)
backend/.env.example, README.md                       cambian
```

- Entran `@supabase/ssr` 0.12.7 y `@supabase/supabase-js` 2.118.0, las versiones del monorepo.
- Salen `@abacritt/angularx-social-login`, `@azure/msal-angular` y `@azure/msal-browser`.
- `MenuDiaSelection` pasa de `cart.service.ts` al archivo de su diálogo, porque la caja también lo usa.

## Comportamiento

### Sesión

- `SupabaseCliente` replica el de `libs/shared/auth`: PKCE, renovación automática e inicialización manual. Solo se usa para autenticar.
- Un `provideAppInitializer` lee la cookie antes del primer ruteo. No pide el perfil: la carta QR no debe esperar al backend.
- `AuthService` conserva `user`, `currentUser$`, `isAuthenticated`, `isAdmin`, `isEmployee` y `logout()`. Cambia por dentro y pierde los métodos sin backend.
- `tokenVigente()` lee la sesión con `getSession()` en cada uso. Así renueva un token vencido y nota si otra app cerró la sesión.
- `logout()` cierra la sesión con alcance `local`. También sale de `plataforma-admin`, porque es la misma sesión.
- `InactivityService` mantiene 30 minutos y lleva a `/auth/login?motivo=inactividad`.

### Ingreso (`/auth/login`)

- La clave se envía a `POST {plataforma.apiUrl}/seg/auth/ingresar`. La sesión devuelta se adopta con `setSession`.
- «Continuar con Google» usa `signInWithOAuth` con `redirectTo` = origen + `/auth/callback`, y conserva `returnUrl`.
- «¿Olvidaste tu contraseña?» abre `{adminUrl}/auth/recuperar`.
- Se retira la validación de 6 caracteres mínimos: la longitud la decide la plataforma.
- El destino es `returnUrl`, si es una ruta interna. Si no hay, `/waiter` para el mozo y `/admin/dashboard` para los demás.
- `returnUrl` con `//`, `/\` o un esquema se ignora.

| Caso | Mensaje en la pantalla de ingreso |
|---|---|
| `CREDENCIALES_INVALIDAS` | «Correo o contraseña incorrectos.» |
| `INGRESO_BLOQUEADO` | «Demasiados intentos. Vuelva a intentarlo en N minutos.» |
| `INGRESO_NO_DISPONIBLE` o sin red | «No se pudo conectar. Revise su conexión.» |
| Callback con `error_code=signup_disabled` | «Su cuenta no está registrada en este restaurante» |
| Callback con otro error | «El enlace no es válido o ya expiró. Ingrese de nuevo.» |
| `motivo=inactividad` | «Su sesión se cerró por inactividad. Ingrese de nuevo.» |

### Acceso a rutas del personal

Un solo flujo, que usan `AuthGuard`, `AdminGuard`, `EmployeeGuard` y `WaiterGuard`:

1. Sin sesión: `/auth/login?returnUrl=<ruta>`.
2. Con un factor TOTP verificado y sesión `aal1`: `{adminUrl}/auth/mfa?returnUrl=<URL absoluta de la ruta>`.
3. Sin perfil en memoria: pide `GET /auth/profile`.
4. Con perfil: comprueba el rol, con las mismas listas de hoy.

| Respuesta de `/auth/profile` | Qué pasa |
|---|---|
| 200 | Sigue |
| 401 tras renovar | Cierra la sesión y va al ingreso |
| 403 | `/auth/acceso?motivo=sin-acceso`: «No tiene acceso a este restaurante» y botón «Cerrar sesión» |
| 404, 5xx, 503 o sin red | `/auth/acceso?motivo=sin-conexion`: botón «Reintentar», que vuelve a la ruta pedida. No cierra la sesión |

- `GuestGuard` protege solo `/auth/login`. `callback` y `acceso` quedan fuera de él.
- Un rol insuficiente lleva a `/admin/dashboard`, como hoy. En `WaiterGuard` también, en vez de al ingreso, que haría un ciclo.

### Interceptor

- Agrega el token solo a las URL de `environment.apiUrl`. Las de la plataforma, Supabase y terceros van sin él.
- Ante un 401 renueva una vez y repite la petición una vez. Las peticiones simultáneas comparten la misma renovación.
- Si la renovación falla por red, propaga el error y conserva la sesión. Si la sesión ya no existe, la limpia y va al ingreso.
- Ante un 403 con el mensaje «No tiene acceso a este restaurante», va a `/auth/acceso?motivo=sin-acceso`. Los demás 403 los atiende cada pantalla.
- Las rutas públicas funcionan sin sesión, y un 401 sin sesión no redirige.

### Socket.IO y SSE

- El socket pide `tokenVigente()` en cada conexión.
- Cuando el token cambia, el mismo socket se desconecta y vuelve a conectar. Los oyentes de `order:ready` no se pierden.
- No reintenta cuando desconecta el servidor sin que haya un token nuevo: puede ser falta de acceso.
- `watchJobStream` usa `tokenVigente()`.

### Restaurante activo

- `RestauranteActivoService.id` es el restaurante del primer rol del perfil, o cadena vacía.
- Lo usan las pantallas de mesas, mozo, caja, pedidos, producción, variantes, clientes y empleados. SP-12 cambia solo este servicio.
- `MenuService` lo usa con sesión. Sin sesión conserva `defaultRestaurantId`, igual que la carta QR y `RestaurantConfigService`.

### Zona del comensal

- Quedan `/customer` (inicio), `/customer/menu` y `/carta/:tableId`.
- Se retiran carrito, checkout, pedidos, perfil, reservas, `/cliente/login` y `/cliente/completar-perfil`. Esas URL caen en `/customer` por la ruta comodín.
- El menú muestra productos y precios, sin botones de agregar.
- Del layout salen el carrito, «Mis Pedidos», «Reservas» y el menú de usuario. «Iniciar sesión» pasa a «Acceso del equipo» y lleva a `/auth/login`.
- Del inicio salen los accesos a pedidos y reservas, y el bloque «Crear cuenta gratis».

### Página de MFA de la plataforma

- Si `returnUrl` es una URL absoluta cuyo origen está en `origenesDeRetorno`, tras verificar navega a ella con `location.assign`. La valida con `urlDeVuelta`, que ya existe.
- Cualquier otro valor se trata como hoy.

### Dev

| Proceso | Dirección |
|---|---|
| `plataforma-admin` | `http://127.0.0.1:4200` |
| SazónPOS, frontend | `http://127.0.0.1:4202` |
| API de la plataforma | `http://127.0.0.1:3000`, por el proxy `/v1` |
| SazónPOS, backend | `http://127.0.0.1:3001` |

- Se usa `127.0.0.1` y no `localhost`: la cookie es del host.
- En el backend, `.env.example` pasa a `PORT=3001` y `ORIGENES_PERMITIDOS=http://127.0.0.1:4202`.
- El usuario agrega `http://127.0.0.1:4202/**` en *Redirect URLs* de Supabase dev.

## RF, criterios y RNF

| ID | Cobertura |
|---|---|
| REST-RF-007 | REST-CA-019 completo, con la sucursal del primer rol. REST-CA-020: lo aplica la plataforma y aquí se muestra. REST-CA-021: se muestra el mensaje; la sesión de Supabase sí existe, porque es común a las apps |
| REST-RF-008 | REST-CA-022 y REST-CA-023, solo con Google |
| REST-RF-009 | REST-CA-025 parcial: al suspendido se le muestra «No tiene acceso», no el ingreso |
| REST-RF-012 | REST-CA-033 parcial: una sesión revocada no se renueva y lleva al ingreso |

RNF propios: TR-RNF-009 (autenticación), TR-RNF-012 (sin redirección abierta) y TR-RNF-014 (inactividad).

## Plan de implementación

`/spec-impl` pide confirmación antes de cada `git push`.

1. **Monorepo.** `origenesDeRetorno`, página de MFA, entorno de dev y pruebas. Abrir el PR.
2. **Dev.** En la rama `cc/SP-08-auth-supabase-front` del restaurante: puertos, proxy, entorno y dependencias de Supabase. La app compila y las páginas públicas funcionan.
3. **Comensal.** Retirar las pantallas con cuenta, MSAL y el login social. Ajustar el inicio, el menú y el layout.
4. **Sesión.** `supabase.cliente.ts`, `errores-ingreso.ts` y `retorno.ts`, con pruebas. Todavía sin conectar.
5. **Corte.** `AuthService`, arranque, ingreso, callback, estado de acceso, guards e interceptor. Retirar toda lectura de roles desde el token.
6. **Restaurante activo.** Crear el servicio y usarlo en las pantallas del personal.
7. **Tiempo real.** Reconexión del socket y token del SSE.
8. **PR del restaurante.** Compilación, pruebas y CI en verde. Actualizar el README.
9. **Humo en el navegador** con Playwright, contra Supabase dev, con el propietario y el cajero de `rincon-del-blady`. El usuario ingresa claves, TOTP y Google; nunca van al chat ni al repo.
10. **Cierre.** `supabase-ambientes.md`, roadmap (repo «R y P», 10 h) y checklist de contexto. Pasar `code-simplifier` sobre los archivos modificados.

## Criterios de aceptación

Monorepo (unitarias):

- [x] Con `returnUrl` de un origen permitido, `/auth/mfa` navega a esa URL tras verificar.
- [x] Con un origen no permitido, `javascript:` o `//otro.sitio`, vuelve a la portada.
- [x] Con una ruta interna se comporta como antes.
- [x] `npx nx run-many -t lint test -p shared-auth,shared-auth-ui,plataforma-admin` pasa, con los nombres de proyecto confirmados con `nx show projects`.

Restaurante (unitarias, Karma):

- [x] El interceptor agrega el token a `environment.apiUrl` y no a la API de la plataforma ni a un tercero.
- [x] Tres peticiones simultáneas con 401 producen una renovación y tres reintentos.
- [x] Un segundo 401 tras renovar cierra la sesión y no repite más.
- [x] Una renovación fallida por red conserva la sesión.
- [x] El guard cubre los cuatro pasos y las cuatro respuestas de `/auth/profile` de la tabla.
- [x] `returnUrl` externo se ignora.
- [x] Cada código de la tabla de ingreso muestra su mensaje.
- [x] Con un token nuevo el socket reconecta y sigue entregando `order:ready`. Sin token nuevo no reintenta.
- [x] `RestauranteActivoService` devuelve el restaurante del perfil, no el del entorno.
- [x] El arranque borra las tres claves `restaurant_*` de `localStorage`.

Navegador (Playwright, dev):

- [x] El cajero ingresa con su clave, abre caja, cobra y cierra.
- [x] Una clave errónea muestra «Correo o contraseña incorrectos.».
- [x] El propietario ingresa con Google y llega a `/admin/dashboard`.
- [x] Una cuenta de Google sin invitación ve «Su cuenta no está registrada en este restaurante».
- [x] Con sesión en `plataforma-admin`, abrir SazónPOS no pide ingresar. Al revés, tampoco.
- [x] Cerrar sesión en SazónPOS la cierra en `plataforma-admin` al recargar.
- [x] Un usuario con TOTP pasa por `/auth/mfa` de la plataforma y vuelve a la ruta que pidió.
- [x] Con la membresía del cajero suspendida se ve «No tiene acceso a este restaurante». Al reactivarla, vuelve a entrar.
- [x] Con el backend apagado se ve «Reintentar» y la sesión sigue. Al encenderlo, «Reintentar» lleva a la ruta pedida.
- [x] La importación de insumos muestra su progreso (pendiente de SP-07).
- [x] `/carta/:tableId`, `/customer` y `/customer/menu` abren sin sesión y sin errores en la consola.
- [x] Ingreso, estado de acceso y menú público se ven completos a 600 px de ancho.

Cierre:

- [x] El CI de los dos PR termina en verde.
- [x] `git grep` no encuentra `restaurant_token` fuera del borrado al arrancar, ni `atob(`, `msal` o `social-login` en `restaurant-frontend/src`.
- [x] Ninguna credencial, token ni secret key queda en los repos.
- [x] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`.

## Decisiones

- **Sí:** pantalla de ingreso propia. Decisión del usuario. Funciona aunque las apps no compartan dominio, como en `*.vercel.app`.
- **No:** redirigir el ingreso a `plataforma-admin`. Depende de la cookie compartida para todos los usuarios, no solo para los que tienen TOTP.
- **Sí:** segundo factor delegado con retorno. Decisión del usuario. El enrolamiento y la verificación ya existen en la plataforma.
- **No:** pedir el código TOTP en SazónPOS. Duplica una pantalla sensible.
- **Sí:** quitar solo lo que exige cuenta de comensal. Decisión del usuario. El carrito entra en ese grupo, porque solo sirve para pedir con cuenta.
- **Sí:** restaurante tomado de la sesión, en un solo servicio. Decisión del usuario. SP-12 cambia un archivo y no diez.
- **Sí:** ingreso con clave por la API de la plataforma. Llamar a Supabase directo saltaría el bloqueo y el registro de intentos fallidos (spec 18b).
- **Sí:** copiar lo mínimo de `shared/auth`. El restaurante usa Angular 19 y la lib exige 21.
- **Sí:** las mismas versiones de Supabase que el monorepo. Las dos apps leen y escriben la misma cookie.
- **Sí:** leer la sesión con `getSession()` en cada petición. Guardar el token en memoria no detecta el cierre hecho desde otra app.
- **Sí:** conservar la interfaz de `AuthService`. Unos veinte componentes la usan y no cambian.
- **No:** guardar el perfil en `localStorage`. Mostraría roles viejos tras un cambio en la plataforma.
- **Sí:** reconectar el socket solo ante un token nuevo. Reintentar siempre haría un ciclo con un usuario sin acceso.
- **Sí:** `127.0.0.1` con puertos distintos en dev. Comparte la cookie sin editar el archivo hosts.
- **No:** botón de Microsoft. El proveedor no está activado y el botón fallaría.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Sin dominio común, quien tiene TOTP no puede entrar: la plataforma no ve su sesión | Solo afecta a staging en `*.vercel.app`. SP-27 debe usar subdominios de un mismo dominio; queda anotado en el roadmap |
| Una pestaña de `plataforma-admin` inactiva 30 minutos cierra también la caja: la actividad se guarda por origen y la sesión es común | Se anota para SP-12. Mientras tanto, en el equipo de caja no se deja abierta la administración |
| El backend no exige aal2: el paso por MFA es solo del frontend | SP-09 lo exige en los permisos sensibles |
| Un usuario con varios restaurantes solo opera el primero | SP-12 trae el selector. El piloto tiene uno |
| Tras recuperar la clave, el usuario queda en `plataforma-admin` | La sesión ya es válida: abre SazónPOS y entra |
| Dos apps renuevan el mismo token a la vez | `auth-js` relee la cookie si pierde la carrera. Se comprueba con las dos abiertas durante el humo |
| Quitar los botones del menú público reduce lo que hoy ve un comensal | El pedido con cuenta ya no funcionaba desde SP-07. La carta QR sigue recibiendo pedidos |

## Lo que **no** entra en este spec

- Permisos por sucursal, `X-Sucursal-Id` y aal2 en el backend (SP-09).
- Selector de sucursal, menú por permiso y enlace a la administración (SP-12).
- Pantallas de usuarios, roles y empleados (SP-12).
- Ingreso con Microsoft.
- Cuenta del comensal.
- Staging y producción (SP-27 y SP-29).

Cada uno, si llega, va en su propio spec.
