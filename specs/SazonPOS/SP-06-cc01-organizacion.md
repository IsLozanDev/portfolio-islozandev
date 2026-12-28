# SPEC SP-06 — SazónPOS: el restaurante es una sucursal de la plataforma

> **Status:** Implementado
> **Depends on:** SPEC SP-04, SPEC SP-05
> **Date:** 2026-12-28
> **Objective:** Enlazar cada restaurante con su sucursal (mismo UUID) y cada terminal POS con su unidad CAJA, y dar al backend el tenant y la empresa de cada sucursal.

## Por qué existe este spec

Fila SP-06 de `docs/roadmap-sazonpos.md`: CC-01, historia C-01, ADR-21. Los specs siguientes necesitan saber de qué tenant y empresa es un restaurante: la sesión (SP-07), el guard (SP-09), los correlativos (SP-13), los eventos (SP-14) y la facturación (SP-17).

El código vive sobre todo en `D:\Proyecto\_isLozanDev\restaurant` (remoto `IsLozanDev/project-restaurant`). El monorepo suma una migración al contrato de SP-04. El paquete `sp-base-compartida-org.md` no está escrito: este spec se redactó contra el código de los dos repos, el SQL `10_cc01_organizacion.sql` y la base de dev.

Estimado: 10 h (2 h contrato y pruebas; 1,5 h migración y base de pruebas; 2 h restaurantes; 1,5 h terminales; 1,5 h script de copia; 1,5 h aplicación en dev, humo y cierre). El roadmap decía 8 h y solo repo R. Las 2 h de más son el contrato y el cambio de id en la copia.

Lo que se encontró al escribir (2026-12-28):

- La API de la plataforma genera el id de la sucursal y no acepta uno dado. La sucursal principal nace con la empresa.
- En dev, el restaurante copiado es `b71a80e4-c4aa-47dc-8dfe-301e0c8c7b10` y ningún tenant tiene una sucursal con ese id.
- `sazonpos_app` no lee `org`, y ninguna de las 9 funciones de `contrato_rest` devuelve el tenant de una sucursal.
- Hay dos terminales: `TERM-001` y `ONLINE-B71A80E4`. La aplicación crea sola el segundo, para los pedidos web.
- `PATCH /restaurants/:id` recibe una interfaz, no una clase: no valida nada y permite cambiar cualquier columna, incluido `id`.

## Alcance

**Entra:**

- Monorepo: dos funciones nuevas en `contrato_rest`, su reversión, sus pruebas y la guía.
- Restaurante: llave foránea de `core.restaurants` a `org.sucursal`, y columna `pos.pos_terminals.unidad_id`.
- Alta de un restaurante con `sucursal_id`, validada contra la plataforma.
- Zona horaria y estado activo leídos de la sucursal.
- Alta y edición de terminales con su unidad CAJA, y bloqueo de apertura si la caja está inactiva.
- `datos:copiar` con cambio de id: el restaurante toma el id de la sucursal.
- Dev: tenant nuevo para El Rincón del Blady, base del restaurante rehecha y copiada de nuevo.

**Fuera de alcance (otros specs):**

- Verificar que quien llama pertenece al tenant de la sucursal: SP-07 y SP-09.
- Fijar `app.tenant_id` en cada petición: SP-09. Aquí solo se fija dentro de la consulta de cajas.
- Series por terminal y establecimiento: SP-13 y SP-17.
- Impresora y cajón: 132 y SP-22. El código de activación del dispositivo (REST-CA-118 y 119) tampoco entra.
- `almacen_id` en inventario: diferido en el roadmap.
- Quitar `defaultRestaurantId` del frontend: SP-12.
- Pantallas para registrar restaurantes o terminales. Hoy no existen.
- Aplicar en staging y producción: SP-27, SP-29 y SP-30.

## Qué se conserva del SQL de CC-01

| Del zip | Aquí |
|---|---|
| Restaurante y sucursal comparten UUID, con llave foránea | Se conserva. La llave es inmediata, no diferida |
| `cc.mapeo_restaurante` y `cc.aplicar_cc01()`, que insertan tenant, empresa y sucursal | Se descarta: saltan el cupo del plan, los eventos y la auditoría de TR-ORG |
| La unidad CAJA usa el id del terminal | Cambia por la columna `unidad_id` |
| Almacén por sucursal y `almacen_id` | Se descarta (fuera del mínimo) |
| `cc.v_contexto_restaurante` | Se reemplaza por `contrato_rest.contexto_sucursal` |
| `cc.bitacora` | Se descarta |

## Modelo de datos

### Contrato (monorepo): `db/03a_contrato_rest_organizacion.sql`

| Función | Devuelve | Tenant |
|---|---|---|
| `contexto_sucursal(p_sucursal uuid)` | `tenant_id, empresa_id, codigo, codigo_establecimiento_sunat, zona_horaria, activo` | No usa `app.tenant_id`: sirve para averiguarlo |
| `cajas_sucursal(p_sucursal uuid)` | `unidad_id, codigo, nombre, activo` | Exige `app.tenant_id`; sin él, cero filas |

- Las dos son `STABLE`, `SECURITY DEFINER` y con `search_path = ''`. Pierden `EXECUTE` para `PUBLIC`, `anon` y `authenticated`; lo recibe `sazonpos_app`.
- `contexto_sucursal` tiene como dueño a `org_lector`, que ya lee `org.sucursal` y `org.suscripcion` de todos los tenants (`01a_org_alta`, `01a_org_consola`). No se crean políticas.
- `contexto_sucursal` devuelve cero filas si la sucursal no existe o su tenant no tiene suscripción REST. Acepta la suscripción en cualquier estado, igual que `tenant_actual()`.
- `cajas_sucursal` tiene como dueño a `contrato_rest_dueno`. Solo devuelve unidades de tipo `CAJA` de esa sucursal y del tenant actual. `activo` es verdadero si la caja y la sucursal están activas.
- La reversión borra las dos funciones y retira a `org_lector` el acceso al esquema `contrato_rest`.

### Restaurante: migración `1700000000002-organizacion.ts`

| Tabla | Cambio |
|---|---|
| `core.restaurants` | `fk_restaurante_es_sucursal`: `id` → `org.sucursal (id)`. `id` pierde su valor por defecto |
| `pos.pos_terminals` | `unidad_id uuid NULL`, única, con `fk_terminal_es_caja` → `org.unidad_operativa (id)` |
| `pos.pos_terminals` | `ck_terminal_con_caja`: `unidad_id` es obligatoria, salvo si `terminal_type = 'online'` |

- `down` retira todo lo anterior y repone el valor por defecto de `id`.
- Si falta `org.sucursal`, `up` se detiene con un mensaje que nombra el requisito.
- Las columnas `timezone` e `is_active` de `core.restaurants` se quedan, pero el código deja de leerlas y de escribirlas.

### Quién manda en cada dato

| Dato | Fuente | Se edita en |
|---|---|---|
| Tenant, empresa, RUC, razón social, logo fiscal | `org` | `plataforma-admin` |
| Código de establecimiento SUNAT, zona horaria, estado activo | `org.sucursal` | `plataforma-admin` |
| Nombre comercial, teléfono de la carta, correo, dirección, descripción, horarios, delivery | `core.restaurants` | SazónPOS |
| Cajas: código, nombre, estado | `org.unidad_operativa` | `plataforma-admin` |
| Terminal: número, tipo, dispositivo, estado operativo | `pos.pos_terminals` | SazónPOS |

## Archivos

Monorepo:

```
db/03a_contrato_rest_organizacion.sql                 nuevo
db/rollback/03a_contrato_rest_organizacion.sql        nuevo
db/tests/03a_contrato_rest_organizacion.test.sql      nuevo
tools/migrar/test/db-esquemas.test.mjs                cambia (alcance: 11 funciones; reversión)
docs/ops/contrato-bd-producto.md                      cambia
docs/ops/supabase-ambientes.md                        cambia
docs/roadmap-sazonpos.md                              cambia
docs/spec-context/sazonpos/README.md                  cambia
```

Restaurante (`backend/` salvo indicación):

```
src/migrations/1700000000002-organizacion.ts          nuevo
src/plataforma/organizacion/organizacion.service.ts   nuevo (única puerta a las dos funciones)
src/plataforma/organizacion/organizacion.module.ts    nuevo
src/modules/core/dto/restaurant.dto.ts                nuevo (clases de alta y edición)
src/modules/core/{controllers,services,entities}      cambian
src/modules/pos/{dto,entities,pos.service.ts}         cambian
src/scripts/copiar-restaurante/                       cambian los tres archivos
test/plataforma-minima.sql                            nuevo (org y contrato_rest para pruebas)
test/organizacion.e2e-spec.ts                         nuevo
test/sembrar-*.ts, test/copiar-restaurante.e2e-spec.ts cambian
.github/workflows/ci.yml, README.md (raíz)            cambian
restaurant-frontend/src/environments/environment.ts   cambia (id nuevo)
restaurant-frontend/src/app/features/restaurant/      cambia (zona horaria)
```

## Comportamiento de la API del restaurante

**Restaurantes**

- `POST /restaurants` exige `sucursal_id` y crea la fila con ese id. Mantiene sus roles: `super_admin` y `admin`.

  | Caso | Respuesta |
  |---|---|
  | La sucursal no existe o su tenant no tiene REST | 404 |
  | La sucursal está inactiva | 409 |
  | La sucursal ya tiene restaurante | 409 |
  | Falta `sucursal_id` o no es un UUID | 400 |

- `POST` y `PATCH /restaurants/:id` usan clases validadas. Rechazan con 400 `id`, `timezone`, `is_active` y cualquier campo desconocido.
- Se retiran `PATCH /restaurants/:id/activate`, `PATCH /restaurants/:id/deactivate` y `DELETE /restaurants/:id`. El frontend no los usa.
- `GET /restaurants/:id` y `GET /public/restaurant/:id` responden la zona horaria y el estado de la sucursal, con los mismos nombres de campo que hoy.
- La búsqueda por slug, la disponibilidad de delivery y las estadísticas también usan el estado de la sucursal.

**Terminales**

- `POST /pos/terminals` exige `unidad_id`. Responde 404 si no es una CAJA de esa sucursal, y 409 si está inactiva o ya la usa otro terminal.
- `PATCH /pos/terminals/:id` acepta `unidad_id` con las mismas reglas.
- El tipo `online` no se acepta en `POST` ni en `PATCH`: ese terminal lo crea solo la aplicación, sin caja.
- `POST /pos/sessions/start` responde 409 «La caja está inactiva en la plataforma» si la caja o la sucursal están inactivas.
- Una sesión ya abierta puede seguir cobrando, suspenderse, reanudarse y cerrarse.

**`OrganizacionService`**

- `contextoDeSucursal(sucursalId)`: una consulta a `contexto_sucursal`.
- `cajasDeSucursal(sucursalId)`: en una transacción, obtiene el tenant, lo fija con `set_config(..., true)` y consulta `cajas_sucursal`.
- Sin caché: SP-09 la agrega junto con la de permisos.

**Frontend**

- En «Configuraciones», la zona horaria pasa a solo lectura con el texto «Se cambia en Administración → Sucursales».
- «Información General» deja de enviar `website`: no tiene columna y con la validación nueva daría 400. El campo se retira del formulario.
- Es una pantalla existente de Angular 19: no parte de una pantalla tipo del canvas.

## Script de copia

`npm run datos:copiar -- --restaurante <uuid origen> --sucursal <uuid> --caja TERM-001=<uuid unidad> [--simular]`

- `core.restaurants.id` y todo `restaurant_id` igual al de origen toman el id de la sucursal. Los demás UUID se conservan.
- `--caja` se repite por terminal. Si un terminal queda sin caja, o se nombra uno que no existe, se detiene.
- El terminal `online` no se copia: la aplicación lo crea con el primer pedido web.
- Antes de escribir comprueba en el destino que la sucursal existe y está activa, y que cada unidad es una caja activa de esa sucursal.
- «Ya existe en el destino» se evalúa con el id de la sucursal.
- La comparación de columnas ignora solo `pos.pos_terminals.unidad_id`, que el origen no tiene.
- Todo lo demás sigue como en SP-05: una sola transacción, conteos, `--simular` y origen en solo lectura.

## Permisos, eventos y auditoría

- Sin permisos nuevos: los `rest.*` se aplican en SP-10 y SP-11.
- Sin eventos nuevos en el restaurante. Los de sucursal y unidad ya los publica TR-ORG.

## RF, criterios y RNF

| ID | Cobertura |
|---|---|
| REST-RF-001 | Datos fiscales y logo en `plataforma-admin`; nombre comercial y contacto en SazónPOS. REST-CA-001 parcial (la precuenta es de SP-22). REST-CA-002 y 003 los cubre la plataforma (17c y 17d) |
| REST-RF-003 | Sucursales en `plataforma-admin`. REST-CA-008 lo cubre TR-RN-006. REST-CA-007 parcial: la sucursal no nace con caja ni almacén. **REST-CA-009 no se cumple** (ver Riesgos) |
| REST-RF-051 | Terminal enlazado a una unidad CAJA. REST-CA-118 y 119 quedan fuera |
| TR-RN-003, 004 y 006 | Las aplica la plataforma; aquí no se repiten |

RNF propios: RNF-010 (aislamiento), RNF-011 (secretos), RNF-012 (privilegio mínimo).

## Plan de implementación

`/spec-impl` pide confirmación antes de cada `git push` y antes de los pasos 8, 9 y 10. No se escribe nada en la base de origen.

1. **Contrato.** En una rama del monorepo, crear `03a`, su reversión y su prueba SQL. Ampliar `db-esquemas.test.mjs`. Verificar en local con PGlite y abrir el PR.
2. **Base de pruebas.** En la rama `cc/SP-06-organizacion` del restaurante, crear `test/plataforma-minima.sql`: `org.sucursal`, `org.unidad_operativa` y las dos funciones con la misma firma. El CI y las pruebas lo aplican antes de migrar, solo en bases locales.
3. **Migración.** Crear `1700000000002-organizacion.ts` y adaptar los sembradores de prueba.
4. **Servicio de organización.** Crear `src/plataforma/organizacion` con sus pruebas unitarias.
5. **Restaurantes.** DTO, alta con `sucursal_id`, retiro de los tres endpoints y lectura de zona y estado. Ajustar el frontend en el mismo paso.
6. **Terminales.** `unidad_id` en alta y edición, y validación al abrir caja.
7. **Script de copia.** `--sucursal` y `--caja`, con sus casos en la prueba E2E. Abrir el PR y dejar el CI en verde.
8. **Contrato en dev.** Integrado el PR del monorepo, aplicar `03a` con `pnpm db:up:remoto`.
9. **Tenant en dev.** El usuario da de alta el tenant desde la consola de plataforma, con suscripción REST y RUC `20611551879`. Como propietario, crea la unidad `CAJA-01` en la sucursal `PRINCIPAL`. Se anotan los dos UUID.
10. **Base del restaurante en dev.** Comprobar que solo hay datos copiados y del humo de SP-05. Revertir las migraciones del restaurante hasta quitar el baseline y volver a aplicarlas, con la nueva. Ejecutar `datos:copiar` con `--simular`, revisar los conteos con el usuario, repetir sin `--simular` y ejecutar `datos:sembrar-admin` con el id de la sucursal.
11. **Humo en dev** por el MCP Playwright, con el id nuevo en `environment.ts`: ingreso, configuración, carta, mesas, abrir caja, pedido con cobro y carta QR. Inactivar la caja en la plataforma, comprobar el rechazo y reactivarla.
12. **Documentación y cierre.** Guía del contrato, `README.md` del restaurante, `supabase-ambientes.md`, roadmap (repo «R y P», 10 h) y checklist de contexto. Pasar `code-simplifier` sobre los archivos modificados.

## Criterios de aceptación

Contrato (PostgreSQL 16, CI del monorepo):

- [x] `contexto_sucursal` devuelve tenant, empresa, código, establecimiento, zona y estado de una sucursal con REST, sin `app.tenant_id` fijado.
- [x] `contexto_sucursal` devuelve cero filas con un id inexistente, con NULL y con una sucursal cuyo tenant solo tiene GYM.
- [x] `cajas_sucursal` devuelve solo unidades `CAJA` de esa sucursal, y cero filas sin tenant o con otro tenant.
- [x] `cajas_sucursal` marca `activo = false` si la caja o su sucursal están inactivas.
- [x] `sazonpos_app` alcanza exactamente 11 funciones y ninguna tabla de plataforma; `anon` y `authenticated`, ninguna.
- [x] La reversión de `03a` deja las 9 funciones de SP-04 y la migración se puede volver a aplicar.

Migración del restaurante (CI):

- [x] `migration:run`, revertir todo y volver a aplicar termina sin error.
- [x] Insertar un restaurante sin sucursal falla con `23503`.
- [x] Insertar un terminal `main` sin `unidad_id` falla con `23514`; uno `online` sin ella se acepta.
- [x] Dos terminales con la misma `unidad_id` fallan con `23505`.
- [x] Sin el esquema `org`, la migración se detiene y el mensaje nombra el requisito.

API (E2E, como `sazonpos_app`):

- [x] `POST /restaurants` con una sucursal válida responde 201 y el restaurante tiene el id de la sucursal.
- [x] `POST /restaurants` responde 400, 404 y 409 en los casos de la tabla.
- [x] `PATCH /restaurants/:id` con `id`, `timezone` o `is_active` responde 400 y no cambia la fila.
- [x] Los tres endpoints retirados responden 404.
- [x] Al cambiar la zona horaria o el estado de la sucursal, `GET /public/restaurant/:id` devuelve el valor nuevo.
- [x] `POST /pos/terminals` responde 404 con una caja de otra sucursal, y 409 con una inactiva o ya usada.
- [x] Con la caja inactiva, abrir una sesión responde 409, y una sesión ya abierta se puede cerrar.
- [x] Un pedido web crea el terminal `online` sin caja.

Copia (E2E):

- [x] El restaurante copiado tiene el id de la sucursal, y ninguna fila del destino conserva el id de origen en `restaurant_id`.
- [x] Los conteos por tabla coinciden con el origen, salvo `pos.pos_terminals`, que no cuenta el terminal `online`.
- [x] El script se detiene sin escribir si falta la caja de un terminal, si la caja es de otra sucursal, o si la sucursal no existe o está inactiva.
- [x] Una segunda copia sobre la misma sucursal se detiene sin cambiar filas.

Dev:

- [x] `core.restaurants` tiene una fila, con el id de la sucursal `PRINCIPAL` del tenant nuevo, y `TERM-001` apunta a `CAJA-01`.
- [x] `contexto_sucursal` devuelve el establecimiento `0000` para ese restaurante, consultada como `sazonpos_app`.
- [x] El humo del paso 11 termina sin errores `42501` en el log ni errores nuevos en la consola.
- [x] La zona horaria se ve de solo lectura, y guardar «Información General» funciona. Se revisa a 600 px de ancho; la aplicación no tiene tema oscuro propio que verificar.
- [x] `get_advisors` de seguridad no muestra avisos nuevos.

Cierre:

- [x] El CI de los dos PR termina en verde.
- [x] Ninguna credencial queda en los repos ni en los logs.
- [x] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`.

## Decisiones

- **Sí:** el restaurante toma el id de la sucursal. Decisión del usuario. La sucursal se crea por su camino normal, con cupo, eventos y auditoría, y el piloto usará el mismo flujo.
- **No:** que la API de plataforma acepte un id dado. Abre el contrato por un caso de migración, y la principal igual nace con la empresa.
- **No:** insertar en `org` por SQL. Salta las reglas de TR-ORG y no sirve en producción.
- **Sí:** tenant nuevo en dev. Decisión del usuario. Ensaya el alta de SP-30 y no hereda datos de humo.
- **Sí:** el RUC del tenant de dev es el que dio el usuario. Su dígito verificador es válido.
- **Sí:** función `contexto_sucursal`. Decisión del usuario. La carta QR no tiene token, y el establecimiento SUNAT no se duplica.
- **No:** `tenant_id` y `empresa_id` en `core.restaurants`. Duplican datos que manda la plataforma.
- **Sí:** `contexto_sucursal` no exige `app.tenant_id`. Es la excepción del contrato: sin ella no hay forma de averiguar el tenant. Solo devuelve datos de organización, y hay que conocer el UUID.
- **Sí:** columna `unidad_id` y no el mismo UUID en el terminal. Decisión del usuario. El terminal `online` no tiene caja física.
- **Sí:** cada sistema manda en lo suyo. Decisión del usuario. La carta puede mostrar un nombre distinto del de la sucursal.
- **Sí:** retirar `activate`, `deactivate` y `DELETE`. Dejarlos daría dos estados que pueden contradecirse.
- **Sí:** conservar las columnas `timezone` e `is_active` sin uso. Quitarlas rompería la comparación de columnas con la base de origen.
- **Sí:** alta por `POST /restaurants`, sin pantalla. Decisión del usuario. SP-07 y SP-12 cambian el acceso y el menú.
- **Sí:** `restaurant_admin` consulta y edita su restaurante (`GET` y `PATCH /restaurants/:id`, estadísticas, horarios y ajustes). Decisión del usuario durante la implementación: antes daba 403 al administrador en su propia pantalla. Esas cinco rutas verifican además que el restaurante esté en su token.
- **Sí:** una caja inactiva impide abrir sesión, no cerrarla. Decisión del usuario. Bloquear el cierre dejaría dinero sin arqueo.
- **Sí:** llave foránea inmediata y no diferida, como decía el roadmap. Las dos altas son transacciones separadas: la sucursal ya existe, y el error sale en el `INSERT` y no en el `COMMIT`.
- **Sí:** rehacer la base del restaurante en dev revirtiendo sus migraciones. Es el camino que ya prueba el CI, y todo lo que hay se puede volver a copiar.
- **Sí:** una plataforma mínima para las pruebas del restaurante. Traer `db/` del monorepo uniría el CI de los dos repos.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Hasta SP-09, un `admin` del restaurante puede usar la sucursal de otro tenant si conoce su UUID | Solo dev usa este código hasta entonces; SP-09 lo cierra con el tenant del token |
| La plataforma permite inactivar una sucursal o caja con sesión abierta (REST-CA-009) | La sesión abierta se puede cerrar. Impedirlo exige que TR-ORG consulte al producto: queda anotado en el roadmap |
| La plataforma mínima de pruebas se aparta del contrato real | La firma está en la guía del contrato, y el humo en dev usa las funciones reales |
| Revertir el baseline en dev borra datos que alguien agregó | El paso 10 revisa antes el contenido y pide confirmación |
| Las migraciones del restaurante exigen las de plataforma ya aplicadas | La migración lo comprueba; el orden se documenta para SP-27 y SP-29 |
| Las llaves foráneas impiden borrar `org.sucursal` al revertir la plataforma en dev | Se revierten primero las migraciones del restaurante; queda en `supabase-ambientes.md` |
| Un QR impreso o una sesión del navegador usa el id anterior | En dev no hay QR en uso; se vuelve a iniciar sesión tras la copia |

## Lo que **no** entra en este spec

- Comprobar el tenant de quien llama (SP-07 y SP-09).
- Correlativos, parámetros y eventos (SP-13 y SP-14).
- Activación del dispositivo, impresora y cajón.
- Almacenes por sucursal.
- Pantallas para registrar restaurantes o terminales.
- Retiro de `defaultRestaurantId` (SP-12).
- Staging y producción (SP-27, SP-29 y SP-30).

Cada uno, si llega, va en su propio spec.
