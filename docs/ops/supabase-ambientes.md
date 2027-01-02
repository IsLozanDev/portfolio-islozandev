# Supabase: ambientes y checklist (SPEC 02 · F-04)

Un proyecto Supabase por ambiente: `dev`, `staging` (spec 21, ver `docs/ops/staging.md`) y `prod`. Este documento guarda datos no secretos y la evidencia de cada paso manual. **Ninguna clave, contraseña ni API key va aquí ni en el repo** (regla 9 de `CLAUDE.md`); viven en `.env` (local) y en el panel de Supabase.

## Ambientes

| Ambiente | `project_ref` | URL | Estado |
| --- | --- | --- | --- |
| dev | `ebkwqvuynccawujsaedh` | `https://ebkwqvuynccawujsaedh.supabase.co` | Creado |
| staging | `cswftpxqkuxgtzfmqhzl` | `https://cswftpxqkuxgtzfmqhzl.supabase.co` | Creado (Free; spec 21) |
| prod | _(pendiente)_ | _(pendiente)_ | Por crear (plan Pro y respaldos: P-01, sprint 11) |

## Conexiones (dev)

Host del pooler: `aws-1-us-west-2.pooler.supabase.com`, usuario `postgres.<project_ref>`, base `postgres`.

| Uso | Variable | Conexión |
| --- | --- | --- |
| Aplicación (`apps/api`) | `DATABASE_URL` | Transaction pooler, puerto 6543. `set_config('app.tenant_id', ..., true)` vive dentro de la transacción, que es la unidad que el pooler asigna a una conexión. |
| Migraciones (`pnpm db:up:remoto`, `db:down:remoto`) | `DATABASE_MIGRATION_URL` | Directa (`db.<project_ref>.supabase.co:5432`, solo IPv6 salvo add-on IPv4) o session pooler, puerto 5432. En modo transacción fallan los DDL con `PREPARE` y los bloqueos de sesión. |

Dev corre PostgreSQL 17; compose y CI usan 16 (regla 6). Una migración que dependa de algo exclusivo de 17 solo se vería en dev.

## Checklist por ambiente

Marcar cada paso al terminarlo y llenar la evidencia. Los pasos de panel no se pueden automatizar ni correr en CI sin credenciales.

### 1. Claves de firma JWT asimétricas (ES256)

- [ ] Panel: *Project Settings → JWT Keys*: migrar a claves asimétricas, crear una clave ECC (P-256) y rotar para que sea la activa; revocar la clave heredada cuando no queden sesiones.
- [x] (dev) `curl {SUPABASE_URL}/auth/v1/.well-known/jwks.json` devuelve una clave con `kty = EC`, `crv = P-256` y `alg = ES256`.
- [x] (staging) El JWKS de `cswftpxqkuxgtzfmqhzl` devuelve `alg = ES256` (2026-11-15).

### 2. Data API sin esquemas de plataforma

- [ ] Panel: *Project Settings → Data API → Exposed schemas*: dejar solo `public` (o ninguno). Ni `seg`, `org`, `sync` ni los siguientes.
- [x] (dev) `curl -H "apikey: {PUBLISHABLE_KEY}" -H "Accept-Profile: sync" {SUPABASE_URL}/rest/v1/outbox?limit=1` responde `406 PGRST106` ("Only the following schemas are exposed: public, graphql_public"). El `GET /rest/v1/` solo admite secret key, por eso no sirve para esta prueba.
- [x] (staging) `Accept-Profile: sync`, `seg` y `org` responden `PGRST106` ("Only the following schemas are exposed: public"), 2026-11-15.
- [x] (dev) Tras aplicar la migración: `has_schema_privilege('anon', 'sync', 'USAGE')` y `has_schema_privilege('authenticated', 'sync', 'USAGE')` devuelven `false` (consulta de solo lectura por el MCP).

### 3. SMTP propio con Resend

- [ ] Panel: *Authentication → Emails → SMTP Settings*: host `smtp.resend.com`, puerto `465`, usuario `resend`, contraseña = API key de Resend (rotada, nunca la pegada en un chat), remitente y nombre.
- [ ] Remitente: `onboarding@resend.dev` solo entrega a la dirección de la cuenta propietaria de Resend. Para invitar a otras personas hay que verificar un dominio en Resend y cambiar el remitente.
- [x] (staging) SMTP de Resend configurado: la invitación del administrador sembrado llegó por Resend (2026-11-15).

### 4. Plantillas de correo en español

- [ ] Panel: *Authentication → Emails → Templates*: pegar el contenido de `supabase/templates/invite.html`, `recovery.html` y `confirmation.html` con los asuntos de `supabase/config.toml`.
- [ ] Una invitación enviada desde *Authentication → Users → Invite user* llega por Resend con la plantilla en español.
- [x] (staging) La invitación llegó con la plantilla en español («Te invitaron a Vitrina») y el enlace a `/auth/invitacion`. El enlace de Supabase vence en 1 h por defecto: *Email OTP Expiration* subido a 86400 s.

### 5. Migración del outbox

- [x] (dev) `pnpm db:up:remoto` imprime el host de destino y aplica `01e_sync_outbox.sql`.
- [x] (dev) Por el MCP: `list_tables` de `sync` muestra `outbox` con RLS activa y `get_advisors` no reporta tablas sin RLS.
- [x] (dev) `pnpm db:down:remoto` y luego `pnpm db:up:remoto` terminan con 0 (solo en dev).

### 6. Login de prueba (hito H0, solo dev)

- [x] (dev) Crear un usuario de prueba en *Authentication → Users → Add user* con clave y correo confirmado.
- [x] (dev) `POST {SUPABASE_URL}/auth/v1/token?grant_type=password` con la publishable key devuelve un `access_token`.
- [x] (dev) La cabecera del token (`node -e "console.log(JSON.parse(Buffer.from(process.argv[1].split('.')[0],'base64url')))" <token>`) dice `alg: ES256` y su `kid` aparece en el JWKS.

### 7. Rol de conexión de la aplicación

- [ ] (dev: la conexión `postgres` tiene `BYPASSRLS = true`, ver evidencia) Anotar con qué rol se conecta la aplicación y si tiene `BYPASSRLS`. En Supabase el rol `postgres` es dueño de las tablas; `FORCE ROW LEVEL SECURITY` no lo frena si tiene ese atributo. La corrección (rol de aplicación sin `BYPASSRLS`) se cierra en el spec 03 junto con `01a_org.sql`.

### 8. Secretos

- [ ] `git grep -nE "sb_secret|re_[A-Za-z0-9]{8}|eyJ[A-Za-z0-9_-]{10}"` no devuelve resultados.
- [ ] `.env` está en `.gitignore` y `.env.example` no trae valores secretos.
- [ ] La contraseña de la base y la API key de Resend que circularon en el chat se rotaron.

#### Bóveda de secretos (SPEC 41)

Los secretos de los tenants (credenciales del PSE, `.pfx` y su clave, llaves de pasarela) viven en `sec.secreto` cifrados con AES-256-GCM bajo la clave de datos de cada tenant (`sec.clave_tenant`), y esa clave va envuelta por la clave maestra. Las claves maestras solo existen en el entorno de `apps/api` y `apps/worker` (`SEC_CLAVES_MAESTRAS`, `SEC_CLAVE_ACTIVA`); **sin la clave maestra no hay forma de leer ningún secreto**. En `production` las dos variables son obligatorias: sin ellas, con una clave que no es de 32 bytes o con la activa fuera de la lista, api y worker no arrancan.

Alta de la primera clave (por ambiente):
1. `corepack pnpm secretos:clave 1` imprime `1:<base64>`. No escribe archivos.
2. Guardarla en el gestor de contraseñas del equipo y en el panel del proveedor de despliegue **antes** de usarla.
3. `SEC_CLAVES_MAESTRAS=1:<base64>` y `SEC_CLAVE_ACTIVA=1` en api y worker (en local, en `.env`, fuera del repo).

Rotación de la clave maestra, sin interrupción (durante todo el proceso se lee con cualquier versión configurada):
1. `corepack pnpm secretos:clave <N>` con la versión siguiente; guardarla como en el alta.
2. Agregarla a la lista en api **y** worker, sin cambiar la activa (`1:<vieja>;2:<nueva>`), y desplegar los dos.
3. Activarla (`SEC_CLAVE_ACTIVA=2`) y desplegar los dos con la misma lista: las claves nuevas ya se envuelven con la 2.
4. `corepack pnpm secretos:reenvolver` (`:remoto` contra Supabase): re-envuelve las claves de datos de todos los tenants con la activa; los secretos no se tocan. Termina en 0 si no quedan pendientes.
5. `corepack pnpm secretos:reenvolver --verificar` debe informar `0` pendientes. Si no, `ClaveMaestraDesconocidaError` en el log dice qué versión falta: volver a agregarla y repetir el paso 4.
6. Recién entonces quitar la versión vieja de la lista en api y worker, y desplegar.

- [ ] (dev) `01n_sec.sql` aplicada; `sec` fuera de la Data API y `get_advisors` sin alertas nuevas.
- [ ] (dev) Clave maestra de dev generada y guardada fuera del repo; api y worker locales arrancan con ella.
- [ ] (staging, prod) Clave maestra propia por ambiente, guardada en el gestor y en el panel antes del primer despliegue.

### 9. Esquema seg, espejo y hook de token (SPEC 04)

Orden: primero `db/` y luego `supabase/migrations`; para revertir, al revés (`db:down:supabase:remoto` antes que `db:down:remoto`). `supabase/migrations` necesita `org`, `seg` y `auth`: no corre contra el compose local.

- [x] (dev) `pnpm db:up:remoto` aplica `01b_seg.sql` y `pnpm db:up:supabase:remoto` aplica `20261102000000_seg_supabase_auth.sql`.
- [x] (dev) Panel: *Authentication → Hooks → Custom Access Token*, tipo Postgres, `seg.custom_access_token_hook`, activado.
- [x] (staging) Hook `seg.custom_access_token_hook` activado; el administrador sembrado ingresa a admin y consola con su `tenant_id`.
- [x] (dev) Panel: *Authentication → Sign In / Providers*: *Allow new users to sign up* desactivado.
- [x] (dev) Un usuario creado en el panel aparece en `seg.usuario` con el mismo id y correo en minúsculas.
- [x] (dev) Su token trae `tipo_usuario` y `tenant_id = null`; con una membresía `ACTIVO` en un tenant `ACTIVO`, trae ese `tenant_id`. Datos de prueba borrados.
- [ ] (prod) Mismas migraciones y configuración del panel cuando exista el proyecto.

### 10. Verificador JWKS, guard y MFA (SPEC 05)

La API verifica el token con el JWKS de `{SUPABASE_URL}/auth/v1/.well-known/jwks.json` (solo ES256) y exige `aal2` con un factor de 15 min como máximo en rutas con `@RequiereMfa()`. Variables: `SUPABASE_URL`, `SEG_MFA_MAX_EDAD_SEG` (por defecto 900).

- [ ] (dev) Panel: JWT expiry en 900 s. Hoy un token real trae `exp - iat = 3600`.
- [x] (dev) MFA TOTP habilitado para enrolar y verificar (viene así por defecto; el humo enroló y verificó).
- [ ] (dev) Anotar los rate limits de Auth vigentes (*Authentication → Rate Limits*).
- [x] (dev) Humo con token real contra `GET /v1/seg/sesion` (aal1, token alterado, TOTP, aal2). Factor de prueba borrado.
- [ ] (dev) Revocar la llave legacy HS256 en el panel. La API ya rechaza HS256 aunque Supabase lo emita.
- [ ] (prod) Misma configuración cuando exista el proyecto.

Brechas de RNF que Supabase Auth no cubre tal cual:

| RNF | Pide | Qué hay | Motivo |
| --- | --- | --- | --- |
| TR-RNF-009 | Bloqueo tras 5 intentos fallidos | Rate limits de Auth por IP | Supabase Auth no bloquea la cuenta por intentos. Un bloqueo propio sería otro spec. |
| TR-RNF-014 | Expiración por inactividad (30 min) | Tokens de 900 s; inactividad en el cliente (spec 13) | El timebox y la inactividad de sesión del servidor son de plan Pro. |

### 11. Autorización: manifiesto, permisos efectivos y mi-contexto (SPEC 06)

Orden: `pnpm db:up:remoto` (aplica `01b_seg_autorizacion.sql`) y luego `pnpm manifiesto:aplicar:remoto libs/plataforma/seguridad/manifiesto/plat.manifiesto.json`. La API necesita `REDIS_URL`. Para el humo con la API local, `SUPABASE_URL` tiene que ser la de dev.

- [x] (dev) `01b_seg_autorizacion.sql` aplicada y manifiesto PLAT 1.0.0 en `seg.manifiesto_aplicado`.
- [x] (dev) Humo de `GET /v1/seg/mi-contexto` con token real: `sin_accesos = true` sin asignaciones; permisos y menú tras una asignación `TENANT`. Datos de prueba borrados.
- [ ] (dev) Rotar la secret key `sb_secret_j5xz…`: se pegó en el chat el 2026-10-21.
- [ ] (prod) Mismas migraciones y manifiesto cuando exista el proyecto.

### 12. Páginas /auth, enlaces de correo y Google (SPEC 14)

La app `plataforma-admin` corre en `http://127.0.0.1:4200` (no `localhost`: la cookie es del host). Los correos llevan `token_hash` y la página destino llama a `verifyOtp`, porque el cliente es PKCE y `{{ .ConfirmationURL }}` entrega la sesión en el fragmento (`#access_token`), que PKCE no acepta.

| Plantilla (panel) | Archivo | Asunto | Enlace |
| --- | --- | --- | --- |
| Invite user | `supabase/templates/invite.html` | Te invitaron a Vitrina | `{{ .RedirectTo }}&token_hash=…&type=invite` (`RedirectTo` ya trae `?token=`) |
| Magic Link | `supabase/templates/magic-link.html` | Tu enlace de acceso a Vitrina | `{{ .RedirectTo }}&token_hash=…&type=email` (solo la invitación a quien ya tiene cuenta) |
| Reset Password | `supabase/templates/recovery.html` | Recupera tu clave de Vitrina | `{{ .RedirectTo }}?token_hash=…&type=recovery` (`RedirectTo` = origen + `/auth/nueva-clave`) |

Si otro flujo empieza a usar el enlace mágico (`signInWithOtp`), hay que revisar la plantilla: hoy asume que `RedirectTo` ya trae query.

- [x] (dev) Google Cloud: pantalla de consentimiento externa en modo prueba, con el correo de prueba en «Usuarios de prueba»; cliente OAuth «Aplicación web» con la URI de redirección `https://ebkwqvuynccawujsaedh.supabase.co/auth/v1/callback`. Client ID y secret solo en el panel de Supabase.
- [x] (dev) Panel: *Authentication → URL Configuration*: Site URL `http://127.0.0.1:4200` y Redirect URLs `http://127.0.0.1:4200/**`.
- [x] (dev) Panel: *Authentication → Sign In / Providers → Google* activado con client ID y secret.
- [x] (dev) Panel: *Authentication → Emails → Templates*: pegar `invite.html`, `magic-link.html` y `recovery.html` con los asuntos de la tabla.
- [x] (dev) Usuarios de prueba: el dueño de Resend (operador `plataforma`, ya existente) y `+sinaccesos` (clave, correo confirmado, sin asignaciones) para TR-CA-046.
- [x] (dev) Verificación en navegador: ver las filas de SPEC 14 en «Evidencia».
- [ ] (dev) Microsoft (Azure/Entra ID): pendiente. El botón existe y usa `azure`; falta la app de proveedor y activarlo.
- [ ] (prod) Site URL, Redirect URLs, plantillas y proveedores con el dominio de producción.

Google con el registro abierto desactivado: solo ingresan correos que ya existen en Supabase; la identidad `google` se vincula sola al usuario con ese correo verificado. Un correo desconocido vuelve a `/auth/callback` con error.

### 13. Ingreso por la API, bitácora de ingresos y exportación (SPEC 18b)

El ingreso con contraseña y el MFA pasan por `POST /v1/seg/auth/ingresar` y `POST /v1/seg/auth/mfa/verificar`, que llaman a GoTrue con la publishable key. Variable nueva de la API: `SUPABASE_PUBLISHABLE_KEY`. Orden: `pnpm db:up:remoto` (aplica `01b_seg_tipos_ingreso.sql`) y luego el manifiesto PLAT 1.8.0.

- [x] (dev) `01b_seg_tipos_ingreso.sql` aplicada; manifiesto PLAT 1.8.0 con `plat.seguridad.bitacora_exportar` (TENANT, sensible) en `PLAT_PROPIETARIO` y `PLAT_ADMIN_SEGURIDAD`.
- [ ] (dev) Panel *Authentication → Rate Limits*: revisar «Sign-ups and sign-ins». Todos los ingresos salen ahora desde la IP de la API, así que ese límite se reparte entre todos los usuarios (riesgo del spec). El bloqueo por correo+IP e IP en Redis cubre la fuerza bruta; si el límite del panel se queda corto, subirlo.
- [ ] (dev) Comprobar si GoTrue toma la IP del cliente de `X-Forwarded-For` para su límite. No verificado: el humo salió todo desde `127.0.0.1`.
- [ ] (prod) Migración, manifiesto, variable y límites de Auth cuando exista el proyecto.

### 14. Catálogos (SPEC 19a)

Esquema `cat` con catálogos globales, mixtos y del tenant; escrituras de globales por funciones `SECURITY DEFINER` de `cat_editor`, solo desde el tenant operador. Sin variables nuevas: la caché de ítems usa el mismo `REDIS_URL`. Orden: `pnpm db:up:remoto` (aplica `01f_cat.sql` con la semilla de 4 catálogos) y luego el manifiesto PLAT 1.9.0.

- [x] (dev) `01f_cat.sql` aplicada; manifiesto PLAT 1.9.0 con los 5 `plat.catalogo.*` (`gestionar` e `item_gestionar` sensibles) en `PLAT_PROPIETARIO` y 3 en `PLAT_ADMIN_CONFIGURACION`.
- [x] (dev) `cat` fuera de la Data API y `get_advisors` sin alertas de RLS.
- [ ] (dev) Humo del 403 `OPERADOR_REQUERIDO` con aal2 desde un tenant cliente: necesita el TOTP del usuario.
- [ ] (prod) Migración y manifiesto cuando exista el proyecto.

### 15. Importador de tablas oficiales (SPEC 19b)

Tabla `cat.importacion` y funciones de aplicación `SECURITY DEFINER` de `cat_editor`. Los 5 catálogos oficiales nuevos nacen vacíos. La API encola en BullMQ (`cat-importaciones`) y el worker aplica en una sola transacción; el avance va por Redis pub/sub y SSE. Sin variables nuevas: usa el mismo `REDIS_URL`.

Orden:
1. `pnpm db:up:remoto` (aplica `01f_cat_importacion.sql`).
2. `pnpm manifiesto:aplicar:remoto libs/plataforma/seguridad/manifiesto/plat.manifiesto.json` (PLAT 1.10.0).
3. Importar los 7 CSV de `docs/datos-oficiales/` con la API y el worker.

- [x] (dev) `01f_cat_importacion.sql` aplicada; manifiesto PLAT 1.10.0 con `plat.catalogo.importar` (sensible) en `PLAT_PROPIETARIO`.
- [x] (dev) `cat.importacion` fuera de la Data API y `get_advisors` sin alertas nuevas.
- [x] (dev) Las 7 tablas oficiales importadas; tiempo de CIE-10 registrado.
- [ ] (prod) Migración, manifiesto e importación cuando exista el proyecto.

### 16. Feriados y calendario (SPEC 19c)

Tabla `cat.feriado` (GLOBAL, TENANT y SUCURSAL) con la semilla de 18 feriados nacionales de Perú 2026-2027, funciones `cat.fechas_feriado`, `cat.feriado_choca` e `cat.items_administracion` (`SECURITY INVOKER`) y `cat.guardar_feriado_global` y `cat.eliminar_feriado_global` (`SECURITY DEFINER` de `cat_editor`). `CalendarioPort` lee las fechas sin caché. Sin variables nuevas.

Orden:
1. `pnpm db:up:remoto` (aplica `01f_cat_feriado.sql`).
2. `pnpm manifiesto:aplicar:remoto libs/plataforma/seguridad/manifiesto/plat.manifiesto.json` (PLAT 1.11.0).

Tarea anual del operador: la semilla trae Semana Santa solo hasta 2027. Cada año se cargan desde la consola (19d) el Jueves y el Viernes Santo del año siguiente; sin ellos, el cálculo de días hábiles los cuenta como hábiles.

- [x] (dev) `01f_cat_feriado.sql` aplicada; manifiesto PLAT 1.11.0 con `plat.feriado.gestionar` (TENANT, no sensible) en `PLAT_PROPIETARIO` y `PLAT_ADMIN_CONFIGURACION`, y `plat.calendario.sabado_habil` (BOOLEANO, `true`, hasta SUCURSAL).
- [x] (dev) `cat.feriado` fuera de la Data API y `get_advisors` sin alertas nuevas.
- [x] (dev) Prueba de humo: TR-CA-075 da 2026-10-12 y el dato de prueba se borró.
- [ ] (dev) Humo por HTTP con un token real de `plat.feriado.gestionar` (el de dev se hizo con los casos de uso de la lib; la capa HTTP está cubierta con supertest).
- [ ] (prod) Migración y manifiesto cuando exista el proyecto.

### 17. Tablas SUNAT de facturación electrónica (SPEC 48)

Seis definiciones GLOBAL nuevas y vacías (`TRIBUTO`, `TIPO_NOTA_CREDITO`, `TIPO_NOTA_DEBITO`, `TIPO_PRECIO`, `TIPO_OPERACION`, `LEYENDA`) y nueve CSV por importar: los seis nuevos y la regeneración de `TIPO_COMPROBANTE`, `TIPO_DOC_IDENTIDAD` y `AFECTACION_IGV`. Sin manifiesto ni variables nuevas. Versión oficial, filas y efecto previsto de cada tabla: `docs/datos-oficiales/FUENTES.md`.

Orden:
1. Por el MCP, antes de migrar: `SELECT codigo FROM cat.catalogo WHERE codigo IN ('TRIBUTO', 'TIPO_NOTA_CREDITO', 'TIPO_NOTA_DEBITO', 'TIPO_PRECIO', 'TIPO_OPERACION', 'LEYENDA')` no devuelve filas. Si devuelve alguna, `ON CONFLICT DO NOTHING` no la pisa y hay que resolverla a mano.
2. `corepack pnpm db:up:remoto` (aplica solo `01f_cat_tablas_fe.sql`, aunque `01g` a `01m` ya estén aplicadas). Por el MCP: las seis definiciones en versión 1 y sin ítems.
3. Con la API y el worker locales contra dev y un token `aal2` con `plat.catalogo.importar`, por cada tabla de la lista de abajo, con `fecha_vigencia` igual al día de la carga:
   - `POST /v1/catalogos/{codigo}/importaciones` (multipart: `archivo`, `version_oficial`, `fecha_vigencia`) responde 201 con el resumen, el `id` y la `version` de la importación;
   - revisar el resumen contra «Efecto previsto al importar en dev» de `FUENTES.md` (filas, altas, cambios y bajas); en `TIPO_DOC_IDENTIDAD`, que no haya bajas y que `DNI`, `CE`, `RUC` y `PASAPORTE` salgan solo como cambio;
   - `POST /v1/catalogos/importaciones/{id}/aplicar` con `{"version": <version de la previsualización>}` responde 202; `GET /v1/catalogos/importaciones/{id}` termina en `APLICADA` y la versión del catálogo sube en 1.
4. Por el MCP, tras importar 06: el ítem `DNI` conserva `id`, `vigente_desde` y las claves `longitud` y `regex` de `atributos`. Registrar una persona con DNI.
5. `validarItem` (o `GET` del ítem) para `TRIBUTO` `1000` (con `nombre_tributo` `IGV` y `codigo_internacional` `VAT`), `TIPO_NOTA_CREDITO` `01`, `TIPO_NOTA_DEBITO` `01`, `TIPO_PRECIO` `01`, `TIPO_OPERACION` `0101` y `LEYENDA` `1000`: válidos; `TRIBUTO` `1234`: no válido.
6. Anotar en «Evidencia» altas, cambios y bajas por tabla.

| `codigo` | Archivo | `version_oficial` |
| --- | --- | --- |
| `TIPO_COMPROBANTE` | `tipo_comprobante.csv` | `RS-000048-2026` |
| `TRIBUTO` | `tributo.csv` | `RS-244-2019` |
| `TIPO_DOC_IDENTIDAD` | `tipo_doc_identidad.csv` | `RS-123-2022` |
| `AFECTACION_IGV` | `afectacion_igv.csv` | `RS-013-2019` |
| `TIPO_NOTA_CREDITO` | `tipo_nota_credito.csv` | `RS-165-2021` |
| `TIPO_NOTA_DEBITO` | `tipo_nota_debito.csv` | `RS-000048-2026` |
| `TIPO_PRECIO` | `tipo_precio.csv` | `RS-013-2019` |
| `TIPO_OPERACION` | `tipo_operacion.csv` | `RS-000048-2026` |
| `LEYENDA` | `leyenda.csv` | `RS-013-2019` |

- [ ] (dev) `01f_cat_tablas_fe.sql` aplicada; las seis definiciones en versión 1 y sin ítems.
- [ ] (dev) Los nueve CSV importados, cada uno en una importación `APLICADA` que sube la versión de su catálogo en 1; altas, cambios y bajas por tabla anotados en «Evidencia».
- [ ] (dev) El DNI conserva `id`, vigencia, `longitud` y `regex`; registrar una persona con DNI sigue funcionando.
- [ ] (dev) `validarItem('TRIBUTO', '1000')` responde válido con `nombre_tributo` y `codigo_internacional`.
- [x] (dev, 2027-01-02) Importar `TIPO_COMPROBANTE`, `TIPO_NOTA_DEBITO` y `TIPO_OPERACION` con la RS 000048-2026. Los CSV se regeneraron el 2027-01-02 (SP-20).
- [ ] (staging) Lo mismo (SP-27).
- [ ] (prod) Lo mismo (SP-29).
- [x] (staging, 2026-12-08) Los 13 CSV de `docs/datos-oficiales` importados desde la sesión del operador (con MFA) con `fecha_vigencia` 2026-12-08: las 13 importaciones `APLICADA`, sin filas inválidas ni bajas. `TIPO_COMPROBANTE` y `TIPO_DOC_IDENTIDAD`: 4 cambios cada uno (los ítems sembrados) y el resto altas. Después se aplicó a mano el `UPDATE` de la sección 6 de `01u_fe_comprobante.sql`: esa migración corrió con `AFECTACION_IGV` vacío y el CSV no trae `grupo` ni `oneroso`. Los 19 ítems quedaron con los dos atributos.
- [ ] (prod) Migración e importación según el plan de pase. `afectacion_igv.csv` ya trae `grupo` y `oneroso` (desde el 2026-12-08): no hace falta el `UPDATE`.

### 18. Notificaciones por correo con Resend (SPEC 42)

TR-NOT envía el correo transaccional por la API de Resend (no por el SMTP de Auth de la sección 3) desde la cola `not-envios` del worker, y recibe los estados en `POST /v1/notificaciones/webhooks/resend`, firmado con Svix.

- **API key propia de TR-NOT**, distinta de la del SMTP de Auth: en Resend, *API Keys → Create*, permiso *Sending access*. Va en `RESEND_API_KEY` de la api y del worker (regla 9), nunca en el repo.
- **Remitente** en `NOT_REMITENTE` (`"Vitrina <no-responder@dominio>"`). Sin dominio verificado solo sirve `onboarding@resend.dev` y solo entrega a la dirección de la cuenta propietaria: el humo de dev va a esa dirección. **Dominio verificado en Resend es requisito de staging** (registros SPF, DKIM y DMARC en el DNS).
- **Webhook**: en Resend, *Webhooks → Add endpoint* con la URL pública de la API (`https://<api>/v1/notificaciones/webhooks/resend`) y los eventos `email.sent`, `email.delivered`, `email.opened`, `email.bounced` y `email.complained`. El *signing secret* (`whsec_...`) va en `RESEND_WEBHOOK_SECRET` de la api. Una API local no recibe el webhook: se registra contra staging.
- **Sal del destino** en `NOT_SAL_DESTINO` (al menos 32 caracteres, la misma en api y worker): los logs y `ntf.contacto_invalido` solo llevan el hash del correo. Cambiarla deja sin efecto los contactos inválidos ya marcados.
- **Enlace de preferencias (spec 46)**: `NOT_CLAVE_ENLACE_PREFERENCIAS` (al menos 32 caracteres) firma el enlace de bajas del pie de cada correo, y `NOT_URL_PREFERENCIAS` es la URL base de `plataforma-admin` (`https://<admin>`; el enlace abre `/preferencias`). Las dos, iguales en api y worker. Rotar la clave invalida todos los enlaces ya enviados. En dev, sin ellas, el correo sale sin pie y queda la advertencia `not.pie_preferencias_sin_configurar`.
- En `production` las seis (Resend, remitente, sal y las dos del enlace) son obligatorias: sin ellas api y worker no arrancan. En dev arrancan; el envío falla con `PROVEEDOR_NO_CONFIGURADO` (el mensaje queda `ENCOLADO`) y el webhook responde 503.
- **Avisos de plataforma (spec 44)**: el worker manda `SUSCRIPCION_POR_VENCER`, `TENANT_SUSPENDIDO` y `SOPORTE_SOLICITADO` a los propietarios del tenant (membresía activa y `PLAT_PROPIETARIO` vigente), y `INTEGRIDAD_ROTA` a `NOT_CORREO_OPERACION` (opcional, también en producción: vacía, el aviso se omite con una advertencia `not.aviso.sin_destinatarios`). Las plantillas base las siembra `01s_not_avisos_plataforma.sql`.
- Límite de tasa: `LIMITE_ENVIOS` (2 por segundo) en el Worker de BullMQ; si la cuenta tiene otro, se cambia la constante. Un 429 se reintenta.

Orden:
1. `corepack pnpm db:up:remoto` (aplica `01o_not.sql`). Por el MCP: esquema `ntf` con sus cuatro tablas y la plantilla base `PRUEBA_CORREO`.
2. Con `RESEND_API_KEY` y `NOT_REMITENTE` en `.env`, el worker local contra dev (`nx serve worker`) y Redis arriba: `corepack pnpm notificaciones:probar:remoto --tenant <uuid> --correo <dueño de la cuenta de Resend>`. Imprime el id del mensaje y `ENVIADO` antes de 30 s.

- [ ] (dev) `01o_not.sql` aplicada; `PRUEBA_CORREO` visible desde cualquier tenant.
- [x] (dev) Humo: `notificaciones:probar:remoto` entrega el correo al dueño de la cuenta y el mensaje queda `ENVIADO` con `id_externo`.
- [x] (staging, 2026-12-08) Webhook registrado contra la api de staging. `notificaciones:probar:remoto` (worker de staging despachando) llevó el mensaje `01a25484-1693-74e7-8c04-ff34142db848` a `ENVIADO` y el `email.delivered` de Resend lo dejó `ENTREGADO` en 1 s.
- [x] (staging, 2026-12-08) Pie de preferencias (spec 46), en el tenant operador: con la clave del enlace, la URL y la sal de la api en el entorno del CLI, el correo llegó con el enlace. «Dejar de recibir promociones» registró la baja `PROMOCIONAL`, y un transaccional enviado después llegó `ENTREGADO`. La baja `CANAL` (el siguiente envío queda `DESCARTADO`) no se prueba en el tenant operador: es permanente y cortaría las alertas a `NOT_CORREO_OPERACION`. Va en un tenant de prueba.
- [ ] (staging) Dominio verificado y remitente propio: hoy usa `onboarding@resend.dev`, que solo entrega al dueño de la cuenta de Resend.
- [x] (staging, 2026-12-08) Las variables en api y worker. En el worker van como referencias a la api (`${{api.RESEND_API_KEY}}`, `${{api.NOT_REMITENTE}}`, sal, clave del enlace y claves maestras), así quedan iguales en los dos. Sin `RESEND_API_KEY` o `NOT_REMITENTE` en el worker, el envío falla con `ProveedorNoConfiguradoError` y el mensaje queda `ENCOLADO` para siempre (la cola agota sus reintentos).
- [ ] (prod) Las variables en el panel de despliegue de api y worker.
- [x] (dev) `01s_not_avisos_plataforma.sql` aplicada; las cuatro plantillas de avisos visibles desde cualquier tenant.
- [x] (staging, 2026-12-08) `NOT_CORREO_OPERACION` en el worker (correo dueño de la cuenta de Resend).
- [ ] (prod) `NOT_CORREO_OPERACION` en el worker con la dirección de operación. Desde el spec 63 es obligatoria: sin ella no salen las alertas de plazo de incidentes (24, 40 y 48 h).

### 19. Facturación electrónica: prueba en beta y producción (SPEC 50)

El emisor de cada empresa (spec 49) se verifica con una boleta de prueba que el worker envía al PSE desde la cola `fe-pruebas` (`POST /v1/fe/emisores/{empresaId}/prueba`) y pasa a producción con `POST /v1/fe/emisores/{empresaId}/produccion`. El token del PSE va en la bóveda (`fe.credencial`); la ruta del proveedor (`url_proveedor`) no es secreta y debe ser de un dominio de `dominios_permitidos` del ítem de `PROVEEDOR_FE`.

| Variable (api y worker) | dev | staging | prod |
| --- | --- | --- | --- |
| `FE_SIMULADO_PERMITIDO` | `true` | `false` | `false` |
| `FE_PRODUCCION_PERMITIDA` | `false` | `false` | `true` |

- Por defecto las dos son `false`. CI usa el simulador con `FE_SIMULADO_PERMITIDO=true`.
- **Cuenta demo de Nubefact** (manual JSON de Nubefact, «Conseguir una cuenta demo»): registrarse en `https://www.nubefact.com/register`, entrar a *API (Integración)* y copiar la RUTA (`https://api.nubefact.com/api/v1/<id>`) y el TOKEN; si la opción no está activa, pedirla con un ticket en `ayuda.nubefact.com`. La RUTA va en `url_proveedor` del `PUT` del emisor y el TOKEN en `clave` (va a la bóveda). La serie de prueba es el atributo `serie_prueba` del ítem `NUBEFACT` (`BBB1` en la semilla, la de boletas de las cuentas demo; `B001` da código 21). Si la cuenta usa otra serie, se corrige en el catálogo, sin tocar código.
- **Envío a SUNAT:** Nubefact registra la boleta al instante y la envía a SUNAT al día siguiente, según su política; mientras tanto responde `aceptada_por_sunat: false` sin código. En beta eso basta para dar la prueba por `ACEPTADA` (descripción «Registrado por el PSE; SUNAT aún no responde»): comprueba ruta, token y formato. El resultado de SUNAT de cada comprobante se sigue en el spec 51.
- Un cliente revendedor (`https://<cuenta>.pse.pe` o `api.pse.pe`) necesita su dominio en `dominios_permitidos` del ítem `NUBEFACT`.

Orden:
1. `corepack pnpm db:up:remoto` (aplica `01r_fe_prueba.sql`). Por el MCP: columnas nuevas de `fe.emisor`, ítem `NUBEFACT` en `PROVEEDOR_FE` y `serie_prueba`/`dominios_permitidos` en `SIMULADO`.
2. Con la API y el worker locales contra dev, `FE_SIMULADO_PERMITIDO=true` y una sesión `aal2` con `plat.fe.configurar`: `PUT` del emisor con `SIMULADO` y `url_proveedor` `https://simulador.invalid/...` (más su `.pfx`), `POST .../prueba` (202), `GET` hasta `VERIFICADO` y `POST .../produccion` → 409 `PROVEEDOR_SIMULADO_EN_PRODUCCION`.
3. Con la cuenta demo de Nubefact: `PUT` con `NUBEFACT`, la RUTA y el TOKEN; `POST .../prueba`; la prueba queda `ACEPTADA` con `serie_prueba` y el siguiente correlativo.

- [x] (dev) `01r_fe_prueba.sql` aplicada.
- [x] (dev) Humo con `SIMULADO`: `VERIFICADO` y producción rechazada.
- [x] (dev) Humo con la cuenta demo de Nubefact: prueba `ACEPTADA`.
- [ ] Regenerar el TOKEN de la cuenta demo de Nubefact (se compartió por chat el 2026-11-23).
- [x] (staging, 2026-12-08) Las dos variables en `false` en api y worker.
- [ ] (prod) Las dos variables en el panel de despliegue de api y worker, según la tabla.

### 20. Facturación electrónica: SUNAT directo (SPEC 51c)

Ítem `SUNAT` de `PROVEEDOR_FE` (SEE-Del Contribuyente): el worker firma el UBL con el `.pfx` del emisor y lo envía con `sendBill` al billService de SUNAT. La URL es fija por ambiente (`url_beta` y `url_produccion` del ítem): el `PUT` del emisor va sin `url_proveedor`. `usuario_proveedor` es el usuario secundario SOL en mayúsculas y **sin** el RUC (el adaptador lo antepone); `clave` es la clave SOL (va a la bóveda). La empresa necesita domicilio fiscal y ubigeo, y la sucursal principal su anexo SUNAT, porque el UBL se arma en casa. Sin variables nuevas.

- **Beta:** el usuario `MODDATOS` con la clave `moddatos` (públicos de SUNAT) y el RUC de la empresa. La beta acepta un `.pfx` autofirmado con ese RUC: no hace falta trámite. Serie de prueba `BP01` (`serie_prueba` del ítem).
- **Producción, por cada cliente:** certificado digital vigente de una entidad acreditada (la beta no lo valida; producción sí), alta como emisor electrónico en SOL (SEE-Del Contribuyente) y un usuario secundario SOL con el perfil de envío por servicio web (sin él, SUNAT responde 0111 y la prueba queda `RECHAZADA`). El pase, paso a paso, está en la sección 45.
- **Revisar un `.pfx` antes de cargarlo:** definir `FE_CERTIFICADO_CLAVE` en la terminal y correr `corepack pnpm fe:certificado:revisar <ruta> <RUC>`. No usa la base ni la red, y no muestra la clave.
- **Quién emite:** con `FE_PRODUCCION_PERMITIDA=true` solo emite un emisor en `PRODUCCION` (SP-20). En dev y staging también emite uno `VERIFICADO`, a la beta.
- Errores de credencial (0102 a 0106, 0111 a 0113, 0154) dan `CREDENCIAL_INVALIDA` (spec 52; antes `RECHAZADO`) para no reintentar con una clave mala; la prueba del emisor los registra como `RECHAZADA`. 0109 y las demás excepciones técnicas se reintentan.

Orden:
1. `corepack pnpm db:up:remoto` (aplica `01v_fe_sunat_directo.sql`). Por el MCP: ítem `SUNAT` en `PROVEEDOR_FE` con sus atributos.
2. Con la API y el worker locales contra dev, en una empresa con domicilio fiscal, ubigeo y sucursal principal con anexo: `PUT` del emisor con `SUNAT`, `MODDATOS` y `moddatos`; carga del `.pfx` autofirmado; `POST .../prueba` (202) y `GET` hasta `VERIFICADO`.
3. `FE_HUMO_SUNAT_BETA=1` con `FE_HUMO_RUC`, `FE_HUMO_PFX` (ruta) y `FE_HUMO_PFX_CLAVE` en el entorno local: `npx jest test/sunat-beta.humo.spec.ts` en `libs/plataforma/comprobantes` envía una factura y una boleta a la beta.

- [x] (dev) `01v_fe_sunat_directo.sql` aplicada.
- [x] (dev) Prueba del emisor `SUNAT` en la beta real: `ACEPTADA` y `VERIFICADO`.
- [x] (dev) Humo `FE_HUMO_SUNAT_BETA=1`: factura y boleta aceptadas con CDR.
- [x] (staging, 2026-12-08) Prueba del emisor `SUNAT` en la beta real desde `plataforma-admin`, en la empresa del tenant operador (RUC `20601078326`). Se cargaron el domicilio fiscal y el ubigeo, `MODDATOS`/`moddatos` y un `.pfx` autofirmado con ese RUC (vence el 2027-12-08). Prueba n.º 1 `ACEPTADA` y emisor `VERIFICADO`, en beta. Producción no se tocó.

### 21. Facturación electrónica: envío de comprobantes y CDR (SPEC 52)

Cada `cpe.emitido` pasa por el consumidor `fe-envios-encolado` a la cola BullMQ `fe-envios` (`jobId` = comprobante, 3 intentos con espera exponencial desde 5 s). El worker envía con el adaptador del emisor (`SUNAT` o `SIMULADO`; `NUBEFACT` todavía no envía comprobantes reales), guarda el XML firmado y el CDR (ZIP de SUNAT) en TR-ARC con categoría `CPE_XML` y entidad `FE_COMPROBANTE`, deja el comprobante `ACEPTADO`, `ACEPTADO_CON_OBSERVACIONES` o `RECHAZADO` y publica `cpe.aceptado` o `cpe.rechazado`. Cada intento queda en `fe.envio`. Sin variables nuevas: usa `REDIS_URL`, la bóveda y el bucket de ARC del worker.

- **Validez tributaria:** los comprobantes de un emisor `VERIFICADO` van a la beta de SUNAT y no tienen validez; solo los de un emisor en `PRODUCCION` la tienen.
- **Se quedan `PENDIENTE_ENVIO`** (los retoma el spec 56): un `ERROR_TECNICO` en el tercer intento, una `CREDENCIAL_INVALIDA` (log `fe.envio.credencial_invalida`) y los `NO_ENVIADO` por configuración (log `fe.envio.no_enviado`, con el motivo en `fe.envio.codigo`).
- **Estado primero, archivo después:** si ARC falla tres veces, el estado y el evento se registran con el `archivo_id` en `null` y el log `fe.envio.archivo_no_guardado`; el comprobante no se reenvía.
- Las boletas en modo `RESUMEN` no se envían aquí (spec 55).
- Los archivos `SISTEMA` de ARC (`arc.archivo.origen`, migración `01w`) no pasan por el antivirus ni tienen `creado_por`.

Orden:
1. `corepack pnpm db:up:remoto` (aplica `01w_arc_carga_sistema.sql` y `01x_fe_envio.sql`).
2. Con la API y el worker locales contra dev, con el emisor `SUNAT` `VERIFICADO` del humo del 51c: `POST /v1/fe/comprobantes` de una factura y una boleta y `GET /v1/fe/comprobantes/{id}` hasta que `respuesta` traiga `xml_archivo_id` y `cdr_archivo_id`.

- [x] (dev) `01w_arc_carga_sistema.sql` y `01x_fe_envio.sql` aplicadas.
- [x] (dev) Factura y boleta del tenant `humo-51c` enviadas por el worker local a la beta: `ACEPTADO` con XML y CDR en ARC (emitidas con el puerto en proceso, ver Evidencia).

### 22. Facturación electrónica: resumen diario y comunicación de baja (SPEC 55)

Las boletas y sus notas en modo `RESUMEN` las informa el worker en un resumen diario (`RC-AAAAMMDD-n`) con `sendSummary` y la consulta del ticket con `getStatus`, desde la cola `fe-resumenes`. El barrido corre cada `FE_RESUMEN_CADA_MS` (900 000 por defecto) y arma el resumen de los emisores cuya `plat.fe.resumen_hora` (Lima, `23:00` por defecto, por empresa) ya pasó. La baja (`POST /v1/fe/comprobantes/{id}/baja`, `plat.fe.baja`, aal2) de una factura va por comunicación de baja (`RA-AAAAMMDD-n`) al instante; la de una boleta entra al siguiente resumen con `ANULAR`. Plazo por `plat.fe.plazo_baja_dias` (7).

- Un resumen rechazado deja sus boletas en `PENDIENTE_ENVIO` y no vuelven a entrar solas a otro resumen: el reenvío es de los specs 57 y 58. El aviso `FE_RESUMEN_RECHAZADO` va a los propietarios del tenant.
- Nubefact responde `NO_SOPORTADO`: el resumen o la baja queda `RECHAZADO` con `SIN_RC_RA`.

Orden:
1. `corepack pnpm db:up:remoto` (aplica `02j_fe_resumen_baja.sql` y `02k_not_aviso_resumen_baja.sql`).
2. `pnpm manifiesto:aplicar:remoto libs/plataforma/seguridad/manifiesto/plat.manifiesto.json` (PLAT 1.38.0).
3. Humo con el worker local (`FE_RESUMEN_CADA_MS=60000`) en el tenant `humo-51c`, con `plat.fe.resumen_hora` en `00:00` para su empresa.

- [x] (dev) `02j` y `02k` aplicadas; manifiesto PLAT 1.38.0.
- [x] (dev) Humo en la beta real: resumen con dos boletas aceptado; resumen con una NC de boleta y la baja de una boleta aceptado (`ANULADO`); baja de una factura por RA aceptada (`ANULADO`). Ver Evidencia.

### 23. Reportes: definiciones y ejecución síncrona (SPEC 80)

Esquemas `rep` (definiciones, global, sin `tenant_id`) y `rep_plat` (vistas con `security_invoker = true`). El CLI del manifiesto registra las definiciones de `reportes` después de seg y cfg; una definición inválida, o una vista sin `tenant_id` o sin `security_invoker`, hace fallar el CLI sin registrar ninguna. Sin variables nuevas.

Orden:
1. `corepack pnpm db:up:remoto` (aplica `02l_rep.sql`).
2. `pnpm manifiesto:aplicar:remoto …` (PLAT 1.38.0): crea `plat.comprobantes_emitidos`.

- [x] (dev) `02l_rep.sql` aplicada; reporte `plat.comprobantes_emitidos` activo; segunda aplicación del manifiesto con 0 cambios.
- [ ] (dev) Humo por HTTP de `/v1/rep/reportes` con un token real y medición de TR-RNF-125 (página con 10 000 filas en el filtro, menos de 10 s).
- [ ] (prod) Migración y manifiesto cuando exista el proyecto.

### 24. Contrato de base de datos para SazónPOS (SPEC SP-04)

El backend de SazónPOS se conecta con el rol `sazonpos_app`, que solo ejecuta las 9 funciones de `contrato_rest`. La migración lo crea sin login; se activa a mano en cada ambiente. Funciones, errores, activación y rotación: `docs/ops/contrato-bd-producto.md`. Sin variables nuevas en este repo: la cadena de conexión vive en el entorno del backend del restaurante.

Orden:
1. `corepack pnpm db:up:remoto` (aplica `02z_contrato_rest.sql`).
2. Activar `sazonpos_app` con `\password` y `LOGIN`, según la guía. La contraseña no pasa por el repo ni por el chat.
3. Humo por el pooler (puerto 6543, usuario `sazonpos_app.<project_ref>`) con el tenant `humo-14`. Las escrituras van en una transacción que termina en `ROLLBACK`: `sync.outbox` y `aud.evento_auditoria` no admiten borrado.

- [x] (dev) `02z_contrato_rest.sql` aplicada; asesores de seguridad sin avisos nuevos.
- [x] (dev) `sazonpos_app` con login y humo por el pooler. Falta un `siguiente_numero` con éxito: `humo-14` no tiene series internas. Ver Evidencia.
- [ ] (staging) Migración y activación del rol (SP-27).
- [ ] (prod) Migración y activación del rol (SP-29).

### 25. Esquemas de SazónPOS en la base compartida (SPEC SP-05)

Los 12 esquemas del restaurante (`app_auth`, `core`, `customers`, `delivery`, `employees`, `inventory`, `maestros`, `menu`, `orders`, `payments`, `pos` y `restaurant`) viven en el mismo proyecto que la plataforma. Los crea y los cambia el repo `project-restaurant` con sus migraciones TypeORM, no `db/`. Su control de migraciones es `public.migrations`, cerrada con RLS y sin privilegios. Sin variables nuevas en este repo.

Orden, desde `backend/` de `project-restaurant` (variables en su `.env.example`):
1. Guardar el certificado raíz de Supabase (Project Settings → Database → SSL Configuration) y apuntar `DB_CA_CERT` a él. Es el mismo para todos los proyectos.
2. `npm run migration:run`, con `postgres` por el session pooler (5432).
3. `npm run datos:copiar -- --restaurante <uuid> --simular` y, revisados los conteos, sin `--simular`.

**`migration:revert` sobre el baseline borra los 12 esquemas con sus datos.** No se ejecuta en una base compartida.

- [x] (dev) Migraciones aplicadas; asesores de seguridad con un solo aviso nuevo, el esperado de `public.migrations` (RLS sin políticas).
- [ ] (staging) Migraciones y copia, tras limpiar los esquemas viejos del restaurante (SP-27).
- [ ] (prod) Migraciones y copia (SP-29).

### 26. El restaurante es una sucursal (SPEC SP-06)

Las tablas del restaurante tienen llaves foráneas a `org.sucursal` y `org.unidad_operativa`. Eso fija el orden en los dos sentidos. Sin variables nuevas en este repo.

Para aplicar:
1. `pnpm db:up:remoto` en este repo: crea `03a_contrato_rest_organizacion.sql`.
2. En la consola de plataforma, el tenant con suscripción REST y, en su sucursal, una unidad `CAJA` por terminal físico.
3. En `backend/` de `project-restaurant`, `npm run migration:run`. Con restaurantes ya cargados que no sean sucursales, falla con `23503`: hay que volver a copiarlos.
4. `npm run datos:copiar -- --restaurante <uuid origen> --sucursal <uuid> --caja TERM-001=<uuid unidad> --simular` y, revisados los conteos, sin `--simular`.

Para revertir `01a_org.sql` o el esquema `org`, primero se revierten las migraciones del restaurante.

- [x] (dev) Contrato, tenant, migración y copia.
- [ ] (staging) Lo mismo (SP-27).
- [ ] (prod) Lo mismo (SP-29 y SP-30).

### 27. El backend de SazónPOS usa la sesión de la plataforma (SPEC SP-07)

El backend verifica los tokens de Supabase Auth y lee los roles con `contrato_rest.roles_usuario`. Sin esa función, toda petición con sesión falla: el contrato va siempre antes que el backend.

Para aplicar:
1. `pnpm db:up:remoto` en este repo: crea `03b_contrato_rest_roles.sql`.
2. En la consola de plataforma, cada usuario del restaurante con un rol `REST_*` predefinido en su sucursal.
3. En el entorno del backend de `project-restaurant`, `SUPABASE_URL` con la URL del proyecto. Sale `JWT_SECRET`. No lleva la secret key.
4. En `backend/` de `project-restaurant`, `npm run migration:run`: borra las credenciales y las asignaciones de rol locales. No se recuperan al revertir.
5. Desplegar el backend.

Para revertir `03b`, primero se vuelve al backend anterior. Desde SP-11 la función ya no existe (`03d`, sección 31).

- [x] (dev) Contrato, migración y humo.
- [ ] (staging) Lo mismo (SP-27).
- [ ] (prod) Lo mismo (SP-29).

### 28. El frontend de SazónPOS ingresa con la sesión de la plataforma (SPEC SP-08)

SazónPOS y `plataforma-admin` leen y escriben la misma cookie `sb-<project_ref>-auth-token`. Para compartirla deben estar en el mismo host o en subdominios de un mismo dominio. En `*.vercel.app` no se comparte: cada app pide ingresar y quien tiene TOTP no puede entrar a SazónPOS.

Para aplicar:
1. Supabase, Authentication → URL Configuration → *Redirect URLs*: agregar `<origen de SazónPOS>/**`. En dev es `http://127.0.0.1:4202/**`.
2. En `plataforma-admin`, `environment.origenesVolverA` con el origen de SazónPOS. Es la lista blanca de «Volver a …» y del regreso de `/auth/mfa`.
3. En `restaurant-frontend` de `project-restaurant`, el bloque `plataforma` del entorno: URL y publishable key de Supabase, API de la plataforma, origen de `plataforma-admin` y `dominioCookie` (el mismo de `plataforma-admin`; vacío en dev).
4. En el backend del restaurante, `ORIGENES_PERMITIDOS` con el origen de SazónPOS.

En dev se abre todo con `127.0.0.1`, no con `localhost`: `plataforma-admin` en 4200, SazónPOS en 4202, la API de la plataforma en 3000 y la del restaurante en 3001.

- [x] (dev) Redirect URL, orígenes y humo en el navegador.
- [ ] (staging) Lo mismo, con dominio común (SP-27).
- [ ] (prod) Lo mismo (SP-29).

### 29. SazónPOS autoriza con los permisos de la plataforma por sucursal (SPEC SP-09)

Para aplicar, en este orden:
1. `pnpm db:up:remoto` en este repo: crea `03c_contrato_rest_accesos.sql`. Sin ella, el backend nuevo falla en toda petición con sesión.
2. Desplegar el backend. No tiene migraciones propias.
3. Opcional: `SEGURIDAD_MODO` (`SOMBRA` por defecto) y `SEGURIDAD_CACHE_SEGUNDOS` (60 por defecto).

`SOMBRA` registra las faltas de permiso sin bloquearlas. Para revisarlas: `SELECT detalle, ocurrido_en FROM seg.evento_seguridad WHERE tipo = 'ACCESO_DENEGADO' AND detalle->>'modo' = 'SOMBRA'`. Se pasa a `PERMISOS` cambiando la variable y reiniciando.

Para revertir `03c`, primero se revierte `03d` (sección 31) y se vuelve al backend anterior, que usa `roles_usuario`.

- [x] (dev) Contrato y humo en el navegador (2026-12-30): con la suscripción vencida, el cajero cobró la mesa, cerró la caja y descargó su reporte, y no pudo abrir otra mesa, pedido ni caja. Al restaurarla, la caja abrió unos 4 s después.
- [ ] (staging) Lo mismo (SP-27).
- [ ] (prod) Lo mismo (SP-29).

### 30. SazónPOS aísla por sucursal clientes, delivery, empleados, maestros y mesas (SPEC SP-10)

No tiene migraciones ni variables nuevas: se despliega el backend. No se despliega a usuarios con varias sucursales antes de SP-12.

- [x] (dev) Humo en `SOMBRA` y `PERMISOS` (2026-12-30): el cajero buscó un cliente, cobró una mesa y cerró la caja; el administrador editó un área, una mesa y un empleado.
- [ ] (staging) Lo mismo (SP-27).
- [ ] (prod) Lo mismo (SP-29).

### 31. SazónPOS aísla por sucursal carta, inventario, pedidos y caja (SPEC SP-11)

Para aplicar, en este orden:
1. Comprobar que el backend desplegado es el de SP-09 o posterior. Uno anterior lee `roles_usuario` y deja de abrir sesiones.
2. `pnpm db:up:remoto` en este repo: `03d_contrato_rest_retiro_roles.sql` retira `contrato_rest.roles_usuario`.
3. `pnpm manifiesto:aplicar:remoto` con el manifiesto REST 1.1.0: el mozo recibe `rest.pedido.crear` y `rest.pedido.cambiar_estado`.
4. Desplegar el backend. No tiene migraciones ni variables nuevas.

No se despliega a usuarios con varias sucursales antes de SP-12. Para volver a un backend anterior a SP-09, primero se revierte `03d`.

- [x] (dev) Contrato, manifiesto y humo en `SOMBRA` y `PERMISOS` (2026-12-30).
- [ ] (staging) Lo mismo (SP-27).
- [ ] (prod) Lo mismo (SP-29).

### 32. SazónPOS elige sucursal y muestra el menú por permiso (SPEC SP-12)

Para aplicar, en este orden:
1. Desplegar el backend. No tiene migraciones ni variables nuevas. El frontend anterior sigue funcionando con él.
2. Desplegar el frontend. Con un backend anterior nadie entra: el perfil no trae `sucursales`.
3. Desplegar `plataforma-admin` y `plataforma-consola`: la última actividad pasa a la cookie `vitrina-ultima-actividad`. Una app sin este cambio sigue midiendo solo su propia actividad.

Desde aquí se puede desplegar a usuarios con varias sucursales: se levanta el aviso de las secciones 30 y 31. SP-12b va antes de staging, porque hasta entonces algunas pantallas muestran botones que responden 403.

- [x] (dev) Humo en el navegador con dos sucursales. Ver Evidencia.
- [ ] (staging) Lo mismo (SP-27).
- [ ] (prod) Lo mismo (SP-29).

### 33. SazónPOS muestra las acciones por permiso (SPEC SP-12b)

Para aplicar, en este orden:
1. `pnpm db:up:remoto` en este repo: `03e_contrato_rest_usuarios.sql` crea `contrato_rest.usuarios_sucursal`. El backend anterior no la usa.
2. Desplegar el backend. No tiene migraciones ni variables nuevas. El frontend anterior sigue funcionando con él.
3. Desplegar el frontend. Con un backend anterior no se puede registrar a un empleado: falta `GET /employees/candidates`.

Para revertir `03e`, primero se vuelve al backend anterior.

- [x] (dev) Contrato y humo en `PERMISOS`. Ver Evidencia.
- [ ] (staging) Lo mismo (SP-27).
- [ ] (prod) Lo mismo (SP-29).

### 34. SazónPOS numera y configura desde la plataforma (SPEC SP-13)

Para aplicar, en este orden:
1. `pnpm db:up:remoto` en este repo: `03f` agrega los tipos de serie `PEDIDO` y `ORDEN_COMPRA`, `03g` crea tres funciones en `contrato_rest` y `03h` carga la tasa de IGV reducida de 2027. El backend anterior no las usa.
2. `pnpm eventos:registrar:remoto`: registra la versión 2 de `serie.creada` y `serie.estado_cambiado`.
3. `pnpm manifiesto:aplicar:remoto` con el manifiesto REST 1.2.0: agrega los parámetros de moneda y delivery.
4. Desplegar la API, el worker y `plataforma-admin`. Debe hacerse antes del 2027-01-01 donde haya emisores con régimen reducido: la API anterior no encuentra la tasa de 2027 y no emite.
5. Detener el backend de SazónPOS y correr en su repo `npm run migration:run` y `npm run series:crear -- --usuario <uuid>`.
6. Desplegar el backend y luego el frontend de SazónPOS.
7. En «Parámetros» de `plataforma-admin`, cargar por sucursal la tarifa, el pedido mínimo y el radio que tenía el restaurante. Hasta entonces rigen los valores por defecto.

Si el backend nuevo arranca antes que `series:crear`, todo pedido responde 409 `SERIE_NO_DISPONIBLE`. Para revertir, primero se vuelve al backend anterior.

- [x] (dev) Contrato, series, parámetros y humo en el navegador. Ver Evidencia.
- [ ] (staging) Lo mismo (SP-27).
- [ ] (prod) Lo mismo (SP-29).

### 35. SazónPOS publica eventos y audita (SPEC SP-14)

Para aplicar, en este orden:
1. `pnpm manifiesto:aplicar:remoto` con el manifiesto REST 1.3.0: registra los esquemas de los cinco eventos `rest.*`. Una versión registrada no se puede cambiar: un campo nuevo exige `schema_version` 2.
2. `npm run migration:run` en el repo de SazónPOS: crea los triggers. El backend anterior sigue funcionando y ya publica, con los pedidos sin actor.
3. Desplegar el backend y luego el frontend. El frontend nuevo envía `newQuantity` al fijar un stock, y el backend anterior lo rechaza.

Desde el paso 2, si `contrato_rest.publicar_evento` falla, no se guardan pedidos, pagos ni movimientos de stock. `npm run migration:revert` quita los triggers sin tocar datos ni eventos ya publicados.

- [x] (dev) Manifiesto, migración y humo en el navegador. Ver Evidencia.
- [ ] (staging) Lo mismo (SP-27).
- [ ] (prod) Lo mismo (SP-29).

### 36. SazónPOS cobra con varios medios y cierra la caja por medio (SPEC SP-15)

Para aplicar, en este orden:
1. Cerrar todas las cajas de SazónPOS, incluida la ONLINE. Con una abierta o suspendida, la migración falla y no cambia nada. Detener el backend para que nadie abra otra.
2. `npm run migration:run` en el repo de SazónPOS: agrega `medio_de_caja` y `pos_session_id` a `payments.payments` y crea `pos.pos_session_medios`.
3. Desplegar backend y frontend juntos, y pedir que se recarguen las pestañas abiertas. El frontend anterior no puede cobrar con el backend nuevo: responde 400 y no guarda nada.

El evento `rest.pago.registrado` lleva el medio general: Yape y Plin salen como `digital_wallet`, y toda tarjeta como `credit_card`, aunque sea de débito. El medio exacto está en `payments.payments.medio_de_caja`.

Para revertir: cerrar las cajas, volver al backend y al frontend anteriores y correr `npm run migration:revert`. Se pierde el desglose por medio; los pagos y los totales de cada caja se conservan.

- [x] (dev) Migración y humo en el navegador. Ver Evidencia.
- [ ] (staging) Lo mismo (SP-27).
- [ ] (prod) Lo mismo (SP-29).

### 37. SazónPOS registra ingresos y egresos de caja (SPEC SP-15b)

Para aplicar, en este orden:
1. `pnpm manifiesto:aplicar:remoto libs/plataforma/seguridad/manifiesto/rest.manifiesto.json` (REST 1.4.0): agrega `rest.caja.registrar_movimiento` al administrador, al encargado y al cajero. Sin este paso, registrar responde 403. La caché de permisos dura 60 s.
2. `npm run migration:run` en el repo de SazónPOS: crea `pos.pos_session_movimientos`. No hace falta cerrar las cajas.
3. Desplegar el backend y después el frontend. El frontend anterior sigue funcionando con el backend nuevo.

Un rol propio del tenant, aunque se haya copiado del cajero, no recibe el permiso: se le agrega en `plataforma-admin`.

Para revertir: cerrar las cajas que tengan ingresos o egresos, volver al backend y al frontend anteriores y correr `npm run migration:revert`. Se pierde el detalle de los movimientos; cada caja cerrada conserva su efectivo esperado.

- [x] (dev) Manifiesto, migración y humo en el navegador.
- [ ] (staging) Lo mismo (SP-27).
- [ ] (prod) Lo mismo (SP-29).

### 38. SazónPOS guarda unidad y afectación de IGV por línea (SPEC SP-16)

Para aplicar, en este orden:
1. `pnpm db:up:remoto` en este repo: `03i` agrega `leyendas` a `fe.comprobante`.
2. Desplegar la API y el worker. Si se despliegan antes que `03i`, emitir falla.
3. `pnpm manifiesto:aplicar:remoto libs/plataforma/seguridad/manifiesto/rest.manifiesto.json` (REST 1.5.0): agrega `rest.impuestos.exoneracion_amazonia`. Va antes del backend, que falla si el parámetro no existe.
4. `npm run migration:run` en el repo de SazónPOS: `1700000000008` agrega unidad y afectación a productos y líneas, y el pasaporte. Lo existente queda en `NIU` y `10`.
5. Desplegar el backend y después el frontend.

Para activar la exoneración de la Amazonía:
- Un contador confirma antes que la empresa cumple los requisitos de la Ley 27037. El sistema no lo comprueba.
- Se activa en la pantalla de parámetros, sucursal por sucursal. A nivel de cuenta o de empresa no tiene efecto.
- El parámetro no tiene fecha de fin ni aviso. Si la empresa pierde el beneficio, hay que apagarlo a mano desde el mes siguiente. Conviene revisarlo cada enero.
- Solo afecta a las ventas nuevas.

Para revertir: volver al backend y al frontend anteriores y correr `npm run migration:revert`. Se niega, sin cambiar nada, si hay productos o líneas con otra unidad o afectación, o clientes con pasaporte. La reversa de `03i` se niega si hay comprobantes con leyendas.

- [x] (dev) Migraciones, manifiesto, humo en el navegador y boleta con leyenda 2002 en la beta de SUNAT.
- [ ] (staging) Lo mismo (SP-27).
- [ ] (prod) Lo mismo (SP-29).

### 39. SazónPOS convierte las unidades de insumos y recetas (SPEC SP-16b)

Para aplicar, en este orden:
1. `npm run migration:run` en el repo de SazónPOS: `1700000000009` pasa las unidades a los 14 códigos, agrega los `CHECK` y deja stock y mínimo con 4 decimales. Si encuentra una unidad desconocida o una receta que no se convierte a la de su insumo, falla sin cambiar nada y dice cuál es. Hay que corregir ese dato y repetir.
2. Desplegar el backend y después el frontend.

Para revertir: volver al backend y al frontend anteriores y correr `npm run migration:revert`. Se niega, sin cambiar nada, si algún stock o mínimo tiene más de 2 decimales. Las unidades quedan normalizadas.

- [x] (dev) Migración y humo en el navegador.
- [ ] (staging) Lo mismo (SP-27).
- [ ] (prod) Lo mismo (SP-29).

### 40. SazónPOS emite boletas y facturas al cobrar (SPEC SP-17)

Para aplicar, en este orden:
1. Desplegar la API y el worker de la plataforma: TR-FE acepta `precio_unitario` con IGV.
2. `corepack pnpm manifiesto:aplicar:remoto libs/plataforma/seguridad/manifiesto/rest.manifiesto.json` (REST 1.6.0, permiso `rest.comprobante.emitir`).
3. `npm run migration:run` en el repo de SazónPOS: `1700000000010` crea `payments.comprobantes` y dos columnas en `orders.orders`. Conviene hacerlo con las mesas cerradas.
4. Definir `PLATAFORMA_API_URL` en el backend (`https://…/v1`; `http` solo hacia localhost) y desplegarlo. Sin ella no arranca.
5. En `plataforma-admin`: domicilio fiscal y ubigeo de la empresa, emisor verificado y rol `PLAT_CAJA` para cada cajero, con alcance de todo el tenant.

Para revertir: volver al backend anterior y correr `npm run migration:revert`. Se niega, sin cambiar nada, si hay comprobantes guardados.

- [x] (dev) Manifiesto, migración, emisor `SIMULADO` y humo.
- [ ] (staging) Lo mismo (SP-27).
- [ ] (prod) Lo mismo, con emisor real (SP-20 y SP-29).

### 41. SazónPOS pide boleta o factura al cobrar (SPEC SP-18)

Para aplicar, en este orden:
1. `corepack pnpm manifiesto:aplicar:remoto libs/plataforma/seguridad/manifiesto/rest.manifiesto.json` (REST 1.7.0, parámetro `rest.comprobante.emitir_al_cobrar`). Va primero: sin el parámetro, el backend falla al leer la configuración.
2. Desplegar el backend y después el frontend. Sin migraciones.
3. Comprobar que el emisor esté verificado y que cada cajero tenga `PLAT_CAJA`.
4. En `plataforma-admin`, Parámetros: encender `rest.comprobante.emitir_al_cobrar` en la sucursal. Con el emisor sin verificar, las ventas se cobran y los comprobantes quedan por emitir.

Para revertir: apagar el parámetro. La caja vuelve a cobrar como antes. Si hace falta, volver al backend y al frontend anteriores; el parámetro puede quedarse.

- [x] (dev) Manifiesto, parámetro encendido en la sucursal principal de `rincon-del-blady` y humo.
- [ ] (staging) Lo mismo, con la consulta real de RUC y DNI (SP-27).
- [ ] (prod) Lo mismo (SP-29 y SP-30).

### 42. SazónPOS consulta, reimprime y reenvía comprobantes (SPEC SP-18b)

Para aplicar: desplegar el backend y después el frontend. Sin migraciones, permisos ni manifiesto (REST sigue en 1.7.0).

Cada cajero necesita `PLAT_CAJA` para el PDF y el correo. «Ver en el monitor» solo aparece con `plat.fe.monitorear`.

Para revertir: volver al frontend y al backend anteriores. Los comprobantes emitidos desde un pedido se conservan.

- [x] (dev) Humo como cajero y como propietario.
- [ ] (staging) Lo mismo, con un correo real (SP-27).
- [ ] (prod) Lo mismo (SP-29 y SP-30).

### 43. SazónPOS reembolsa ventas y emite notas de crédito (SPEC SP-19)

Para aplicar, en este orden:
1. `corepack pnpm manifiesto:aplicar:remoto libs/plataforma/seguridad/manifiesto/plat.manifiesto.json` (PLAT 1.55.0, rol `PLAT_SUPERVISOR_CAJA`). El manifiesto REST sigue en 1.7.0.
2. `npm run migration:run` en el repo de SazónPOS: `1700000000011` crea `payments.reembolsos`, `payments.reembolso_lineas` y `payments.notas_de_credito`, y agrega `reembolso_id` a `payments.payments`.
3. Desplegar el backend y después el frontend. Desde aquí, un pedido cobrado ya no se anula: se reembolsa.
4. En `plataforma-admin`: una serie de nota de crédito por cada letra (`BC01` para boletas y `FC01` para facturas) en el establecimiento que emite, y el rol `PLAT_SUPERVISOR_CAJA` para cada encargado, con alcance de todo el tenant. El encargado necesita un segundo factor.

Un cajero con `PLAT_CAJA` reembolsa solo ventas sin comprobante. Las pantallas son las de SP-19b (sección 44).

Para revertir: volver al backend anterior y correr `npm run migration:revert`. Se niega, sin cambiar nada, si hay reembolsos guardados.

- [x] (dev) Manifiesto, migración, series, rol y humo por la API. El rol se le quitó al cajero de prueba al terminar.
- [ ] (staging) Lo mismo (SP-27).
- [ ] (prod) Lo mismo (SP-29 y SP-30).

### 44. SazónPOS reembolsa desde la pantalla (SPEC SP-19b)

Para aplicar: la sección 43 completa, y después desplegar el backend y el frontend. Sin migraciones, permisos ni manifiesto (REST sigue en 1.7.0 y PLAT en 1.55.0).

El reembolso se abre desde el detalle de un pedido o de un comprobante. Si la venta tiene boleta o factura, lo hace un encargado con `PLAT_SUPERVISOR_CAJA`, y la pantalla lo lleva a la plataforma a confirmar su segundo factor. Por eso la plataforma debe aceptar la dirección del restaurante como regreso.

Para revertir: volver al frontend y al backend anteriores. Los reembolsos y las notas se conservan.

- [x] (dev) Humo como cajero, encargado y propietario. El rol se le quitó al cajero de prueba al terminar.
- [ ] (staging) Lo mismo (SP-27).
- [ ] (prod) Lo mismo (SP-29 y SP-30).

### 45. Pase del emisor a producción (SPEC SP-20)

Lo ejecuta SP-30 o SP-31, por cada empresa. El pase no se revierte, y la empresa no puede tener comprobantes: si los tiene, responde 409 `EMISOR_CON_COMPROBANTES`. Por eso, en producción nadie emite antes del pase.

Trámite previo, a cargo del titular. El `.pfx`, su clave y la Clave SOL van al gestor de contraseñas; nunca al repo, a dev, a staging ni a un chat.

- Certificado digital. SUNAT da uno gratuito por 3 años, el Certificado Digital Tributario, desde Operaciones en Línea: opción «Solicitar Certificado Digital Tributario». Exige, entre otras cosas, renta de tercera categoría, no ser OSE ni PSE y un tope de ingresos. Si no procede, la pantalla dice qué condición falta y se compra a una entidad acreditada.
- Revisar el archivo con `fe:certificado:revisar` (sección 20).
- Usuario secundario SOL con el perfil de envío de comprobantes por servicio web.

Orden:

1. **Antes de empezar:**
   - catálogos 01, 10 y 51 con la RS 000048-2026 (sección 17);
   - empresa con domicilio fiscal y ubigeo, y sucursal principal con anexo `0000`;
   - `FE_PRODUCCION_PERMITIDA=true` y `FE_SIMULADO_PERMITIDO=false` en la API y el worker;
   - `rest.comprobante.emitir_al_cobrar` apagado.
2. Crear las series `B001`, `F001`, `BC01` y `FC01` en 1. Si la empresa ya usó alguna con otro sistema, elegir otras.
3. En SOL: alta como emisor en el SEE-Del Contribuyente y registro del certificado.
4. En `plataforma-admin`: emisor `SUNAT` con el régimen de IGV confirmado por el contador, usuario `MODDATOS`, clave `moddatos` y el certificado real. Ejecutar la prueba en beta hasta «Verificado».
5. Pasar a producción, con segundo factor y antes de 24 h desde la prueba.
6. **De inmediato**, cambiar el usuario y la clave por los del usuario secundario SOL real. El emisor sigue en producción. No se hace antes del pase, porque cambiar la clave invalida la prueba.
7. Encender `rest.comprobante.emitir_al_cobrar` y cobrar una venta real pequeña con boleta. Debe quedar `ACEPTADO`, con su CDR.
8. Consultar esa boleta en el portal de SUNAT.

Después, comprobar a quién le llega el aviso de certificado por vencer.

Si falla:

| Falla | Qué hacer |
| --- | --- |
| 0102 a 0106, 0111 a 0113 | Corregir el usuario, la clave o el perfil y reenviar desde el monitor. El comprobante conserva su número |
| SUNAT rechaza el certificado | Apagar `emitir_al_cobrar`, cargar otro certificado y reenviar |
| La primera boleta sale `RECHAZADO` | Apagar `emitir_al_cobrar` y revisar el código antes de seguir vendiendo con comprobante |

Apagar `emitir_al_cobrar` detiene la emisión, y la caja sigue cobrando.

- [x] (dev) Los seis casos del restaurante, aceptados por la beta de SUNAT. Ver Evidencia.
- [ ] (prod) Pase del piloto (SP-30 o SP-31).

### 46. SazónPOS: estaciones y pantalla de cocina (SPEC SP-21)

Orden:

1. `corepack pnpm manifiesto:aplicar:remoto libs/plataforma/seguridad/manifiesto/rest.manifiesto.json` (REST 1.8.0): agrega `rest.estacion.administrar`, `rest.kds.ver` y `rest.kds.marcar`. Va primero: sin él, nadie ve «Cocina» y sus rutas responden 403. La caché de permisos dura 60 s.
2. En el restaurante, `npm run migration:run`: aplica `1700000000012-estaciones-y-platos`.
3. Desplegar el backend y después el frontend.
4. Crear las estaciones en la carta y asignarlas por categoría. Hasta entonces, todos los platos salen en todas las pantallas.

Los pedidos que ya estaban en cocina no tienen platos: se terminan desde Pedidos.

Para revertir: volver al frontend y al backend anteriores y correr `npm run migration:revert`. Borra las estaciones, sus asignaciones y los platos; los pedidos se conservan.

- [x] (dev) Manifiesto, migración y humo en el navegador.
- [ ] (staging) Lo mismo (SP-27).
- [ ] (prod) Lo mismo (SP-29 y SP-30).

### 47. Agente local: enrolamiento (SPEC 132)

Orden:

1. `corepack pnpm db:up:remoto`: aplica `03j_edge.sql` (esquema `edge`, dos tablas con RLS y dos funciones `SECURITY DEFINER`).
2. `corepack pnpm manifiesto:aplicar:remoto libs/plataforma/seguridad/manifiesto/plat.manifiesto.json` (PLAT 1.56.0): agrega `plat.edge.enrolar` y la opción «Agentes locales» para el propietario. La caché de permisos dura 60 s.
3. `corepack pnpm eventos:registrar:remoto`: registra `edge.agente.enrolado@1` y `edge.agente.revocado@1`. Sin ellos la API no arranca.
4. Desplegar la API con `REDIS_URL` y después `plataforma-admin`.
5. Comprobar que el proxy deja pasar WebSocket en `/v1/edge/canal`. Los rewrites de Vercel no lo hacen: el agente usa la URL directa de la API.
6. Generar el paquete con `npx nx run edge-agente:empaquetar` e instalarlo según `docs/ops/agente-local.md`.

Para revertir: volver a la API y al admin anteriores y correr `corepack pnpm db:down:remoto`. Borra los agentes: cada equipo tendría que enrolarse otra vez.

- [x] (dev) Migración, manifiesto, eventos y humo con un equipo Windows.
- [ ] (staging) Lo mismo, con el canal detrás del proxy real (SP-27).
- [ ] (prod) Lo mismo (SP-29 y SP-30).

## Evidencia

| Fecha | Ambiente | Paso | Resultado |
| --- | --- | --- | --- |
| 2026-10-19 | dev | MCP de Supabase autenticado, `get_project_url` | Devuelve `https://ebkwqvuynccawujsaedh.supabase.co` |
| 2026-10-19 | dev | MCP `list_tables` (`public`, `seg`, `org`, `sync`) y `list_migrations` | Sin tablas ni migraciones |
| 2026-10-19 | dev | Conexión por `DATABASE_MIGRATION_URL` (session pooler 5432) | Conecta como `postgres`, PostgreSQL 17.11 |
| 2026-10-19 | dev | JWKS | Una clave `EC` / `P-256` / `ES256`, `kid` `29aacbfd-3ac6-4313-a565-f091e014d5ef` |
| 2026-10-19 | dev | Data API | `Accept-Profile: sync` responde 406 `PGRST106`; esquemas expuestos: `public`, `graphql_public` |
| 2026-10-19 | dev | `pnpm db:up:remoto`, luego `db:down:remoto` y `db:up:remoto` | Aplica y revierte `01e_sync_outbox.sql`; `sync.outbox` con RLS activa y forzada, 2 políticas, 1 trigger, 0 filas |
| 2026-10-19 | dev | `has_schema_privilege` / `has_table_privilege` sobre `sync` | `anon` y `authenticated`: `false` en `USAGE`, `SELECT` e `INSERT` |
| 2026-10-19 | dev | Advisors de seguridad (MCP) | Sin avisos (un `function_search_path_mutable` inicial se corrigió con `SET search_path = ''`) |
| 2026-10-19 | dev | Rol de conexión | `postgres` con `BYPASSRLS = true`: la RLS no lo frena; pendiente el rol de aplicación (spec 03) |
| 2026-10-19 | dev | SPEC 04: `db:up:remoto` y `db:up:supabase:remoto` | Aplica `01b_seg.sql` y `20261102000000_seg_supabase_auth.sql` (antes: `01a`, `01e`; 0 usuarios en `auth.users`) |
| 2026-10-19 | dev | SPEC 04: MCP tras migrar | Triggers `trg_auth_usuario_creado` y `trg_auth_usuario_correo` en `auth.users`; RLS activa y forzada en 7 tablas de `seg`; `anon`/`authenticated` sin `USAGE` en `seg` ni `org`; hook ejecutable solo por `supabase_auth_admin`, dueño `postgres` (`BYPASSRLS`) |
| 2026-10-19 | dev | SPEC 04: humo | `signup` con publishable key: 422 `signup_disabled`. Usuario del panel con espejo en `seg.usuario` (`EXTERNO`, `ACTIVO`). Login: `alg ES256`, `kid 29aacbfd-…`, `tenant_id null`, `tipo_usuario EXTERNO`; con membresía `ACTIVO` en tenant de prueba: `tenant_id` de ese tenant. Tenant y membresía de prueba borrados; el usuario de prueba queda para el spec 05 |
| 2026-10-19 | dev | SPEC 04: advisors de seguridad | Sin avisos sobre `seg` ni `org`. Queda `auth_leaked_password_protection` (configuración de Auth, se revisa con el spec 05 y TR-RNF-009) |
| 2026-10-21 | dev | SPEC 05: humo con API local (`SUPABASE_URL` de dev) y usuario de prueba | Login: `aal1`, `amr [password]`, `exp - iat = 3600`; `GET /v1/seg/sesion` 200 con `aal1`, `mfa_vigente false`, `mfa_en null`. Token alterado: 401 `TOKEN_INVALIDO` y log `auth.rechazo`. Enrolar TOTP, `challenge` y `verify`: token `aal2`, `amr [totp, password]`; `GET /v1/seg/sesion` 200 con `aal2`, `mfa_vigente true` y `mfa_en` del verify. Factor borrado (0 en `auth.mfa_factors`) |
| 2026-10-21 | dev | SPEC 06: `db:up:remoto` y `manifiesto:aplicar:remoto` | Aplica `01b_seg_autorizacion.sql`. Manifiesto PLAT 1.0.0: 12 cambios (1 módulo, 4 opciones, 6 permisos, 1 rol). MCP: 6 funciones nuevas en `seg`, `version_seguridad` con RLS activa y forzada; advisors solo con `auth_leaked_password_protection` (ya anotado) |
| 2026-10-21 | dev | SPEC 06: humo con API local (base y `SUPABASE_URL` de dev, conexión `postgres`) y usuario de prueba | Tenant `humo-06` con empresa, sucursal `HUMO` y membresía `ACTIVO`. Token con ese `tenant_id`; `mi-contexto` 200 con `sin_accesos true`, sin sucursales, permisos ni menú. Con asignación `TENANT` de `PLAT_ADMIN_SEGURIDAD`: sucursal `HUMO` como actual, `requiere_seleccion false`, 5 permisos `plat.*` y el menú Seguridad con Roles, Perfiles y Asignaciones. Datos borrados (0 tenants, membresías, asignaciones, versiones y eventos); los 9 triggers `*_sin_borrado` siguen activos. La contraseña del usuario de prueba se cambió por SQL en `auth.users` |
| 2026-10-22 | local | Sin Supabase ni PostgreSQL en Docker (decisión del usuario: memoria de la laptop) | `supabase stop --no-backup`, imágenes `public.ecr.aws/supabase/*` y `postgres:16` borradas, volumen `vitrina_pgdata` borrado; `docker-compose.yml` solo con Redis. `.env`: `DATABASE_URL` al transaction pooler (6543) y `SUPABASE_URL` de dev. Las pruebas de integración solo corren con `TEST_DATABASE_URL` (CI) |
| 2026-10-22 | dev | SPEC 08 paso 1: `db:up:remoto` | Aplica `01b_seg_membresias.sql`. MCP: 7 columnas nuevas, `ck_membresia_estado` con `FINALIZADO`, `ck_asig_revocacion`, `seg.invitacion` con RLS activa y forzada y sin privilegios para `anon`/`authenticated`, `invitacion_por_token` `SECURITY DEFINER` sin `EXECUTE` para `anon`/`authenticated`, y el filtro `revocada_en IS NULL` en `asignaciones_aplicables` y `sucursales_accesibles` |
| 2026-10-22 | dev | SPEC 08 paso 9: `manifiesto:aplicar:remoto` PLAT 1.1.0 | 4 cambios (1 opción, 2 permisos, 1 rol). MCP: 1.0.0 y 1.1.0 en `seg.manifiesto_aplicado`; `plat.usuario.invitar` (SUCURSAL, no sensible) y `plat.asignacion.revocar` (SUCURSAL, sensible); `PLAT_ADMIN_SEGURIDAD` con 7 permisos; opción `plat.seguridad.usuarios` |
| 2026-10-23 | dev | SPEC 08 paso 9: humo con API local, Resend como SMTP y correo real | Tenant `humo-08` con sucursal `MIRAFLORES`, propietaria con `PLAT_ADMIN_SEGURIDAD` (TOTP) y rol `CAJERO_HUMO`. `POST /seg/invitaciones` 201 `usuario_nuevo true`, expira en 72 h; el correo de Supabase llegó vía Resend. Enlace con `?token=` y `access_token` sin `tenant_id`. `GET /seg/invitaciones/:token` 200 `VIGENTE`; `POST /seg/invitaciones/aceptar` 200 `refrescar_sesion true`; tras `refreshSession()` el token trae el `tenant_id` y `mi-contexto` 200 con `plat.sesion.contexto`. Membresía `ACTIVO` v2, invitación usada; outbox `membresia.invitada`, `asignacion.otorgada`, `membresia.aceptada`. Finalizar con aal2 200 (`FINALIZADO`, 1 asignación revocada, eventos `membresia.finalizada` y `asignacion.revocada`); el mismo token del invitado recibe 403 `SUCURSAL_NO_ASIGNADA`. Datos borrados (2 usuarios de Auth con su factor, tenant, membresías, asignaciones, invitación, eventos y outbox del tenant) |
| 2026-10-24 | dev | SPEC 09 paso 9: `db:up:remoto` | Aplica solo `01c_cfg.sql`. MCP: esquema `cfg` con `parametro_valor` y `version_tenant` con RLS activa y forzada (5 políticas), `parametro_def` y `definiciones_aplicadas` sin RLS (catálogo global, como seg), funciones `valor`, `versiones` y `subir_version`; 0 privilegios de tabla y sin `USAGE` del esquema para `anon`/`authenticated` (no expuesto por la Data API). Asesores de seguridad: los mismos 2 avisos de Auth de antes, ninguno nuevo |
| 2026-10-24 | dev | SPEC 09 paso 9: `manifiesto:aplicar:remoto` PLAT 1.2.0 | 7 cambios en seg (1 módulo, 2 opciones, 3 permisos, 1 rol) y 1 definición insertada en cfg. MCP: 1.0.0, 1.1.0 y 1.2.0 en `seg.manifiesto_aplicado`; `plat.parametro.definir` (TENANT), `plat.parametro.leer` y `plat.parametro.editar` (SUCURSAL), ninguno sensible; `PLAT_ADMIN_CONFIGURACION` con leer, editar y `plat.sesion.contexto`; `plat.sesion.minutos_inactividad` NUMERO defecto 30 máximo TENANT; 1 fila en `cfg.definiciones_aplicadas` |
| 2026-10-24 | dev | SPEC 09 paso 9: humo con API local (base, Redis local y `SUPABASE_URL` de dev) | `humo.dev@idlc.com` ya no existe en Auth (su espejo en `seg.usuario` quedó huérfano tras el spec 08). Se usó un usuario temporal creado por Admin API con clave aleatoria en memoria. Tenant `humo-09` con empresa, sucursal `HUMO`, membresía `ACTIVO` y asignación `TENANT` de `PLAT_ADMIN_CONFIGURACION`; token con ese `tenant_id`. `GET /v1/cfg/parametros` 200 con `plat.sesion.minutos_inactividad` 30 `DEFECTO`. `PUT` 20 a nivel tenant 200 `cambiado true`; repetido 200 `cambiado false`; el listado pasa a 20 `TENANT` sin esperar el TTL; `GET /{codigo}` muestra el nivel con actor y fecha. `PUT` a sucursal 400 `ALCANCE_NO_PERMITIDO`; `"veinte"` 400 `VALOR_INVALIDO`; `DELETE` sin `confirmar` 400 `CONFIRMACION_REQUERIDA`; con `confirmar=true` 200 `{ valor: 30, origen: DEFECTO }` y repetido 404 `VALOR_NO_CONFIGURADO`; `rest.mesa.color` 404 `PARAMETRO_NO_DEFINIDO`; sin token 401. Outbox: `parametro.cambiado` v1 (`null → 20`) y v2 (`restablecido`, `20 → null`); `cfg.version_tenant` en 2. Datos borrados en una transacción con los triggers de bloqueo desactivados solo dentro de ella (0 tenants, membresías, asignaciones, outbox, valores y versiones); usuario temporal borrado de Auth y su espejo; los 13 triggers `*_sin_borrado`/`*_solo_insercion` siguen activos. `SUPABASE_PUBLISHABLE_KEY` estaba vacía en `.env` y se completó con la publishable de dev |
| 2026-10-24 | dev | SPEC 09: hallazgo de zona horaria (pendiente de seg) | Una asignación sembrada sin `vigente_desde` toma `DEFAULT current_date` de la base (UTC, ya 2026-10-25) mientras `actorCubre` de seg usa `fechaLocal` (Lima, 2026-10-24): de 19:00 a 24:00 de Lima la asignación da permisos (`seg.permisos_efectivos` usa `current_date`) pero no cubre al actor. Con `OtorgarAsignacion` no pasa porque fija la fecha de Lima; queda la inconsistencia entre `current_date` (SQL) y `fechaLocal` (aplicación) en la vigencia, para un spec de seg |
| 2026-10-25 | dev | SPEC 10 paso 7: `db:up:remoto` | Aplica solo `01d_seq.sql` (antes: `01a` a `01c`, `01e` y la de Supabase). MCP: `seq.serie` con RLS activa y forzada y 3 políticas (`SELECT`, `INSERT`, `UPDATE`; sin `DELETE`), funciones `siguiente`, `periodo_de`, `zona_de` y `fijar_periodo_inicial` `SECURITY INVOKER` con `search_path = ''`, trigger `serie_periodo_inicial`, restricciones `ux_serie`, `ck_serie_agotada`, `ck_serie_periodo`, `ck_serie_sunat` y `ck_serie_sunat_ambito`; `anon`/`authenticated` sin `USAGE` en `seq` ni privilegios sobre `seq.serie` (no expuesto por la Data API). Asesores de seguridad: los mismos 2 avisos de Auth, ninguno nuevo |
| 2026-10-25 | dev | SPEC 10 paso 7: `manifiesto:aplicar:remoto` PLAT 1.3.0 | 4 cambios en seg (1 opción, 2 permisos, 1 rol actualizado), 0 en cfg. MCP: 1.0.0 a 1.3.0 en `seg.manifiesto_aplicado`; `plat.serie.gestionar` (SUCURSAL, sensible) y `plat.serie.numerar` (SUCURSAL, no sensible); `PLAT_ADMIN_CONFIGURACION` con `plat.parametro.leer`, `plat.parametro.editar`, `plat.serie.gestionar` y `plat.sesion.contexto`; opción `plat.configuracion.series` (`/admin/series`, orden 2) |
| 2026-10-25 | dev | SPEC 10 paso 7: humo con API local (base, Redis local y `SUPABASE_URL` de dev) y script con `CorrelativoPort` | Usuario temporal por Admin API (clave aleatoria en memoria). Tenant `humo-10` con empresa, sucursal `HUMO`, membresía `ACTIVO` y asignación `TENANT` de `PLAT_ADMIN_CONFIGURACION` con `vigente_desde` en fecha de Lima. `POST /v1/seq/series` con `aal1`: 401 `MFA_REQUERIDA` con el desafío step-up. Tras enrolar TOTP (`aal2`, `amr [totp, password]`): crear TICKET `H` (3 dígitos, DIARIO) 201 con periodo `2026-10-25` (Lima) y vista previa `H-001`; repetida 409 `SERIE_DUPLICADA`; `B001` como FACTURA 400 `SERIE_INVALIDA` con el mensaje de TR-CA-091. `PUT estado` `false` 200 `cambiado true`; numerar con la serie inactiva da `SERIE_INACTIVA`; `PUT estado` `true` 200. `CorrelativoPort` por el transaction pooler, una transacción por número: `H-001`, `H-002`, `H-003`; el listado muestra último 3 y `H-004`. Outbox: `serie.creada` v1 y `serie.estado_cambiado` v2 y v3. Datos borrados en una transacción con `SET LOCAL session_replication_role = replica` (0 tenants, series, outbox y membresías; usuario y su factor borrados de Auth y su espejo); los 13 triggers `*_sin_borrado`/`*_solo_insercion` siguen activos |
| 2026-10-25 | dev | SPEC 11 paso 8: `db:up:remoto` | Aplica solo `01e_sync_relay.sql`. MCP: rol `sync_lector` sin login, sin `BYPASSRLS` ni superusuario; `sync.evento_procesado` y `sync.evento_fallido` con RLS activa y forzada; `sync.relay_cursor` sin RLS (global, solo el worker) con la fila `principal` en 0; `read_events` y `read_events_ventana` `SECURITY DEFINER` con dueño `sync_lector` y `search_path = ''`; `anon`/`authenticated` sin `EXECUTE` sobre ellas ni `USAGE` en `sync`. Data API: `Accept-Profile: sync` sobre `relay_cursor`, `evento_fallido` y `rpc/read_events` responde 406 `PGRST106`. Asesores de seguridad: los mismos 2 avisos de Auth, ninguno nuevo |
| 2026-10-25 | dev | SPEC 11 paso 8: `manifiesto:aplicar:remoto` PLAT 1.4.0 | 3 cambios en seg (2 permisos, 1 rol), 0 en cfg. MCP: 1.0.0 a 1.4.0 en `seg.manifiesto_aplicado`; `plat.evento.consultar` (TENANT, no sensible) y `plat.evento.reprocesar` (TENANT, sensible); `PLAT_ADMIN_EVENTOS` con los dos y `plat.sesion.contexto`, sin opción de menú |
| 2026-10-25 | dev | SPEC 11 paso 8: humo con API y worker locales (base de dev por el transaction pooler, Redis local) | Worker de humo con `EventosModule.registrarWorker` y un consumidor `humo-11` registrado solo en ese arranque; margen 2 s, intervalo 1 s y lote 500 (los de producción), 2 intentos con backoff de 500 ms solo para acelerar el fallo. Usuario temporal por Admin API; tenant `humo-11` con sucursal `HUMO` y asignación `TENANT` de `PLAT_ADMIN_EVENTOS`. 20 eventos `humo.evento` publicados (una transacción por evento) y 1 que falla: los 20 procesados una vez. Retraso `created_at → procesado_en`: mínimo 3,2 s, p50 4,6 s, **p95 5,05 s**, máximo 5,06 s. El que falla queda `FALLIDO` con 2 intentos y el log `warn` sin payload. `GET /v1/evt/fallidos` con aal1: 200 con 1 fila, sin payload. `POST /reprocesar` con aal1: 401 `MFA_REQUERIDA` con el desafío step-up; con aal2 (TOTP): 200, 1 reprocesado y 1 id inventado omitido `NO_ENCONTRADO`; la fila pasa a `PROCESADO` con `reprocesado_por` del usuario y `reprocesado_en`; la lista queda vacía; 21 filas en `sync.evento_procesado`. Logs de API y worker sin `ERROR`. Datos borrados (0 tenants, outbox, procesados, fallidos y membresías; usuario y factor borrados de Auth y su espejo; cola `evt-humo-11` vaciada); los 13 triggers `*_sin_borrado`/`*_solo_insercion` siguen activos. `sync.relay_cursor` queda avanzado al último `seq` leído |
| 2026-10-25 | dev | SPEC 11: desviación del p95 (TR-RNF-106, objetivo < 5 s) | 5,05 s, 54 ms sobre el objetivo. Causa: la latencia desde la laptop a Supabase us-west-2 es de 164 ms por ida y vuelta (p50 de 10 `SELECT 1`), y una entrega suma unas 12 (ciclo del relay: transacción, `FOR UPDATE NOWAIT`, `read_events`, encolar, avance del cursor; worker: `set_config`, registro de procesado, cierre del fallido, commit), más el margen de 2 s y hasta 1 s de sondeo. Con el worker junto a la base (staging, spec 21) las idas y vueltas bajan a milisegundos y el retraso esperado es de unos 3 s. Se vuelve a medir en staging |
| 2026-10-26 | dev | SPEC 12 paso 10: `db:up:remoto` y `manifiesto:aplicar:remoto` PLAT 1.5.0 | Aplica `01a_org_alta.sql`. Manifiesto: 1 permiso (`plat.tenant.crear`), 2 roles (`PLAT_ADMIN_TENANTS`, `PLAT_PROPIETARIO`) y 2 parámetros (`plat.suscripcion.dias_gracia` 5, `plat.suscripcion.dias_prueba` 15). MCP: `org_lector` `NOLOGIN` sin `BYPASSRLS`; `org.suscripciones_a_revisar` y `org.tenant_por_codigo` `SECURITY DEFINER` de `org_lector` sin `EXECUTE` para `anon`; `org.aviso_vencimiento` con RLS activa y forzada; `anon` sin `USAGE` en `org`. Advisors de seguridad: sin alertas nuevas (siguen `auth_otp_long_expiry`, decidido en el spec 08, y `auth_leaked_password_protection`) |
| 2026-10-26 | dev | SPEC 12 paso 10: `plataforma:sembrar:remoto` | Primer intento con `camoens1@outlook.com` (usuario ya existente): tenant `plataforma` `ACTIVO` creado con la empresa del RUC 20601078326 y sucursal `0000`, membresía `INVITADO`, `correo_enviado false`. Causa en el log de Auth: Resend sin dominio verificado solo entrega al dueño de la cuenta (`550 You can only send testing emails to your own email address`). Esa membresía quedó `FINALIZADO` (asignaciones revocadas, invitación anulada). Segundo intento con `danielitolozano85@gmail.com`: `tenant_creado false`, `usuario_nuevo true`, `correo_enviado true`; el correo llegó |
| 2026-10-26 | dev | SPEC 12 paso 10: humo con API local (base y `SUPABASE_URL` de dev) | Enlace del correo: `?token=` y `access_token` `aal1` sin `tenant_id`. `POST /v1/seg/invitaciones/aceptar` 200; tras refrescar, el token trae el tenant `plataforma`; `mi-contexto` 200 con 13 permisos, entre ellos `plat.tenant.crear`. `POST /v1/org/tenants` con `aal1`: 401 `MFA_REQUERIDA`. TOTP de prueba enrolado y verificado (`aal2`, `amr [totp, otp]`). Alta `humo-12-mvp8yvmy` (REST, `BASICO`, `PRUEBA`): 201, `vigente_hasta 2026-11-10` (hoy + 15 en Lima), `usuario_nuevo false`, `correo_enviado true`. En la base: tenant `PRUEBA`, suscripción `PRUEBA`, sucursal principal `0000`, `B001` y `F001` de 8 dígitos, membresía propietaria `INVITADO` con `PLAT_PROPIETARIO` alcance `TENANT`, y en el outbox `tenant.creado`, `suscripcion.cambiada`, `empresa.creada`, `sucursal.creada`, 2 `serie.creada`, `membresia.invitada` y `asignacion.otorgada`. Repetida: 409 `TENANT_DUPLICADO`. RUC 20601234560: 400 `RUC_INVALIDO`. Factor TOTP de prueba borrado. El propietario abrió el enlace de acceso: `GET /invitaciones/:token` 200 `VIGENTE`; aceptar 200; tras refrescar, el token trae el tenant de humo y `mi-contexto` muestra los 12 permisos de `PLAT_PROPIETARIO`, sin `plat.tenant.crear`; aceptar otra vez 409 `INVITACION_NO_DISPONIBLE` |
| 2026-10-26 | dev | SPEC 12 paso 10: `vencimientos:ejecutar:remoto` dos veces | Con la suscripción de humo fijada a hoy + 3 (2026-10-29): primera corrida `avisos 1`, segunda `avisos 0` (TR-CA-021). Una fila en `org.aviso_vencimiento` (`dias_antes 3`, `fecha_ejecucion 2026-10-26`) y un `suscripcion.por_vencer` con versión 2, igual a la columna `version`. Ninguna otra suscripción de dev entraba en la revisión |
| 2026-10-26 | dev | SPEC 12 paso 10: limpieza | **Pendiente.** El borrado del tenant `humo-12-mvp8yvmy` con los triggers de bloqueo desactivados (como en los specs 10 y 11) lo frenó el control de permisos de Claude Code, porque incluía `seg.evento_seguridad`. El tenant de humo sigue en dev. El operador `plataforma` queda, con `danielitolozano85@gmail.com` `ACTIVO`; la membresía de `camoens1@outlook.com` queda `FINALIZADO` |
| 2026-10-26 | dev | SPEC 14: verificación en navegador (Playwright) con `plataforma-admin` en `127.0.0.1:4200` y API local | Usuario temporal por Admin API (clave aleatoria): ingreso con clave (cookie `sb-*`, nada en `localStorage`); recarga conserva la sesión; sin tenant, `mi-contexto` 403 `SIN_TENANT` y la app lleva a `/sin-accesos` (TR-CA-046); MFA: enrolar con QR (SVG en data URI), código erróneo «El código no es válido o ya expiró.», código correcto `aal2` `amr [totp, password]`; reingreso pide el código sin QR; recuperación con enlace de `generateLink`: con TOTP, Supabase exige `aal2` para `updateUser` (`insufficient_aal`) y la página pasa por `/auth/mfa` y vuelve; la clave nueva sirve para ingresar. axe-core: 0 violaciones WCAG 2.1 A/AA en las 6 páginas `/auth` a 360 y 1280 px, sin desborde horizontal. Usuario temporal y su factor borrados de Auth; su espejo en `seg.usuario` queda huérfano (como en el spec 09) |
| 2026-10-26 | dev | SPEC 14: cuenta real del dueño de Resend | Recuperación con correo real: `recover` 200, el correo con `token_hash` llegó por Resend, `verify` 200, `PUT /user` 200; inicio con la sucursal «Principal» sin selector (TR-CA-044). Google: canje PKCE `token?grant_type=pkce` 200, vuelta a `/` con `returnUrl`; en `auth.identities` el usuario tiene `email` y `google` (vinculación automática por correo). TOTP enrolado con la app autenticadora del usuario (queda en su cuenta de dev). Invitación (TR-CA-028, usuario con cuenta): `tenant_preferido` del usuario pasado a `plataforma` con un `UPDATE` (estaba en `humo-12-mvp8yvmy`, sin `plat.tenant.crear`); alta `humo-14` 201 `usuario_nuevo false`, `correo_enviado true`; el enlace mágico abrió `/auth/invitacion` (`GET` 200, `verify` 200, `token_hash` quitado de la URL); aceptar 200, refresco con `tenant_id` de `humo-14`; membresía `ACTIVO`, invitación usada. La recarga del contexto tras aceptar dio 403 `SUCURSAL_NO_ASIGNADA` (sucursal del tenant anterior en el header): corregido en `refrescarSesion`. Tras el MFA, inicio en `humo-14`. Queda en dev el tenant `humo-14` (como `humo-12`), y el preferido del usuario es `humo-14`. El caso «usuario nuevo» (`type=invite`) no se probó con correo real: Resend sin dominio solo entrega al dueño de la cuenta y el token de la invitación solo viaja en el correo |
| 2026-10-27 | dev | SPEC 17a paso 8: `db:up:remoto` y `manifiesto:aplicar:remoto` PLAT 1.6.0 | Aplica solo `01a_org_consola.sql`. Manifiesto: 17 cambios (2 módulos `organizacion` y `consola`, 6 opciones, 6 permisos, 3 roles actualizados), 0 en cfg. MCP: 1.6.0 en `seg.manifiesto_aplicado`; `org.tenants_listar` y `org.tenant_detalle` `SECURITY DEFINER` de `org_lector` con `search_path = ''`, sin `EXECUTE` para `anon` ni `authenticated`; políticas `empresa_consola`, `sucursal_consola` e `historial_consola`; `org_lector` sin login, `BYPASSRLS` ni superusuario; `anon` y `authenticated` sin `USAGE` en `org`. La lista devuelve los 3 tenants de dev (`humo-12-mvp8yvmy`, `humo-14`, `plataforma`) con `total 3` y solo cabecera y suscripciones; el detalle de `humo-14` trae su empresa principal e historial vacío. Con `app.tenant_id` fijado en una transacción revertida: el propietario de `humo-14` tiene `plat.empresa.crear`, `plat.organizacion.consultar`, `plat.sucursal.gestionar` y `plat.unidad.gestionar`, ningún `plat.tenant.*`, y su menú trae «Organización» con sus 3 opciones y no «Consola»; el operador tiene `plat.tenant.consultar` y `plat.tenant.crear`/`plat.tenant.cambiar_estado` sensibles, y su menú trae «Consola» (y «Organización», por su `PLAT_PROPIETARIO` del CLI del spec 12). Asesores de seguridad: los mismos 2 avisos de Auth, ninguno nuevo. Sin datos de prueba escritos |
| 2026-10-28 | dev | SPEC 17a paso 8: humo por HTTP con API local (puerto 3001, base y `SUPABASE_URL` de dev, Redis local) | Tokens `aal2` (clave + TOTP del usuario) por un script local, sin pasar por el chat; el archivo de sesión se borró al terminar. **Propietario de `humo-14`:** `mi-contexto` 200 con 16 permisos y menú «Organización» sin «Consola»; listas de empresas y sucursales 200 con `version`; alta de sucursal `HUMO17A` (0017) 201 y de unidad `CAJA-17A` 201; `CONSULTORIO` sin sucursal 400 (TR-CA-011); edición con `version 1` 204 y repetida 409 `VERSION_OBSOLETA`; la empresa de `plataforma` en la URL (listar, editar, alta de sucursal) 404; `GET /v1/org/tenants` 403 `SIN_PERMISO`; `tamano=101` 400. **Operador (`tenant_preferido` pasado a `plataforma` para el token):** lista 200 con los 3 tenants y `total 3`; filtro `estado=PRUEBA&q=humo-12` 200 con uno; `humo-12-mvp8yvmy` `PRUEBA → SUSPENDIDO` 200 `cambiado true`, repetido 200 `cambiado false`, motivo de 9 caracteres 400, `SUSPENDIDO → ACTIVO` 200; detalle con empresa principal e historial de 2 filas (el más reciente primero, con el `actor_id` del operador); outbox `tenant.suspendido` y `tenant.reactivado`; id inexistente 404. No probado en dev: `BAJA → ACTIVO` (la baja no se revierte) ni `MFA_REQUERIDA` con aal1 (cubiertos por `consola-tenants.http.spec.ts` y la integración). Limpieza: la sucursal y la unidad de humo quedaron inactivas (org no admite `DELETE`); `tenant_preferido` vuelto a `humo-14`; `humo-12-mvp8yvmy` queda `ACTIVO` con 2 filas de historial (sigue pendiente su borrado del spec 12). En el puerto 3000 quedó corriendo una api del 26/10, sin las rutas del 17a |
| 2026-10-28 | dev | SPEC 16a paso 12: verificación en navegador (Playwright) con `plataforma-admin` en `127.0.0.1:4200` y API local (base y `SUPABASE_URL` de dev, Redis local) | Propietario de `humo-14` con clave y TOTP propios (ingresó el usuario en el navegador). `/v1/docs` trae `GET /seg/miembros`, `GET /seg/miembros/{membresiaId}`, `GET /seg/asignables` y `POST /seg/asignaciones` con sus códigos. Datos de humo por MCP: sucursal «Miraflores» (`HUMO16A-MIR`, `0016`), unidad `CAJA-02`, rol PLAT y perfil «Cajero (humo 16a)» sin permisos (REST no está en `seg.producto` de dev). Lista con filtros y tabla del servidor; sin scroll horizontal a 360, 768 y 1280 px. TR-CA-025: invitar a `camoens1@outlook.com` con el perfil en Miraflores → membresía `INVITADO`; `correo_enviado false` (Resend sin dominio solo entrega al dueño) y la UI muestra «Invitación creada; el correo no se envió…». TR-CA-027: 1 usuario, 2 membresías (`plataforma` y `humo-14`). TR-CA-038 escribiendo `27/10/2026`: mensaje del SRS y sin `POST`. TR-CA-036 (UI): rol en `CAJA-02` del 28/10 al 31/10. Revocar esa asignación: «Ces» rechazado («al menos 4 caracteres»), «Cese» aceptado; el perfil en Miraflores intacto. Aceptación simulada por SQL (membresía `ACTIVO`, invitación usada) porque el correo no llega; suspender → `SUSPENDIDO`, reactivar → `ACTIVO`; TR-CA-039: finalizar con «Cese» → `FINALIZADO` y todas sus asignaciones revocadas. Reenviar invitación abre invitar con nombre y correo por `state` (URL sin correo). TR-CA-040: suspender a la única propietaria → «El tenant debe tener al menos un propietario activo», sigue `ACTIVO`. Step-up: con el MFA vencido, suspender avisa «Verificación requerida» y lleva a `/auth/mfa?returnUrl=…` sin abrir la confirmación. Consola: solo los registros de red de los 409 esperados. Bugs encontrados y corregidos: asignables sin roles PLAT, `permisoGuard` sin sesión iba a `/403`, fechas escritas a mano inválidas y textos del calendario en inglés. Limpieza (decisión del usuario): sucursal, unidad y rol de humo inactivos; sin borrar ni desactivar triggers; la membresía de `camoens1` en `humo-14` queda `FINALIZADO` con sus eventos en la bitácora. No probado: la pantalla de aceptar (spec 14) con este correo, y que el finalizado no pueda volver a entrar (no tiene sesión en dev) |
| 2026-10-28 | dev | SPEC 17b paso 8: verificación en navegador (Playwright) con `plataforma-consola` en `127.0.0.1:4201` y API local (puerto 3000, base y `SUPABASE_URL` de dev, Redis local) | Operador (`tenant_preferido` pasado a `plataforma`; clave y TOTP los ingresó el usuario). Sin sesión, `/` lleva a `/auth/ingresar?returnUrl=/consola/tenants`. Menú de la consola: solo «Consola > Tenants»; en `plataforma-admin` (4200) el menú no trae «Consola». Lista: filtro `estado=PRUEBA&q=humo` sobrevive a la recarga con los controles precargados. Alta: código «Humo 17b» no avanza («Use minúsculas…»); ACTIVO sin vigencia no avanza; RUC 20601234560 «RUC inválido» sin `POST` (TR-CA-003). Alta con propietario nuevo (`+humo17b`): 503 `IDENTIDAD_NO_DISPONIBLE` (Resend sin dominio no entrega al alias) y 0 filas en org, seg y Auth. Alta `humo-17b-polleria` (REST, `BASICO`, `PRUEBA`, RUC 20601234565, propietario `camoens1@outlook.com`): 201, advertencia «no se pudo enviar el correo» (`correo_enviado false`), detalle con suscripción `PRUEBA` hasta 12/11/2026 y sucursal `0000` (TR-CA-001). Repetido: vuelve al paso 1 con «El código de tenant ya existe» (TR-CA-002). Estado: motivo «Deuda» rechazado («al menos 10 caracteres», sin `POST`); «Deuda de 60 días» → `SUSPENDIDO` con historial (TR-CA-016, UI); `BAJA` → sin destinos (TR-CA-017, UI). Step-up: asistente lleno con MFA vigente y confirmado al vencer: 401 `MFA_REQUERIDA`, `/auth/mfa?returnUrl=/consola/tenants/nuevo`, tras el TOTP vuelve al paso 2 con los datos (borrador); se canceló sin crear. No operador: `PLAT_ADMIN_TENANTS` asignado por SQL en `humo-14` (alcance TENANT), caché de permisos invalidada, reingreso con preferido `humo-14`: lista 403 con «Solo el tenant operador puede administrar tenants» y 0 filas; tras revocar, `/consola/tenants` va a `/403`. axe-core 4.14 (local): 0 violaciones WCAG 2.1 A/AA en lista, detalle y alta a 360, 768 y 1280 px, sin desborde horizontal. Consola: solo registros de red de los 4xx/5xx esperados. Bugs encontrados y corregidos: `vigente_hasta` seguía obligatorio al volver de ACTIVO a PRUEBA (atributo `required` del input) y la ayuda del código se montaba sobre «Producto». Queda en dev: `humo-17b-polleria` en `BAJA` con 2 filas de historial y la membresía `INVITADO` de `camoens1@outlook.com`; la asignación temporal en `humo-14` revocada (motivo «Fin del humo del spec 17b»); `tenant_preferido` del usuario en `humo-14`. No probado: aal1 al abrir la consola (el ingreso ya pide el TOTP antes de entrar; lo cubre `aal2Guard`) |
| 2026-10-29 | dev | SPEC 16b paso 11: verificación en navegador (Playwright) con `plataforma-admin` en `127.0.0.1:4200` y API local (puerto 3000, base y `SUPABASE_URL` de dev, Redis local) | Propietaria de `humo-14` (clave y TOTP los ingresó el usuario). `/v1/docs` trae `GET`/`POST /seg/roles`, `GET /seg/roles/{rolId}`, `POST …/copia`, `PUT …/permisos`, `POST …/inactivar`, `GET /seg/productos-disponibles` y `GET /seg/catalogo/{productoCodigo}`. Lista: 5 roles (4 predefinidos PLAT y `HUMO16A_CAJERO` inactivo), sin `PLAT_ADMIN_TENANTS` (techo `PLAT_PROPIETARIO`). TR-CA-032 (UI): `PLAT_ADMIN_SEGURIDAD` en solo lectura con «Los roles predefinidos no se editan; cree una copia» y solo «Copiar». Copia: árbol precargado con sus 8 permisos; el catálogo PLAT trae los 16 de `PLAT_PROPIETARIO` y ninguno `plat.tenant.*`, `plat.manifiesto.aplicar` ni `plat.parametro.definir`; copiado como `HUMO16B_SEGURIDAD` «Seguridad sin revocar (humo 16b)» sin `plat.asignacion.revocar` → propio activo con 7 permisos, eventos `rol.creado` y `rol.permisos_cambiados`. 4 miembros de prueba por SQL (`mozo1..4@humo16b.test`, sin cuenta en Auth, decisión del usuario); copia asignada con alcance TENANT a `mozo1` desde la pantalla del 16a y a los otros 3 por SQL. Editar: quitar `plat.perfil.gestionar` y «Guardar permisos» → «Permisos guardados», `rol.permisos_cambiados` y `seg.version_seguridad` del tenant sube en el mismo segundo (TR-RNF-101; el `mi-contexto` del afectado lo cubre supertest, los miembros de prueba no tienen sesión). TR-CA-033 (UI): «Inactivar» confirma con «El rol … está asignado a 4 usuarios. Sus permisos dejarán de estar vigentes.», sin motivo; confirmado → `activo false`, `rol.inactivado` con `afectados 4`, detalle en solo lectura sin acciones. Nuevo rol PLAT sin permisos: «Seleccione al menos un permiso» y 0 filas creadas. Sin scroll horizontal de página en lista, detalle (predefinido e inactivo) y copia a 768 y 360 px; nuevo a 1280 y 768. Consola: 0 errores tras reiniciar el servidor de desarrollo. Bugs encontrados y corregidos: `apps/plataforma-admin/src/tailwind.css` no escaneaba `libs/plataforma/admin-cliente` (faltaban utilidades como `ml-8`, `px-2`, `rounded-full`, también en las pantallas del 16a); el `nx serve` de ayer daba `504 Outdated Optimize Dep` por `@angular/material/expansion` y `checkbox` nuevos (se reinició). Riesgo del spec revisado: 0 roles PLAT propios con permisos fuera de `PLAT_PROPIETARIO`. Limpieza (decisión del usuario): `HUMO16B_SEGURIDAD` inactivo, sus 4 asignaciones revocadas («Fin del humo del spec 16b») y las 4 membresías de prueba `FINALIZADO`; sin borrar ni desactivar triggers. No probado en navegador: «Perfiles» del menú lleva a no encontrado hasta el 16c (anotado en el spec) |
| 2026-10-30 | dev | SPEC 17c paso 13: verificación en navegador (Playwright) con `plataforma-admin` en `127.0.0.1:4200` y API local (puerto 3000, base y `SUPABASE_URL` de dev, Redis local) | Propietaria de `humo-14` (clave y TOTP los ingresó el usuario). `/v1/docs` trae `GET /org/empresas/{id}`, `/org/sucursales/{id}` y `/org/unidades/{id}` (200, 401, 403, 404); sin `ORIGENES_PERMITIDOS` el preflight no recibe encabezados CORS. Empresas: RUC 20512345678 «RUC inválido» sin `POST`; TR-CA-004 (adaptado) «Sabores del Sur SAC» con RUC 20512345671, navega a sus sucursales con la principal `0000`; TR-CA-005 «La empresa ya está registrada en este tenant»; edición con RUC deshabilitado; TR-RNF-008 con la versión subida por SQL: aviso «Otro usuario modificó el registro; recargue», la base conserva lo del otro y «Recargar» lo trae. Sucursales: TR-CA-008 con `limite_sucursales = 2` por SQL «Su plan permite 2 sucursales; amplíe su plan» (vuelto a null); TR-CA-007 «Cayma» (0002, 040103) activa y en el selector del encabezado sin cerrar sesión; TR-CA-009 marcar «Cayma» principal sin motivo: `0000` a «Cayma» y la anterior «Sin establecimiento»; inactivar la principal avisa con el mensaje del dominio sin llamar a la API; la anterior pide establecimiento, `0000` rechazado, guardada como «Centro» `0001`; inactivar «Centro» (cancelar no envía) la saca de la lista y del selector; reactivar la devuelve. Unidades: SALON-1 y TR-CA-010 CAJA-01 en «Cayma» con padre SALON-1, impresora y capacidad; edición con padre elegido, tipo y sucursal en solo lectura y la clave `color` (agregada por SQL) conservada; TR-CA-011 «Solo los almacenes pueden registrarse sin sucursal» sin `POST`; TR-CA-012 `ALM-CENTRAL` con «Empresa» en la lista; inactivar sin motivo y reactivar con atributos intactos. `volverA` en 127.0.0.1: `https://malo.test/` sin enlace; `http://127.0.0.1:4201/consola/tenants` muestra «Volver a Consola de plataforma», queda en `sessionStorage` y sobrevive a recargar; a 360 px solo el ícono con `aria-label`. axe-core 4.14 (local): 0 violaciones `critical`/`serious` WCAG 2.1 A/AA en las 6 pantallas a 360, 768 y 1280 px, sin desborde horizontal. Consola: solo los registros de red de los 3 409 esperados. Bug encontrado y corregido: los `mat-select` con opción `null` («Sin sucursal», «Sin padre», «Todas», «Todos») se veían vacíos; ahora usan `placeholder`. No probado: sesión compartida en subdominios (`*.vitrina.test` no están en el archivo hosts ni en las URLs de Supabase dev) y la UI sin `plat.sucursal.gestionar` (cubierta por Vitest y supertest). Limpieza (decisión del usuario): «Centro» y las unidades `SALON-1`, `CAJA-01` y `ALM-CENTRAL` inactivas; «Sabores del Sur SAC» y su principal «Cayma» quedan activas (org no inactiva empresas ni la principal); sin borrar ni desactivar triggers |
| 2026-11-01 | dev | SPEC 16c paso 10: verificación en navegador (Playwright) con `plataforma-admin` en `127.0.0.1:4200` y API local (puerto 3000, base y `SUPABASE_URL` de dev, Redis local) | Propietaria de `humo-14` (TOTP lo ingresó el usuario). `/v1/docs` trae las seis rutas: `GET`/`POST /seg/perfiles`, `GET /seg/perfiles/roles-disponibles`, `GET /seg/perfiles/{perfilId}`, `POST …/copia` y `PUT …/roles`, con sus códigos de respuesta (el permiso no figura en OpenAPI, igual que en roles). «Perfiles» del menú abre la lista (antes, no encontrado). `HUMO16A_CAJERO` (su único rol está inactivo): «1 rol de este perfil ya no está disponible y se quitará al guardar». Roles PLAT propios `HUMO16C_ORG` y `HUMO16C_PARAM` creados por la UI de roles. Selector de roles disponibles: 4 PLAT predefinidos y los 2 propios, sin `PLAT_ADMIN_TENANTS`. Guardar sin roles: «Seleccione al menos un rol». «Encargado de seguridad» (`HUMO16C_SEGURIDAD`) con los 2 roles; asignado con alcance TENANT a un miembro de prueba (`encargado@humo16c.test`, por SQL, sin cuenta en Auth) desde la pantalla del 16a, con MFA. Quitar `HUMO16C_PARAM` y «Guardar roles» → «Roles guardados», `perfil.roles_cambiados` y `seg.version_seguridad` 45 → 46 en el mismo segundo (TR-RNF-101; el `mi-contexto` del afectado lo cubre supertest). Copia precargada con el rol del origen; guardada como `HUMO16C_SEGURIDAD_2` con `HUMO16C_PARAM` en lugar de `HUMO16C_ORG` → un solo `perfil.creado` con `copiado_de` = id del origen. Sin scroll horizontal de página en lista, detalle, nuevo y copia a 1280, 768 y 360 px; capturas en `.playwright-mcp/16c-*.png`. Consola: 0 errores y 0 avisos. Riesgo del spec revisado: 0 perfiles propios con roles PLAT fuera de `PLAT_PROPIETARIO`. Hallazgos fuera de alcance: el selector de asignación del 16a (`GET /seg/asignables`) lista «Administrador de tenants» (`PLAT_ADMIN_TENANTS`), riesgo ya anotado en el spec; `RolRepositorioTypeOrm.contarMembresiasAfectadas` (spec 06) no filtra `revocada_en IS NULL` y cuenta asignaciones revocadas en TR-CA-033 (al inactivar `HUMO16C_ORG` informó 1 usuario con la asignación ya revocada). Limpieza (decisión del usuario, como en el 16b): asignación revocada («Fin del humo del spec 16c»), membresía `FINALIZADO` y los dos roles inactivos; los perfiles quedan (no hay inactivar perfil) con roles inactivos; sin borrar ni desactivar triggers |
| 2026-11-04 | dev | SPEC 18b paso 12: `db:up:remoto` y `manifiesto:aplicar:remoto` PLAT 1.8.0 | Aplica solo `01b_seg_tipos_ingreso.sql`. Manifiesto: 1 permiso insertado y 2 roles actualizados. MCP: CHECK de `seg.evento_seguridad.tipo` con `LOGIN_FALLIDO` y `EXPORTACION`; `seg.usuario_para_ingreso` y `seg.registrar_evento_ingreso` `SECURITY DEFINER` de `org_lector`, sin `EXECUTE` para `anon` ni `authenticated`; políticas `membresia_ingreso` y `evento_seguridad_ingreso`. Asesores de seguridad: los mismos 2 avisos de Auth, ninguno nuevo |
| 2026-11-04 | dev | SPEC 18b paso 12: humo en navegador (Playwright) con `plataforma-admin` en `127.0.0.1:4200` y API local (puerto 3000, base y `SUPABASE_URL` de dev, Redis local) | Usuario de humo `humo18b@vitrina.test` sembrado por MCP (`auth.users` e `identities` con clave aleatoria, membresía `ACTIVO` en `humo-14` y `PLAT_ADMIN_SEGURIDAD` TENANT) y TOTP enrolado por script; clave y secreto solo en el scratchpad de la sesión. Dos claves erróneas: 401 `CREDENCIALES_INVALIDAS` y «Correo o contraseña incorrectos.»; clave correcta 200 y `/auth/mfa`; código erróneo 400 `CODIGO_MFA_INVALIDO`; código correcto 200. Filas: 2 `LOGIN_FALLIDO` `CLAVE`/`CREDENCIALES` con el tenant del usuario, 1 `LOGIN` (`metodo password`, `aal1`, `sesion_id`; uno solo, el MFA conserva la sesión), 1 `LOGIN_FALLIDO` `MFA`/`CODIGO_MFA` con `factor totp`; IP `127.0.0.1` y agente del navegador. Redis: el ingreso exitoso borró el contador de correo+IP y el MFA exitoso el del usuario; queda el de IP. Bitácora muestra las 4 filas con su motivo. Exportar: 200 `bitacora-20261029-20261104.xlsx`, 10 filas de datos (Fecha, Tipo, Usuario, Correo, Resumen, IP) y fila `EXPORTACION` con `filas 9`, filtros y IP. Bloqueo con correo inexistente por curl: 4 × 401, el 5.º 429 `INGRESO_BLOQUEADO` con `Retry-After: 900`; 5 filas `CREDENCIALES` y 1 `BLOQUEO_INGRESO` (`alcance CORREO_IP`, `hasta`), sin tenant y con el correo enmascarado; los intentos ya bloqueados no escriben fila. El usuario de humo queda en dev |
| 2026-11-07 | dev | SPEC 19a paso 8: `db:up:remoto` y `manifiesto:aplicar:remoto` PLAT 1.9.0 | Aplica solo `01f_cat.sql`. Manifiesto: 5 permisos insertados y 2 roles actualizados; aplicarlo otra vez da `yaAplicado: true` y 0 cambios. MCP: `seg.manifiesto_aplicado` con 1.8.0 y 1.9.0; `cat.catalogo` con ESPECIALIDAD y MEDIO_PAGO (MIXTO), TIPO_COMPROBANTE y TIPO_DOC_IDENTIDAD (GLOBAL), todos en versión 1, y 13 ítems; RLS `ENABLE + FORCE` en las 4 tablas; `anon` y `authenticated` sin `USAGE` en `cat` ni grants en sus tablas; `crear_catalogo`, `actualizar_catalogo`, `guardar_item_global`, `eliminar_item_global` y los dos triggers de versión `SECURITY DEFINER` de `cat_editor` sin `EXECUTE` para `anon`; `PLAT_PROPIETARIO` con 5 `plat.catalogo.*` y `PLAT_ADMIN_CONFIGURACION` con 3. `get_advisors` (security): solo `auth_otp_long_expiry` y `auth_leaked_password_protection`, ya conocidos; ninguno de RLS. |
| 2026-11-07 | dev | SPEC 19a paso 8: humo con API local (puerto 3000, base y `SUPABASE_URL` de dev, Redis local) y `validarItem` por script (TypeORM contra dev) | Propietario de `humo-14` (aal1). `/v1/docs` trae las 11 operaciones de `/v1/catalogos`. `GET /catalogos/MEDIO_PAGO/items`: 200, `ETag "1.0.2026-11-07"`, `Cache-Control: private, no-cache`, EFECTIVO, YAPE, PLIN y TARJETA; con `If-None-Match` 304 sin cuerpo. Ítem propio `HUMO19A_MW6LJMRS`: 201; la lectura siguiente da 200 con `ETag "1.1.2026-11-07"` y lo incluye. `NO_EXISTE`: 404 `CATALOGO_NO_EXISTE`. `POST …/items-globales` con aal1: 401 `MFA_REQUERIDA`. `validarItem`: DNI válido con `longitud` 8 y `regex`; el propio válido; `BITCOIN` `INEXISTENTE`; catálogo inexistente `CATALOGO_NO_EXISTE`. Limpieza por MCP: borrados el ítem y su fila de `cat.version_tenant` (cat vuelve a 0 propios, 0 ajustes, 0 versiones de tenant). El evento `catalogo.actualizado` del humo queda en `sync.outbox`: es de solo inserción. |
| 2026-11-08 | dev | SPEC 19b paso 8: `db:up:remoto` y `manifiesto:aplicar:remoto` PLAT 1.10.0 | Aplica solo `01f_cat_importacion.sql`. Manifiesto: 1 permiso insertado y 1 rol actualizado; aplicarlo otra vez da `yaAplicado: true` y 0 cambios (una primera corrida se cortó al salir con `Assertion failed … UV_HANDLE_CLOSING`, de libuv en Windows, y no aplicó nada). MCP: `seg.manifiesto_aplicado` con 1.9.0 y 1.10.0; `plat.catalogo.importar` sensible; `cat.importacion` con RLS `ENABLE + FORCE` y 5 políticas; 0 grants para `anon` y `authenticated`; las 5 funciones de importación `SECURITY DEFINER` de `cat_editor`, sin `EXECUTE` para `anon` ni `authenticated`; `subir_version_global` con la marca `cat.importando`; UBIGEO, CIE10, UNIDAD_MEDIDA, AFECTACION_IGV y MONEDA en versión 1 y vacíos. Data API: `Accept-Profile: cat` sobre `importacion` da 406 `PGRST106`. Asesores de seguridad: los mismos 2 avisos de Auth, ninguno nuevo |
| 2026-11-08 | dev | SPEC 19b paso 8: importación de las 7 tablas con API local (puerto 3000) y worker local (base y `SUPABASE_URL` de dev, Redis local) | Usuario temporal `humo19b@vitrina.test`: creado por Admin API con clave aleatoria; membresía `ACTIVO` en `plataforma` y `PLAT_PROPIETARIO` `TENANT`, sembradas por MCP con autorización del usuario; TOTP enrolado por script, token `aal2` (`amr totp,password`). Por cada CSV de `docs/datos-oficiales/` y fecha de vigencia 2026-11-08: `POST /catalogos/{codigo}/importaciones` 201, `POST …/aplicar` 202 y `GET …/eventos` 200 `text/event-stream`. Resultados: AFECTACION_IGV 18 altas; TIPO_COMPROBANTE 13 altas y 4 cambios (la semilla); TIPO_DOC_IDENTIDAD 5 altas y 4 cambios; MONEDA 178; UBIGEO 1 891; UNIDAD_MEDIDA 1 827; CIE10 11 132. **CIE-10: previsualización en 6,2 s y 12,8 s desde `aplicar` hasta `fin`**, con el SSE `EN_PROCESO` 0 → 9 → 18 → … → 98 → 99 → 99 y `fin APLICADA` (12 lotes de 1 000). En las tablas chicas el primer aviso ya es el último de Redis (`EN_PROCESO:99` o directamente `fin`). MCP: los 7 catálogos pasaron de v1 a v2 exactamente; 7 importaciones `APLICADA`, ninguna con `operaciones`; outbox con 7 `catalogo.actualizado` (`cambio IMPORTACION`) y 7 `catalogo.importacion_aplicada`; el DNI conserva `longitud` 8 y `regex`. API: `GET /catalogos/TIPO_COMPROBANTE/items` con `ETag "2.0.2026-11-08"`; `?activas=true` vacío; historial de UBIGEO con la `APLICADA`; id no UUID 404 `IMPORTACION_NO_ENCONTRADA`. Limpieza: asignación revocada, membresía `FINALIZADO`, usuario y factor borrados de Auth. El espejo en `seg.usuario` queda: las 7 importaciones lo citan en `lanzado_por` |
| 2026-11-08 | dev | SPEC 19c paso 7: `db:up:remoto`, `manifiesto:aplicar:remoto` PLAT 1.11.0 y humo con los casos de uso de la lib | Aplica solo `01f_cat_feriado.sql`: el runner aplica el archivo pendiente aunque quede antes de `01f_cat_importacion.sql` en orden alfabético. Manifiesto: 1 permiso insertado, 2 roles actualizados y 1 parámetro insertado; aplicarlo otra vez da `yaAplicado: true` y 0 cambios. MCP: `seg.manifiesto_aplicado` con 1.10.0 y 1.11.0; `plat.feriado.gestionar` TENANT no sensible en `PLAT_ADMIN_CONFIGURACION` y `PLAT_PROPIETARIO`; `plat.calendario.sabado_habil` BOOLEANO, `true`, SUCURSAL, sin valores fijados; `cat.feriado` con 18 filas de semilla, RLS `ENABLE + FORCE`, 5 políticas, índices `ix_feriado_fecha`, `ix_feriado_mes_dia` (`extract` de mes y día) e `ix_feriado_tenant`, 0 grants para `anon` y `authenticated`; `guardar_feriado_global` y `eliminar_feriado_global` `SECURITY DEFINER` de `cat_editor` sin `EXECUTE` para `anon` ni `authenticated`; las 3 funciones `SECURITY INVOKER` conservan el `EXECUTE` por defecto de `PUBLIC`, como `cat.items` del 19a, pero `anon` y `authenticated` no tienen `USAGE` en `cat`. Data API: `Accept-Profile: cat` sobre `feriado` y `Content-Profile: cat` sobre `rpc/fechas_feriado` dan 406 `PGRST106`. Asesores de seguridad: los mismos 2 avisos de Auth, ninguno nuevo. Humo con un script que arma la lib contra la base de dev en el tenant `humo-14` (no operador): lista de 2026 con 16 fechas y de 2027 con 16, Fiestas Patrias en 2027-07-28 con `editable: false`; `sumarDiasHabiles(2026-10-07, 3)` da 2026-10-12 (TR-CA-075); un feriado de sucursal en Cayma el 2026-10-09 da 2026-10-13 en Cayma y 2026-10-12 en Principal (TR-CA-076); `esDiaHabil` false el 2026-07-28 y true el 2026-07-27; un feriado del tenant el 2026-10-08 da `FERIADO_DUPLICADO` «La fecha ya está registrada como feriado» (TR-CA-077). Limpieza: el feriado de prueba `01a1bb82-970d-72f7-8379-dbd3b28bd629` se borró (0 filas; `cat.feriado` vuelve a 18) y en el outbox quedan sus `feriado.actualizado` `CREADO` y `ELIMINADO`, con el tenant de `humo-14`, como traza para el spec 20. Sin HTTP: un token real de `plat.feriado.gestionar` exigía crear un usuario temporal en Auth |
| 2026-11-08 | dev | SPEC 19d paso 3: `manifiesto:aplicar:remoto` PLAT 1.12.0 | Sin migraciones. Manifiesto: 1 opción insertada (`plat.consola.catalogos`, «Consola > Catálogos», con `plat.catalogo.item_gestionar`); aplicarlo otra vez da `yaAplicado: true` y 0 cambios. |
| 2026-11-08 | dev | SPEC 19d paso 10: verificación en navegador (Playwright) con `plataforma-consola` en `127.0.0.1:4201`, API (3000) y worker locales (base y `SUPABASE_URL` de dev, Redis local) | Usuarios temporales `humo19d@vitrina.test` (`PLAT_PROPIETARIO` en `plataforma`) y `humo19d-cliente@vitrina.test` (`PLAT_ADMIN_CONFIGURACION` en `humo-14`): Admin API con clave aleatoria, membresía y asignación sembradas por MCP con autorización del usuario, TOTP por script local. OpenAPI real: `GET items-globales/{id}` con 200/401/403/404 y `CatalogoDto.importable`. Catálogo `HUMO19D_PAGO` (MIXTO) en versión 1; GLOBAL deja «Editable por el tenant» desmarcado y deshabilitado; filtros `alcance=MIXTO&q=pago` sobreviven a recargar. Ítems: DNI con `{longitud: 8, regex: ^\d{8}$}`; FUTURO con vigencia 2027-01-01, nota «No aparecerá… 01/01/2027» y estado `FUERA_DE_VIGENCIA`; clave libre `decimales` conservada al editar; borrado sin referencias. UBIGEO: sin acciones de ítems, nota de solo importación, `PUT items-globales` 409 `TABLA_SOLO_IMPORTACION`. Importación: CIE10 sin `descripcion` 400 «Falta la columna descripcion» sobre el paso 1; MONEDA con 3000 filas inválidas 422 con total, 100 filas y `errores-MONEDA-2026-11-08.csv` (3001 líneas). UBIGEO (autorizado): oficial 0 cambios, modificado con «(humo)» 1891 cambios, oficial otra vez 1891 cambios (restaurado) y oficial 0 cambios; indicador «En cola»/«Aplicando 99 %», panel con «Ver detalle», toast «UBIGEO importado: 0 altas, 0 cambios, 0 bajas», historial abierto con `APLICADA` sin recargar. Cliente: `mi-contexto` con `plat.catalogo.leer` y sin opciones de consola; aal1 en `/consola/catalogos` lleva a `/auth/mfa?returnUrl=%2Fconsola%2Fcatalogos`. axe sin `critical` ni `serious` (tras etiquetar el `input file`), sin scroll horizontal a 1280, 600 y 360 en claro y oscuro. No verificado en navegador: cierre de vigencia por `ITEM_REFERENCIADO` (ningún producto registra verificadores) y recarga o corte de red a mitad (UBIGEO aplica en unos 3 s). Limpieza: catálogo e ítem borrados, asignaciones revocadas, membresías `FINALIZADO`, usuarios y factores borrados de Auth; UBIGEO queda en v6 con los ítems oficiales; las importaciones del humo citan al espejo en `seg.usuario`. |
| 2026-11-09 | dev | SPEC 19d, ajuste pedido por el usuario: `db:up:remoto` | Aplica solo `01f_cat_items_busqueda.sql`: `cat.items_administracion` busca el texto también en los valores de `atributos` (ensayada antes en PGlite: aplicar, prueba SQL, revertir y reaplicar). MCP: la función usa `jsonb_each_text`; UBIGEO tiene 90 distritos con «AMAZONAS» en sus atributos. |
| 2026-11-10 | dev | SPEC 20a paso 8: `db:up:remoto` y MCP | Aplica `01e_sync_traza.sql` y `01g_aud.sql`. MCP: `sync.outbox` con `actor_id`, `ip` y `trace_id`; `aud.evento_auditoria` con RLS activa y forzada, solo políticas de `SELECT` e `INSERT`, triggers `evento_auditoria_encadenar` y `evento_auditoria_solo_insercion`; el dueño `postgres` (no superusuario) sin `UPDATE`, `DELETE` ni `TRUNCATE`, y los tres fallan con 42501; `anon`/`authenticated` sin `USAGE`, `SELECT` ni `INSERT`. Data API: `Accept-Profile: aud` (tabla) y `Content-Profile: aud` (`rpc/calcular_hash`) responden 406 `PGRST106`. Advisors de seguridad: solo los 2 avisos de Auth ya anotados. |
| 2026-11-10 | dev | SPEC 20a paso 8: humo en navegador (Playwright) con `plataforma-admin` en `127.0.0.1:4200`, API (3000) y worker locales (base y `SUPABASE_URL` de dev, Redis local) | La propietaria de `humo-14` ingresa con su clave y TOTP y crea la sucursal `HUMO20A` («Humo 20a»). En `aud.evento_auditoria`: `numero 1` del tenant, `hash_anterior` de 64 ceros, `OPERACION`/`EVENTO`, `accion sucursal.creada`, `event_id` igual al del outbox, `usuario_id` igual al `actor_id` del outbox, `sucursal_id` de la sede actual, IP `127.0.0.1`, `trace_id` NULL (el front no envía `traceparent`), `despues.codigo HUMO20A`; `aud.calcular_hash` reproduce el hash. El relay también auditó eventos ORG y de suscripción de otros tenants (7 filas en total, cadena por tenant, todos los hashes válidos). Sin errores en el worker, la API ni la consola. La fila y la sucursal quedan: la tabla es solo inserción. |
| 2026-11-10 | dev | SPEC 20b paso 8: `db:up:remoto`, `manifiesto:aplicar:remoto` PLAT 1.14.0 y MCP | Aplica solo `01g_aud_integridad.sql` (ensayada antes en PGlite: aplicar, prueba SQL, revertir y reaplicar). Manifiesto: 2 permisos insertados (`plat.auditoria.consultar` SUCURSAL, `plat.auditoria.exportar` SUCURSAL sensible), rol `PLAT_AUDITOR` insertado y `PLAT_PROPIETARIO` actualizado; aplicarlo otra vez da `yaAplicado: true` y 0 cambios; `seg.manifiesto_aplicado` con PLAT 1.14.0. MCP: `aud_lector` sin login, sin `BYPASSRLS` ni superusuario; `aud.tenants_con_eventos` `SECURITY DEFINER` de `aud_lector` y `verificar_cadena`/`maximo_numero` `SECURITY INVOKER` de `postgres`, las tres con `search_path=""`; `aud.verificacion_integridad` con RLS activa y forzada, políticas de `SELECT` e `INSERT` y trigger `verificacion_integridad_solo_insercion`; política `evento_auditoria_lector` solo para `aud_lector`; los 3 índices de consulta; `anon`/`authenticated` sin `SELECT` en la tabla ni `EXECUTE` de `tenants_con_eventos`. Data API: `Accept-Profile: aud` (`verificacion_integridad`) y `Content-Profile: aud` (`rpc/tenants_con_eventos`) responden 406 `PGRST106`. Advisors de seguridad: solo los 2 avisos de Auth ya anotados. |
| 2026-11-10 | dev | SPEC 20b paso 8: humo contra la API local (3000, base y `SUPABASE_URL` de dev) y el CLI del worker | `auditoria:verificar --remoto --completa`: `humo-14` OK (1 fila) y `humo-12-mvp8yvmy` OK (2 filas), código 0. Usuario temporal `humo20b@vitrina.test` (Admin API con clave aleatoria, TOTP por script local, membresía y asignación `PLAT_AUDITOR` TENANT en `humo-14` sembradas por MCP con autorización del usuario), token real de Supabase con `X-Sucursal-Id` de PRINCIPAL. `/v1/docs`: las 4 rutas de `/v1/aud` con sus códigos. `GET eventos` (noviembre): 200, la fila `sucursal.creada` del 20a con usuario y sucursal; `GET eventos/{id}`: 200 con `cambios` y el hash que reproduce la verificación; `exportar` con aal1: 401 `MFA_REQUERIDA`; con aal2: 200 `auditoria-20261101-20261130.xlsx`, hoja «Auditoría», y queda la fila `numero 2` `plat.auditoria.exportar` con `despues {filtros, filas: 1}`, quién, sucursal e IP; `GET integridad`: 200 `COMPLETA` OK; `tamano=101`: 400 `SOLICITUD_INVALIDA`. Incremental después: desde 1 hasta 2, OK. Limpieza: asignación revocada, membresía `FINALIZADO`, usuario y factor borrados de Auth; las filas de auditoría y de verificación quedan (solo inserción). |
| 2026-11-10 | dev | SPEC 20c paso 9: `manifiesto:aplicar:remoto` PLAT 1.15.0 y MCP | Sin migraciones. Manifiesto: 1 opción insertada (`plat.seguridad.auditoria`, «Seguridad > Auditoría», `/admin/auditoria`, `fact_check`, orden 7, con `plat.auditoria.consultar`); aplicarlo otra vez da `yaAplicado: true` y 0 cambios; `seg.manifiesto_aplicado` con PLAT 1.14.0 y 1.15.0. MCP, solo lectura y con `app.tenant_id` de `humo-14` en una transacción revertida: `seg.menu_usuario` del propietario trae «Auditoría» bajo «Seguridad» con orden 7; el otro miembro activo, sin `plat.auditoria.consultar`, no la trae. Sin ingreso con un usuario real: el menú del shell se probó con sesión falsa en el paso 7. |
| 2026-11-23 | dev | SPEC 50: `db:up:remoto` y humo con `SIMULADO` (casos de uso con TypeORM contra dev, sin HTTP, y worker local) | Aplica `01r_fe_prueba.sql`: columnas de prueba y producción en `fe.emisor`, ítem `NUBEFACT` en `PROVEEDOR_FE`. Tenant `humo-14`, empresa RUC 20614141418: `CONFIGURADO` → prueba `EN_PROCESO` → el worker la procesa `ACEPTADO` → `VERIFICADO`, un `fe.emisor.verificado` y su fila en `aud`. Producción rechazada con `PRODUCCION_NO_PERMITIDA` y `PROVEEDOR_SIMULADO_EN_PRODUCCION`. URL `https://169.254.169.254/x` rechazada (anti-SSRF). Token ausente del outbox, `aud` y logs |
| 2026-11-23 | dev | SPEC 50: humo con la cuenta demo de Nubefact (mismo emisor de `humo-14`, worker local) | `PUT` con `NUBEFACT`, RUTA y TOKEN de la cuenta demo (token a la bóveda, `plat.secreto.rotar` en `aud`). Prueba 2 con `B001`: `RECHAZADA`, código 21 «No puedes emitir comprobantes con esta serie». `serie_prueba` del ítem `NUBEFACT` cambiada a `BBB1` en dev (y en la semilla de `01r`). Prueba 3 con `BBB1`: registrada en Nubefact, `consultar_comprobante` da `aceptada_por_sunat: false` sin código (Nubefact envía a SUNAT al día siguiente); con la regla anterior quedaba `EN_PROCESO`. Con la regla nueva, prueba 4 `BBB1-4`: `ACEPTADA` («Registrado por el PSE; SUNAT aún no responde»), emisor `VERIFICADO`, un `fe.emisor.verificado`. Token ausente del outbox, `aud` y logs del worker. **Dato que queda:** el script de humo forzó `produccionPermitida = true` y el emisor de `humo-14` quedó en `PRODUCCION` (estado y ambiente) con la cuenta demo de Nubefact; no se emitió ningún comprobante (la emisión es del spec 51). `fe.emisor` no admite DELETE: se deja así, solo para humo |
| 2026-11-25 | dev | SPEC 45: humo de recordatorio con worker local de la rama consolidada 44-45-51 (base de dev, Redis local, `NOT_REMITENTE` `onboarding@resend.dev`) | `notificaciones:programar --en 1m` a `humo-14` con `PRUEBA_CORREO` al dueño de la cuenta de Resend: `enviar_en` 13:49:58, mensaje `ENVIADO` con `id_externo` a las 13:50:06 y programación `ENVIADA`. Tres mensajes de humo viejos (a `humo-45…`, dirección inventada) dan `validation_error` de Resend, como se espera sin dominio verificado |
| 2026-11-25 | dev | SPEC 44: humo de avisos de plataforma (mismo worker) | Sin eventos nuevos en el outbox: los últimos `suscripcion.por_vencer`, `tenant.suspendido` y `soporte.solicitado` reales de `humo-12-mvp8yvmy` se encolaron solo en `evt-not-avisos-plataforma` (así auditoría no registra una suspensión falsa), más un `aud.integridad.rota` sintético de `humo-14` encolado directo, sin outbox. Al dueño de la cuenta: los cuatro `ENVIADO` con `id_externo` («Tu suscripción a REST vence en 3 días», «La cuenta de Humo spec 12 fue suspendida», «Soporte pide acceso a Humo spec 12 (ticket SOP-180016)», «Integridad de auditoría rota en el tenant …» a `NOT_CORREO_OPERACION`). El otro propietario de `humo-12` (`humo18-c…`) da `validation_error` (sin dominio). Reencolar los mismos eventos: 0 mensajes nuevos y 4 filas en `sync.evento_procesado` del consumidor |
| 2026-11-25 | dev | SPEC 51: humo por HTTP con API local de la rama consolidada (puerto 3051, base y `SUPABASE_URL` de dev, Redis local) | Usuario temporal por Admin API; tenant `humo-51` sembrado por SQL con empresa RUC 20605051511, sucursal `0000`, `PLAT_PROPIETARIO` alcance TENANT, emisor `SIMULADO` `BETA` `VERIFICADO` y series `B001`/`F001`. Token `aal1` con el `tenant_id` de `humo-51`. Factura a RUC 20512345671: 201 `F001-00000001`, 100 + 18 = 118; misma `Idempotency-Key` y cuerpo: 200 `repetido true`; misma clave con otro cuerpo: 409 `IDEMPOTENCIA_CONFLICTO`; boleta sin adquirente S/ 59: 201; boleta S/ 850 sin adquirente: 422 `BOLETA_REQUIERE_ADQUIRENTE`; sin clave: 400; `GET` 200 con líneas y `tasa_igv 0.1800`. Emisor pasado a `REDUCIDO_RESTAURANTES`: boleta 100 → IGV 10,50 (0,105) y total 110,50; de vuelta a `GENERAL`, el mismo `total_esperado` da 422 `TOTAL_NO_COINCIDE`. `B001` 1..22 y `F001` 1 sin huecos (los 422 no consumen número); 23 `cpe.emitido` y 23 `fe.comprobante.emitir` en `aud.evento_auditoria`; `UPDATE` sobre `fe.comprobante` rechazado (23001). TR-RNF-001 no medible en local: `GET /seg/mi-contexto` ya tarda p50 2,8 s (API local contra el pooler de us-west-2); `POST` p50 4,9 s y `GET` p50 3,0 s. Se mide en staging. Limpieza: asignación revocada y membresía `FINALIZADO` («Fin del humo del spec 51»), usuario bloqueado en Auth; `humo-51` queda en `PRUEBA` con su emisor y sus 23 comprobantes (inmutables) para el spec 52 |
| 2026-12-28 | dev | SPEC SP-04 paso 12: `db:up:remoto` y activación de `sazonpos_app` | Aplica solo `02z_contrato_rest.sql`. MCP: `sazonpos_app` ejecuta las 9 funciones públicas y ninguna interna, con `USAGE` solo en `contrato_rest` y `public`; `anon`, `authenticated` y `service_role` sin acceso; los dos roles sin `BYPASSRLS` ni superusuario. Asesores de seguridad: los mismos 3 avisos de antes. Login activado con autorización del usuario por un script local que generó la contraseña, envió a la base solo su hash SCRAM y guardó la cadena en `.env` (`DATABASE_SAZONPOS_URL`), sin mostrarla |
| 2026-12-28 | dev | SPEC SP-04 paso 13: humo por el pooler (6543) como `sazonpos_app` con `humo-14` | Lecturas: 3 sucursales, 65 permisos, versiones, un parámetro (`DEFECTO`) y 4 medios de pago. Escrituras en `ROLLBACK`: evento, auditoría y acceso denegado responden; evento repetido `23505`, `tenant.suspendido` `EVENTO_NO_PERMITIDO`, sucursal de otro tenant `SUCURSAL_AJENA`, `BOLETA` `SERIE_SUNAT_NO_PERMITIDA`, serie inexistente `SERIE_NO_DISPONIBLE`. Sin tenant: 0 sucursales y `TENANT_SIN_REST`. Con `42501`: leer `seg.usuario`, cambiar `seq.serie`, insertar en `sync.outbox`, llamar a una función interna y `SET ROLE` al dueño o a `postgres`. Después, los mismos conteos que antes: 356 en `sync.outbox`, 163 en `aud.evento_auditoria` y 115 en `seg.evento_seguridad` |

_Las filas de los pasos 1 a 8 que faltan se agregan al ejecutarlos, con fecha, ambiente y resultado._

## Correo de Auth (spec 08)

- El SMTP por defecto de Supabase solo entrega a miembros del equipo del proyecto y con un límite muy bajo por hora.
- dev: SMTP propio con Resend (Authentication → Emails → SMTP Settings): host `smtp.resend.com`, puerto `465`, usuario `resend`, contraseña = API key de Resend (solo en el panel). Sin dominio verificado, el remitente es `onboarding@resend.dev` y Resend solo entrega al correo dueño de la cuenta.
- Antes de usuarios reales: dominio verificado en Resend y remitente `no-reply@<dominio>`.
- Email OTP Expiration en 86400 s: el enlace de Supabase dura 24 h; la invitación propia, 72 h (`SEG_INVITACION_HORAS`).
- `SEG_URL_INVITACION` debe estar en Authentication → URL Configuration → Redirect URLs.
| 2026-11-25 | dev | SPEC 51c: `db:up:remoto`, humo del adaptador contra la beta real de SUNAT y prueba del emisor (casos de uso con TypeORM contra dev, sin HTTP, y worker local) | Aplica `01v_fe_sunat_directo.sql`: ítem `SUNAT` en `PROVEEDOR_FE` (versión del catálogo 5). `FE_HUMO_SUNAT_BETA=1` con el RUC del usuario, `MODDATOS` y un `.pfx` autofirmado (scratchpad): factura `F001` y boleta `B001` `ACEPTADO` código 0 con CDR; firma SHA-256 y correlativo de 8 dígitos en el nombre aceptados; el ZIP del CDR trae una carpeta `dummy/` además del `R-….xml`. Tenant `humo-51c` (empresa con domicilio, ubigeo 150101 y sucursal principal `0000`): `PUT` con `url_proveedor` → `URL_PROVEEDOR_NO_PERMITIDA`; usuario con el RUC → `USUARIO_SOL_INVALIDO`; sin URL → `url_proveedor` null; con el `.pfx` `CONFIGURADO`; prueba 1 `BP01-00000001` enviada por el worker local con `sendBill`: `ACEPTADA` («La Boleta numero BP01-00000001, ha sido aceptada»), `VERIFICADO` y un `fe.emisor.verificado`. Clave SOL, clave del `.pfx` y sobre SOAP ausentes del outbox, `aud` y logs del worker (en `aud` solo el usuario `MODDATOS` de la vista). **Dato que queda:** tenant `humo-51c` con su emisor `VERIFICADO` en beta |
| 2026-11-25 | dev | SPEC 52: `db:up:remoto` y humo del envío a la beta real de SUNAT con el worker local | Aplica `01w_arc_carga_sistema.sql` y `01x_fe_envio.sql`. En el tenant `humo-51c` (emisor `SUNAT` `VERIFICADO` del 51c) se crean por SQL las series `F001` y `B001` de la sucursal principal (autor: usuario de prueba `humo51-cbe0fe`). Factura `F001-00000001` y boleta `B001-00000001` emitidas con `ComprobantePort.emitir` desde un script temporal con TypeORM contra dev (sin HTTP: el tenant no tiene usuarios con acceso; el `POST` lo cubren las pruebas del 51). El worker local las toma de `cpe.emitido` → `fe-envios` → `sendBill`: las dos `ACEPTADO` código 0 («La Factura/Boleta numero …, ha sido aceptada») en 904 y 762 ms, versión 2, hash, un intento `ACEPTADO` en `fe.envio`, XML (`RUC-TT-SERIE-NUMERO.xml`, ~7,7 kB) y CDR (`R-….zip`, ~1,3 kB) como archivos `SISTEMA` `DISPONIBLE` sin `creado_por` en `arc.archivo` y en el bucket `archivos`, y un `cpe.aceptado` por comprobante en el outbox, sin datos del adquirente. El log del worker no trae la clave SOL, el adquirente ni el sobre SOAP. **Datos que quedan:** las dos series, los dos comprobantes con sus intentos y los cuatro archivos en `humo-51c` |
| 2026-12-05 | dev | SPECS 55 y 80: `db:up:remoto` y manifiesto PLAT 1.38.0 | Aplica `02j_fe_resumen_baja.sql`, `02k_not_aviso_resumen_baja.sql` y `02l_rep.sql`. Manifiesto: 3 permisos (`plat.fe.baja` sensible, `plat.reporte.ejecutar`, `plat.reporte.comprobantes_emitidos`), `PLAT_PROPIETARIO` actualizado, 2 parámetros (`plat.fe.resumen_hora`, `plat.fe.plazo_baja_dias`) y 1 reporte creado; la segunda aplicación da 0 cambios (`sinCambios: 1`). MCP: `fe.resumen_diario`, `fe.resumen_item`, `fe.comunicacion_baja` y `fe.solicitud_baja` con RLS activa y forzada; `rep_plat.comprobantes_emitidos` con `security_invoker=true`; `anon`/`authenticated` sin `SELECT` en las tablas nuevas, `rep.definicion` ni la vista; plantillas `FE_RESUMEN_RECHAZADO` y `FE_BAJA_RECHAZADA`. Advisors: solo los avisos de Auth ya anotados |
| 2026-12-05 | dev | SPEC 55: humo de resumen diario y bajas en la beta real de SUNAT con el worker local | Tenant `humo-51c` (emisor `SUNAT` `VERIFICADO`). Por SQL: serie `NOTA_CREDITO` `B001` y `plat.fe.resumen_hora` = `00:00` para la empresa. Emisión con `ComprobantePort` desde un script temporal (contexto de Nest de la api contra dev, sin HTTP). Primer intento: `RC-20261205-1` con `B001-00000003` y `-04` **rechazado** al enviar, 2992 «Tasa del tributo faltante para código 1000»: al `SummaryDocuments` le faltaba `cac:TaxCategory/cbc:Percent`; se corrigió en el código. Ese rechazo verificó TR-CA-147: `fe.resumen.rechazado` publicado y las dos boletas siguen `PENDIENTE_ENVIO` sin volver a entrar. Tras la corrección: `RC-20261205-2` (`B001-00000005` y `-06`, `ADICIONAR`) → ticket, `getStatus` código 0 a los 58 s, las dos `ACEPTADO` con el CDR del resumen. NC tipo 01 `B001-00000001` sobre `B001-00000005` (hereda `RESUMEN`) y baja de `B001-00000006` (vía `RESUMEN`) → `RC-20261205-3` (`ADICIONAR`, `ANULAR`) aceptado: NC `ACEPTADO` y `B001-00000006` `ANULADO`. Factura `F001-00000004` aceptada por `sendBill` y dada de baja (vía `BAJA`) → `RA-20261205-1` enviada a los 7 s, aceptada, `ANULADO`. XML, CDR y hash en cada comprobante, resumen y comunicación; outbox con 4 `cpe.aceptado`, 2 `cpe.anulado`, 2 `fe.resumen.aceptado`, 1 `fe.resumen.rechazado` y 2 `fe.baja.solicitada`, sin datos del adquirente; 2 `fe.comprobante.baja` en `aud.evento_auditoria` con el motivo. **Datos que quedan:** los 7 comprobantes, 3 resúmenes, 1 comunicación, 2 solicitudes, la serie `B001` de NC y el parámetro de hora en `humo-51c`; `B001-00000003` y `-04` quedan `PENDIENTE_ENVIO` hasta el reenvío manual (specs 57 y 58) |
| 2026-12-28 | dev | SPEC SP-05: migraciones, copia y humo de SazónPOS desde `project-restaurant` | 48 tablas en 12 esquemas con CRUD para `sazonpos_app`, sin `CREATE` ni `TRUNCATE`; `anon` y `authenticated` sin acceso. Copia del restaurante `b71a80e4-…`: 17 tablas con la misma huella que el origen, 28 tablas excluidas vacías y origen sin cambios. Humo: ingreso, carta, recetas, mesas, caja, pedido y cobro de S/ 7.00, y carta QR sin sesión; sin `42501`. Quedan de prueba el administrador temporal, un invitado, el pedido `20261228-0001`, sus 15 movimientos de inventario, una caja abierta y la Mesa 01 en `LIMPIEZA`. La API de la plataforma arranca en modo estricto contra la misma base, tras registrar con `eventos:registrar:remoto` 3 esquemas pendientes de otros specs (`persona.cancelacion_aprobada@1`, `consentimiento.revocado@2`, `cms.marco.actualizado@1`) |
| 2026-12-28 | dev | SPEC SP-06: `db:up:remoto`, tenant del piloto, base del restaurante rehecha y humo | Aplica solo `03a_contrato_rest_organizacion.sql`. `sazonpos_app` ejecuta 11 funciones; `anon` y `authenticated`, ninguna; asesores sin avisos nuevos. Tenant `rincon-del-blady` (REST, `PRUEBA`) con sucursal `PRINCIPAL` `01a2be96-83f5-75bc-b54c-95abbc03b2e8` y `CAJA-01`. Migraciones del restaurante revertidas y reaplicadas con `1700000000002`; copia con los mismos conteos, salvo el terminal `ONLINE`, que no se copia. Humo como `restaurant_admin`: ingreso, configuración, carta, áreas, caja, venta de S/ 13.00 y carta QR sin sesión; sin `42501`. Con `CAJA-01` inactiva, la sesión abierta se cerró (S/ 113.00, sin diferencia) y abrir otra dio 409. No se probó en dev el pedido por QR ni la cuenta de mesa. Quedan de prueba el administrador temporal, un pedido, un cliente y una sesión cerrada |
| 2026-12-28 | dev | SPEC SP-07: `db:up:remoto` y migración de `project-restaurant` | Aplica solo `03b_contrato_rest_roles.sql`. `sazonpos_app` ejecuta 12 funciones; `anon` y `authenticated`, ninguna; asesores sin avisos nuevos. `1700000000003` borra las cuatro columnas de credenciales y vacía `user_restaurant_roles`. `roles_usuario` devuelve `REST_ADMIN_LOCAL` para el propietario de `rincon-del-blady` |
| 2026-12-28 y 2026-12-30 | dev | SPEC SP-07: humo contra la API local del restaurante con tokens reales | Propietario (`aal2`) y un cajero con `REST_CAJERO` en `PRINCIPAL`: perfil 200 con su rol; sin token o con uno inventado, 401; `/auth/login`, 404; carta QR y mesas públicas sin token, 200; cajero en `/payments/statistics`, 403. Abrir caja, pedido de S/ 2, pago en efectivo y cierre, con la caja y el pago a nombre del `sub` del cajero. El socket del cajero sigue conectado; sin token o inválido se desconecta. Membresía suspendida: el mismo token recibe 403 y el socket se desconecta; reactivada, 200. Sin `42501` ni tokens en el log. Un `POST /payments` sin `payment_type` dio 500 (anterior a SP-07). **Cuenta del cajero:** Resend sin dominio solo entrega al dueño y tampoco acepta alias, así que se creó con la Admin API y, con autorización del usuario, se reemplazó el `token_hash` de su invitación; la aceptó desde la página normal. No se probó la entrega del correo. Quedan de prueba el cajero (activo), una sesión cerrada, un pago y el pedido `20261228-0001` pendiente |
| 2026-12-30 | dev | SPEC SP-08: humo en navegador (Playwright) con SazónPOS en `127.0.0.1:4202`, su backend en 3001, `plataforma-admin` en 4200 y la API en 3000 | Cajero de `rincon-del-blady`: caja con S/ 50, cobro de S/ 2 y cierre con diferencia 0; `plataforma-admin` abre con esa sesión y, al salir de SazónPOS, pide ingresar. Membresía suspendida por SQL con autorización del usuario: «No tiene acceso»; reactivada (`ACTIVO`, versión 6), vuelve a entrar. Backend apagado: «Reintentar», sin cerrar la sesión. Propietario con Google y TOTP en `/auth/mfa`: regresa a SazónPOS con `aal2` (`amr totp,oauth`). Cuenta de Google sin invitación: validada por el usuario. Importación de 3 insumos con progreso, sin token en la URL. Carta QR, inicio y menú sin sesión y sin errores. Quedan de prueba una venta de S/ 2, el cliente «Cliente de humo SP-08» y tres insumos `HUMO-SP08-*` desactivados |
| 2026-12-30 | dev | SPEC SP-11: `db:up:remoto` y manifiesto REST 1.1.0 | Aplica solo `03d_contrato_rest_retiro_roles.sql`. `sazonpos_app` ejecuta 12 funciones; `anon` y `authenticated`, ninguna. El manifiesto actualiza un rol: `REST_MOZO` pasa de 13 a 15 permisos, con `rest.pedido.crear` y `rest.pedido.cambiar_estado`. Asesores de seguridad: los mismos cuatro avisos que antes de aplicar |
| 2026-12-30 | dev | SPEC SP-11: humo en navegador con el backend local en `SOMBRA` y `PERMISOS`, tenant `rincon-del-blady` | **Administrador:** edita un producto y lo restaura, suma stock, ve los movimientos y crea compras. Enviar y recibir se hizo por la API en los dos modos y, tras corregir los estados, desde la pantalla en `PERMISOS`. **Mozo:** abre mesa, envía un pedido y lo entrega; anular da 403 por `status` y por `/cancel`. **Cajero:** cobra la mesa, vende, cierra la caja y descarga el reporte. La cuenta se pidió por la API. No había mozo: con autorización del usuario, la cuenta del cajero tuvo `REST_MOZO` por SQL durante esa parte y volvió a `REST_CAJERO`. Quedan de prueba tres compras `PO-202612-0001` a `0003` recibidas (con cantidad recibida 0, anteriores a la corrección) y sus movimientos, con el stock de vuelta en 0; los pedidos `20261230-0005` y `-0006`, dos ventas de S/ 2, las mesas 02 y 03 en `LIMPIEZA` y dos cajas cerradas. La `TERM-001-20261230-1523` cerró con S/ 0.20 contados de S/ 54 esperados por un error del guion de prueba |
| 2026-12-30 | dev | SPEC SP-12: humo en navegador con el backend local, primero en `SOMBRA` y luego en `PERMISOS`, tenant `rincon-del-blady` | **Cajero:** elige sucursal, la conserva al recargar, y la caja de una no aparece en la otra. Cobra la mesa 01 y cierra con diferencia 0. Con la sucursal inactiva ve la franja y cierra su caja. **Propietario:** importa un insumo, va a «Usuarios» y vuelve a la misma pantalla. **Reloj adelantado:** con actividad solo en SazónPOS, `plataforma-admin` sigue abierta a los 41 minutos; tras 32 sin actividad se cierran las dos. **Quedan 403:** Inventario con el cajero y los empaques con la sucursal inactiva |
| 2026-12-30 | dev | SPEC SP-12: datos que quedan del humo | Creados por SQL con autorización del usuario: sucursal `HUMO-SP12` (inactiva) con su restaurante, la caja `CAJA-SP12`, el terminal `TERM-SP12` y el rol `REST_CAJERO` del cajero en ella. También el insumo `HUMO-SP12-01` (inactivo), el pedido `20261230-0007` de S/ 2 y dos cajas cerradas |
| 2026-12-30 | dev | SPEC SP-12b: `db:up:remoto` | Aplica solo `03e_contrato_rest_usuarios.sql`. `sazonpos_app` ejecuta 13 funciones; `anon` y `authenticated` no pueden ejecutar la nueva. Asesores de seguridad: los mismos cuatro avisos que antes de aplicar |
| 2026-12-30 | dev | SPEC SP-12b: humo en navegador con el backend local en `PERMISOS`, tenant `rincon-del-blady`, sucursal principal | **Administrador:** registra a un usuario como empleado, lo edita, recarga y ve los cambios; lo desactiva, lo activa y lo da de baja; filtra por los cuatro estados; cambia la disponibilidad de un producto y la restaura. **Mozo:** abre la mesa 04, envía un pedido y pide la cuenta; no ve «Cancelar orden» ni «Liberar mesa». **Cajero:** abre caja con S/ 50, cobra la mesa desde otra pestaña y, sin recargar la primera, el cierre espera S/ 52; cierra con diferencia 0. Inventario ya no le muestra Ingredientes ni Compras. **Cocina:** cambia «Disponible», no puede cambiar «Activo» y ve la receta en solo lectura. Ningún 403 ni error de consola. **Defecto encontrado:** con el servidor en hora de Lima, la fecha de ingreso se guardaba un día antes; se corrige en un PR aparte |
| 2026-12-30 | dev | SPEC SP-12b: datos que quedan del humo | La ficha `HUMO-SP12B` del propietario (terminada, con la fecha de ingreso un día antes por el defecto), el pedido `20261230-0008` de S/ 2, la caja `TERM-001-20261230-1826` cerrada y la mesa 04 en `LIMPIEZA`. No había mozo ni cocina: con autorización del usuario, la cuenta del cajero tuvo `REST_MOZO` y `REST_COCINA` por SQL durante esas partes y volvió a `REST_CAJERO` |
| 2026-12-30 | dev | SPEC SP-13: `db:up:remoto`, `eventos:registrar:remoto` y `manifiesto:aplicar:remoto` REST 1.2.0 | Aplica `03f`, `03g` y `03h`. Registra `serie.creada@2` y `serie.estado_cambiado@2`; 4 parámetros nuevos. `sazonpos_app` ejecuta 16 funciones y `anon` y `authenticated` ninguna. `TASA_IGV`: 0.18, 0.105 hasta el 2026-12-31 y 0.15 para 2027. Asesores de seguridad: los mismos cuatro avisos |
| 2026-12-30 | dev | SPEC SP-13: `migration:run` y `series:crear` del restaurante | Principal: `P001` desde 8 y `C001` desde 3. Humo SP-12: `P002` y `C002` desde 0 |
| 2026-12-30 | dev | SPEC SP-13: humo en navegador con el backend en `PERMISOS` y la API nueva en local, tenant `rincon-del-blady`, sucursal principal | **Propietario:** abre «Parámetros»; la tarifa 9 llega a la ruta pública y restablecerla devuelve 0; deja 8, 30 y 10000. Crea `PO-202612-0004` y el pedido `20261230-0009` (IGV 0,31 de S/ 2). Series completa en claro, oscuro y 600 px; pantalla del restaurante a 600 px sin «Configuraciones». **Cajero:** no ve «Parámetros»; vende `POS-20261230-0010` y cierra con S/ 52 esperados, S/ 52 contados y diferencia 0. Consola sin errores |
| 2026-12-30 | dev | SPEC SP-13: datos que quedan del humo | La orden de compra `PO-202612-0004` («Humo SP-13»), el pedido `20261230-0009` anulado, la venta `POS-20261230-0010` de S/ 2 y la caja `TERM-001-20261230-2030` cerrada. La mesa B01 quedó disponible |
| 2026-12-31 | dev | SPEC SP-14: `manifiesto:aplicar:remoto` REST 1.3.0 y `migration:run` del restaurante | Registra 5 esquemas `rest.*@1` y crea 4 triggers. `sazonpos_app` ejecuta `core.publicar_evento_rest`; `anon` y `authenticated`, no |
| 2026-12-31 | dev | SPEC SP-14: humo en navegador con el backend en `PERMISOS`, tenant `rincon-del-blady`, sucursal principal | **Cajero:** crea y anula `20261231-0001`: eventos 419 y 420 con actor y según su esquema, una fila de auditoría y la mesa B01 libre. **Administrador:** fija «Sal gruesa» en 151 y en 150, y cada valor se mantiene al recargar: eventos 421 y 422 y dos filas. Las tres filas salen en «Auditoría» de `plataforma-admin`. El relay pasó de 383 a 420 sin fallidos; 421 y 422 quedan en cola. Consola sin errores, salvo el 404 de `/v1/aud/integridad`, que no es de SP-14 |
| 2026-12-31 | dev | SPEC SP-14: datos que quedan del humo | El pedido `20261231-0001` anulado, su atención de mesa cerrada, dos movimientos de «Sal gruesa» que se compensan, 4 eventos y 3 filas de auditoría |
| 2026-12-31 | dev | SPEC SP-15: `migration:run` del restaurante | No había cajas abiertas (13 cerradas). Aplica solo `1700000000006`. `sazonpos_app` lee y escribe `pos.pos_session_medios`; `anon` y `authenticated`, no. Asesores de seguridad: ninguno sobre lo nuevo |
| 2026-12-31 | dev | SPEC SP-15: humo en navegador a 1280 y 600 px con el backend en `PERMISOS`, tenant `rincon-del-blady`, sucursal principal, con el administrador | Abre caja con S/ 50. Vende `POS-20261231-0002` de S/ 4 con 2.50 en efectivo y 1.50 por Yape: recibe 5 y el vuelto es 2.50. Cobra la mesa B01 (`20261231-0003`) con dos táperes: S/ 5, con 2 en efectivo y 3 por Plin. Reembolso de 0.50 por Yape contra la API, porque no tiene pantalla. Cierra con S/ 54.50 exactos, Yape 1 y Plin 2: diferencia de −1 con nota. El historial, el Excel, el listado filtrado por Yape y la auditoría coinciden; una caja anterior muestra sus totales. Consola sin errores. **Defecto encontrado y corregido:** al abrir el detalle del historial, los nombres de los medios quedaban fuera de la vista |
| 2026-12-31 | dev | SPEC SP-15: datos que quedan del humo | Los pedidos `POS-20261231-0002` y `20261231-0003`, 4 pagos, la caja `TERM-001-20261231-1748` cerrada, la mesa B01 en `LIMPIEZA`, 13 eventos y 2 filas de auditoría de caja |
| 2026-12-31 | dev | SPEC SP-15b: `manifiesto:aplicar:remoto` REST 1.4.0 y `migration:run` del restaurante | Agrega 1 permiso y actualiza 3 roles: administrador, encargado y cajero. No había cajas abiertas. Aplica solo `1700000000007`. `sazonpos_app` lee y escribe `pos.pos_session_movimientos`; `anon` y `authenticated`, no. Asesores de seguridad: ninguno sobre lo nuevo |
| 2026-12-31 | dev | SPEC SP-15b: humo en navegador a 1280 y 600 px con el backend en `PERMISOS`, tenant `rincon-del-blady`, sucursal principal | **Administrador:** abre con S/ 100, ingresa 50, egresa 30 y anula otro egreso de 10; un egreso de 500 no se puede registrar. Cierra con S/ 120 esperados y contados, sin nota. El historial, el Excel de sesión y el consolidado muestran 50 y 30. **Cajero, a 1280 px:** abre con S/ 20, egresa 5, «Anular» exige un motivo y cierra con S/ 15 sin nota. Quitando el permiso de la respuesta del perfil, el botón desaparece. La auditoría lleva el efectivo antes y después, sin el detalle. Consola sin errores. **Defecto encontrado y corregido:** a 600 px, «Cerrar caja» quedaba fuera de la barra |
| 2026-12-31 | dev | SPEC SP-15b: datos que quedan del humo | Las cajas `TERM-001-20261231-1841` y `TERM-001-20261231-1849` cerradas, 4 movimientos (uno anulado) y su auditoría. Ninguna venta |
| 2027-01-01 | dev | SPEC SP-16: `db:up:remoto`, `manifiesto:aplicar:remoto` REST 1.5.0 y `migration:run` del restaurante | Aplica solo `03i`, 1 parámetro nuevo y solo `1700000000008`. Los 15 productos y las 21 líneas quedan en `NIU` y `10`; ningún `tax_amount` cambió. `NIU`, `ZZ`, `10`, `20` y `30` vigentes, y las tres afectaciones onerosas. Asesores de seguridad: ninguno sobre lo nuevo |
| 2027-01-01 | beta de SUNAT | SPEC SP-16: boleta exonerada en `ZZ` con la leyenda 2002 (`sunat-beta.humo.spec.ts`, RUC de prueba `20000000001`, `.pfx` autofirmado) | `B001-08823701` `ACEPTADO`, código 0, sin observaciones. Enviada con el adaptador, sin API ni base |
| 2027-01-01 | dev | SPEC SP-16: humo en navegador a 1280 y 600 px con el backend en `PERMISOS`, tenant `rincon-del-blady`, sucursal principal | **Cajero:** el pasaporte `ab123456` se guarda como `AB123456`, persona natural, y la segunda venta encuentra al cliente. **Administrador:** pasa «Refresco de MARACUYA» a Exonerado y lo ve al reabrirlo. Venta de S/ 2 gravados y S/ 2 exonerados: IGV 0.31 en el carrito y en la base. Con la exoneración activa, el carrito dice «Exonerado de IGV (Amazonía)» y la venta guarda total 4, IGV 0 y las dos líneas en `20`. Cajas cerradas sin diferencia. Consola: el 404 del cliente que aún no existe y un 401 de soporte en el ingreso a `plataforma-admin` |
| 2027-01-01 | dev | SPEC SP-16: datos que quedan del humo | Las ventas `POS-20270101-0001` a `0004`, el cliente con pasaporte `AB123456` y las cajas `TERM-001-20270101-1216` y `TERM-001-20270101-1224`. Producto en Gravado y exoneración en `false`. Con esas líneas en `20` y ese cliente, la reversa de `1700000000008` se niega en dev |
| 2027-01-01 | dev | SPEC SP-16b: `migration:run` del restaurante | Aplica solo `1700000000009`. De 1776 insumos, 11 `Kilo` y 3 `Lata` pasan a `KILO` y `LATA`. Quedan 6 unidades distintas, todas de la lista. Iguales antes y después: suma de stock (227504.43), de mínimos (78217.1), de costos (40667.369) y de cantidades de receta (2.722) |
| 2027-01-01 | dev | SPEC SP-16b: humo en navegador a 1280 y 600 px con el backend en `PERMISOS`, tenant `rincon-del-blady`, sucursal principal, como administrador | Insumo en kilos con stock 1 y plato con 50 gramos: la receta ofrece solo kilogramo, gramo, libra y onza. La venta `POS-20270101-0005` pasa a cocina y el stock queda en 0.95, con su movimiento de 0.05. La unidad de ese insumo está bloqueada con el motivo; la de uno sin uso cambia de kilogramo a litro. La compra `PO-202701-0005` y su recepción muestran `KILO` sin dejar editarlo, y el stock sube a 2.95. La plantilla se importa con su unidad de ejemplo, cambiando solo SKU y nombre porque ya existe un «Tomate Cherry». Caja cerrada sin diferencia. Consola sin errores. Para que el insumo de prueba saliera en la compra, el navegador pidió la lista filtrada: la pantalla solo carga 20 |
| 2027-01-01 | dev | SPEC SP-16b: datos que quedan del humo | La venta `POS-20270101-0005`, la compra `PO-202701-0005`, la caja `TERM-001-20270101-1310`, los insumos `HUMO-SP16B-1` a `3` de baja y el plato `HUMO-SP16B-P` como no disponible. El stock de los demás insumos no cambió. El script avanzó por error `PO-202612-0004`, del humo de SP-13, a «Enviada»; se devolvió a «Pendiente» por SQL |
| 2027-01-01 | beta de SUNAT | SPEC SP-17: boleta de 5 líneas de 3 × 0.60 con `precio_unitario` (`sunat-beta.humo.spec.ts`, RUC de prueba `20000000001`, `.pfx` autofirmado) | `B001-08832207` `ACEPTADO`, código 0, sin observaciones |
| 2027-01-01 | dev | SPEC SP-17: `manifiesto:aplicar:remoto` REST 1.6.0 y `migration:run` del restaurante | 1 permiso nuevo y 3 roles actualizados. Aplica solo `1700000000010` |
| 2027-01-01 | dev | SPEC SP-17: preparación de `rincon-del-blady` en `plataforma-admin`, como propietario | Domicilio «Dirección de prueba 123» y ubigeo `150101`. Emisor `SIMULADO` con `.pfx` autofirmado: prueba aceptada, `VERIFICADO`. `PLAT_CAJA` para el cajero de prueba, alcance `TENANT` |
| 2027-01-01 | dev | SPEC SP-17: humo con API, worker y backend locales (`PERMISOS`), sucursal principal, como cajero | **Pantalla de caja:** cobra sin comprobante, la respuesta no cambia y la consola queda sin errores. **Por la API:** venta de S/ 6 con boleta → `B001-00000001`; mesa con dos pedidos y un táper, S/ 7 a un RUC → `F001-00000001`; con la API apagada, la venta se cobra y queda `POR_EMITIR`; corregirla responde `CORRECCION_NO_PERMITIDA` y el reintento obtiene `B001-00000002`. El monitor muestra los tres aceptados por lo cobrado. Caja cerrada sin diferencia. Tiempos: la emisión tarda 8,2 y 8,8 s en TR-FE; el cobro completo, 14,7 s en caja y 29,2 s en mesa; sin emitir, 9,2 s |
| 2027-01-01 | dev | SPEC SP-17: datos que quedan del humo | Las ventas `POS-20270101-0006`, `0007` y `0010`, los pedidos de mesa `20270101-0008` y `0009`, los tres comprobantes, la caja `TERM-001-20270101-1455`, el emisor, el domicilio de prueba y el rol del cajero. Con esos comprobantes, la reversa de `1700000000010` se niega en dev |
| 2027-01-01 | dev | SPEC SP-18: `manifiesto:aplicar:remoto` REST 1.7.0 | 1 parámetro nuevo, sin otros cambios. Encendido por la API en la sucursal principal de `rincon-del-blady` (`PUT` 200) |
| 2027-01-01 | dev | SPEC SP-18: humo con API, backend (`PERMISOS`) y frontend locales, identidad de prueba, como propietario | **Caja:** apagado, muestra el formulario anterior. Encendido, boleta sin datos → `B001-00000003` en 11,6 s; el DNI completa el nombre; un RUC NO HABIDO bloquea la factura. **Mesa:** S/ 5.50 con táper a un RUC → `F001-00000002` en 23,5 s. **Ticket:** PDF de 4579 bytes en 10,7 s y llamada a imprimir. **Con la API apagada:** la venta se cobra en 6,5 s y el contador marca 1 en Caja y en Mesas; al encenderla, el reintento obtiene `B001-00000004` y el contador desaparece. Los tres quedan `ACEPTADO` con el worker. En la consola, solo el 404 de un documento que no es de un cliente |
| 2027-01-01 | dev | SPEC SP-18: datos que quedan del humo | Las ventas `POS-20270101-0011` y `0014`, el pedido de mesa `20270101-0013`, el pedido suelto `20270101-0012` (anulado), los tres comprobantes, dos sesiones de caja cerradas sin diferencia y el parámetro encendido |
| 2027-01-01 | dev | SPEC SP-18: el mismo humo como cajero (`REST_CAJERO` y `PLAT_CAJA`) | Caja, boleta sin datos → `B001-00000005` en 13,7 s. Mesa de S/ 4 con factura a un RUC → `F001-00000003` en 21,9 s, y su ticket en 8,8 s. Con la API apagada la venta se cobra en 6,5 s, el contador marca 1 y el reintento obtiene `B001-00000006`. Los tres quedan `ACEPTADO`. Caja cerrada con S/ 8 sin diferencia |
| 2027-01-01 | dev | SPEC SP-18: datos que quedan del humo como cajero | Las ventas `POS-20270101-0015` y `0017`, el pedido de mesa `20270101-0016`, los tres comprobantes y una sesión de caja cerrada. Las mesas T01 y B02 vuelven a `DISPONIBLE` |
| 2027-01-01 | dev | SPEC SP-18b: humo con API, worker, admin, backend (`PERMISOS`) y frontend locales, como cajero | La lista muestra los 9 comprobantes, sin desborde a 600 px. El detalle confirma el estado en 9,9 s. Ticket de 4956 bytes en 7,7 s y llamada a imprimir. PDF A4 descargado como `B001-00000006.pdf` en 9,2 s. «cliente@correo» no se envía. El correo responde «en camino» en 9,1 s; Resend lo acepta a los 9 s, con el PDF y el XML. El pedido `20270101-0018` no ofrece emitir hasta marcarlo como entregado; después emite `B001-00000007` en 11,2 s y no se cierra mientras tanto |
| 2027-01-01 | dev | SPEC SP-18b: humo como propietario y con la API detenida | `B001-00000007` pasa sola de «Pendiente de envío» a «Aceptado». Buscar `b001-7`, `andina` y un RUC encuentra lo esperado; `%%`, nada. «Ver en el monitor» abre el comprobante y «Volver a SazónPOS» regresa; el cajero no ve el enlace. Con la API detenida, la lista carga, la fila dice «Sin confirmar» (estado cambiado en el navegador para forzar la consulta) y el ticket y el PDF responden 503 con su aviso. Consola sin errores, salvo esos dos 503 |
| 2027-01-01 | dev | SPEC SP-18b: datos que quedan del humo | El pedido `20270101-0018` de S/ 38 (entregado), la boleta `B001-00000007` (`ACEPTADO`) y un envío de correo |
| 2027-01-02 | dev | SPEC SP-19: manifiesto PLAT 1.55.0, `1700000000011` y series | 1 rol nuevo, sin otros cambios. Migración aplicada. Series `BC01` y `FC01` creadas por SQL en `PRINCIPAL` |
| 2027-01-02 | dev | SPEC SP-19: humo como cajero (`REST_CAJERO` y `PLAT_CAJA`) con API, worker, backend (`PERMISOS`) y frontend locales | Venta con boleta: 403 `NOTA_NO_PERMITIDA` y la caja no cambia. Anular un pedido cobrado: 409 `PEDIDO_COBRADO`. Venta sin comprobante de S/ 2: `REGISTRADO` en 5,8 s, esperado de 50 a 48 |
| 2027-01-02 | dev | SPEC SP-19: humo como encargado (`PLAT_SUPERVISOR_CAJA` y segundo factor) | 2 de 15 refrescos de `B001-00000007` → nota 07 `BC01-00000001` por S/ 4 en 17,6 s. `F001-00000003` completa → nota 01 `FC01-00000001` en 13,1 s. Con la API detenida queda `EN_PROCESO` y otro reembolso responde 409; al encenderla, el reintento emite `BC01-00000002` en 14,2 s. Las tres notas, `ACEPTADO`. Cuatro registros en la auditoría. Como propietario, el monitor muestra `BC01-00000001`, aceptada, por S/ 4,00 |
| 2027-01-02 | dev | SPEC SP-19: caja y comprobante de otro día | La venta `POS-20270102-0001` emite `B001-00000008` en 12,7 s. Cierre con reembolsos por S/ 12, esperado y contado 40, diferencia 0. Ticket (4956 bytes) y PDF de `B001-00000006`, del día anterior. Sin errores en la consola |
| 2027-01-02 | dev | SPEC SP-19: datos que quedan del humo | Cuatro reembolsos registrados y uno `DESCARTADO`, tres notas, una venta con su boleta, una caja cerrada, las dos series, la asignación revocada y el segundo factor del cajero de prueba |
| 2027-01-02 | dev | SPEC SP-19b: humo como cajero con API, worker, backend (`PERMISOS`) y frontend locales | `POS-20261231-0002`, sin comprobante, devuelta completa: S/ 4 (2.50 en efectivo y 1.50 por Yape) en 6,8 s. Queda «Reembolsada». Una boleta muestra el aviso del encargado. Cancelar un pedido cobrado explica que se reembolsa |
| 2027-01-02 | dev | SPEC SP-19b: humo como encargado (`PLAT_SUPERVISOR_CAJA`) | El segundo factor vuelve a la misma venta. Un refresco de `B001-00000009` → nota 07 `BC01-00000003` por S/ 2 en 14,2 s. `F001-00000002` completa → nota 01 `FC01-00000002` por S/ 5.50 en 13,2 s. Ticket (5231 bytes), PDF A4 y correo recibido |
| 2027-01-02 | dev | SPEC SP-19b: API de la plataforma detenida | `B001-00000010` queda `EN_PROCESO` y la caja dice «1 reembolso por resolver». Al encenderla, «Reintentar» emite `BC01-00000004` en 16,7 s y el aviso desaparece. Las tres notas, `ACEPTADO` |
| 2027-01-02 | dev | SPEC SP-19b: propietario y cierre de caja | Sin caja en su navegador, el propietario elige entre las abiertas. Cierre con ventas por 12 y reembolsos por 12 en efectivo: esperado y contado 50. Yape, esperado y declarado -1.50. Sin errores nuevos en la consola |
| 2027-01-02 | dev | SPEC SP-19b: datos que quedan del humo | Cuatro reembolsos, tres notas, las boletas `B001-00000009` y `B001-00000010`, una caja cerrada y la asignación revocada |
| 2027-01-02 | local | SPEC SP-20: comando del certificado compilado, con un `.pfx` autofirmado | Correcto: salida 0 con RUC, vencimiento, días y huella. Otro RUC, clave mala, archivo inexistente y sin clave: salida 1 con su mensaje, sin mostrar la clave ni la ruta |
| 2027-01-02 | local | SPEC SP-20: mensaje del pase en `plataforma-admin` (Playwright, sesión y 409 simulados) | La tarjeta «Producción» muestra el texto de `EMISOR_CON_COMPROBANTES` en claro y oscuro, a 1280 y 600 px, sin desborde. En la consola solo sale el 409 |
| 2027-01-02 | dev | SPEC SP-20: seis casos en la beta de SUNAT, tenant `rincon-del-blady`, con API, worker, backend (`PERMISOS`) y frontend locales | Emisor `SUNAT` con `MODDATOS` y `.pfx` autofirmado: prueba `BP01-00000002` aceptada. **1.** Boleta sin datos `B001-00000011`. **2.** Boleta con DNI `B001-00000012`. **3.** Factura de mesa `F001-00000004`. **4.** Nota 07 `BC01-00000005`, un plato de la boleta 11. **5.** Nota 01 `FC01-00000003`, toda la factura. **6.** Boleta con régimen reducido (15 %) `B001-00000013`. Los seis `ACEPTADO`, código 0, sin observaciones, con XML y CDR. El cobro tardó de 11 a 12 s en caja y 20 s en mesa; las notas, de 13 a 15 s |
| 2027-01-02 | dev | SPEC SP-20: datos que quedan de los casos | Las ventas `POS-20270102-0004`, `0005` y `0007`, el pedido de mesa `20270102-0006`, los seis comprobantes, dos reembolsos y una caja cerrada. Rol `PLAT_SUPERVISOR_CAJA` revocado. El emisor vuelve a `SIMULADO`, `VERIFICADO` y régimen `GENERAL` (prueba n.º 3 aceptada), con el `.pfx` nuevo |
| 2027-01-02 | dev | SPEC SP-20: importación de los catálogos 01, 10 y 51 (`RS-000048-2026`), por la API con segundo factor y vigencia 2027-01-02 | Las tres `APLICADA`, sin filas inválidas ni bajas. `TIPO_COMPROBANTE`: 1 alta y 20 cambios (`56` de nombre y 19 de orden). `TIPO_NOTA_DEBITO`: 1 alta y 1 cambio. `TIPO_OPERACION`: 1 cambio. El usuario entró al tenant operador con `tenant_preferido` cambiado por SQL y devuelto al terminar |
| 2027-01-02 | dev | SPEC SP-21: manifiesto REST 1.8.0 y migración `1700000000012` | Manifiesto: 1 opción y 3 permisos nuevos, 3 roles actualizados. Migración aplicada sobre las 14 anteriores |
| 2027-01-02 | dev | SPEC SP-21: humo en el navegador (Chrome por CDP), tenant `rincon-del-blady`, backend en `PERMISOS` | **Administrador:** crea «Cocina» y «Barra», «barra» repetida responde 409, asigna tres categorías y queda 1 producto sin estación. **Mozo:** su envío llegó a Barra 0,6 s y a Cocina 2,1 s después de la respuesta de `POST /orders`, que tardó 5,9 s; `/cocina` y sus rutas le responden 403. El aviso «¡Pedido listo!» sale al terminar la segunda estación y se retira al deshacer. **Cocina:** entra directo a `/cocina`, marca, y recibe 403 al crear estaciones. **Cajero:** ve «Quedan 4 platos en cocina» y cobra; los pedidos entregados salen de cocina. Backend detenido: «Sin conexión», y vuelve sola en 8 s. Suena solo la estación del plato nuevo. A 1920, 1280 y 600 px: platos a 24 px, contraste mínimo 8,7:1, sin desborde |
| 2027-01-02 | dev | SPEC SP-21: datos que quedan del humo | Pedidos `20270102-0008` a `0011`, boletas `B001-00000014` y `00000015` en `PENDIENTE_ENVIO` (el worker no estaba levantado) y una caja cerrada con diferencia 0. Un ajuste de +1 litro de «Agua Potable», sin el que `0009` no se podía terminar. «Cocina» y «Barra», inactivas; las categorías, sin estación; el cajero, con su rol |
| 2027-01-02 | dev | SPEC 132: `03j_edge`, manifiesto PLAT 1.56.0 y eventos | Migración aplicada: dos tablas con RLS forzada, sin acceso para `anon` ni `authenticated`. Manifiesto: 1 opción y 1 permiso nuevos, 1 rol actualizado. Eventos nuevos: `edge.agente.enrolado@1` y `edge.agente.revocado@1`. Asesores de seguridad: nada sobre `edge` |
| 2027-01-02 | dev | SPEC 132: humo con el `.zip` en Windows 11, tenant `rincon-del-blady`, API local | Enrolado en «Principal» y conectado a los 4,4 s del canje. Servicio automático con `LocalService`; sin ser administrador no se leen la credencial ni los logs. API detenida: reconectó sola, 41 s después de encenderla. Servicio reiniciado: conectado en 1,3 s. Revocado desde la pantalla: corte inmediato, un reintento y `agente.revocado`. `desinstalar.ps1 -BorrarCredencial` no dejó servicio ni archivos |
| 2027-01-02 | dev | SPEC 132: datos que quedan del humo | El agente `01a2d7ef-5014-72aa-82ea-6093099ee593`, revocado, y su código usado |
