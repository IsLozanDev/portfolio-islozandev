# SPEC SP-01 — SazónPOS: línea base del repositorio del restaurante

> **Status:** Implementado
> **Depends on:** ninguno
> **Date:** 2026-12-27
> **Objective:** Dejar el repo `project-restaurant` respaldado, etiquetado y reproducible (migración baseline desde la base real, configuración sin valores de desarrollo ni secretos por defecto y CI mínimo) para que la integración con la plataforma parta de un punto conocido.

## Por qué existe este spec

Fila SP-01 de `docs/roadmap-sazonpos.md`. Contexto: `docs/spec-context/sazonpos/sp-linea-base-y-cc00.md`. Cierra los hallazgos P1 de repositorio y configuración y los P2 de deriva de esquema y entidad duplicada del informe de brechas, y deja instaladas las reglas operativas del control de cambios (§6.4: rama por RFC, etiqueta de línea base).

El código se implementa en `D:\Proyecto\_isLozanDev\restaurant` (remoto `IsLozanDev/project-restaurant`, privado). En el monorepo solo vive este archivo.

Estimado: 6 h (1 h respaldo y etiqueta; 2,5 h baseline; 1,5 h configuración; 1 h CI y cierre).

Estado del repo al escribir (2026-12-27):

- `main` está 58 commits por delante de `origin/main`; el último push es del 2026-05-27.
- 32 archivos modificados y 5 sin seguimiento.
- 7 ramas locales de abril y mayo, 7 worktrees (4 con cambios sin commit) y 2 stashes de mayo.
- 37 migraciones TypeORM; ninguna crea el esquema (la más antigua ya altera tablas). 3 de ellas están sin commit.
- Sin `.github/`, sin configuración de Jest ni de ESLint, 2 archivos de prueba.
- No aplica la constitución hexagonal ni la estructura de libs Angular de `CLAUDE.md`; sí aplican secretos solo por entorno, migraciones reversibles y código limpio en lo nuevo.

## Alcance

**Entra:**

- Repositorio: un commit con los 37 archivos pendientes, subir `main`, etiqueta `v1.0-pre-integracion`, subir las 7 ramas locales como respaldo.
- Base de datos: migración baseline generada desde la base real en solo lectura, con los datos de referencia; archivo de las migraciones ya aplicadas; retiro de los scripts sueltos.
- Configuración: entornos sin devtunnels, PEN y es-PE, `defaultRestaurantId` solo en desarrollo, arranque que falla si falta un secreto, CORS por variable, `.env.example` limpio.
- Limpieza: `restaurant-new.entity.ts` y la ruta `subscribers/` del `data-source`.
- CI en GitHub Actions: build y pruebas de los dos proyectos y el baseline contra PostgreSQL 16 vacío.

**Fuera de alcance (otros specs):**

- Guard global, roles, Socket.IO, helmet, throttler, Swagger: SP-02.
- Mover la base al proyecto Supabase de la plataforma y copiar carta e insumos: SP-05.
- Eliminar `defaultRestaurantId` de los 17 archivos del frontend: SP-12.
- ESLint en cualquiera de los dos proyectos: spec posterior, sin número.
- Pruebas nuevas de dominio: SP-28.
- Escribir en la base actual del restaurante.
- Borrar ramas, worktrees o stashes.

## Base de código reutilizada

- `backend/src/data-source.ts` y los scripts `migration:run`, `migration:revert`, `migration:show` de `backend/package.json`: se conservan.
- `ConfigModule` global de `app.module.ts`: se le agrega la validación del entorno, no se reemplaza.
- Convenciones de la plataforma, sin compartir código: variable `ORIGENES_PERMITIDOS` (spec 17c) y arranque que nombra la variable que falta.

## Modelo de datos

No se crean tablas. La migración baseline recrea el esquema que ya existe.

Archivos nuevos en `backend/src/migrations/`:

```
1700000000000-baseline.ts        clase Baseline1700000000000
baseline/esquema.sql             pg_dump --schema-only de la base real
baseline/datos-referencia.sql    pg_dump --data-only de las tablas de referencia
```

- `up`: ejecuta `esquema.sql` y luego `datos-referencia.sql`.
- `down`: `DROP SCHEMA … CASCADE` de los esquemas del restaurante. No toca `public` ni las extensiones.
- Esquemas del restaurante: los que devuelva la base real fuera de los que administra Supabase (`auth`, `storage`, `realtime`, `extensions`, `graphql`, `graphql_public`, `vault`, `pgbouncer`, `supabase_*`, `net`, `cron`). Se esperan `app_auth`, `core`, `customers`, `delivery`, `employees`, `inventory`, `maestros`, `menu`, `orders`, `payments`, `pos`, `restaurant`. Los objetos propios que estén en `public` (tipos, funciones) entran; la tabla de control de TypeORM no.
- Extensiones: `CREATE EXTENSION IF NOT EXISTS` para `uuid-ossp` y `pg_trgm`, y las demás que el volcado muestre en uso.
- Tablas de referencia con datos: `maestros.categorias`, `maestros.valores` y `app_auth.roles`. Hoy las siembran migraciones que se archivan; sin ellas una base nueva no arranca.
- Volcado con `--no-owner --no-privileges`. Sin datos de usuarios, clientes ni ventas.

Una migración más, posterior al baseline, si la base real tiene `USD` como valor por defecto:

```
<marca de tiempo>-moneda-por-defecto-pen.ts
```

- `up`: `ALTER TABLE … ALTER COLUMN currency SET DEFAULT 'PEN'` en `payments.payments` y en `core.restaurants`.
- `down`: restaura `'USD'`.

Variables de entorno del backend tras el spec (`.env.example` lista solo estas):

| Variable | Obligatoria | Nota |
|---|---|---|
| `NODE_ENV`, `PORT` | No | |
| `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_DATABASE` | Sí | Sin valor por defecto en el código |
| `JWT_SECRET` | Sí | Hoy cae a `'defaultSecret'` |
| `JWT_EXPIRES_IN` | No | Conserva su valor por defecto |
| `ORIGENES_PERMITIDOS` | Sí | Lista separada por comas; reemplaza a `FRONTEND_URL` |
| `GOOGLE_OAUTH_CLIENT_ID` | No | |
| `DEFAULT_RESTAURANT_ID` | No | Sin valor en `.env.example`; solo para desarrollo |
| `SUPABASE_S3_BUCKET`, `SUPABASE_S3_ENDPOINT`, `SUPABASE_S3_REGION`, `SUPABASE_S3_ACCESS_KEY_ID`, `SUPABASE_S3_SECRET_ACCESS_KEY`, `SUPABASE_PUBLIC_URL` | Sí | Ya fallan con `getOrThrow`; hoy no están en `.env.example` |

Es la lista completa de lo que el código lee hoy (búsqueda de `process.env` y de `ConfigService` del 2026-12-27). Salen de `.env.example` las demás: `DB_TYPE`, `JWT_REFRESH_EXPIRES_IN`, `BCRYPT_ROUNDS`, `API_RATE_LIMIT` (vuelve en SP-02), `CORS_ORIGIN`, `SOCKET_PORT`, `UPLOAD_PATH`, `MAX_FILE_SIZE`, `DEFAULT_DELIVERY_*`, `PAYMENT_PROVIDER`, `SMTP_*`, `WHATSAPP_*`, `MICROSOFT_OAUTH_*`.

## Plan de implementación

Regla para todo el plan: `/spec-impl` se detiene y pide confirmación antes de cada `git push`. Nada se escribe en la base real.

1. **Commit de lo pendiente.** Revisar el diff de los 37 archivos buscando secretos (claves, contraseñas, cadenas de conexión); si aparece alguno, parar y avisar. Un solo commit en `main` con todo, incluidas las URLs de devtunnels.
2. **Respaldo y etiqueta.** Push de `main` (59 commits). Etiqueta anotada `v1.0-pre-integracion` sobre ese commit y push de la etiqueta. Push de las 7 ramas locales con su mismo nombre: `agents/component-separation-employees-menu`, `claude/hardcore-joliot`, `claude/nifty-curran-a8d082`, `claude/quirky-matsumoto-dde0f1`, `claude/thirsty-mccarthy-35e1b6`, `claude/thirsty-yalow`, `claude/vigilant-gauss`. No se tocan worktrees ni stashes.
3. **Rama de trabajo.** `cc/SP-01-linea-base` desde `main`. Todo lo que sigue va ahí y entra por PR.
4. **Volcado de la base real, solo lectura.** Con el cliente de la imagen `postgres` de Docker y la conexión de `backend/.env`:
   - `SELECT version()` para elegir la imagen: la versión de `pg_dump` debe ser igual o mayor que la del servidor.
   - Lista de esquemas y de extensiones en uso.
   - Contenido de la tabla de control de migraciones de TypeORM, por `SELECT` (no con `migration:show`, que crea la tabla si falta).
   - `pg_dump --schema-only --no-owner --no-privileges` de los esquemas del restaurante → `baseline/esquema.sql`.
   - `pg_dump --data-only` de las tres tablas de referencia → `baseline/datos-referencia.sql`.
   - Quitar del volcado lo que PostgreSQL 16 no acepte si el servidor es más nuevo (por ejemplo `SET transaction_timeout`).
5. **Migración baseline.** Crear `1700000000000-baseline.ts` con `up` y `down`. Mover a `backend/migrations-archivo/` las migraciones que la base real tiene registradas como ejecutadas. Las que no estén registradas se quedan en `src/migrations/` y corren después del baseline. Excluir `migrations-archivo/` de la compilación y agregar un `LEEME.md` de tres líneas que diga qué es.
6. **Migración de moneda por defecto**, solo si el volcado muestra `USD` como valor por defecto. Cambiar también los dos `data.currency || 'USD'` de `payment.entity.ts` y el `'USD'` del formulario de `restaurant.component.ts`.
7. **Retiro de scripts sueltos.** Para cada uno de `backend/check-*.js`, `backend/fix-*.js`, `backend/create_product_recipes.sql`, `backend/fix_employees_is_active.sql` y `backend/script/customers.sql`: confirmar contra `esquema.sql` que su efecto ya está en el esquema y borrarlo. Si alguno no está reflejado, no se borra y se anota en el PR.
8. **Limpieza de código.** Borrar `core/entities/restaurant-new.entity.ts` (ningún archivo la importa; TypeORM la carga por el glob). Quitar la línea `subscribers` de `data-source.ts`.
9. **Configuración del backend.**
   - Validación del entorno al arrancar en `ConfigModule.forRoot({ validate })`: si falta una variable obligatoria, el proceso termina con el nombre de la variable.
   - Quitar los valores por defecto de `JWT_SECRET` (`jwt.strategy.ts` y donde se firme el token) y de `DB_PASSWORD` (`app.module.ts`).
   - CORS de `main-nestjs.ts` desde `ORIGENES_PERMITIDOS`; fuera la lista fija y la URL de devtunnels.
   - `.env.example` según la tabla del modelo de datos.
10. **Configuración del frontend.**
    - `environment.ts`: `apiUrl` y `socketUrl` en `localhost:3000`, `currency: 'PEN'`, `defaultLanguage: 'es'`, `supportedLanguages: ['es']`, `appName: 'SazónPOS'`. Conserva `defaultRestaurantId`.
    - `environment.prod.ts`: lo mismo, con `defaultRestaurantId: ''` (la propiedad se mantiene para que compilen los 17 archivos que la leen).
    - `LOCALE_ID` y `registerLocaleData` de `es-ES` a `es-PE` (`app.config.ts`, `main.ts`).
    - El túnel para probar desde el celular pasa a un `environment.local.ts` sin seguimiento, con su configuración en `angular.json` y la entrada en `.gitignore`.
11. **Pruebas ejecutables.** Backend: configuración mínima de Jest con `ts-jest` en `package.json`; `npm test` corre `oauth.service.spec.ts`. Frontend: `ng test --watch=false --browsers=ChromeHeadless`; `app.component.spec.ts` se corrige o se reduce a «el componente se crea» si sus aserciones ya no valen. No se escriben pruebas nuevas.
12. **CI.** `.github/workflows/ci.yml`, en `push` a `main` y en cada PR:
    - `backend`: `npm ci`, `npm run build`, `npm test`.
    - `baseline`: servicio `postgres:16`; `migration:run` sobre la base vacía; `migration:show` sin pendientes; arranque del backend contra esa base y `GET /api/health` responde; `migration:revert` hasta el baseline y de nuevo `migration:run`.
    - `frontend`: `npm ci`, `npm run build`, pruebas en ChromeHeadless.
    - Versión de Node fijada en un `.nvmrc` que usan el CI y el `README.md`.
13. **Documentación.** En `README.md`: cómo levantar una base nueva con el baseline, la regla «ningún cambio de esquema fuera de una migración», rama `cc/<id>` por cambio y etiqueta al desplegar.
14. **PR y cierre.** PR de `cc/SP-01-linea-base` a `main` con el CI en verde. Al integrarlo, marcar SP-01 en `docs/roadmap-sazonpos.md` y en `docs/spec-context/sazonpos/README.md`, y registrar las horas reales.

### Verificación

- En local: `npm run build` y `npm test` en backend; `npm run build` y pruebas en frontend. Evidencia: la salida de cada comando.
- El baseline se verifica en el CI (paso 12). En local, con un contenedor `postgres:16` desechable si hace falta depurar.
- Humo manual con el backend y el frontend levantados contra la base actual: ingresar, abrir el piso del mozo, abrir la caja, ver la carta QR de una mesa. Si la app no levanta o no se pudo probar, se dice así en el cierre.

## Criterios de aceptación

- [x] `git status` limpio en `main` y `git rev-list --count origin/main..main` devuelve 0.
- [x] La etiqueta `v1.0-pre-integracion` existe en el remoto y apunta al commit que incluye los 37 archivos.
- [x] Las 7 ramas existen en el remoto con el mismo commit que en local.
- [x] Las ramas locales, los worktrees y los 2 stashes siguen intactos.
- [x] En PostgreSQL 16 vacío, `migration:run` termina sin error y `migration:show` no deja pendientes.
- [x] En esa base existen los esquemas del restaurante y las tablas `maestros.categorias`, `maestros.valores` y `app_auth.roles` tienen las mismas filas que la base real al momento del volcado.
- [x] `migration:revert` hasta el baseline y `migration:run` de nuevo dejan el mismo resultado.
- [x] El backend arranca contra la base creada con el baseline y `GET /api/health` responde 200.
- [x] No se ejecutó ninguna sentencia de escritura sobre la base real.
- [x] `backend/src/migrations/` contiene el baseline y solo las migraciones que la base real no tenía registradas.
- [x] No quedan `check-*.js`, `fix-*.js` ni `.sql` sueltos en `backend/`, salvo los anotados en el PR como no reflejados.
- [x] `restaurant-new.entity.ts` no existe y el backend arranca.
- [x] Sin `JWT_SECRET` o sin `DB_PASSWORD`, el backend no arranca y el mensaje nombra la variable.
- [x] `grep -r devtunnels` en `backend/src` y en `restaurant-frontend/src` no devuelve nada.
- [x] El UUID `b71a80e4-c4aa-47dc-8dfe-301e0c8c7b10` solo aparece en `environment.ts` y en `oauth.service.spec.ts`.
- [x] `grep -rn "'USD'"` en los dos `src/` no devuelve nada.
- [x] La app muestra los montos con formato de `es-PE`.
- [x] `.env.example` no contiene ninguna variable que el código no lea.
- [x] El CI corre en el PR y sus tres trabajos terminan en verde.
- [x] El humo manual pasa: ingreso, piso del mozo, caja y carta QR.
- [x] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`: nombres completos, sin números ni cadenas mágicas, funciones con una responsabilidad.

## Decisiones

| Decisión | Alternativa descartada | Motivo |
|---|---|---|
| Un solo commit con los 37 archivos, URLs de devtunnels incluidas; se limpian en la rama del spec | Commits por tema sin devtunnels | Decisión del usuario: es más rápido y la URL de un túnel no es un secreto |
| Ese commit va a `main` antes de etiquetar | Etiquetar el último commit existente | La línea base es el estado con el que el sistema funciona hoy, y ese estado incluye el WebSocket y el `@Public` sin commit |
| Se suben las 7 ramas y no se borra nada | Limpiar worktrees, ramas y stashes | Decisión del usuario. Borrar es irreversible y no aporta a la integración |
| Baseline desde un volcado de la base real | Generarlo desde las entidades TypeORM | El control de cambios señala que la base difiere de las entidades por correcciones manuales |
| La base actual no se escribe | Marcar el baseline en su tabla de migraciones | Se abandona en SP-05; el baseline solo corre en bases nuevas |
| Se archivan las migraciones ya aplicadas; las no aplicadas se quedan tras el baseline | Conservar las 37 y anteponer el baseline | No existe el estado previo a la primera migración en ningún archivo |
| Datos de referencia dentro del baseline | Solo esquema | Las siembras de `maestros` y de roles viven en las migraciones que se archivan |
| `pg_dump` con la imagen `postgres` de Docker | Supabase CLI; volcado hecho a mano | Decisión del usuario. Solo se usa el cliente; no se levanta una base local |
| `defaultRestaurantId` se queda en desarrollo y vacío en producción | Quitarlo de los 17 archivos | Decisión del usuario. Se rehace en SP-12; vacío compila y deja de apuntar a un restaurante fijo |
| CI con build, pruebas y baseline en PostgreSQL 16; sin ESLint | Agregar ESLint en modo aviso | Decisión del usuario. No hay configuración previa y son 63 000 líneas |
| Rama `cc/SP-01-linea-base` con PR; confirmación antes de cada push | Commits directos a `main` | Decisión del usuario. Es la regla del control de cambios y la de «nunca push sin pedido explícito» |
| `ORIGENES_PERMITIDOS` como nombre de variable | Mantener `FRONTEND_URL` | Mismo nombre que la plataforma: un solo criterio al desplegar juntos en SP-27 |

## Riesgos

| Riesgo | Mitigación |
|---|---|
| El servidor de la base real es más nuevo que PostgreSQL 16 y el volcado trae sintaxis que el 16 rechaza | Paso 4: se detecta la versión y se limpia el volcado; el CI lo prueba en 16, que es la versión de la plataforma |
| Alguna de las 3 migraciones sin commit no está aplicada en la base real | Paso 5: se decide por la tabla de control, no por suposición; las no aplicadas corren después del baseline |
| El volcado arrastra objetos de Supabase o de `public` que no son del restaurante | Lista explícita de esquemas; revisión del archivo antes del commit |
| `app.component.spec.ts` o la prueba de OAuth no pasan hoy | Paso 11: se corrigen lo justo para que el CI sea útil; si una prueba revela un defecto real, se anota y no se tapa |
| Los cambios sin commit de 4 worktrees y los 2 stashes siguen solo en disco | Fuera de alcance por decisión; queda dicho en el cierre del spec |
| El commit único mete en `main` algo a medio hacer | El humo manual del cierre se hace sobre ese estado; la etiqueta marca el punto de retorno |
| Quitar `FRONTEND_URL` rompe un entorno que ya la usa | No hay despliegues activos; el `README.md` y `.env.example` documentan el cambio |

## Lo que **no** entra en este spec

- Cualquier cambio de seguridad de CC-00 (SP-02), aunque el guard con `@Public` ya venga en el commit de lo pendiente.
- Renombrar esquemas, tablas o columnas.
- Subir Angular 19 o NestJS 11 de versión.
- Tocar `db_backup/` (no está versionado) o el bucket de Storage.
- Unificar los nombres de rol o tocar la administración de usuarios.
