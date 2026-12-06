# SPEC 83 — CMS: sitio público por producto, subdominio, dominio propio verificado por DNS y marca del sitio

> **Status:** Implementado
> **Depends on:** SPEC 06, SPEC 09, SPEC 11, SPEC 12, SPEC 18b, SPEC 20a, SPEC 33, SPEC 61
> **Date:** 2026-12-05
> **Objective:** Crear `libs/plataforma/cms` (TR-CMS) con el sitio público de un tenant por producto: subdominio de la plataforma activo al instante, dominio propio que el worker verifica por DNS hasta activarlo, marca (logo, favicon, colores y tipografía) y la resolución pública de un host a su sitio, solo back (TR-RF-119).

## Por qué existe este spec

Fila 83 de `docs/roadmap-specs.md` (R3-05: TR-RF-119). Contexto: `docs/spec-context/tr-cms/cms-sitio-dominio-seo.md`, parte A, y `docs/spec-context/tr-cms/README.md`. Es el primer spec de TR-CMS: deja el sitio y la resolución por host que usan las páginas (84), el render SSR (85), el SEO (86) y el portal del cliente (90).

Por decisión del usuario, la parte A se parte en dos: este spec es el back (dominio, API, worker) y la pantalla «Sitio» de admin-cliente queda para un **83b** (todavía sin fila en el roadmap).

Lo que hay en el código hoy (revisado al redactar):

- No existe `libs/plataforma/cms`, ni el esquema `cms`, ni `comp:cms` en `eslint.config.mjs`. PL-10 dibuja `ARC --> CMS --> POR`.
- No hay ninguna app web pública (`<cod>-web`) en el monorepo ni dominios comprados para los productos. Los frontends van en Vercel (`apps/plataforma-admin/vercel.json`).
- `org` exporta `PRODUCTOS` (`REST`, `PSI`, …) y `Suscripcion`.
- `parametros` (09, 61): definiciones globales declaradas en el manifiesto, con `valor_defecto` y la marca `editable` (`02i`); `PARAMETRO_PORT` resuelve el valor.
- `archivos` (33): categorías en `arc.categoria` (patrón `LOGO` de `01y_org_identidad_empresa.sql`), `AUTORIZADORES_ENTIDAD` (token multi por `entidadTipo`) y URLs firmadas.
- `seguridad` exporta `LimiteTasaGuard` y `LIMITE_TASA` (08, 18b) y `@Publico`.
- `apps/worker`: tareas periódicas con `upsertJobScheduler` (`tarea-vencimiento-soporte.ts`), y lectura entre tenants seguida de una transacción por fila en su tenant (`VencerAccesosSoporte`, spec 18).
- Manifiesto PLAT en `1.36.0`. Última letra de migración: `02i`; el 55 toma `02j` y `02k`, el 80 `02l`. Este spec toma la siguiente libre al implementar (tentativa `02m`).

## Alcance

**Entra:**

- **Lib `libs/plataforma/cms`** con el generador `modulo-hexagonal`: `scope:plataforma`, `type:backend`, `comp:cms`. En `eslint.config.mjs`, `comp('cms', 'kernel', 'seg', 'org', 'cfg', 'arc', 'aud', 'evt')`, con su caso en `tools/boundaries-test`.
- **Sitio** (uno por tenant y producto):
  - un producto tiene sitio si aparece en el parámetro `plat.cms.dominios_base`; crear el sitio exige además una suscripción vigente del tenant a ese producto. Si no, 422 `PRODUCTO_SIN_SITIO`;
  - `subdominio`: 3 a 40 caracteres, `^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$`, único en toda la plataforma y fuera de la lista `SUBDOMINIOS_RESERVADOS` (`www`, `api`, `admin`, `app`, `mail`, `consola`, `soporte`, `estado`). Ocupado → 409 `SUBDOMINIO_NO_DISPONIBLE` («El subdominio no está disponible», TR-CA-291);
  - al crearlo nace su dominio `<subdominio>.<dominio base del producto>` de tipo `SUBDOMINIO`, directamente `ACTIVO` (el comodín y su TLS son de la plataforma, TR-CA-289), y la marca por defecto `MARCA_POR_DEFECTO`.
- **Dominio propio** (como máximo uno vigente por sitio):
  - `host` FQDN en minúsculas, sin puerto ni ruta, que no cae bajo ningún dominio base de la plataforma (422 `DOMINIO_INVALIDO`) ni lo usa otro sitio (409 `DOMINIO_EN_USO`). Un segundo dominio propio vigente → 409 `DOMINIO_PROPIO_EXISTENTE`;
  - al registrarlo, `ProveedorDominios.registrar(host)` devuelve los registros DNS a crear (CNAME y TXT de verificación), que se guardan y se muestran; el dominio queda `PENDIENTE_DNS` (TR-CA-290);
  - estados `PENDIENTE_DNS → VERIFICADO → ACTIVO`, `PENDIENTE_DNS → ERROR`, y cualquiera `→ RETIRADO`. Solo `ACTIVO` resuelve (TR-RN-042: el dominio propio solo se activa tras verificar DNS y emitir TLS);
  - «Verificar de nuevo» devuelve un dominio `PENDIENTE_DNS` o `ERROR` a `PENDIENTE_DNS`, reinicia el plazo de 72 h y verifica en el acto;
  - retirar lo deja `RETIRADO` y llama a `ProveedorDominios.retirar(host)`. El host queda libre para otro sitio.
- **Verificación periódica en el worker:** tarea BullMQ repetible cada 10 min (`CMS_VERIFICACION_CADA_MS`). Por cada dominio `PENDIENTE_DNS` o `VERIFICADO`, en su tenant y en su propia transacción:
  - `ResolutorDns` comprueba que existen los registros guardados → `VERIFICADO`;
  - `ProveedorDominios.estado(host)` informa el TLS emitido → `ACTIVO`, con `activado_en`;
  - a las 72 h desde `verificacion_desde` sin verificar → `ERROR`, con `ultimo_error`;
  - cada intento, del worker o de «Verificar de nuevo», actualiza `ultima_verificacion_en` (la muestra la pantalla del 83b);
  - un fallo en un dominio no frena a los demás; la tarea es idempotente.
- **Puertos y adaptadores** (regla 10):
  - `ProveedorDominios` (`registrar`, `estado`, `retirar`) con el adaptador **simulado** `ProveedorDominiosSimulado`: registros deterministas (CNAME a `cname.<dominio base>`, TXT `_vitrina.<host>` con un token derivado del id del dominio) y TLS emitido en cuanto el DNS verifica. El adaptador Vercel va en su propio spec, cuando exista la app web (85);
  - `ResolutorDns` (`cname(nombre)`, `txt(nombre)`) con adaptador real sobre `node:dns/promises`.
- **Marca del sitio** (TR-RNF-027):
  - `logo_archivo_id` (categoría ARC `CMS_LOGO`: SVG o PNG, hasta 1 MB) y `favicon_archivo_id` (categoría `CMS_FAVICON`: PNG, ICO o SVG, hasta 256 KB), los dos opcionales; el archivo debe estar `DISPONIBLE`, ser del tenant y estar asociado a la entidad `CMS_SITIO` de ese sitio (TR-RN-027; ARC exige `entidad_tipo` en mayúsculas);
  - `color_primario` y `color_secundario` en `#rrggbb`;
  - `tipografia` de `TIPOGRAFIAS_SITIO`: `Roboto` (por defecto), `Inter`, `Lato`, `Montserrat`, `Poppins` y `Merriweather`;
  - si el color primario no llega a contraste 4,5:1 contra el fondo blanco del sitio (se usa en enlaces y títulos), se guarda igual y la respuesta trae la advertencia `CONTRASTE_INSUFICIENTE` con el color y el contraste obtenido (TR-RNF-019). Sobre botones y franjas de color, el render (85) pone texto blanco o negro, el de mayor contraste: cualquier color llega a 4,58:1 con uno de los dos, así que ahí no hace falta advertir;
  - bloqueo optimista con `version` (409 `CONFLICTO_VERSION`).
- **Resolución pública por host:** función `cms.sitio_por_host(p_host)` `SECURITY DEFINER` (patrón de `seg.usuario_para_ingreso`, 18b) que devuelve `tenant_id`, `sitio_id`, `producto_codigo` y la marca solo si el dominio está `ACTIVO` y el sitio activo. Ruta `GET /v1/cms/publico/sitio?host=` con `@Publico` y `LimiteTasaGuard` (TR-RNF-015): `{ sitio_id, producto_codigo, host, idioma, marca: { color_primario, color_secundario, tipografia, logo_url, favicon_url, urls_expiran_en } }`, con URLs firmadas de 300 s. Un host desconocido, retirado o no activo responde 404 `SITIO_NO_ENCONTRADO`. No devuelve `tenant_id`.
- **API admin `/v1/cms`**, con OpenAPI:
  - `GET /sitios` y `GET /sitios/{id}` (`plat.sitio.consultar`): sitio, dominios vigentes con estado, registros DNS, `verificacion_desde`, `ultima_verificacion_en`, `ultimo_error` y `version`, y la marca con URLs firmadas;
  - `GET /sitios/disponibilidad?subdominio=` (`plat.sitio.consultar`): `{ disponible, motivo? }`;
  - `GET /productos-con-sitio` (`plat.sitio.consultar`): productos del tenant con suscripción vigente y dominio base que todavía no tienen sitio, `[{ producto_codigo, dominio_base }]` (lo usa el panel de crear sitio del 83b);
  - `POST /sitios` `{ producto_codigo, subdominio }` (`plat.sitio.configurar`): 201; 409 `SITIO_YA_EXISTE` si el tenant ya tiene sitio de ese producto;
  - `PUT /sitios/{id}/marca` (`plat.sitio.configurar`): 200 con `advertencias[]`;
  - `POST /sitios/{id}/dominios` `{ host }`, `POST /sitios/{id}/dominios/{dominioId}/verificar` y `POST /sitios/{id}/dominios/{dominioId}/retirar` (`plat.sitio.configurar`).
- **Eventos por outbox** (regla 4), con esquemas en `ESQUEMAS_CMS`: `cms.sitio.creado`, `cms.marca.actualizada`, `cms.dominio.registrado`, `cms.dominio.activado`, `cms.dominio.fallido` y `cms.dominio.retirado`. Payload con ids, `producto_codigo` y `host`; sin datos personales.
- **Auditoría** con `AuditoriaPort`: crear sitio, registrar, verificar a mano y retirar un dominio propio, y cambiar la marca.
- **ARC:** categorías `CMS_LOGO` y `CMS_FAVICON`, y el autorizador de entidad `CMS_SITIO` en `AUTORIZADORES_ENTIDAD` (leer con `plat.sitio.consultar`, editar con `plat.sitio.configurar`, el sitio debe ser del tenant). Agregado al implementar (decisión del usuario), para que SVG e ICO suban de verdad:
  - `CMS_LOGO` y `CMS_FAVICON` en `CODIGOS_CATEGORIA` de `archivos` (sin ellos los eventos de ARC no pasan su esquema);
  - el detector de tipo de ARC reconoce como `image/svg+xml` un contenido cuya raíz es `<svg>` (antes, `application/xml`);
  - `supabase/migrations/20261205000000_cms_storage_mime.sql` suma `image/svg+xml`, `image/x-icon` e `image/vnd.microsoft.icon` al bucket `archivos`, con su inverso.
- **Manifiesto PLAT:**
  - permisos `plat.sitio.consultar` y `plat.sitio.configurar` (alcance mínimo `TENANT`, no sensibles), los dos en `PLAT_PROPIETARIO`;
  - parámetro `plat.cms.dominios_base` (objeto producto → dominio base, `editable: false`), con valor por defecto `{ "REST": "sazonpos.pe", "PSI": "psicoagenda.pe" }` (tentativo: se confirma al comprar los dominios).
- **Migración** con inverso y prueba SQL: `db/02m_cms.sql` (letra tentativa).

**No entra (specs futuros):**

- Pantalla «Sitio» en admin-cliente: formulario, carga de logo y favicon con `vit-archivo-carga`, estado del dominio y registros DNS, opción de menú (spec 83b).
- Adaptador Vercel de `ProveedorDominios` y dominios en un proyecto real (con la app web, spec 85 o uno propio).
- Variables CSS del sitio generadas desde la marca y su uso en el render (spec 85).
- Páginas y bloques (84), SEO, sitemap y JSON-LD (86), menús, banners y galería (87).
- Cambiar el subdominio de un sitio ya creado, varios dominios propios por sitio y redirección del subdominio al dominio propio.
- Desactivar o borrar un sitio.
- Purga de caché de CDN y CORS por host (los consume `cms.dominio.activado` en el 85).
- Multi-idioma: `idioma` queda fijo en `es-PE`.

## Base de código reutilizada

| Pieza | Qué se hace |
| --- | --- |
| `parametros` (09, 61): `PARAMETRO_PORT`, `editable` | `plat.cms.dominios_base` global, no editable por el tenant. |
| `org`: `PRODUCTOS`, suscripciones | Precondición de suscripción vigente al producto. |
| `archivos` (33): categorías, `AUTORIZADORES_ENTIDAD`, URL firmada | Logo y favicon del sitio, como el logo de empresa del 17d. |
| `seguridad`: `@Publico`, `LimiteTasaGuard` (08, 18b) | Ruta pública de resolución por host. |
| `seg.usuario_para_ingreso` (18b) | Patrón de función `SECURITY DEFINER` sin contexto de tenant. |
| `TareaVencimientoSoporte` y `VencerAccesosSoporte` (18) | Programador repetible y lectura entre tenants con una transacción por fila. |
| `AuditoriaPort` (20a), `OutboxPublisher` (11) | Auditoría y eventos. |

## Modelo de datos

### Migración `db/02m_cms.sql` (+ `db/rollback/…`, `db/tests/…`)

```sql
CREATE SCHEMA cms;

CREATE TABLE cms.sitio (
  id                  uuid PRIMARY KEY,
  tenant_id           uuid NOT NULL REFERENCES org.tenant(id),
  producto_codigo     varchar(10) NOT NULL,
  subdominio          varchar(40) NOT NULL UNIQUE,
  idioma              varchar(5)  NOT NULL DEFAULT 'es-PE',
  logo_archivo_id     uuid,
  favicon_archivo_id  uuid,
  color_primario      char(7) NOT NULL CHECK (color_primario ~ '^#[0-9a-f]{6}$'),
  color_secundario    char(7) NOT NULL CHECK (color_secundario ~ '^#[0-9a-f]{6}$'),
  tipografia          varchar(30) NOT NULL,
  activo              boolean NOT NULL DEFAULT true,
  version             integer NOT NULL DEFAULT 1,
  creado_en           timestamptz NOT NULL,
  creado_por          uuid NOT NULL,
  actualizado_en      timestamptz NOT NULL,
  actualizado_por     uuid NOT NULL,
  UNIQUE (tenant_id, producto_codigo)
);

CREATE TABLE cms.dominio (
  id                  uuid PRIMARY KEY,
  tenant_id           uuid NOT NULL REFERENCES org.tenant(id),
  sitio_id            uuid NOT NULL REFERENCES cms.sitio(id),
  host                varchar(253) NOT NULL,
  tipo                varchar(10) NOT NULL CHECK (tipo IN ('SUBDOMINIO','PROPIO')),
  estado              varchar(13) NOT NULL CHECK (estado IN ('PENDIENTE_DNS','VERIFICADO','ACTIVO','ERROR','RETIRADO')),
  registros_dns       jsonb NOT NULL DEFAULT '[]',     -- [{ tipo, nombre, valor }]
  verificacion_desde  timestamptz,
  ultima_verificacion_en timestamptz,
  verificado_en       timestamptz,
  activado_en         timestamptz,
  ultimo_error        varchar(300),
  version             integer NOT NULL DEFAULT 1,
  creado_en           timestamptz NOT NULL,
  actualizado_en      timestamptz NOT NULL
);

CREATE UNIQUE INDEX dominio_host_vigente ON cms.dominio (host) WHERE estado <> 'RETIRADO';
CREATE UNIQUE INDEX dominio_propio_vigente ON cms.dominio (sitio_id) WHERE tipo = 'PROPIO' AND estado <> 'RETIRADO';
CREATE INDEX dominio_por_verificar ON cms.dominio (estado) WHERE estado IN ('PENDIENTE_DNS','VERIFICADO');
```

- RLS por `app.tenant_id` en las dos tablas (patrón `db/01a_org.sql`); `REVOKE ALL … FROM PUBLIC` en `cms` y sin acceso para `anon` ni `authenticated` (regla 8).
- Sin `DELETE` para el rol de la aplicación: el dominio se retira por estado.
- `cms.sitio_por_host(p_host text)`: `SECURITY DEFINER`, `search_path` fijo, `EXECUTE` solo para el rol de la API.
- `cms.dominios_por_verificar()`: `SECURITY DEFINER`, devuelve `{ id, tenant_id }` de los dominios `PENDIENTE_DNS` o `VERIFICADO`; `EXECUTE` solo para el rol del worker.
- `cms.subdominio_ocupado(p_subdominio text)`: `SECURITY DEFINER`, si algún sitio de la plataforma usa ese subdominio. Agregada al implementar: la RLS solo deja ver los sitios del tenant y la disponibilidad mira toda la plataforma.
- `arc.categoria`: `CMS_LOGO` (`image/svg+xml`, `image/png`; 1 048 576 bytes) y `CMS_FAVICON` (`image/png`, `image/x-icon`, `image/vnd.microsoft.icon`, `image/svg+xml`; 262 144 bytes), no sensibles, con el bloque `DO` del 17d.
- Inverso: quita las funciones, las categorías, las tablas y el esquema.
- Prueba SQL:
  - con dos `app.tenant_id`, cada tenant solo ve sus sitios y dominios;
  - `cms.sitio_por_host` devuelve el sitio de un host `ACTIVO` y nada para uno `PENDIENTE_DNS`, `ERROR` o `RETIRADO`;
  - un host retirado puede registrarse de nuevo; uno vigente no;
  - `anon` y `authenticated` no leen `cms` ni ejecutan las funciones.

### Dominio (`libs/plataforma/cms/src/domain/`)

- `sitio.ts`: agregado `Sitio` (`crear`, `cambiarMarca`), con eventos `cms.sitio.creado` y `cms.marca.actualizada`.
- `subdominio.ts`: VO `Subdominio` con formato, longitud y `SUBDOMINIOS_RESERVADOS`.
- `dominio.ts`: agregado `Dominio` (`subdominioActivo`, `registrarPropio`, `marcarVerificado`, `activar`, `fallar`, `reiniciarVerificacion`, `retirar`) con las transiciones permitidas y sus eventos.
- `host.ts`: VO `Host` (FQDN en minúsculas, hasta 253 caracteres, etiquetas de 1 a 63) y `caeBajo(dominioBase)`.
- `marca.ts`: VO `Marca`, `MARCA_POR_DEFECTO`, `TIPOGRAFIAS_SITIO` y `advertenciasDeContraste(marca)`.
- `contraste.ts`: `contraste(colorA, colorB)` según WCAG 2.1 y `CONTRASTE_MINIMO_AA = 4.5`.
- `plazos.ts`: `PLAZO_VERIFICACION_DNS_MS` (72 h).
- `errores.ts`: `ProductoSinSitioError` (422), `SubdominioInvalidoError` (422), `SubdominioNoDisponibleError` (409), `SitioYaExisteError` (409), `DominioInvalidoError` (422), `DominioEnUsoError` (409), `DominioPropioExistenteError` (409), `TransicionDominioInvalidaError` (409), `MarcaInvalidaError` (422), `SitioNoEncontradoError` (404).
- `permisos-cms.ts`: `consultar: 'plat.sitio.consultar'`, `configurar: 'plat.sitio.configurar'`.
- `eventos-cms.ts`: `EVENTOS_CMS`.

### Aplicación, infraestructura e interfaz

- `application/`: `CrearSitio`, `ConsultarSitios`, `ConsultarDisponibilidad`, `ListarProductosConSitio`, `CambiarMarca`, `RegistrarDominioPropio`, `VerificarDominio` (manual, en el tenant del contexto), `RetirarDominio`, `VerificarDominiosPendientes` (worker) y `ResolverSitioPorHost`.
- `application/ports/`:
  - `repositorio-sitios.ts`, `repositorio-dominios.ts`;
  - `proveedor-dominios.ts`, `resolutor-dns.ts`;
  - `dominios-base.ts` (lee `plat.cms.dominios_base` por `PARAMETRO_PORT`);
  - `suscripciones-lectura.ts` (producto con suscripción vigente, adaptador sobre `org`);
  - `archivos-marca.ts` (estado, entidad y URL firmada, adaptador sobre `archivos`);
  - `lectura-publica.ts` (`sitioPorHost`, `dominiosPorVerificar`).
- `infrastructure/typeorm/`: entidades y repositorios de `cms.sitio` y `cms.dominio` con `QueryBuilder` sobre el `EntityManager` de la transacción; `lectura-publica.sql.ts` con SQL crudo para llamar a las dos funciones `SECURITY DEFINER` (el ORM no las expresa).
- `infrastructure/dominios/proveedor-dominios.simulado.ts` e `infrastructure/dns/resolutor-dns.node.ts`.
- `infrastructure/event-schemas.ts`: `ESQUEMAS_CMS` y `registrarEsquemasCms`.
- `interface/sitios.controller.ts`, `interface/sitio-publico.controller.ts` y sus DTO.
- `apps/api`: `CmsModule`, autorizador `CMS_SITIO` en `AUTORIZADORES_ENTIDAD`.
- `apps/worker`: `TareaVerificacionDominios` (cola `cms-verificacion-dominios`), con `CMS_VERIFICACION_CADA_MS` en `config/env.ts` (por defecto 600 000).

## Plan de implementación

1. **Lib y límites.** Generar `libs/plataforma/cms`, `comp:cms` en `eslint.config.mjs` y el caso en `tools/boundaries-test`.
2. **Migración** con inverso y prueba SQL (tablas, RLS, funciones y categorías ARC).
3. **Dominio.** Sitio, subdominio, host, dominio, marca y contraste. Pruebas:
   - subdominio con mayúsculas, de 2 o 41 caracteres, con guion al borde o reservado → rechazo;
   - host bajo un dominio base → `DominioInvalidoError`;
   - todas las transiciones de `Dominio`, permitidas y prohibidas;
   - 72 h y un minuto sin verificar → `ERROR`; 71 h 59 min → sigue `PENDIENTE_DNS`;
   - primario `#c0392b` (8,0:1 contra blanco) no advierte; primario `#f5a623` (2,0:1) da `CONTRASTE_INSUFICIENTE`; el secundario nunca advierte;
   - tipografía fuera de la lista → `MarcaInvalidaError`.
4. **Sitio y marca.** `CrearSitio`, `ConsultarSitios`, `ConsultarDisponibilidad`, `CambiarMarca`, repositorios, lectura de dominios base y suscripciones, archivos de marca, eventos y auditoría. Integración contra PGlite: crear con subdominio libre (dominio `ACTIVO`), subdominio ocupado por otro tenant, segundo sitio del mismo producto, producto sin dominio base o sin suscripción, marca con logo de otro sitio rechazada y conflicto de versión.
5. **Dominio propio y worker.** `RegistrarDominioPropio`, `VerificarDominio`, `RetirarDominio`, `VerificarDominiosPendientes`, el adaptador simulado, el resolutor DNS y `TareaVerificacionDominios`. Integración contra PGlite con un `ResolutorDns` de prueba: sin registros sigue `PENDIENTE_DNS`, con registros pasa a `ACTIVO` y publica `cms.dominio.activado`, a las 72 h pasa a `ERROR`, volver a verificar reinicia el plazo, una segunda corrida no cambia nada y un fallo en un dominio no frena al siguiente.
6. **Resolución pública.** `ResolverSitioPorHost` y la ruta pública con límite de tasa. Integración: host activo de cada uno de dos tenants devuelve su propio sitio; host pendiente, retirado o desconocido da 404.
7. **HTTP y manifiesto.** Controladores, DTO, OpenAPI, permisos, parámetro `plat.cms.dominios_base` y autorizador `CMS_SITIO`. Pruebas HTTP: 201, 200, 403 sin permiso, 404, 409 y 422 de cada ruta; 429 al pasar el límite de la ruta pública.
8. **Cierre.** `code-simplifier` sobre los archivos tocados; `pnpm db:up:remoto`; aplicar el manifiesto en dev; humo en dev con un sitio de prueba y un dominio propio con el resolutor real (sin registros: queda `PENDIENTE_DNS`); `npx nx run-many -t lint test -p cms api worker migrar boundaries-test`.

## Criterios de aceptación

- [ ] TR-CA-289 (adaptado): un tenant con REST vigente y sin sitio crea el sitio con «donlucho» → dominio `donlucho.sazonpos.pe` `ACTIVO` y `GET /v1/cms/publico/sitio?host=donlucho.sazonpos.pe` devuelve su sitio. El certificado lo cubre el comodín de la plataforma (fuera de este spec).
- [ ] TR-CA-290: `www.polleriadonlucho.pe` sin CNAME → sigue `PENDIENTE_DNS` tras la verificación del worker y `GET /v1/cms/sitios/{id}` trae los registros a crear.
- [ ] TR-CA-291: «donlucho» ya usado por otro tenant → 409 `SUBDOMINIO_NO_DISPONIBLE` «El subdominio no está disponible», y `disponibilidad` responde `disponible: false`.
- [ ] Un dominio propio con sus registros DNS presentes pasa a `ACTIVO` en la siguiente corrida del worker y publica `cms.dominio.activado`.
- [ ] Un dominio propio sin verificar a las 72 h pasa a `ERROR` con `ultimo_error`; «Verificar de nuevo» lo devuelve a `PENDIENTE_DNS` con el plazo reiniciado.
- [ ] Un dominio propio vigente de otro sitio → 409 `DOMINIO_EN_USO`; uno retirado puede registrarse de nuevo.
- [ ] Un host bajo un dominio base de la plataforma → 422 `DOMINIO_INVALIDO`.
- [ ] Un tenant sin suscripción vigente al producto, o un producto sin dominio base → 422 `PRODUCTO_SIN_SITIO`; un segundo sitio del mismo producto → 409 `SITIO_YA_EXISTE`.
- [ ] Logo de más de 1 MB o de un MIME no permitido se rechaza en la carga de ARC (TR-RN-027); un archivo que no está `DISPONIBLE` o que es de otro sitio → 422 `MARCA_INVALIDA`.
- [ ] Un color primario con menos de 4,5:1 contra blanco se guarda y la respuesta trae `CONTRASTE_INSUFICIENTE`.
- [ ] Guardar la marca con una `version` vieja → 409 `CONFLICTO_VERSION`.
- [ ] La ruta pública solo resuelve dominios `ACTIVO`, no devuelve `tenant_id`, entrega URLs firmadas de 300 s y responde 429 al pasar el límite de tasa.
- [ ] Aislamiento (TR-RNF-010): un host nunca devuelve el sitio de otro tenant, y por la API admin un tenant no ve ni toca sitios ni dominios de otro (prueba SQL y de integración).
- [ ] Cada cambio de sitio, marca y dominio publica su evento en el outbox en la misma transacción y deja registro en auditoría.
- [ ] Las rutas admin exigen `plat.sitio.consultar` o `plat.sitio.configurar` y todas las rutas tienen OpenAPI.
- [ ] `anon` y `authenticated` no leen `cms` ni ejecutan sus funciones (prueba SQL).
- [ ] `comp:cms` solo importa `kernel`, `seg`, `org`, `cfg`, `arc`, `aud` y `evt` (`tools/boundaries-test`).
- [ ] Migración reversible y probada en CI contra PostgreSQL 16.
- [ ] Cobertura de dominio de `cms` ≥ 70 %.
- [ ] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`; persistencia con TypeORM, con SQL crudo solo para las dos funciones `SECURITY DEFINER`.
- [ ] `npx nx run-many -t lint test -p cms api worker migrar boundaries-test` verde; `nx affected` verde en el CI del PR.

## Decisiones

- **Sí:** partir la parte A en 83 (back) y 83b (pantalla «Sitio»). Decisión del usuario. Back, worker y UI juntos pasan de 10 h.
- **Sí:** `ProveedorDominios` con adaptador simulado y `ResolutorDns` real. Decisión del usuario. No hay app web ni dominios comprados a los que asociar un host; el adaptador Vercel llega con la app web.
- **No:** adaptador Vercel en este spec. Solo podría probarse contra un proyecto de prueba sin uso real.
- **Sí:** dominio base por producto en el parámetro CFG `plat.cms.dominios_base`, no editable por el tenant. Decisión del usuario. Cambiarlo es un cambio de manifiesto, no de código del dominio.
- **Sí:** un producto tiene sitio si tiene dominio base, y el tenant debe tener suscripción vigente. Decisión del usuario. Evita una segunda lista de «productos con sitio».
- **Sí:** resolución pública por host en este spec. Decisión del usuario. La usan el 85 y el 90, y prueba el aislamiento por host desde el primer spec.
- **Sí:** la ruta pública no devuelve `tenant_id`. El visitante no lo necesita; el render del 85 lo obtiene del lado del servidor si hace falta.
- **Sí:** el autorizador `CMS_SITIO`, sin usuario en el contexto, deja leer si el sitio es del tenant y está activo; con usuario exige `plat.sitio.consultar`. Decisión del usuario al implementar: la ruta pública firma el logo y el favicon sin sesión, y solo pide los vigentes de la marca. Las rutas HTTP de ARC siempre llevan usuario.
- **Sí:** la ruta pública admite 60 solicitudes por minuto por IP (`LimiteTasaGuard` de seg). El render del spec 85 consulta desde su servidor con una sola IP: el límite se revisa en ese spec.
- **Sí:** subdominio `ACTIVO` al crearlo. El comodín DNS y TLS de cada dominio base es de la plataforma (TR-CA-289: disponible de inmediato).
- **Sí:** subdominio único en toda la plataforma, no por dominio base. Lo pide el SRS (TR-RF-119) y evita confusión entre productos.
- **Sí:** contraste insuficiente advierte y guarda. Decisión del usuario. No bloquea la marca del cliente; el render elige el color de texto.
- **Sí:** la advertencia mira el primario contra el fondo blanco, no «contra blanco y contra negro». Corregido al diseñar el 83b: con blanco o con negro cualquier color llega a 4,58:1, así que esa regla nunca advertía.
- **Sí:** lista cerrada de seis tipografías en una constante. Decisión del usuario. Sin subida de fuentes ni catálogo.
- **Sí:** verificación cada 10 min hasta 72 h, luego `ERROR`, con «Verificar de nuevo». Decisión del usuario.
- **Sí:** un solo dominio propio vigente por sitio; se retira por estado, no se borra. Mantiene el modelo simple y deja historial; el host retirado queda libre.
- **Sí:** permisos `plat.sitio.consultar` y `plat.sitio.configurar` en vez de `plat.cms.sitio` del SRS. Siguen `producto.recurso.accion` (regla 5).
- **Sí:** eventos `cms.<entidad>.<hecho>`, como `aud.integridad.rota`. El SRS solo nombra `cms.pagina_publicada` (spec 84).
- **Sí:** SVG permitido en logo y favicon (lo pide el SRS). Se sirve solo por URL firmada para `<img>`, nunca en línea en el HTML.
- **No:** cambiar el subdominio o desactivar el sitio en este spec. No los pide ningún criterio y tocan la caché del 85.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| El valor por defecto de `plat.cms.dominios_base` (sazonpos.pe, psicoagenda.pe) no coincide con los dominios que se compren | Es un valor del manifiesto: se corrige con una versión nueva, sin tocar código. |
| Las URLs firmadas de 300 s no sirven para un HTML cacheado en CDN | El 85 decide cómo sirve logo y favicon (proxy o caché propia); este spec solo entrega la URL. |
| La verificación DNS consulta resolvers públicos lentos o que fallan | Cada dominio en su propia transacción y con su error en `ultimo_error`; la siguiente corrida reintenta. |
| SVG con script | Solo se usa en `<img>` por URL firmada; ARC ya analiza con antivirus. Si el 85 lo incrusta, debe sanearlo. |
| PGlite no soporta las funciones `SECURITY DEFINER` con roles | Si falla en local, esas pruebas corren solo en el CI contra PostgreSQL 16 y se dice en el cierre. |
| La letra de migración choca con el 55 o el 80 | Se asigna al implementar, en el orden del roadmap. |

## Lo que **no** entra en este spec

- Pantalla «Sitio» en admin-cliente (spec 83b).
- Adaptador Vercel, purga de CDN y CORS por host (85 o spec propio).
- Variables CSS del sitio y render (85).
- Páginas, SEO, menús y medios (84, 86, 87).
- Cambiar subdominio, varios dominios propios, desactivar el sitio y multi-idioma.

Cada uno, si llega, va en su propio spec.
