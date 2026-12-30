# SPEC SP-07 — SazónPOS: el backend acepta solo la sesión de la plataforma

> **Status:** Implementado
> **Depends on:** SPEC SP-02, SPEC SP-04, SPEC SP-06
> **Date:** 2026-12-28
> **Objective:** Que el backend del restaurante autentique únicamente con el token de Supabase Auth, tome los roles de la plataforma y deje de emitir tokens y administrar usuarios.

## Por qué existe este spec

Fila SP-07 de `docs/roadmap-sazonpos.md`: CC-10, historia C-03, ADR-29 y ADR-32. El código vive sobre todo en `D:\Proyecto\_isLozanDev\restaurant` (remoto `IsLozanDev/project-restaurant`). El monorepo suma una función al contrato de SP-04. El paquete `sp-auth-supabase.md` no está escrito: este spec se redactó contra el código de los dos repos.

Estimado: 10 h (2 h contrato y pruebas; 2,5 h verificador, sesión y espejo; 1,5 h retiro de lo local; 1 h socket y SSE; 0,5 h migración; 1,5 h pruebas E2E; 1 h dev, humo y cierre). El roadmap decía 7 h y solo repo R. La diferencia es la función de roles.

Lo que se encontró al escribir (2026-12-28):

- El token de Supabase trae `tenant_id` y `tipo_usuario`, no roles. Los controladores usan `@Roles` y `req.user.restaurants` hasta SP-10 y SP-11.
- Ninguna función de `contrato_rest` devuelve roles; solo permisos y sucursales.
- Pedidos, pagos, cajas, inventario, empleados, repartidores, reservas y clientes tienen llave foránea a `app_auth.users`.
- `POST /employees` crea la cuenta con clave y rol, y `employees.user_id` es obligatorio.
- La sesión ONLINE de caja se asigna al primer usuario activo de toda la base, sin mirar el restaurante.
- `jwks-rsa` depende de `jose`, que es solo ESM. El E2E actual lo reemplaza por un doble que no resuelve claves.

## Alcance

**Entra:**

- Monorepo: función `contrato_rest.roles_usuario`, su reversión, sus pruebas y la guía.
- Verificación del JWT ES256 por JWKS, igual para HTTP y para Socket.IO.
- Sesión con tenant, restaurantes y roles leídos de la plataforma, traducidos a los nombres de rol actuales.
- Espejo del usuario en `app_auth.users`.
- Retiro del emisor propio, el OAuth propio y la administración local de usuarios y roles: 42 endpoints.
- Alta de empleados vinculada a un usuario que ya ingresó.
- `POST /restaurants` comprueba que la sucursal sea del tenant del token.
- Socket.IO: desconexión al vencer el token.
- Progreso de importación (SSE) con cabecera `Authorization`, en backend y frontend.
- Migración que borra las credenciales locales.

**Fuera de alcance (otros specs):**

- Ingreso del frontend, renovación del token, reconexión del socket y mensaje de «sin acceso»: SP-08.
- `@Permiso`, `X-Sucursal-Id`, caché de permisos y exigencia de aal2: SP-09.
- Reemplazar `@Roles`, y decidir qué pasa con las escrituras de maestros: SP-10 y SP-11.
- Borrar las tablas `app_auth.roles` y `app_auth.user_restaurant_roles`: SP-11.
- Retirar las pantallas de usuarios y roles, y adaptar el formulario de empleados: SP-12.
- Cuenta del comensal. Sus rutas siguen en el código, pero nadie recibe el rol `customer`.
- Listar y revocar sesiones por dispositivo (REST-CA-033 completo): spec 111, R4.
- `req.user.id` en inventario y reservas, que el token nunca trajo, y la consulta a `auth.users` de los movimientos de inventario: SP-10 y SP-11.
- Staging y producción: SP-27 y SP-29.

## Qué se conserva de PL-07 y CC-10

| Del plan | Aquí |
|---|---|
| Verificar el JWT de Supabase por JWKS | Se conserva |
| Script que migra usuarios con hash bcrypt y el mismo UUID | Se descarta (decisión del 2026-12-27): los usuarios se invitan |
| Aceptación dual de tokens durante la transición | Se descarta: corte directo |
| Retiro de `/auth/login` y del emisor propio | Se conserva |

## Modelo de datos

### Contrato (monorepo): `db/03b_contrato_rest_roles.sql`

| Función | Devuelve | Tenant |
|---|---|---|
| `roles_usuario(p_usuario uuid)` | `sucursal_id uuid, rol_codigo varchar` | Exige `app.tenant_id`; sin él, cero filas |

- `STABLE`, `SECURITY DEFINER`, `search_path = ''` y `timezone = 'America/Lima'`. Dueño: `contrato_rest_dueno`, que ya lee todas las tablas necesarias. `EXECUTE` solo para `sazonpos_app`.
- Una fila por cada sucursal activa y cada rol REST que el usuario tiene en ella, directo o por un perfil.
- Solo roles **predefinidos** (`seg.rol.tenant_id IS NULL`), activos y no obsoletos. Un tenant puede crear un rol propio con el código `REST_ADMIN_LOCAL`: si se devolviera, daría acceso de administrador.
- Una asignación con alcance de unidad cuenta para la sucursal de esa unidad.
- Aplica las mismas condiciones que `seg.permisos_efectivos`: usuario y membresía activos, asignación vigente y no revocada, y suscripción REST en `PRUEBA` o `ACTIVA` y vigente.
- Es temporal: SP-11 deja de usarla y la retira con otra migración.

### Restaurante: migración `1700000000003-usuarios-de-plataforma.ts`

| Tabla | Cambio |
|---|---|
| `app_auth.users` | Se borran `password_hash`, `oauth_provider`, `oauth_id`, `oauth_avatar_url` y su índice |
| `app_auth.users` | Se retira `users_email_key`. El correo único lo garantiza la plataforma; aquí haría fallar el ingreso si coincide con una fila antigua |
| `app_auth.user_restaurant_roles` | Se vacía |

`down` repone columnas, índice y restricción. No recupera los hashes ni las asignaciones, y falla si ya hay correos repetidos.

### Espejo en `app_auth.users`

| Columna | Valor |
|---|---|
| `id` | `sub` |
| `email` | `email` del token, en minúsculas |
| `first_name` | `user_metadata.nombre`, o `full_name`, o la parte local del correo; máximo 100 caracteres |
| `last_name` | Cadena vacía: la plataforma guarda un solo nombre y no se parte |

- Se escribe solo si la fila falta o si cambió el correo o el nombre, y solo para un usuario con acceso.
- La escritura es un `INSERT ... ON CONFLICT (id) DO UPDATE`: dos primeras peticiones simultáneas no fallan.
- El nombre es solo para mostrar: el usuario puede cambiarlo y no decide ningún acceso.
- `is_active` deja de usarse para autenticar.

### Sesión (`req.user`)

```ts
interface SesionDeUsuario {
  sub: string;
  email: string;
  tenantId: string;
  tipoUsuario: 'INTERNO' | 'EXTERNO' | 'SOPORTE';
  aal: 'aal1' | 'aal2';
  sesionId: string;
  venceEn: Date;
  roles: string[];        // nombres actuales, de todos sus restaurantes
  restaurants: string[];  // sucursales con algún rol REST
}
```

Reemplaza a `JwtPayload`. Conserva `sub`, `roles` y `restaurants` para que `RolesGuard`, `PertenenciaRestauranteGuard`, el límite de tasa y los controladores no cambien.

### Traducción de roles

| Rol de la plataforma | Nombres en `@Roles` |
|---|---|
| `REST_ADMIN_LOCAL` | `restaurant_admin`, `admin` |
| `REST_ENCARGADO` | `manager` |
| `REST_CAJERO` | `cashier` |
| `REST_MOZO` | `waiter`, `mesero` |
| `REST_COCINA` | `kitchen_staff`, `kitchen` |
| `REST_REPARTIDOR` | `delivery_driver`, `driver` |
| `REST_PERSONAL` | `employee` |

Es la inversa de `rest.roles-legados.json` (SP-03). Nadie recibe `super_admin` ni `customer`.

## Archivos

Monorepo:

```
db/03b_contrato_rest_roles.sql                        nuevo
db/rollback/03b_contrato_rest_roles.sql               nuevo
db/tests/03b_contrato_rest_roles.test.sql             nuevo
tools/migrar/test/db-esquemas.test.mjs                cambia (alcance: 12 funciones; reversión)
docs/ops/contrato-bd-producto.md                      cambia
docs/ops/supabase-ambientes.md                        cambia
docs/roadmap-sazonpos.md                              cambia
docs/spec-context/sazonpos/README.md                  cambia
```

Restaurante (`backend/` salvo indicación):

```
src/plataforma/sesion/verificador-token.service.ts    nuevo (JWKS y claims)
src/plataforma/sesion/roles-legados.ts                nuevo (tabla de traducción)
src/plataforma/sesion/usuario-espejo.service.ts       nuevo
src/plataforma/sesion/sesion.service.ts               nuevo (token → SesionDeUsuario)
src/plataforma/sesion/sesion.module.ts                nuevo
src/plataforma/sesion/*.spec.ts                       nuevos
src/migrations/1700000000003-usuarios-de-plataforma.ts nuevo
src/modules/auth/guards/jwt-auth.guard.ts             cambia (usa SesionService, sin Passport)
src/modules/auth/guards/roles.guard.ts                cambia (sin consulta a la base)
src/modules/auth/controllers/auth.controller.ts       cambia (solo GET /auth/profile)
src/modules/auth/{auth.module,index}.ts, utils, entities/user.entity.ts   cambian
src/modules/auth/controllers/{user,role,oauth}.controller.ts              se borran
src/modules/auth/services/{auth,user,role,oauth}.service.ts, oauth.service.spec.ts   se borran
src/modules/auth/strategies/, dto/oauth-login.dto.ts  se borran
src/modules/auth/{guards,decorators}/permissions.*    se borran
src/modules/orders/gateways/orders.gateway.ts         cambia
src/modules/orders/controllers/order.controller.ts    cambia (solo el tipo de la sesión)
src/modules/employees/                                cambia (alta y edición)
src/modules/core/                                     cambia (tenant en POST /restaurants)
src/modules/pos/                                      cambia (sesión ONLINE sin usuario)
src/config/{entorno,limites-de-tasa}.ts               cambian
src/scripts/sembrar-administrador.ts                  se borra
test/plataforma-minima.sql                            cambia (roles_usuario)
test/jwks-local.ts                                    nuevo (servidor JWKS y emisor de tokens de prueba)
test/doble-jwks-rsa.ts                                se borra
test/sembrar-*.ts, test/*.e2e-spec.ts, test/jest-e2e.json   cambian
package.json, package-lock.json, .env.example         cambian
.github/workflows/ci.yml, README.md (raíz)            cambian
restaurant-frontend/src/app/shared/services/inventory.service.ts   cambia (SSE)
```

Dependencias que salen: `@nestjs/jwt`, `@nestjs/passport`, `passport`, `passport-jwt`, `bcrypt`, `bcryptjs`, `google-auth-library` y sus tipos. Se quedan `jwks-rsa` y `jsonwebtoken`.

## Comportamiento

### Verificación del token

- JWKS: `{SUPABASE_URL}/auth/v1/.well-known/jwks.json`, con caché de 10 minutos y límite de peticiones por minuto.
- Solo `ES256`. `iss` = `{SUPABASE_URL}/auth/v1`, `aud` = `authenticated`, tolerancia de reloj de 5 s.
- Exige `sub`, `exp`, `session_id` y `aal`. Rechaza `role` distinto de `authenticated` e `is_anonymous = true`.

| Caso | HTTP | Socket.IO |
|---|---|---|
| Sin token, vencido, firma, emisor, audiencia, algoritmo o `kid` inválidos | 401 | Desconecta |
| JWKS caído, con respuesta inválida o con el límite de peticiones agotado | 503 | Desconecta |
| Token válido sin `tenant_id`, o sin ningún rol REST predefinido | 403 «No tiene acceso a este restaurante» | Desconecta |
| Token válido con acceso | Sigue a los demás guards | Entra a la sala de cada restaurante suyo |

- El 503 no es un 401 porque el cliente cerraría la sesión por una caída ajena.
- Los roles se leen en cada petición, en una transacción que fija `app.tenant_id` con el tenant del token. Sin caché: SP-09 la agrega.
- Un usuario bloqueado, una membresía suspendida o una asignación revocada pierden el acceso en la siguiente petición.
- Los registros no incluyen el token, el correo ni el nombre.

### Endpoints

| Ruta | Cambio |
|---|---|
| `GET /auth/profile` | Se conserva. Responde `id, email, first_name, last_name, tenant_id, restaurant_roles` |
| Otras 10 de `/auth`, 2 de `/auth/oauth`, 16 de `/users` y 14 de `/roles` | Se retiran: 404 |
| `POST /employees` | Exige `userId` y rechaza `email`, `password` y `roleId` con 400 |
| `PATCH` de empleados | Rechaza `roleId` con 400 |
| `POST /restaurants` | 404 si la sucursal es de otro tenant, igual que si no existe |
| `GET /inventory/jobs/:jobId/stream` | Solo acepta la cabecera `Authorization` |

- `restaurant_roles` mantiene la forma `[{ restaurant_id, role: { name } }]`, que el frontend ya sabe leer.
- `POST /employees` responde 404 «El usuario debe ingresar a SazónPOS antes de registrarlo como empleado» si `userId` no está en el espejo o no tiene rol REST en ese restaurante. Conserva el 409 por empleado repetido.
- Las rutas públicas de la carta QR, `POST /customers/guest` y `GET /health` no cambian.
- Las escrituras de maestros siguen exigiendo `super_admin`, así que responden 403 a todos.

### Socket.IO

- `OrdersGateway` usa el mismo `SesionService` que el guard HTTP.
- Al conectar programa la desconexión para `venceEn`, y cancela el temporizador si el cliente se va antes.
- `socket.io-client` no reconecta solo cuando desconecta el servidor. SP-08 lo resuelve al renovar el token.

### Sesión ONLINE de caja

Se crea con `user_id` nulo, en vez del primer usuario activo de la base. La columna ya lo permite y los reportes ya muestran «—».

### Frontend

`watchJobStream` lee el flujo con `fetch` y la cabecera `Authorization`, y cancela con `AbortController`. Conserva la firma y los eventos `progress`, `done` y `error`. No cambia ninguna pantalla.

### Variables de entorno

- Entra `SUPABASE_URL`, obligatoria.
- Salen `JWT_SECRET`, `JWT_EXPIRES_IN`, `GOOGLE_OAUTH_CLIENT_ID`, `DEFAULT_RESTAURANT_ID`, `LIMITE_TASA_AUTH`, `ADMIN_TEMPORAL_CORREO` y `ADMIN_TEMPORAL_CLAVE`. El nivel de tasa `auth` se retira: ya no hay ruta de ingreso.
- El backend no usa la secret key de Supabase: el JWKS es público.

## Permisos, eventos y auditoría

- Sin permisos nuevos: `rest.*` se aplica desde SP-10.
- Sin eventos nuevos. El ingreso lo registran Supabase Auth y la bitácora de la plataforma.

## RF, criterios y RNF

| ID | Cobertura |
|---|---|
| REST-RF-007 | Backend. REST-CA-019 parcial (la pantalla es de SP-08). REST-CA-020 lo resuelve Supabase Auth. REST-CA-021: el backend responde 403; el mensaje en pantalla es de SP-08 |
| REST-RF-008 | Google por Supabase Auth; el backend no distingue el proveedor. REST-CA-023: una cuenta sin invitación recibe 403 |
| REST-RF-012 | REST-CA-033 parcial: quitar el acceso corta la siguiente petición. Revocar solo la sesión corta la renovación, y el token vigente dura hasta su `exp`. REST-CA-034 es de la plataforma |
| REST-RF-077 | REST-CA-174 no cambia: el invitado sigue siendo público. REST-CA-175 no se toca |

RNF propios: TR-RNF-009 (autenticación), RNF-010 (aislamiento), RNF-011 (secretos), RNF-012 (OWASP ASVS 2), RNF-026 (registros sin datos personales).

## Plan de implementación

`/spec-impl` pide confirmación antes de cada `git push` y antes de los pasos 9 y 10.

1. **Contrato.** En una rama del monorepo, crear `03b`, su reversión y su prueba SQL. Ampliar `db-esquemas.test.mjs`. Verificar en local con PGlite y abrir el PR.
2. **Base de pruebas.** En la rama `cc/SP-07-auth-supabase` del restaurante, agregar `roles_usuario` a `plataforma-minima.sql`, con la misma firma y una tabla mínima de asignaciones. Crear `test/jwks-local.ts` y configurar Jest para transformar `jose`.
3. **Verificador.** `verificador-token.service.ts` y `SUPABASE_URL`, con pruebas unitarias contra el JWKS local.
4. **Sesión y espejo.** `roles-legados.ts`, `usuario-espejo.service.ts` y `sesion.service.ts`, con pruebas unitarias. Todavía sin conectar.
5. **Corte.** `JwtAuthGuard`, `RolesGuard`, `OrdersGateway` y `GET /auth/profile` pasan a `SesionService`. Se retiran los 42 endpoints, sus servicios y Passport. Los sembradores y el E2E pasan a tokens de prueba en el mismo paso.
6. **Empleados, restaurantes y caja ONLINE.** Alta y edición de empleados, tenant en `POST /restaurants` y sesión ONLINE sin usuario.
7. **SSE.** Cabecera en backend y `fetch` en el frontend.
8. **Migración y limpieza.** Crear `1700000000003`, ajustar la entidad `User`, borrar el script del administrador temporal, las dependencias y las variables. Actualizar el CI y el README. Abrir el PR y dejar el CI en verde.
9. **Dev: contrato.** Integrado el PR del monorepo, aplicar `03b` con `pnpm db:up:remoto`.
10. **Dev: restaurante.** Aplicar la migración con `npm run migration:run`. En el tenant `rincon-del-blady`, comprobar que el propietario tiene `REST_ADMIN_LOCAL`. El usuario invita desde `plataforma-admin` a un cajero con `REST_CAJERO` en la sucursal.
11. **Humo en dev** contra la API, con tokens reales de los dos usuarios. El usuario los obtiene de Supabase Auth y los deja en variables locales, nunca en el chat ni en el repo. Recorrido: perfil, abrir caja, pedido, cobro, cierre, carta QR sin token y un socket. Suspender la membresía del cajero, comprobar el 403 y reactivarla.
12. **Documentación y cierre.** Guía del contrato, README del restaurante, `supabase-ambientes.md`, roadmap (repo «R y P», 10 h) y checklist de contexto. Pasar `code-simplifier` sobre los archivos modificados.

## Criterios de aceptación

Contrato (PostgreSQL 16, CI del monorepo):

- [x] `roles_usuario` devuelve una fila por sucursal y rol, con asignaciones de tenant, empresa, sucursal y unidad, directas y por perfil.
- [x] Devuelve cero filas sin `app.tenant_id`, con otro tenant, con el usuario bloqueado, con la membresía suspendida, con la asignación revocada o vencida, y con la suscripción REST vencida.
- [x] No devuelve roles `PLAT_*` ni un rol propio del tenant con código `REST_ADMIN_LOCAL`.
- [x] `sazonpos_app` alcanza exactamente 12 funciones y ninguna tabla de plataforma; `anon` y `authenticated`, ninguna.
- [x] La reversión de `03b` deja las 11 funciones de SP-06 y la migración se puede volver a aplicar.

Verificador (unitarias, con JWKS local):

- [x] Acepta un token ES256 con los claims exigidos.
- [x] Rechaza un token vencido, con otra firma, otro `iss`, otra `aud`, `kid` desconocido, algoritmo HS256 o `none`, anónimo, o sin `session_id`.
- [x] Con el JWKS caído distingue el error y la API responde 503.

API (E2E, como `sazonpos_app`):

- [x] Toda ruta no pública responde 401 sin token, y también con un token HS256 firmado con el antiguo `JWT_SECRET`.
- [x] La lista de rutas públicas es la de SP-02 menos `POST /auth/login` y las dos de OAuth.
- [x] Los 42 endpoints retirados responden 404 con un token válido.
- [x] Un token sin `tenant_id` y uno de un usuario sin rol REST responden 403 con «No tiene acceso a este restaurante», y no crean fila en el espejo.
- [x] Cada rol de la tabla de traducción entra a una ruta que lo admite y recibe 403 en una que no.
- [x] El cajero de A recibe 403 al nombrar el restaurante B.
- [x] La primera petición crea la fila en `app_auth.users` con id = `sub`. Diez primeras peticiones simultáneas crean una sola y ninguna falla.
- [x] Si cambian el correo o el nombre del token, la fila se actualiza; si no cambian, `updated_at` tampoco.
- [x] Al quitar la asignación, la siguiente petición con el mismo token responde 403.
- [x] `GET /auth/profile` devuelve los campos del spec y ninguno de credenciales.
- [x] `POST /employees` responde 201 con un usuario del restaurante, 404 con uno que no ingresó o es de otro restaurante, y 400 con `email`, `password` o `roleId`.
- [x] `POST /restaurants` responde 404 con una sucursal de otro tenant.
- [x] Un pedido web sin usuarios en la base abre la sesión ONLINE con `user_id` nulo.
- [x] El SSE responde 401 con `?token=` y entrega eventos con la cabecera.
- [x] `POST /maestros/categorias` y `POST /maestros/valores` responden 403 a un `REST_ADMIN_LOCAL`.

Socket.IO (E2E):

- [x] Desconecta sin token, con token inválido y con un usuario sin acceso.
- [x] `order:ready` de B llega al socket de B y no al de A.
- [x] Un socket cuyo token vence queda desconectado en los 2 s siguientes.

Migración del restaurante (CI):

- [x] `migration:run`, revertir todo y volver a aplicar termina sin error.
- [x] Tras aplicarla no existen las cuatro columnas de credenciales y `user_restaurant_roles` está vacía.

Frontend:

- [x] `npm run build` y las pruebas pasan, y hay una prueba unitaria de `watchJobStream` que comprueba la cabecera y los tres eventos.

Dev:

- [x] `sazonpos_app` ejecuta 12 funciones y `get_advisors` de seguridad no muestra avisos nuevos.
- [x] El humo del paso 11 termina sin errores 500 ni `42501` en el log. Nota: el recorrido completo pasó; un primer intento de pago sin `payment_type` dio un 500 anterior a este spec (ver el roadmap, SP-11).
- [x] La sesión de caja y el pago del humo quedan con el `sub` del cajero.

Cierre:

- [x] El CI de los dos PR termina en verde.
- [x] Ninguna credencial ni token queda en los repos ni en los logs.
- [x] `git grep` no encuentra `JWT_SECRET`, `bcrypt` ni `passport` en `backend/src`.
- [x] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`.

La UI no se verifica en el navegador en este spec: sin ingreso no se llega a la pantalla de importación. Queda para SP-08.

## Decisiones

- **Sí:** función `roles_usuario` en el contrato. Decisión del usuario. Los roles se asignan en un solo lugar.
- **No:** deducir los roles de los permisos. Se solapan, y un rol a medida quedaría mal clasificado.
- **No:** conservar `user_restaurant_roles` como fuente. Obliga a administrar cada usuario en dos sitios.
- **Sí:** devolver solo roles predefinidos. El código de un rol propio lo elige el tenant y podría imitar al de administrador. Quien solo tenga roles propios no entra hasta que manden los permisos.
- **Sí:** espejo en `app_auth.users`. Decisión del usuario. No cambia llaves foráneas ni listados.
- **No:** llaves foráneas a `seg.usuario`. Exigen otra función para mostrar nombres y reescribir las relaciones de TypeORM.
- **Sí:** corte directo, sin aceptar los dos tokens. Decisión del usuario. No hay usuarios reales que migrar.
- **Sí:** un empleado se vincula a quien ya ingresó. Decisión del usuario. El formulario cambia en SP-12.
- **Sí:** borrar las credenciales ahora y las tablas de roles en SP-11. Decisión del usuario. El listado de empleados todavía une esas tablas.
- **Sí:** nadie recibe `super_admin`. Decisión del usuario. Los maestros son comunes a todos los tenants y el manifiesto REST solo permite verlos.
- **No:** traducir `tipo_usuario = INTERNO` a `super_admin`. Saltaría el aislamiento; para eso está el modo soporte.
- **Sí:** desconectar el socket al vencer el token. Decisión del usuario. Limita a una hora lo que recibe una tablet perdida.
- **Sí:** el SSE pasa a cabecera en este spec. Decisión del usuario, ya prevista en SP-02.
- **Sí:** `jwks-rsa` con `jsonwebtoken`. Ya están instalados y verifican ES256; se comprobó con Jest al escribir el spec, transformando `jose`.
- **No:** Passport. Con una sola estrategia agrega una capa, y Socket.IO necesita la misma verificación fuera de ella.
- **Sí:** 403 y no 401 para quien no tiene acceso. Su sesión es válida; un 401 lo devolvería al ingreso en bucle.
- **Sí:** comprobar el tenant en `POST /restaurants`. SP-06 lo dejó pendiente, y ahora todo `REST_ADMIN_LOCAL` puede llamar esa ruta.
- **Sí:** sesión ONLINE sin usuario. Con el espejo, el primer usuario de la base puede ser de otro tenant.
- **Sí:** el nombre va completo en `first_name`. Partir nombres y apellidos por espacios falla con los compuestos.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| El frontend no permite ingresar en dev hasta SP-08 | Aceptado por el usuario; SP-08 es el siguiente. Volver atrás es revertir el PR y la migración, y crear otro administrador: los hashes no vuelven |
| Las pantallas de usuarios, roles y alta de empleado fallan hasta SP-12 | Los usuarios se administran en `plataforma-admin`; no hay piloto en uso |
| Los roles de varios restaurantes se mezclan en `roles`: quien administra A y es cajero en B actúa como administrador en B | Ya pasaba con el token propio. SP-09 a SP-11 evalúan el permiso por sucursal |
| Cada petición suma una transacción y una lectura por el pooler | Solo dev hasta SP-09, que agrega la caché |
| Una suscripción vencida deja sin acceso a quien tiene la caja abierta | Es la regla de `permisos_efectivos`. Se revisa en SP-09, junto con la caché |
| Peticiones con `kid` inventados agotan el límite del JWKS | Las claves conocidas siguen en caché; el fallo se limita a un minuto y responde 503 |
| La copia mínima de `roles_usuario` se aparta de la real | La firma está en la guía, y el humo en dev usa la función real |
| El backend nuevo se despliega sin `03b` | Toda petición con sesión fallaría. El orden queda en `supabase-ambientes.md` para SP-27 y SP-29 |

## Lo que **no** entra en este spec

- Pantalla de ingreso, renovación del token y reconexión del socket (SP-08).
- Permisos por sucursal, caché y aal2 (SP-09).
- Retiro de `@Roles` y de las tablas de roles (SP-10 y SP-11).
- Pantallas de usuarios, roles y empleados (SP-12).
- Cuenta del comensal.
- Sesiones por dispositivo (spec 111).
- Staging y producción (SP-27 y SP-29).

Cada uno, si llega, va en su propio spec.
