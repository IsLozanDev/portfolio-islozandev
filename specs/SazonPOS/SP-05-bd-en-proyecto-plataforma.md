# SPEC SP-05 — SazónPOS: base de datos en el proyecto de la plataforma

> **Status:** Implementado
> **Depends on:** SPEC SP-01, SPEC SP-02, SPEC SP-04 (PR #101, sin integrar a `main` al escribir esto)
> **Date:** 2026-12-28
> **Objective:** Crear los esquemas del restaurante en el proyecto Supabase dev de la plataforma, copiar ahí la carta y la configuración del restaurante principal, y dejar el backend conectado con el rol `sazonpos_app`.

## Por qué existe este spec

Fila SP-05 de `docs/roadmap-sazonpos.md`, frente R. PL-08 y ADR-21 piden que el restaurante comparta el proyecto Supabase con la plataforma. Sin eso, SP-06 no puede enlazar `core.restaurants` con `org.sucursal`, ni SP-09 leer permisos por `contrato_rest`.

El código se implementa en `D:\Proyecto\_isLozanDev\restaurant` (remoto `IsLozanDev/project-restaurant`). En el monorepo solo cambian este archivo y documentos. El paquete `sp-base-compartida-org.md` no está escrito: este spec se redactó contra el código del restaurante, SP-01, SP-04 y la base de dev.

Estimado: 9 h (1 h configuración y TLS; 1,5 h migración de privilegios; 1 h CI; 3 h script de copia y sus pruebas; 0,5 h siembra del administrador; 2 h aplicación en dev, humo y cierre).

Estado al escribir (2026-12-28):

- La base actual vive en el proyecto de staging `cswftpxqkuxgtzfmqhzl`. El destino es el proyecto dev `ebkwqvuynccawujsaedh`, con PostgreSQL 17.11.
- Dev no tiene ninguno de los 12 esquemas del restaurante: no hay colisión de nombres. `uuid-ossp` y `pg_trgm` ya están instaladas, en el esquema `extensions`.
- `sazonpos_app` existe en dev con login. Solo tiene `USAGE` en `contrato_rest` y en `public`.
- El baseline crea 48 tablas, sin vistas, funciones ni triggers. Solo se ha ejecutado en bases desechables.
- `data-source.ts` (migraciones) y `app.module.ts` (aplicación) leen las mismas variables `DB_*` y no configuran TLS.
- TypeORM 0.3.25 guarda su control de migraciones en `public.migrations`. En Supabase, `public` es el esquema que expone la Data API.

## Alcance

**Entra:**

- Conexión de migraciones separada de la conexión de la aplicación.
- TLS con certificado verificado en las conexiones a Supabase.
- Migración que da a `sazonpos_app` lectura y escritura de datos en los 12 esquemas, y que cierra `public.migrations`.
- Baseline y migración de privilegios aplicados en Supabase dev.
- Script repetible que copia un restaurante: 17 tablas, con filtro por `restaurant_id`.
- Script que siembra un administrador temporal para entrar a la app hasta SP-07.
- CI: el backend y la prueba E2E corren como `sazonpos_app`, y el script de copia se prueba entre dos bases.
- Documentación: `README.md` del restaurante, `docs/ops/supabase-ambientes.md`, el roadmap y el checklist de contexto.

**Fuera de alcance (otros specs):**

- Enlazar el restaurante con una sucursal, su tenant y sus terminales con unidades CAJA: SP-06.
- Supabase Auth, y el retiro del login propio y del administrador sembrado: SP-07.
- Llamar a `contrato_rest` desde el código del restaurante: SP-09, SP-13 y SP-14.
- Aplicar en staging y producción, y limpiar los esquemas viejos de staging: SP-27 y SP-29.
- Mover el bucket de imágenes: se decide en SP-27.
- RLS en las tablas del restaurante: diferida en el roadmap.
- `public.person` de la base actual: el baseline ya la dejó fuera y no se copia.

## Base de código reutilizada

- `backend/src/migrations/1700000000000-baseline.ts` y sus dos `.sql`. Se conservan, con un solo cambio en `up` (ver «Migraciones»).
- `leerVariableObligatoria` de `backend/src/config/entorno.ts`: la usan `data-source.ts` y los dos scripts.
- Los scripts de `.github/scripts/`: siguen leyendo `public.migrations`.
- `exigirBaseDesechable` de `backend/test/levantar-aplicacion.ts`: no cambia. La E2E nunca corre contra dev.
- Patrón «crear el rol solo si falta» de `db/02z_contrato_rest.sql` (SP-04).

## Modelo de datos

No hay tablas nuevas ni cambian columnas. Los 12 esquemas son los del baseline: `app_auth`, `core`, `customers`, `delivery`, `employees`, `inventory`, `maestros`, `menu`, `orders`, `payments`, `pos` y `restaurant`.

### Archivos (repo `restaurant`)

```
backend/src/data-source.ts                                      cambia
backend/src/app.module.ts                                       cambia (TLS)
backend/src/config/conexion-bd.ts                               nuevo (opciones TLS)
backend/src/migrations/1700000000000-baseline.ts                cambia (RESET ALL)
backend/src/migrations/1700000000001-privilegios-sazonpos-app.ts nuevo
backend/src/scripts/copiar-restaurante/tablas.ts                nuevo (lista y ajustes)
backend/src/scripts/copiar-restaurante/copiar-restaurante.ts    nuevo (lógica)
backend/src/scripts/copiar-restaurante/index.ts                 nuevo (CLI)
backend/src/scripts/sembrar-administrador.ts                    nuevo
backend/test/copiar-restaurante.e2e-spec.ts                     nuevo
backend/package.json, backend/.env.example, README.md           cambian
.github/workflows/ci.yml                                        cambia
```

### Conexiones y variables

| Variable | Obligatoria en | Uso |
|---|---|---|
| `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_DATABASE` | Aplicación | En dev: pooler en modo transacción (6543), usuario `sazonpos_app.<project_ref>` |
| `DB_MIGRACION_PORT`, `DB_MIGRACION_USERNAME`, `DB_MIGRACION_PASSWORD` | `migration:*` | Session pooler (5432) y usuario `postgres.<project_ref>`. Host y base salen de `DB_HOST` y `DB_DATABASE` |
| `DB_CA_CERT` | Todo host que no sea local | Ruta al certificado raíz de Supabase. Con ella, la conexión usa TLS y verifica el certificado |
| `ORIGEN_DB_HOST`, `ORIGEN_DB_PORT`, `ORIGEN_DB_USERNAME`, `ORIGEN_DB_PASSWORD`, `ORIGEN_DB_DATABASE` | `datos:copiar` | Base actual, en solo lectura |
| `ADMIN_TEMPORAL_CORREO`, `ADMIN_TEMPORAL_CLAVE` | `datos:sembrar-admin` | Usuario temporal de dev |

- `validarEntorno` no exige las variables de migración, origen ni administrador: el backend arranca sin ellas.
- Si `DB_HOST` no es `localhost` ni `127.0.0.1` y falta `DB_CA_CERT`, el backend, las migraciones y los scripts se detienen y nombran la variable.
- Las credenciales van solo en `backend/.env`, que ya está en `.gitignore`. Las escribe el usuario; no pasan por el chat.

### Migraciones

**Baseline.** Al final de `up` se ejecuta `RESET ALL`. El volcado trae `SET` de sesión, como `row_security = off`, que podrían quedar en una conexión del pooler que después usa otro cliente.

**`PrivilegiosSazonposApp1700000000001`**, `up`:

1. Crea el rol `sazonpos_app` con `NOLOGIN` si no existe. En dev ya existe y no se altera.
2. Concede `USAGE` en los 12 esquemas.
3. Concede `SELECT`, `INSERT`, `UPDATE` y `DELETE` en todas sus tablas, y `USAGE` y `SELECT` en sus secuencias.
4. Fija esos mismos privilegios con `ALTER DEFAULT PRIVILEGES` por esquema: una tabla de una migración futura no necesita otro `GRANT`.
5. En `public.migrations`: activa RLS sin políticas y retira todo privilegio a `PUBLIC`, `anon`, `authenticated` y `service_role`. Los roles que no existan se omiten, porque en el CI no están.

`down` retira los privilegios y los valores por defecto. No borra el rol, que es del clúster y lo usa `contrato_rest`. No reabre `public.migrations`.

`sazonpos_app` no recibe `CREATE`, `TRUNCATE`, `REFERENCES` ni `TRIGGER`, y no es dueño de nada.

### Qué se copia

Un solo restaurante, por id. El orden respeta las llaves foráneas y los UUID se conservan.

| Orden | Tabla | Filtro | Ajuste al copiar |
|---|---|---|---|
| 1 | `core.restaurants` | `id` | — |
| 2 | `menu.product_categories` | `restaurant_id` | — |
| 3 | `menu.products` | `restaurant_id` | — |
| 4 | `menu.product_variants` | `restaurant_id`, o su producto es del restaurante | — |
| 5 | `menu.product_variant_options` | su variante se copia | — |
| 6 | `menu.product_variant_assignments` | su producto es del restaurante | — |
| 7 | `menu.menu_dia_components` | su producto de menú es del restaurante | — |
| 8 | `inventory.ingredients` | `restaurant_id` | Conserva `current_stock` |
| 9 | `inventory.product_recipes` | su producto es del restaurante | — |
| 10 | `inventory.inventory_items` | `restaurant_id` | Conserva `current_stock` |
| 11 | `inventory.suppliers` | `restaurant_id` | `persona_juridica_id = NULL` |
| 12 | `restaurant.restaurant_areas` | `restaurant_id` | — |
| 13 | `restaurant.tables` | `restaurant_id` | `OCUPADA`, `RESERVADA` y `LIMPIEZA` pasan a `DISPONIBLE`; `FUERA_SERVICIO` se conserva |
| 14 | `pos.pos_terminals` | `restaurant_id` | `last_ping = NULL` |
| 15 | `delivery.delivery_zones` | `restaurant_id` | — |
| 16 | `employees.work_shifts` | `restaurant_id` | — |
| 17 | `orders.coupons` | `restaurant_id` | `usage_count = 0` |

- `maestros.categorias`, `maestros.valores` y `app_auth.roles` no se copian: las siembra el baseline.
- Las otras 28 tablas quedan vacías. Entre ellas: usuarios, clientes, empleados, pedidos, pagos, sesiones de caja y de mesa, reservas, movimientos y órdenes de compra, y cuota diaria.
- Las URL de imágenes se copian tal cual y siguen apuntando al bucket del proyecto de staging. Las variables `SUPABASE_S3_*` y `SUPABASE_PUBLIC_URL` no cambian.

### Scripts

**`npm run datos:copiar -- --restaurante <uuid> [--simular]`**

- El origen se lee en una transacción `REPEATABLE READ, READ ONLY`.
- El destino es la conexión de la aplicación, con `sazonpos_app`. Todo se escribe en una sola transacción.
- Cada tabla viaja como texto JSON: `json_agg` en el origen y `json_populate_recordset` en el destino. Así no se pierden decimales ni se confunden arreglos con `jsonb`.
- Antes de escribir se detiene si: el origen y el destino son la misma base, el restaurante no existe en el origen, ya existe en el destino, o las columnas de alguna de las 17 tablas difieren entre las dos bases.
- Antes de confirmar, compara filas leídas e insertadas por tabla. Si alguna difiere, revierte.
- `--simular` hace todo y termina en `ROLLBACK`.
- Imprime una línea por tabla con su conteo. No imprime datos de filas ni credenciales.

**`npm run datos:sembrar-admin -- --restaurante <uuid>`**

- Crea el usuario con `ADMIN_TEMPORAL_CORREO` y le asigna el rol `Restaurant Admin` en ese restaurante.
- Se detiene si `NODE_ENV` es `production`, si el restaurante no existe o si el correo ya está registrado.
- Usa el mismo hash con bcrypt que `auth.service.ts`.

### Permisos, eventos y endpoints

Ninguno nuevo.

### RF, reglas y RNF

No cubre un RF del SRS por sí solo: es la base de CC-01 (RF-001, 003 y 051, que cierra SP-06). RNF propios: RNF-010 (aislamiento frente a la plataforma), RNF-011 (cifrado y secretos), RNF-012 (privilegio mínimo).

## Plan de implementación

Reglas para todo el plan: nada se escribe en la base actual, y `/spec-impl` pide confirmación antes de cada `git push` y antes de los pasos 8 y 9.

1. **Rama** `cc/SP-05-bd-plataforma` desde `main` en `project-restaurant`.
2. **Conexiones.** Crear `conexion-bd.ts` y usarlo en `app.module.ts` y `data-source.ts`. Pasar `data-source.ts` a `DB_MIGRACION_*`. Actualizar `.env.example` y el `env` del CI. Pruebas unitarias: host local sin certificado, host remoto sin `DB_CA_CERT` y host remoto con él.
3. **Migraciones.** Agregar `RESET ALL` al baseline y crear `1700000000001-privilegios-sazonpos-app.ts`.
4. **CI con el rol real.** En el job `baseline`, tras `migration:run`, dar a `sazonpos_app` login y una contraseña de CI. `verificar-health.sh` y la E2E se conectan con ese rol; las migraciones y las verificaciones siguen con `postgres`. Agregar un script que compruebe los privilegios (ver criterios).
5. **Script de copia.** Primero `tablas.ts` y la lógica con `--simular`; después la escritura. Probarlo en `copiar-restaurante.e2e-spec.ts` entre dos bases del PostgreSQL del CI, con dos restaurantes, usuarios, un pedido y un cliente en el origen.
6. **Administrador temporal.** Crear `sembrar-administrador.ts` y cubrirlo en la misma prueba E2E.
7. **PR** a `main` con los tres trabajos del CI en verde. En local, ensayo previo con un PostgreSQL desechable.
8. **Migraciones en dev.** El usuario descarga el certificado raíz del panel de Supabase y completa `backend/.env`: destino con `sazonpos_app`, migraciones con `postgres` y origen con la conexión actual. Comprobar que el certificado vale para los dos proyectos. Ejecutar `migration:run` y `migration:show`.
9. **Copia en dev.** `datos:copiar` con `--simular` para el restaurante `b71a80e4-c4aa-47dc-8dfe-301e0c8c7b10`; revisar los conteos con el usuario y repetir sin `--simular`. Después, `datos:sembrar-admin`.
10. **Humo en dev** con backend y frontend locales, por el MCP Playwright: ingreso con el administrador, carta, insumos y recetas, mesas en el piso del mozo, abrir caja, un pedido en mesa con su cobro, y carta QR pública con imágenes.
11. **Comprobaciones en dev** por el MCP de Supabase: privilegios de los roles, asesores de seguridad y conteos por tabla. La API de la plataforma sigue respondiendo contra la misma base.
12. **Documentación y cierre.** `README.md` del restaurante (dos conexiones, copia, administrador temporal). En el monorepo: sección nueva y evidencia en `docs/ops/supabase-ambientes.md`, fila y nota de cierre en `docs/roadmap-sazonpos.md`, y checklist de `docs/spec-context/sazonpos/README.md`.

## Criterios de aceptación

Migraciones (CI, PostgreSQL 16):

- [x] `migration:run` termina sin error en una base vacía y `migration:show` no deja pendientes.
- [x] Revertir todo y volver a aplicar deja las mismas 48 tablas y las mismas filas de referencia.
- [x] Tras el baseline, `SHOW row_security` en la misma sesión devuelve `on`.
- [x] El backend arranca como `sazonpos_app`, `GET /api/health` responde 200 y la E2E de seguridad pasa con ese rol.

Privilegios:

- [x] `sazonpos_app` tiene `SELECT`, `INSERT`, `UPDATE` y `DELETE` en las 48 tablas de los 12 esquemas.
- [x] `sazonpos_app` no tiene `CREATE` en ningún esquema, ni `TRUNCATE` en ninguna tabla, y no es dueño de ningún objeto.
- [x] Una tabla creada después por el rol de migraciones en `menu` es legible por `sazonpos_app` sin otro `GRANT`.
- [x] `sazonpos_app` recibe `42501` al leer `public.migrations`.
- [x] En dev, `anon` y `authenticated` no tienen `USAGE` en los 12 esquemas ni privilegios en `public.migrations`.
- [x] En dev, `SELECT` sobre `seg.usuario` como `sazonpos_app` sigue fallando con `42501` y `contrato_rest.sucursales_accesibles` sigue respondiendo.
- [x] `get_advisors` de seguridad no muestra avisos nuevos en dev, salvo «RLS activada sin políticas» en `public.migrations`, que es intencional.

Conexión:

- [x] Con un host remoto y sin `DB_CA_CERT`, el backend no arranca y el mensaje nombra la variable.
- [x] El backend arranca sin las variables `DB_MIGRACION_*`, `ORIGEN_DB_*` ni `ADMIN_TEMPORAL_*`.
- [x] En dev, la sesión del backend aparece como `sazonpos_app` y usa TLS verificado.

Copia:

- [x] Dado un origen con dos restaurantes, copiar uno no deja ninguna fila del otro en el destino.
- [x] Las 17 tablas tienen en el destino las mismas filas que el filtro devuelve en el origen, con los mismos UUID.
- [x] Tras copiar en dev y antes de sembrar el administrador, las 28 tablas excluidas están vacías.
- [x] `price`, `cost_per_unit`, `images`, `allergens` y `position` llegan iguales al origen.
- [x] Una mesa `OCUPADA` llega `DISPONIBLE` y una `FUERA_SERVICIO` se conserva.
- [x] `usage_count` llega en 0; `last_ping` y `persona_juridica_id` llegan en NULL.
- [x] Una segunda copia del mismo restaurante se detiene sin cambiar filas.
- [x] Un fallo en la última tabla no deja ninguna fila en el destino.
- [x] `--simular` muestra los conteos y no deja filas.
- [x] El script se detiene si origen y destino son la misma base, o si difieren las columnas de una tabla.
- [x] Los conteos por tabla de la base actual son iguales antes y después de la copia.

Humo en dev:

- [x] El administrador temporal ingresa; con `NODE_ENV=production`, el script que lo crea se detiene.
- [x] Se ven la carta con imágenes, los insumos, las recetas y las mesas del restaurante copiado.
- [x] Se abre caja, se registra un pedido en mesa y se cobra, sin errores `42501` en el log.
- [x] La carta QR de una mesa responde sin sesión.
- [x] La consola del navegador no muestra errores nuevos.

Cierre:

- [x] El CI del PR termina en verde.
- [x] Ninguna contraseña ni cadena de conexión queda en los repos ni en los logs de los scripts.
- [x] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`.

## Decisiones

- **Sí:** migraciones con `postgres` en variables aparte, y aplicación con `sazonpos_app`. Decisión del usuario. La aplicación no puede alterar su propio esquema.
- **No:** rol `sazonpos_migrador`. Aísla más, pero suma una credencial por ambiente y una migración en el monorepo.
- **No:** `sazonpos_app` también para migrar. Rompe el privilegio mínimo de SP-04.
- **Sí:** los esquemas se crean desde el repo del restaurante, no desde `db/`. Cada repo es dueño de sus migraciones, y la prueba de privilegios de SP-04 no cambia.
- **Sí:** los privilegios van en una migración aparte del baseline. El baseline sigue siendo la foto de la base real.
- **Sí:** `public.migrations` se queda en su sitio, cerrada con RLS y sin privilegios.
- **No:** mover el control de migraciones a otro esquema. TypeORM no crea ese esquema, así que haría falta un paso previo en cada ambiente y cambiar los scripts del CI.
- **Sí:** solo el restaurante principal. Decisión del usuario. El id es un parámetro, así que se puede repetir con otro.
- **Sí:** entran terminales, zonas de delivery, proveedores, turnos y cupones. Decisión del usuario; el roadmap no los nombraba.
- **Sí:** copiar el stock actual sin movimientos. Decisión del usuario: permite probar recetas de inmediato, aunque el kardex no lo explique.
- **No:** copiar la cuota diaria de producción. Son planes con fecha pasada.
- **Sí:** script repetible en TypeScript. Decisión del usuario. `pg_dump` no filtra por restaurante ni ajusta columnas.
- **Sí:** el script se detiene si el restaurante ya existe. Mezclar o sobrescribir podría borrar cambios hechos en dev.
- **Sí:** la copia escribe con `sazonpos_app`. No necesita más, y de paso prueba los privilegios.
- **Sí:** administrador temporal por script. Decisión del usuario: el login propio vive hasta SP-07.
- **Sí:** imágenes en su bucket actual. Decisión del usuario y del roadmap.
- **Sí:** la base actual queda intacta. Decisión del usuario: es el respaldo hasta validar dev.
- **Sí:** TLS con certificado verificado. La guía de SP-04 lo exige y hoy el backend se conecta sin configurarlo.
- **Sí:** conservar los UUID. ADR-21 pide que el restaurante y la sucursal compartan id; SP-06 decide cómo se crea la sucursal con ese valor.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Una migración del restaurante daña la base de la plataforma: corre como `postgres` | Solo toca sus 12 esquemas y `public.migrations`; el CI la ensaya completa y el paso 8 pide confirmación |
| Alguien revierte el baseline en dev y borra los 12 esquemas con sus datos | El `README.md` lo advierte; desde SP-06, los datos de dev se rehacen con la copia |
| La base actual cambió después del baseline | El script compara columnas y se detiene; el cambio entra antes como migración |
| Un producto usa un código de `maestros` creado después del baseline | El humo recorre la carta; si falta un valor, se agrega con una migración |
| Una receta usa un insumo de otro restaurante | La llave foránea falla y se revierte todo; se corrige con el usuario antes de repetir |
| `core.restaurants.settings` o los proveedores traen datos personales o secretos | Se revisan con `--simular` en el paso 9, antes de copiar |
| Dos backends agotan las conexiones del pooler de dev | La aplicación usa el modo transacción (6543); las migraciones, una sola conexión |
| El bucket de staging se limpia y la carta pierde sus imágenes | Queda anotado en el roadmap para SP-27 |

## Lo que **no** entra en este spec

- El vínculo entre restaurante, sucursal y tenant (SP-06).
- Supabase Auth y el retiro del login propio (SP-07).
- Llamadas a `contrato_rest` (SP-09, SP-13, SP-14).
- Staging, producción y la limpieza de la base actual (SP-27, SP-29).
- El traslado del bucket de imágenes.
- RLS en las tablas del restaurante.
- Usuarios, clientes, empleados, ventas y movimientos de la base actual.

Cada uno, si llega, va en su propio spec.
