# Staging: guía de armado, despliegue y evidencia (SPEC 21 · E-04)

Staging es una copia completa de la plataforma (base, api, worker y frontends) donde se prueba cada cambio antes de producción. Se despliega solo al integrar a `main` con el CI en verde (`.github/workflows/deploy-staging.yml`). Cierra el hito **H2** del plan («Plataforma R1 en staging con observabilidad») y hace verificable el punto «probada en staging» del DoD.

**Regla de oro:** ningún secreto (clave, token, contraseña, DSN, cadena de conexión) va en este documento, en el repo ni en un chat. Se pega directo en el panel donde se usa: GitHub, Railway o Vercel (regla 9 de `CLAUDE.md`). Aquí solo van URLs, nombres y evidencia.

## 0. Mapa: qué es cada pieza y por qué está

```
Navegador ──► Vercel (admin, consola) ──/v1──► Railway: api ──► Supabase staging (base + login)
                                                   │    └──────► Railway: Redis ◄── Railway: worker ──► Railway: clamav (red privada)
                                                   └── trazas, métricas, logs ──► Grafana Cloud
                                                   └── errores 500 ─────────────► Sentry
GitHub Actions ──► GHCR (imágenes) ──► Railway        GitHub Environment `staging` = secretos del pipeline
```

| Pieza | Para qué | Por qué esta | Costo |
| --- | --- | --- | --- |
| **Supabase staging** | Base de datos y login (Auth) propios de staging | Las migraciones y las pruebas no tocan dev. Un proyecto por ambiente (CLAUDE.md, PL-09). | Free (se pausa tras 7 días sin uso) |
| **Railway** | Corre la **api**, el **worker** y **Redis** | Son procesos que tienen que estar siempre encendidos (api, relay del outbox, tareas programadas); Vercel no los corre. El plan dejaba elegir entre Railway, Render y Fly.io; Railway da los tres en un solo proyecto. | Por uso (confirmar al contratar) |
| **ClamAV** (servicio `clamav` en Railway) | Antivirus de los archivos de TR-ARC (spec 34, TR-RNF-114) | El worker le envía cada archivo por TCP dentro de la red privada del proyecto; los archivos no salen de la infraestructura. Imagen oficial `clamav/clamav`. | Por uso: es el servicio que más RAM pide (3-4 GiB recomendados). Anotar el costo real al crearlo. |
| **Vercel** | Publica `plataforma-admin` y `plataforma-consola` | Son archivos estáticos: los sirve con HTTPS y reenvía `/v1` a la api, así que no hace falta CORS. | Free (Hobby) |
| **GHCR** (GitHub Container Registry) | Guarda las imágenes Docker de api y worker | Viene con GitHub: no hay cuenta ni nada que crear. El pipeline sube las imágenes y Railway las baja. | Gratis para paquetes públicos |
| **Grafana Cloud** | Recibe trazas, métricas y logs (E-03) | Muestra cuánto tarda cada solicitud (p95 de TR-RNF-001), sigue una operación de punta a punta por `trace_id` y alerta si el outbox se atrasa (TR-RNF-106). Lo pide el plan. | Free dentro de la cuota |
| **Sentry** | Recibe los errores 500 y los trabajos fallidos | Avisa del error con su contexto, sin buscarlo en los logs. Lo pide el plan (E-03). | Free dentro de la cuota |
| **GitHub Environment `staging`** | Guarda los secretos que usa el pipeline | Los secretos no van en el repo; Actions los usa sin mostrarlos. | Gratis |

Región: todo lo más cerca posible de Supabase dev, que está en **`us-west-2` (Oregon)**: Supabase staging en *West US (Oregon)*, Railway en *US West*, Grafana en *US*. Supabase staging quedó en **`us-east-2` (Ohio)** (pooler `aws-1-us-east-2`): mover Railway a *US East* baja la latencia api→base. No cambia nada funcional.

## 1. Supabase staging

**Enlace:** https://supabase.com/dashboard/projects → **New project**.

1. Antes de crearlo, confirma que tu organización admite otro proyecto Free: el plan Free permite 2 proyectos activos. Si no te deja, decides entre crear otra organización o pagar staging.
2. **Name:** `vitrina-staging`. **Region:** *West US (Oregon)*. **Database password:** genera una y guárdala en tu gestor de contraseñas (no aquí).
3. *Project Settings → API Keys*: copia la **publishable key** (`sb_publishable_…`), que **me la pasas** porque es pública, y la **secret key** (`sb_secret_…`), que **no me la pasas**: va en GitHub y en Railway.
4. Botón **Connect** (arriba) → *Connection string*:
   - **Transaction pooler** (puerto **6543**) → será `DATABASE_URL` en Railway (api y worker).
   - **Session pooler** (puerto **5432**) → será `DATABASE_MIGRATION_URL` en GitHub.
   Reemplaza `[YOUR-PASSWORD]` por la contraseña del punto 2.
5. Panel, ahora (no dependen de las migraciones), como en dev (`docs/ops/supabase-ambientes.md`):
   - *Project Settings → JWT Keys*: migrar a claves asimétricas, crear una **ECC (P-256)** y rotarla para que quede activa.
   - *Project Settings → Data API → Exposed schemas*: dejar solo `public`.
   - *Authentication → Sign In / Providers*: desactivar **Allow new users to sign up**.
   - *Authentication → Emails → SMTP Settings*: los mismos datos de Resend que en dev.
   - *Authentication → Emails → Templates*: pegar `supabase/templates/invite.html`, `magic-link.html` y `recovery.html` con los asuntos de dev.
   - *Authentication → Sessions/JWT*: expiración del JWT en **900** s.
6. Después del primer despliegue (paso 9 de esta guía), cuando ya corrieron las migraciones: *Authentication → Hooks → Custom Access Token* → tipo Postgres → `seg.custom_access_token_hook` → activar.
7. *Authentication → URL Configuration* (cuando tengas las URLs de Vercel, paso 4): **Site URL** = URL de admin; en **Redirect URLs**, `https://<admin>.vercel.app/**` y `https://<consola>.vercel.app/**`.

**Me pasas:** `project_ref`, URL (`https://<ref>.supabase.co`) y publishable key.

Si se pausa por 7 días sin uso: panel → proyecto → **Restore project** (tarda unos minutos) y luego *Actions → Deploy staging → Run workflow*.

## 2. Railway

**Enlace:** https://railway.com/new → **Empty Project**. **No lo conectes al repositorio de GitHub:** si lo conectas, Railway despliega solo en cada push, sin esperar las migraciones. El orden lo controla el pipeline.

1. Renombra el proyecto a `vitrina-staging` (*Settings → General*). En *Settings*, elige la región **US West**.
2. **Redis:** **+ Create → Database → Redis**. No requiere configuración.
3. **Servicio `api`:** **+ Create → Docker Image** → `ghcr.io/islozandev/portfolio-islozandev/api:staging`.
   - Renómbralo a **`api`**: el pipeline lo redespliega por ese nombre.
   - *Settings → Networking → Generate Domain* (puerto **3000**). Esa URL (`https://….up.railway.app`) **me la pasas**.
   - *Settings → Deploy → Healthcheck Path*: `/v1/salud`.
   - *Variables*: las de la tabla «Variables de Railway» (más abajo).
   - El primer intento de despliegue va a fallar porque la imagen todavía no existe: es normal, se arregla en el paso 8.
4. **Servicio `worker`:** igual, con `ghcr.io/islozandev/portfolio-islozandev/worker:staging`, nombre **`worker`**, **sin dominio** y sin healthcheck (no tiene HTTP).
5. **Token:** *Project Settings → Tokens → Create* (ambiente `production`, el único que trae Railway) → va como secreto `RAILWAY_TOKEN` en GitHub. No me lo pases.

**Me pasas:** la URL pública de `api`.

### 2.1 ClamAV (spec 34)

El worker analiza cada archivo de TR-ARC con ClamAV (`clamd`). Es un servicio aparte en el mismo proyecto: el worker le habla por TCP (puerto 3310), sin cifrado ni autenticación, así que **nunca lleva dominio público**. `deploy-staging.yml` no lo redespliega: la imagen no es del repo.

1. **Servicio `clamav`:** **+ Create → Docker Image** → `clamav/clamav:1.5` (etiqueta de versión menor fijada; nunca `latest`). Renómbralo a **`clamav`**: de ese nombre sale su DNS privado, `clamav.railway.internal`.
2. **Sin dominio:** no generes dominio en *Settings → Networking*. Solo se alcanza por la red privada.
3. **Límites** (*Variables* del servicio `clamav`). El entrypoint de la imagen escribe en `/etc/clamav/clamd.conf` cada variable `CLAMD_CONF_<Opción>`, así que no hace falta comando de inicio ni archivo montado:

   | Variable | Valor |
   | --- | --- |
   | `CLAMD_CONF_StreamMaxLength` | `30M` |
   | `CLAMD_CONF_MaxFileSize` | `30M` |
   | `CLAMD_CONF_MaxScanSize` | `30M` |

   El bucket admite 25 MB (`26214400` bytes). Con `StreamMaxLength` menor, clamd rechaza el flujo (`INSTREAM size limit exceeded`); un archivo mayor que `MaxFileSize` lo da por limpio **sin analizarlo**. Por eso van los tres juntos y por encima de 25 MB. No se activa `AlertExceedsMax`.
4. **Volumen de firmas:** en el servicio, **Attach Volume** con *Mount path* `/var/lib/clamav`. Sin volumen, cada redeploy arranca con las firmas que trae la imagen y `freshclam` las vuelve a bajar. Con el volumen vacío, el primer arranque descarga la base completa (unos minutos).
5. **RAM:** ClamAV recomienda 3 GiB como mínimo y 4 GiB como preferido: carga las firmas en memoria (más de 1 GiB) y al recargarlas tras una actualización usa el doble por un momento. Si Railway lo mata por memoria, clamd deja de responder una vez al día.
6. **Variables del worker** (servicio `worker`): `ARC_ANTIVIRUS=clamav`, `CLAMAV_HOST=${{clamav.RAILWAY_PRIVATE_DOMAIN}}` (queda `clamav.railway.internal`) y `CLAMAV_PORT=3310`. Luego redeploy del worker.
7. **Comprobar:** en los logs del worker, al arrancar, debe salir `Antivirus listo` con `motor: clamav`. Si sale `Antivirus no responde` con un código (`CONEXION`, `TIEMPO_AGOTADO`), clamd aún carga firmas o el nombre no resuelve: el worker arranca igual, los análisis fallan, se reintentan y el barrido cada 5 minutos los reencola. Después, las tres pruebas de «Evidencia» (EICAR, archivo limpio y 25 MB).

**Red privada:** en ambientes de Railway creados después del 16-10-2025 el nombre `clamav.railway.internal` resuelve a IPv4 e IPv6; en los anteriores, solo a IPv6. clamd escucha en los dos (`0.0.0.0:3310` y `:::3310`, comprobado en la imagen `1.5`), así que funciona en ambos casos.

**Volver a `eicar`:** si el costo de clamd no es asumible en staging, `ARC_ANTIVIRUS=eicar` en el worker y se apaga el servicio `clamav`. En producción no existe esa salida: con `APP_ENV=production` el worker no arranca con `eicar`.

**Producción (pendiente, plan de pase a producción):** replicar los pasos 1 a 6 en el proyecto de producción, con `APP_ENV=production` en el worker. Además: alerta por antigüedad de las firmas (`freshclam` sin poder descargar) y revisar el costo de RAM. ARC no se habilita en producción sin este servicio.

## 3. Grafana Cloud

**Enlace:** https://grafana.com/auth/sign-up/create-user (región **US**).

1. En el portal de Grafana Cloud: tu stack → **Connections → Add new connection → OpenTelemetry (OTLP)**.
2. Genera un token. Grafana muestra las variables listas para copiar:
   - `OTEL_EXPORTER_OTLP_ENDPOINT` = `https://otlp-gateway-prod-us-….grafana.net/otlp` → **me lo pasas** (no es secreto) y va en Railway.
   - `OTEL_EXPORTER_OTLP_HEADERS` = `Authorization=Basic%20<base64>` → secreto, solo en Railway (api y worker).
   Si Grafana no arma la cabecera, en PowerShell: `[Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("<instance_id>:<token>"))` y el valor queda `Authorization=Basic%20<resultado>`.
3. La alerta del outbox se crea después del primer despliegue, cuando lleguen métricas (paso 10 de esta guía).

## 4. Sentry

**Enlace:** https://sentry.io/signup/

1. Crea dos proyectos con plataforma **Node.js**: `vitrina-api` y `vitrina-worker`. Uno por servicio, para separar los errores de la api de los del worker.
2. En cada uno: *Project Settings → Client Keys (DSN)* → copia el DSN → `SENTRY_DSN` del servicio correspondiente en Railway. No me lo pases.

## 5. Vercel

**Enlace:** https://vercel.com (cuenta Hobby). Los proyectos se crean **sin Git**: el panel solo ofrece importar un repo, así que se crean con el CLI, desde PowerShell en la raíz del repo:

```powershell
npx vercel@65.12.1 login
npx vercel@65.12.1 project add vitrina-admin-staging
npx vercel@65.12.1 project add vitrina-consola-staging
```

1. **Token:** https://vercel.com/account/tokens → **Create** (alcance: tu cuenta o equipo) → secreto `VERCEL_TOKEN` en GitHub. No me lo pases.
2. **IDs** (no son secretos, van como variables en GitHub):
   - *Org/Team ID*: en una cuenta personal, *Account Settings → General → Vercel ID*; en un equipo, *Team Settings → General → Team ID* → `VERCEL_ORG_ID`.
   - *Project ID*: en cada proyecto, *Settings → General → Project ID* → `VERCEL_PROJECT_ID_ADMIN` y `VERCEL_PROJECT_ID_CONSOLA`.
3. **Dominio:** en cada proyecto, *Settings → Domains*. Por defecto es `<nombre-del-proyecto>.vercel.app`; anota el que figure.
4. *Settings → Deployment Protection*: que **no** proteja los despliegues de producción. El pipeline despliega con `--prod`, y la prueba de humo y los usuarios necesitan entrar sin login de Vercel.

**Me pasas:** las dos URLs (`https://….vercel.app`).

## 6. GitHub: Environment `staging`

**Enlace:** https://github.com/IsLozanDev/portfolio-islozandev/settings/environments → **New environment** → `staging`. En *Deployment branches and tags*: **Selected branches** → `main`. Luego agrega:

| Nombre | Tipo | Valor | Para qué |
| --- | --- | --- | --- |
| `DATABASE_MIGRATION_URL` | **Secret** | Session pooler 5432 de Supabase staging | Migraciones, manifiesto y siembra |
| `SUPABASE_SECRET_KEY` | **Secret** | `sb_secret_…` de staging | Siembra: invita al administrador |
| `RAILWAY_TOKEN` | **Secret** | Token de proyecto de Railway | Redeploy de api y worker |
| `VERCEL_TOKEN` | **Secret** | Token de Vercel | Despliegue de los frontends |
| `SUPABASE_URL` | Variable | `https://<ref>.supabase.co` | Siembra |
| `SEG_URL_INVITACION` | Variable | `https://<admin>.vercel.app/auth/invitacion` | Enlace del correo de invitación |
| `ORG_OPERADOR_RUC` | Variable | RUC de la empresa operadora (11 dígitos válidos) | Siembra del tenant operador |
| `STAGING_ADMIN_CORREO` | Variable | El correo dueño de la cuenta de Resend | Administrador de plataforma. Con `onboarding@resend.dev`, Resend solo entrega a ese correo. |
| `VERCEL_ORG_ID` | Variable | Org/Team ID de Vercel | Vercel |
| `VERCEL_PROJECT_ID_ADMIN` | Variable | Project ID de admin | Vercel |
| `VERCEL_PROJECT_ID_CONSOLA` | Variable | Project ID de consola | Vercel |
| `URL_API_STAGING` | Variable | URL de `api` en Railway (sin `/` final) | Prueba de humo |
| `URL_ADMIN_STAGING` | Variable | URL de admin en Vercel (sin `/` final) | Prueba de humo |
| `URL_CONSOLA_STAGING` | Variable | URL de consola en Vercel (sin `/` final) | Prueba de humo |

## Variables de Railway

Se cargan en *Variables* de cada servicio (botón **Raw Editor** para pegarlas juntas).

**`api` y `worker`:**

| Variable | Valor |
| --- | --- |
| `NODE_ENV` | `production` |
| `APP_ENV` | `staging` |
| `LOG_LEVEL` | `info` |
| `DATABASE_URL` | Transaction pooler **6543** de Supabase staging (secreto) |
| `REDIS_URL` | `${{Redis.REDIS_URL}}` (referencia al Redis del proyecto; Railway completa el valor) |
| `OBS_SAL_DOCUMENTO` | Secreto aleatorio, **el mismo en los dos**. Generarlo en PowerShell: `[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))` |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | Endpoint OTLP de Grafana |
| `OTEL_EXPORTER_OTLP_HEADERS` | `Authorization=Basic%20…` (secreto) |
| `OTEL_TRACES_SAMPLER` | `parentbased_traceidratio` |
| `OTEL_TRACES_SAMPLER_ARG` | `1.0` |
| `SENTRY_DSN` | DSN de `vitrina-api` en la api; DSN de `vitrina-worker` en el worker |
| `SUPABASE_URL` | `https://<ref>.supabase.co`. El worker la usa desde el spec 33: lee y borra objetos del bucket de TR-ARC. |
| `SUPABASE_SECRET_KEY` | `sb_secret_…` de staging (secreto; solo la api y el worker, regla 9) |

**Solo `api`:**

| Variable | Valor |
| --- | --- |
| `SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` de staging |
| `SEG_URL_INVITACION` | `https://<admin>.vercel.app/auth/invitacion` |
| `PORT` | `3000`: el mismo puerto que *Networking* le asigna al dominio público |
| `GEOCODIFICACION_CONTACTO` | Correo de contacto para el User-Agent de Nominatim (spec 84h). Sin él, «Ubicar en el mapa» responde 503 |

**Solo `worker`** (spec 34):

| Variable | Valor |
| --- | --- |
| `ARC_ANTIVIRUS` | `clamav` (sin definir es `eicar`, que solo detecta la cadena de prueba) |
| `CLAMAV_HOST` | `${{clamav.RAILWAY_PRIVATE_DOMAIN}}` (referencia al servicio `clamav`; queda `clamav.railway.internal`) |
| `CLAMAV_PORT` | `3310` |

**Solo `clamav`:** `CLAMD_CONF_StreamMaxLength`, `CLAMD_CONF_MaxFileSize` y `CLAMD_CONF_MaxScanSize` en `30M` (sección 2.1).

`ORIGENES_PERMITIDOS` queda sin definir, porque los frontends llegan por el rewrite de Vercel (mismo origen). El resto (`EVT_*`, `SOPORTE_*`, `AUD_*`, `ARC_BUCKET`, `ARC_*_CRON`, `CLAMAV_TIMEOUT_MS`, `CLAMAV_CONEXION_TIMEOUT_MS`, `ORG_TENANT_OPERADOR`) usa los valores por defecto.

## 7. Qué me pasas (todo público)

| Dato | Ejemplo | Dónde lo pongo |
| --- | --- | --- |
| `project_ref` y URL de Supabase staging | `abcd…` / `https://abcd….supabase.co` | `environment.staging.ts` de las dos apps y `supabase-ambientes.md` |
| Publishable key de staging | `sb_publishable_…` | `environment.staging.ts` |
| URL de `api` en Railway | `https://api-production-xxxx.up.railway.app` | `vercel.json` de las dos apps |
| URL de admin y de consola en Vercel | `https://vitrina-admin-staging.vercel.app` | `environment.staging.ts` (volver a la otra app) |
| Endpoint OTLP de Grafana | `https://otlp-gateway-prod-us-….grafana.net/otlp` | Este documento |

Con esos datos reemplazo los `PENDIENTE`. Mientras quede alguno, `deploy-staging.yml` se detiene en su primer job (`revisar`) y no despliega nada.

## 8. Primer despliegue

1. Tú: commit, push y merge a `main` del spec 21 con los `PENDIENTE` ya reemplazados.
2. El CI pasa → `deploy-staging.yml` construye y sube las imágenes a GHCR (job `imagenes`).
3. Tú: https://github.com/orgs/IsLozanDev/packages → paquetes `portfolio-islozandev/api` y `/worker` → *Package settings → Change visibility* → **Public**. Railway solo baja imágenes privadas en el plan Pro; la imagen no lleva secretos (verificado en el paso 6 del spec). Si la organización no lo permite: https://github.com/organizations/IsLozanDev/settings/packages.
4. Si el primer workflow falló en `desplegar` porque Railway no podía bajar la imagen: *Actions → Deploy staging → Re-run failed jobs*.
5. Tú, en Supabase: activar el hook de token (paso 1.6) y las URLs de redirección (paso 1.7).

## 9. Después del primer despliegue (lo hago contigo)

- Alerta de Grafana: `max(vitrina_outbox_edad_pendiente_seg_seconds) > 60` (Grafana Cloud agrega `_seconds` por la unidad `s` del gauge) durante 5 min, con aviso por correo. Se exporta a `docs/ops/grafana/alerta-outbox.json`.
- Verificación del spec 21 (paso 11) y evidencia abajo.

## Desplegar, revertir y reactivar

- **Desplegar:** merge a `main` con el CI en verde. A mano: *Actions → Deploy staging → Run workflow* sobre `main`.
- **Volver a la imagen anterior:** reetiquetar el `sha` anterior como `staging` y redesplegar, sin construir de nuevo:
  `docker buildx imagetools create -t ghcr.io/islozandev/portfolio-islozandev/api:staging ghcr.io/islozandev/portfolio-islozandev/api:<sha>` (igual con `worker`) y luego, con el token en la variable `RAILWAY_TOKEN`, `npx -y @railway/cli@5.71.0 redeploy --service api --yes` (y `worker`).
- **Revertir una migración:** con `DATABASE_MIGRATION_URL` de staging en `.env`, `pnpm db:down:supabase:remoto` (si la última fue de Supabase) o `pnpm db:down:remoto`. Revierte la última; se repite por cada una. Antes, volver a la imagen anterior.
- **Supabase pausado:** paso 1.

## Estado

| Pieza | URL | Estado |
| --- | --- | --- |
| Supabase staging | https://cswftpxqkuxgtzfmqhzl.supabase.co (ref `cswftpxqkuxgtzfmqhzl`) | Creado |
| Railway `api` | https://api-production-87e9a495.up.railway.app | Creado |
| Railway `worker` y Redis | — | Creado |
| Railway `clamav` (spec 34) | Sin dominio; `clamav.railway.internal:3310` | Creado (2026-12-08); el worker usa `motor: clamav` |
| Vercel admin | https://vitrina-admin-staging.vercel.app | Creado |
| Vercel consola | https://vitrina-consola-staging.vercel.app | Creado |
| Grafana Cloud | OTLP `https://otlp-gateway-prod-us-west-0.grafana.net/otlp` | Creado |
| Sentry | Proyectos `vitrina-api` y `vitrina-worker` | Creado |
| GitHub Environment `staging` | — | Creado |

## Evidencia

### 2026-11-15: HTTPS, humo y Supabase

- `Deploy staging` run `43750237866`: todos los jobs en verde, `humo` incluido.
- `GET` api `/v1/salud` 200 `application/json`; admin y consola `/v1/salud` 200 por el rewrite; raíz de admin y consola 200 `text/html`.
- JWKS de staging: `alg` ES256.
- Data API: `Accept-Profile: sync`, `seg` y `org` devuelven `PGRST106` (solo `public` expuesto).
- Ingreso: el administrador sembrado aceptó la invitación (reenviada: el enlace de Supabase vence en 1 h por defecto; *Email OTP Expiration* subido a 86400 s) y entró a `plataforma-admin`, que muestra Seguridad, Configuración y Organización.
- 2 réplicas de la api (Railway *Replicas* = 2): 50 `GET /v1/salud` → 200 x50; 50 `GET /v1/seg/mi-contexto` con sesión real → 200 x50. Sin errores.
- Apps en el navegador: `plataforma-consola` (Tenants, Catálogos, Feriados) y `plataforma-admin` (Roles) cargan con sesión; las llamadas `/v1/...` por el rewrite de Vercel responden 200 y la consola del navegador no tiene errores (solo el aviso de una extensión, `content_script_bundle`). Capturas: `consola-inicio.png`, `consola-devtools.png`, `admin-devtools.png`.
- Grafana Cloud: Tempo recibe trazas de `vitrina-api` (`grafana-trazas.png`); Prometheus muestra `vitrina_outbox_edad_pendiente_seg_seconds`, `vitrina_outbox_fallidos` y `vitrina_outbox_pendientes` del worker en 0 (`grafana-metricas-outbox.png`) y `http_server_request_duration_seconds` de la api, por código 200/401 (`grafana-metricas-http.png`). Sin `http_route`: lo pone la instrumentación de Nest, inactiva con Nest 12 (Riesgos del spec). Se dejan de trazar los envíos de Sentry, que salían como un `POST` suelto por minuto.
- Traza `543027892022e25544efd861e89ae918` (`GET`, 200, 1.47 s, 13 spans): raíz HTTP de `vitrina-api` con spans `pg-pool.connect`, `pg.query` (SELECT, START, COMMIT) e ioredis `get`/`set` (`grafana-traza-detalle.png`). Cada `pg.query` tarda ~51 ms: es la ida y vuelta Railway → Supabase Ohio; con 22 SELECT, explica casi todo el tiempo.
- Span raíz (`GET /v1/seg/roles`): lleva `tenant.id`, `sucursal.id` y `usuario.id`; sin correo, nombre ni encabezados de autorización o cookies (`grafana-span-raiz.png`). La instrumentación HTTP agrega por defecto `client.address` (IP) y `user_agent.original`.
- Log correlacionado: «Logs for this trace» trae en Loki la línea `request completed` de esa solicitud con `trace_id=543027892022e25544efd861e89ae918`, `req_ruta=/v1/seg/roles` y `res_estado=200` (`grafana-log-traza.png`). El `__error_details__` lo agrega el `| logfmt | json` de la consulta que arma Grafana, no el log.
- Sentry: 500 forzado renombrando `cat.feriado` unos segundos en staging (y devuelto a su nombre). El issue `VITRINA-API-2` (`QueryFailedError: relation "cat.feriado" does not exist`) llega con `environment=staging`, `trace_id=423654195ef84ed79235ccf70b827184` y la solicitud reducida a `GET /v1/feriados`, sin body, cookies ni `Authorization` (`sentry-error-500.png`). La IP que muestra Sentry la infiere su servidor del envío (no es la del usuario); se apaga en *Settings → Security & Privacy → Prevent Storing of IP Addresses*.
- Alerta «Outbox atrasado (staging)» (`grafana/alerta-outbox.json`): `max(vitrina_outbox_edad_pendiente_seg_seconds{deployment_environment_name="staging"}) > 60`, 5 min, *No data* = *Alerting* (la métrica la publica el worker; Grafana Cloud le agrega `_seconds` por la unidad). Con el worker removido en Railway y un evento publicado, disparó (correo *Firing* 2026-11-15 23:18:50 UTC, `grafana_state_reason=NoData`); al volver el worker, la métrica regresó en 0 y llegó el *Resolved* (A=0); la regla queda en *Normal* (`grafana-alerta-firing.png`, `grafana-alerta-resolved.png`, `grafana-alerta-normal.png`). Probado el camino «worker caído»; el umbral `> 60` con el worker vivo queda solo en la definición. Una primera versión de la regla usaba el nombre sin `_seconds` y siempre veía *No data*.

Capturas en `.playwright-mcp/evidencia-staging/` (local, fuera del repo).

### Spec 34: ClamAV en staging (2026-12-08)

Cargas por la API con la sesión del administrador sembrado, `entidad_tipo = HUMO_STAGING` (quedan como datos de prueba):

- [x] Log del worker al arrancar: `Antivirus listo`, `motor: clamav`.
- [x] TR-CA-201: `eicar.txt` (68 B, `ADJUNTO_SOPORTE`, archivo `01a2545b-722b-753c-adde-29ff1dc86af2`) → `CUARENTENA` en 7,6 s; `archivo.en_cuarentena` en `sync.outbox` con `firma = Eicar-Test-Signature`; la descarga responde 409 `ARCHIVO_NO_DISPONIBLE`. Log `arc.antivirus.analisis`: `INFECTADO`, `duracion_ms` 39. Que el objeto sigue en Storage no se comprobó.
- [x] `limpio.pdf` (193 B, `DOCUMENTO`) → `DISPONIBLE` con `archivo.disponible`; `LIMPIO`, `duracion_ms` 40; la descarga emite la URL firmada.
- [x] `grande-25mb.pdf` (`26214400` bytes, `DOCUMENTO`) → `DISPONIBLE` sin `TAMANO_EXCEDIDO`; subida a Storage 12,4 s; `LIMPIO`, `duracion_ms` 928.
- [x] RAM: 1,01 GB estable (límite 4 GB). Costo: Railway no lo desglosa por servicio; a su tarifa de memoria (~USD 10 por GB al mes) son unos USD 10 al mes. Confirmar con la primera factura completa.

### 2026-12-08: puesta al día con main y humos reales

**Despliegue.** `Deploy staging` run `47997400125` (main `68d97cf`, PR #85) aplicó en staging 40 migraciones de `db/` (de `01l_per_busqueda` a `02r_fe_tipo_cambio`), 2 de `supabase/` y el manifiesto PLAT 1.46.0. La siembra no tuvo cambios.

Tropiezos, ya resueltos:
- **`pg_trgm` en `public`.** En staging se había activado desde el panel en el esquema `public`. `CREATE EXTENSION IF NOT EXISTS … WITH SCHEMA extensions` no la mueve, así que `01l_per_busqueda` falló con `operator class "extensions.gin_trgm_ops" does not exist` y se revirtió sola, porque cada migración va en su transacción. Se movió con `alter extension pg_trgm set schema extensions;` y el job `migrar` se relanzó. Antes de crear un ambiente nuevo hay que revisar `pg_extension`.
- **Worker sin `SUPABASE_URL` ni `SUPABASE_SECRET_KEY`.** Desde el spec 33 el worker lee Storage y sin ellas no arranca (`Variables de entorno inválidas … invalid_type`). Van como referencias a la api: `${{api.SUPABASE_URL}}` y `${{api.SUPABASE_SECRET_KEY}}`. El humo del pipeline no lo detectó, porque solo prueba la api.
- **Worker sin `RESEND_API_KEY` ni `NOT_REMITENTE`.** El envío falló con `ProveedorNoConfiguradoError` y el mensaje quedó `ENCOLADO`. Las variables compartidas del worker (Resend, remitente, sal, clave del enlace y claves maestras) van ahora como referencias `${{api.…}}`.

**Humos:**
- [x] ClamAV: sección «Spec 34: ClamAV en staging».
- [x] Correo (spec 42) y preferencias (spec 46): sección 18 de `supabase-ambientes.md`.
- [x] Catálogos oficiales: los 13 CSV `APLICADA`, más el `UPDATE` de `AFECTACION_IGV` (sección 17 de `supabase-ambientes.md`).
- [x] Emisor `SUNAT` en la beta: `VERIFICADO` en la empresa del tenant operador (sección 20 de `supabase-ambientes.md`).
- [ ] Ingreso con Google: `authorize?provider=google` responde 400 porque el proveedor no está activado en Supabase staging.
- [ ] Dominio verificado en Resend: hoy sale desde `onboarding@resend.dev`, que solo entrega al dueño de la cuenta.

**Corregido en el repo** (rama `cierre-staging`):
- El humo del pipeline revisa el worker: lee el log de su último deployment y falla con «Variables de entorno inválidas».
- `db/` y `supabase/` son proyectos de Nx (`db` y `supabase-migraciones`) de los que depende `migrar`: un cambio en sus SQL corre `migrar:test` en el CI.
- `afectacion_igv.csv` trae `grupo` y `oneroso`, y el importador los exige (`docs/datos-oficiales/FUENTES.md`). En un ambiente nuevo ya no hay que repetir el `UPDATE` de `01u`.
- Manifiesto PLAT 1.47.0: `PLAT_PROPIETARIO` suma los siete `plat.persona.*`. Antes ningún rol predefinido los tenía y el propietario no veía «Personas».

En la ventana de Chromium que controla Playwright, «Elegir archivo» no abre el diálogo: lo intercepta el MCP. El archivo se carga con `browser_file_upload` o `setInputFiles`, y solo desde una ruta dentro del repo, como `.playwright-mcp/`.

### Spec 34: referencia local

Referencia medida en local el 2026-11-18 con `clamav/clamav:1.5` (ClamAV 1.5.4) en Docker y los tres límites en `30M`: clamd responde `PONG` a los ~16 s de arrancar el contenedor con las firmas de la imagen; usa ~1,0 GiB de RAM en reposo; analiza 25 MB en ~4 s; con 31 MB responde `INSTREAM size limit exceeded` y el adaptador lanza `TAMANO_EXCEDIDO`. No reemplaza la prueba en staging.
