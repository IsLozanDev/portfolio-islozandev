# SPEC 84 — CMS: páginas por bloques con borrador, versiones y publicación (back)

> **Status:** Implementado
> **Depends on:** SPEC 06, SPEC 11, SPEC 20a, SPEC 33, SPEC 83
> **Date:** 2026-12-19
> **Objective:** Agregar a `libs/plataforma/cms` las páginas de un sitio hechas de bloques tipados: borrador único, publicación que congela una versión, despublicar, portada, registro extensible de tipos de bloque y API admin, solo back (TR-RF-120).

## Por qué existe este spec

Fila 84 de `docs/roadmap-specs.md` (R3-05: TR-RF-120). Contexto: `docs/spec-context/tr-cms/cms-paginas-bloques-render.md`, parte B, áreas (a) y (b).

Por decisión del usuario, la parte B se parte en dos, igual que 83 y 83b: este spec es el back y el editor en `cms-ui` va al **84b**. Juntos pasaban de 16 h.

Estimado: 9-10 h. Si se pasa de 10 h, se recorta en este orden: (1) el bloque `plat.sucursales` queda solo como tipo de prueba en los tests, (2) la poda de versiones archivadas. Lo recortado pasa al 85.

Lo que hay en el código hoy (revisado al redactar):

- `libs/plataforma/cms` (83): `Sitio`, `Dominio`, `DependenciasCms`, `publicarEventos`, `ACCIONES_CMS`, `EVENTOS_CMS` y `ESQUEMAS_CMS`, `CmsFiltro`, `AutorizadorSitioArc` y `PermisosDelActor`. `comp('cms', 'kernel', 'seg', 'org', 'cfg', 'arc', 'aud', 'evt')` ya está en `eslint.config.mjs`.
- Esquema `cms` con `cms.sitio` y `cms.dominio` (`db/02m_cms.sql`), con RLS y sin `DELETE` para el rol de la aplicación.
- `archivos`: `CODIGOS_CATEGORIA` (sin categoría de imágenes del CMS; `IMAGEN` admite 10 MB) y `AUTORIZADORES_ENTIDAD`. El bucket ya admite `image/jpeg`, `image/png` e `image/webp`.
- `ajv` 8 es dependencia del monorepo. `ValidadorEsquemaAjv` de `parametros` solo acepta un subconjunto de JSON Schema sin `minItems`, `maxItems` ni `additionalProperties`.
- Manifiesto PLAT en `1.47.0`. Última migración: `02r`. Este spec toma la siguiente letra libre al implementar (tentativa `02s`).
- No existe la lectura pública de páginas ni el render: son del 85.

## Alcance

**Entra:**

- **Página** (`cms.pagina`), de un sitio activo del tenant:
  - `titulo` de 3 a 120 caracteres;
  - `slug` de 1 a 80 caracteres, `^[a-z0-9]+(?:-[a-z0-9]+)*$`, único por sitio (TR-RN-042) y fuera de `SLUGS_RESERVADOS` (`cuenta`, `noticias`, `vista-previa`). Repetido → 409 `SLUG_EN_USO` «El slug ya está en uso en este sitio» (TR-CA-293). Mal formado o reservado → 422 `SLUG_INVALIDO`;
  - `estado`: `BORRADOR` (nunca publicada), `PUBLICADA` o `DESPUBLICADA`;
  - el slug solo cambia mientras la página nunca se publicó; después → 422 `SLUG_FIJO`;
  - como máximo 200 páginas por sitio (422 `LIMITE_PAGINAS`).
- **Versiones** (`cms.version_pagina`), con `titulo` y `bloques`:
  - una página tiene como máximo un borrador (`BORRADOR`) y una versión `PUBLICADA`; las anteriores quedan `ARCHIVADA`;
  - crear la página crea la versión 1 en borrador, sin bloques;
  - guardar el borrador de una página sin borrador lo crea con el número siguiente; el sitio sigue mostrando la versión publicada;
  - publicar congela el borrador como `PUBLICADA` y archiva la publicada anterior;
  - se conservan las últimas 20 archivadas (`VERSIONES_ARCHIVADAS_MAXIMAS`); al publicar se borran las más antiguas.
- **Bloques**, en JSON dentro de la versión: `[{ id, tipo, contenido }]`, en el orden en que se muestran.
  - `id` uuid que genera quien edita, único dentro de la página;
  - como máximo 30 bloques (`BLOQUES_MAXIMOS`) y 256 KB de JSON por versión → 422 `PAGINA_DEMASIADO_GRANDE`;
  - `tipo` desconocido o `contenido` que no cumple el esquema de su tipo → 422 `BLOQUE_INVALIDO`, con el índice del bloque y el campo;
  - el borrador se valida completo al guardar: no se guardan bloques a medias;
  - texto largo en Markdown acotado, sin HTML: un texto con `<` seguido de letra, `/` o `!` se rechaza;
  - enlaces: ruta relativa (`/especialistas`), `https://`, `mailto:` o `tel:`;
  - imágenes: `{ archivo_id, alt }` con `alt` obligatorio de 1 a 160 caracteres (TR-RNF-019). El archivo debe estar `DISPONIBLE`, ser del tenant y estar asociado a la entidad `CMS_PAGINA` de esa página; si no → 422 `BLOQUE_INVALIDO`.
- **Tipos de bloque estáticos** (`TIPOS_BLOQUE_ESTATICOS`), con `additionalProperties: false`:

  | Tipo | Contenido |
  | --- | --- |
  | `hero` | `titulo` (1-120), `subtitulo?` (≤ 200), `imagen?`, `accion?` `{ texto (1-40), enlace }` |
  | `texto` | `titulo?` (≤ 120), `cuerpo` Markdown (1-10 000) |
  | `galeria` | `titulo?`, `imagenes[1-24]` `{ archivo_id, alt, leyenda? (≤ 160) }` |
  | `servicios` | `titulo?`, `items[1-12]` `{ nombre (1-80), descripcion? (≤ 300), precio? (≤ 40) }` |
  | `testimonios` | `titulo?`, `items[1-12]` `{ autor (1-80), cargo? (≤ 80), cita (1-500), foto? }` |
  | `mapa` | `titulo?`, `direccion` (1-200), `latitud`, `longitud`, `zoom` (1-20) |
  | `llamada_accion` | `titulo` (1-120), `texto?` (≤ 300), `accion` `{ texto, enlace }` |

- **Registro de tipos de bloque** (punto de extensión de TR-CA-294):
  - token multi `TIPOS_BLOQUE` con `TipoBloque { codigo, nombre, dinamico, esquema, archivosDe(contenido) }`;
  - un tipo dinámico se llama `<producto>.<nombre>` y solo guarda su configuración; los datos se obtienen al renderizar (85);
  - dos tipos con el mismo código hacen fallar el arranque;
  - ejemplo de plataforma `plat.sucursales`: `titulo?` (≤ 120), `mostrar_telefono` y `mostrar_mapa` booleanos.
- **Publicar, despublicar y portada:**
  - publicar exige un borrador con al menos un bloque (422 `PAGINA_SIN_BLOQUES`). Sobre una página `PUBLICADA` sin borrador no hace nada y responde 200 (TR-RNF-008). Sobre una `DESPUBLICADA` sin borrador vuelve a publicar la misma versión;
  - despublicar deja la página `DESPUBLICADA` y conserva su versión. Repetido responde 200 sin evento. Sobre una página nunca publicada → 409 `PAGINA_NO_PUBLICADA`;
  - `es_portada`: una por sitio. La primera página del sitio nace portada. Marcar otra exige que esté `PUBLICADA` (409 `PAGINA_NO_PUBLICADA`) y quita la marca a la anterior en la misma transacción;
  - la portada no se despublica ni se elimina → 409 `PAGINA_ES_PORTADA`;
  - eliminar solo una página nunca publicada (409 `PAGINA_YA_PUBLICADA` si lo fue). Borra sus versiones;
  - descartar el borrador de una página ya publicada lo borra; sin borrador → 409 `SIN_BORRADOR`; en una página nunca publicada → 409 `PAGINA_NO_PUBLICADA` (se elimina la página).
- **API admin `/v1/cms`**, con OpenAPI:
  - `GET /tipos-bloque` (`plat.pagina.consultar`): `[{ codigo, nombre, dinamico, esquema }]`. Las propiedades del esquema de un tipo dinámico llevan `title` (el 84b arma su formulario desde ahí);
  - `GET /sitios-de-paginas` (`plat.pagina.consultar`): sitios activos del tenant, `[{ id, producto_codigo, producto_nombre, host, marca: { color_primario, color_secundario, tipografia, logo_url, urls_expiran_en } }]`. La usa el 84b para elegir sitio y pintar la vista previa sin exigir `plat.sitio.consultar`;
  - `GET /sitios/{sitioId}/paginas` (`plat.pagina.consultar`): `[{ id, slug, titulo, estado, es_portada, version_publicada, publicada_en, tiene_borrador, actualizado_en, version }]`, sin paginar. `titulo` es el de la versión de mayor número;
  - `POST /sitios/{sitioId}/paginas` `{ titulo, slug }` (`plat.pagina.editar`): 201;
  - `GET /paginas/{id}` (`plat.pagina.consultar`): la página, `borrador` y `publicada` (cada una `{ numero, titulo, bloques }` o `null`) e `imagenes: [{ archivo_id, url }]` con URLs firmadas de 300 s y `urls_expiran_en`;
  - `PUT /paginas/{id}/borrador` `{ titulo, slug, bloques, version }` (`plat.pagina.editar`);
  - `DELETE /paginas/{id}/borrador` (`plat.pagina.editar`);
  - `POST /paginas/{id}/publicar`, `POST /paginas/{id}/despublicar` y `POST /paginas/{id}/portada`, los tres con `{ version }` (`plat.pagina.editar`);
  - `DELETE /paginas/{id}` (`plat.pagina.editar`): 204;
  - bloqueo optimista con `cms.pagina.version` en toda escritura → 409 `CONFLICTO_VERSION`;
  - sitio o página de otro tenant o inexistentes → 404 `SITIO_NO_ENCONTRADO` o `PAGINA_NO_ENCONTRADA`.
- **Eventos por outbox** (regla 4), sumados a `EVENTOS_CMS` y `ESQUEMAS_CMS`:
  - `cms.pagina.publicada` `{ pagina_id, sitio_id, producto_codigo, slug, version, es_portada }`;
  - `cms.pagina.despublicada` `{ pagina_id, sitio_id, producto_codigo, slug }`;
  - `cms.portada.cambiada` `{ sitio_id, producto_codigo, pagina_id, slug, pagina_anterior_id, slug_anterior }`.
- **Auditoría** con `AuditoriaPort`: crear, publicar, despublicar, marcar portada y eliminar una página.
- **ARC:**
  - categoría `CMS_IMAGEN` (`image/jpeg`, `image/png`, `image/webp`; 2 097 152 bytes; no sensible), en la migración y en `CODIGOS_CATEGORIA`;
  - autorizador de entidad `CMS_PAGINA` en `AUTORIZADORES_ENTIDAD`: la página debe ser del tenant; leer exige `plat.pagina.consultar` y editar `plat.pagina.editar`. Sin usuario en el contexto no deja leer ni editar.
- **Manifiesto PLAT** (versión menor siguiente): permisos `plat.pagina.consultar` y `plat.pagina.editar` (alcance mínimo `TENANT`, no sensibles), los dos en `PLAT_PROPIETARIO`.
- **Migración** con inverso y prueba SQL: `db/02s_cms_paginas.sql` (letra tentativa).

**No entra (specs futuros):**

- Editor en `cms-ui`: lista de páginas, formulario, bloques ordenables, vista previa de escritorio y móvil, y la opción de menú (spec 84b).
- Lectura pública de la página por host y slug, render SSR, conversión de Markdown a HTML, datos de los bloques dinámicos, purga de CDN y lectura de imágenes sin sesión (spec 85). TR-CA-292 se cierra ahí.
- SEO por página, sitemap y JSON-LD (86). No se crea la columna `seo`.
- Menús, banners y galería del sitio (87), noticias y programación de publicaciones (88).
- Consultar o restaurar versiones archivadas, y comparar versiones.
- Cambiar el slug de una página publicada y redirecciones.
- Duplicar una página, plantillas de página y flujo de aprobación.
- Limpieza de imágenes que ya no usa ningún bloque (retención de ARC, 69).

## Base de código reutilizada

| Pieza | Qué se hace |
| --- | --- |
| `cms` (83): `DependenciasCms`, `publicarEventos`, `actorDe`, `CmsFiltro`, `RepositorioSitios`, `PermisosDelActor` | Se extienden con páginas; el sitio se lee con `RepositorioSitios.porId`. |
| `AutorizadorSitioArc` y `crear-autorizador-sitio.ts` (83) | Molde de `AutorizadorPaginaArc`. |
| `ArchivosMarcaArc` (83) | Molde de `ArchivosPaginaArc` (estado, entidad y URL firmada). |
| `ValidadorEsquemaAjv` de `parametros` (09) | Solo el patrón: puerto en el dominio y adaptador Ajv con caché de esquemas compilados. |
| `violacion-unica.ts` (83) | Traduce el `UNIQUE (sitio_id, slug)` a `SlugEnUsoError`. |
| `AuditoriaPort` (20a), `OutboxPublisher` (11) | Auditoría y eventos. |
| `test/support/entorno.ts` y `temp-db.ts` de `cms` | Integración contra PGlite. |

## Modelo de datos

### Migración `db/02s_cms_paginas.sql` (+ `db/rollback/…`, `db/tests/…`)

```sql
CREATE TABLE cms.pagina (
  id                      uuid PRIMARY KEY,
  tenant_id               uuid NOT NULL REFERENCES org.tenant(id),
  sitio_id                uuid NOT NULL REFERENCES cms.sitio(id),
  slug                    varchar(80) NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  estado                  varchar(12) NOT NULL CHECK (estado IN ('BORRADOR','PUBLICADA','DESPUBLICADA')),
  es_portada              boolean NOT NULL DEFAULT false,
  version_publicada       integer,
  primera_publicacion_en  timestamptz,
  publicada_en            timestamptz,
  version                 integer NOT NULL DEFAULT 1,
  creado_en               timestamptz NOT NULL,
  creado_por              uuid NOT NULL,
  actualizado_en          timestamptz NOT NULL,
  actualizado_por         uuid NOT NULL,
  UNIQUE (sitio_id, slug)
);
CREATE UNIQUE INDEX pagina_portada ON cms.pagina (sitio_id) WHERE es_portada;

CREATE TABLE cms.version_pagina (
  id              uuid PRIMARY KEY,
  tenant_id       uuid NOT NULL REFERENCES org.tenant(id),
  pagina_id       uuid NOT NULL REFERENCES cms.pagina(id) ON DELETE CASCADE,
  numero          integer NOT NULL,
  estado          varchar(10) NOT NULL CHECK (estado IN ('BORRADOR','PUBLICADA','ARCHIVADA')),
  titulo          varchar(120) NOT NULL,
  bloques         jsonb NOT NULL DEFAULT '[]',   -- [{ id, tipo, contenido }]
  creado_en       timestamptz NOT NULL,
  creado_por      uuid NOT NULL,
  actualizado_en  timestamptz NOT NULL,
  actualizado_por uuid NOT NULL,
  publicada_en    timestamptz,
  publicada_por   uuid,
  UNIQUE (pagina_id, numero)
);
CREATE UNIQUE INDEX version_borrador_unico  ON cms.version_pagina (pagina_id) WHERE estado = 'BORRADOR';
CREATE UNIQUE INDEX version_publicada_unica ON cms.version_pagina (pagina_id) WHERE estado = 'PUBLICADA';
```

- RLS por `app.tenant_id` en las dos tablas, con el patrón de `db/02m_cms.sql`. Sin acceso para `anon` ni `authenticated`.
- `DELETE` para el rol de la aplicación, acotado por política: en `cms.pagina` solo filas con `primera_publicacion_en IS NULL`; en `cms.version_pagina` solo `BORRADOR` y `ARCHIVADA`. La versión `PUBLICADA` no se borra.
- Despublicar no toca `cms.version_pagina`: la versión sigue `PUBLICADA` y manda `cms.pagina.estado`. El 85 lee solo páginas con `estado = 'PUBLICADA'`.
- `arc.categoria`: `CMS_IMAGEN`, con el bloque `DO` del 17d.
- Inverso: quita la categoría y las dos tablas.
- Prueba SQL:
  - con dos `app.tenant_id`, cada tenant solo ve sus páginas y versiones;
  - el mismo slug en dos sitios pasa; repetido en un sitio falla;
  - un segundo borrador, una segunda publicada o una segunda portada del mismo sitio fallan;
  - borrar una página con `primera_publicacion_en` o una versión `PUBLICADA` no borra nada;
  - `anon` y `authenticated` no leen las tablas.

### Dominio (`libs/plataforma/cms/src/domain/`)

- `pagina.ts`: agregado `Pagina` con su borrador y su versión publicada (`crear`, `guardarBorrador`, `descartarBorrador`, `publicar`, `despublicar`, `marcarPortada`, `quitarPortada`, `puedeEliminarse`) y sus eventos.
- `slug.ts`: VO `Slug` y `SLUGS_RESERVADOS`.
- `bloques/bloque.ts`: `Bloque`, `BLOQUES_MAXIMOS`, `TAMANO_MAXIMO_VERSION_BYTES` y `validarBloques(bloques, registro, validador)`.
- `bloques/tipo-bloque.ts`: `TipoBloque` y `RegistroTiposBloque` (rechaza códigos repetidos).
- `bloques/tipos-estaticos.ts`: `TIPOS_BLOQUE_ESTATICOS` con sus esquemas y los fragmentos comunes (`imagen`, `accion`, `enlace`, `markdown`).
- `bloques/tipo-sucursales.ts`: `TIPO_BLOQUE_SUCURSALES`.
- `bloques/validador-contenido.ts`: puerto `ValidadorContenido.validar(esquema, contenido): string | null`.
- `limites-pagina.ts`: `PAGINAS_MAXIMAS_POR_SITIO`, `VERSIONES_ARCHIVADAS_MAXIMAS`.
- `errores.ts` suma: `SlugInvalidoError` (422), `SlugEnUsoError` (409), `SlugFijoError` (422), `BloqueInvalidoError` (422), `PaginaDemasiadoGrandeError` (422), `PaginaSinBloquesError` (422), `LimitePaginasError` (422), `PaginaEsPortadaError` (409), `PaginaNoPublicadaError` (409), `PaginaYaPublicadaError` (409), `SinBorradorError` (409), `PaginaNoEncontradaError` (404).
- `permisos-cms.ts` suma `consultarPaginas: 'plat.pagina.consultar'` y `editarPaginas: 'plat.pagina.editar'`.
- `eventos-cms.ts` suma `AGREGADO_PAGINA = 'cms_pagina'` y los tres eventos.

### Aplicación, infraestructura e interfaz

- `application/`: `CrearPagina`, `ConsultarPaginas` (lista y detalle), `GuardarBorrador`, `DescartarBorrador`, `PublicarPagina`, `DespublicarPagina`, `MarcarPortada`, `EliminarPagina` y `ListarTiposBloque`.
- `application/ports/`: `repositorio-paginas.ts` (`porId`, `listarDelSitio`, `contarDelSitio`, `portadaDelSitio`, `guardar`, `eliminar`, `podarArchivadas`) y `archivos-pagina.ts` (`ENTIDAD_ARCHIVO_PAGINA = 'CMS_PAGINA'`, comprobación y URL firmada).
- `infrastructure/typeorm/`: entidades `PaginaEntidad` y `VersionPaginaEntidad`, `paginas.repositorio.ts` y su mapeo, con `QueryBuilder` sobre el `EntityManager` de la transacción. Sin SQL crudo.
- `infrastructure/ajv/validador-contenido.ajv.ts`: adaptador Ajv del puerto.
- `infrastructure/arc/`: `archivos-pagina.arc.ts`, `autorizador-pagina.arc.ts` y `crear-autorizador-pagina.ts`.
- `interface/`: `paginas.controller.ts`, `tipos-bloque.controller.ts` y `paginas.dto.ts`.
- `cms.module.ts`: token `TIPOS_BLOQUE` (los estáticos más `plat.sucursales`), casos de uso y controladores. `index.ts` exporta `TIPOS_BLOQUE` y `TipoBloque` para que un producto registre los suyos.
- `apps/api`: autorizador `CMS_PAGINA` en `AUTORIZADORES_ENTIDAD`.

## Plan de implementación

1. **Migración** con inverso y prueba SQL (tablas, índices, RLS, políticas de `DELETE` y categoría `CMS_IMAGEN`). `CMS_IMAGEN` en `CODIGOS_CATEGORIA`.
2. **Dominio: slug y bloques.** `Slug`, `TipoBloque`, `RegistroTiposBloque`, tipos estáticos, `plat.sucursales`, `validarBloques` y el adaptador Ajv. Pruebas:
   - slug con mayúsculas, espacios, guion al borde, de 81 caracteres o reservado → rechazo;
   - un bloque válido y uno inválido por cada tipo estático; el error trae índice y campo;
   - tipo desconocido, `id` repetido, 31 bloques y más de 256 KB → rechazo;
   - `cuerpo` con `<script>` → rechazo; con `2 < 3` pasa;
   - enlace `javascript:alert(1)` → rechazo; `/contacto`, `https://…`, `mailto:` y `tel:` pasan;
   - imagen sin `alt` → rechazo;
   - registro con dos tipos del mismo código → error.
3. **Dominio: página.** Agregado `Pagina` con todas las transiciones y sus eventos. Pruebas: cada regla de publicar, despublicar, portada, eliminar, descartar y slug fijo del alcance, permitida y prohibida.
4. **Persistencia y casos de uso de edición.** Entidades, repositorio, `CrearPagina`, `ConsultarPaginas`, `GuardarBorrador`, `DescartarBorrador` y `EliminarPagina`, con `ArchivosPaginaArc`. Integración contra PGlite: primera página nace portada, slug repetido, límite de páginas, borrador nuevo sobre página publicada, imagen de otra página rechazada, conflicto de versión y aislamiento entre dos tenants.
5. **Publicación.** `PublicarPagina`, `DespublicarPagina` y `MarcarPortada`, con eventos, auditoría y poda de archivadas. Integración: publicar archiva la anterior y publica `cms.pagina.publicada`; publicar dos veces no crea versión ni evento; republicar una despublicada conserva el número; cambio de portada en una transacción; con 22 publicaciones quedan 20 archivadas.
6. **HTTP y ARC.** Controladores, DTO, OpenAPI, `GET /tipos-bloque` y autorizador `CMS_PAGINA`. Pruebas HTTP: 200, 201, 204, 403 sin permiso, 404, 409 y 422 de cada ruta.
7. **Manifiesto.** Permisos nuevos en el manifiesto PLAT y en `PLAT_PROPIETARIO`; `manifiesto-plat.spec.ts` de `cms` actualizado.
8. **Cierre.** `code-simplifier` sobre los archivos tocados; `pnpm db:up:remoto`; aplicar el manifiesto en dev; humo en dev (crear una página con un bloque `hero` con imagen y uno `texto`, publicarla, editarla y volver a publicar); `npx nx run-many -t lint test -p cms archivos api migrar`.

## Criterios de aceptación

- [ ] TR-CA-292 (parte back): crear «Nuestros especialistas» con slug `especialistas`, guardar bloques y publicar deja la página `PUBLICADA` en versión 1 y `cms.pagina.publicada` en el outbox. La visibilidad en 60 s es del 85.
- [ ] TR-CA-293: con `contacto` ya creado en el sitio, crear otra con el mismo slug → 409 `SLUG_EN_USO` «El slug ya está en uso en este sitio». El mismo slug en otro sitio se acepta.
- [ ] TR-CA-294 (parte back): un bloque `plat.sucursales` se guarda y publica en la portada, y `GET /tipos-bloque` lo lista con `dinamico: true`. Un tipo registrado por el token `TIPOS_BLOQUE` desde fuera de `cms` se acepta igual (prueba con un tipo de prueba).
- [ ] Un slug con mayúsculas, espacios o reservado → 422 `SLUG_INVALIDO`.
- [ ] Un bloque de tipo desconocido o con contenido que no cumple su esquema → 422 `BLOQUE_INVALIDO` con índice y campo; no se guarda nada del borrador.
- [ ] 31 bloques o más de 256 KB → 422 `PAGINA_DEMASIADO_GRANDE`.
- [ ] Texto con etiquetas HTML y enlaces `javascript:` se rechazan.
- [ ] Una imagen sin `alt`, de un archivo no `DISPONIBLE`, de otro tenant o de otra página → 422 `BLOQUE_INVALIDO`.
- [ ] Editar una página publicada crea un borrador; `GET /paginas/{id}` devuelve `borrador` y `publicada` distintos, y la publicada no cambia hasta publicar.
- [ ] Publicar archiva la versión anterior; publicar otra vez sin borrador responde 200 sin versión ni evento nuevos (TR-RNF-008).
- [ ] Publicar un borrador sin bloques → 422 `PAGINA_SIN_BLOQUES`.
- [ ] Despublicar deja `DESPUBLICADA` y publica `cms.pagina.despublicada`; publicar de nuevo sin borrador vuelve a `PUBLICADA` con el mismo número de versión.
- [ ] Cambiar el slug de una página que alguna vez se publicó → 422 `SLUG_FIJO`; en una nunca publicada se acepta.
- [ ] La primera página del sitio nace portada. Marcar como portada una página no publicada → 409 `PAGINA_NO_PUBLICADA`. Despublicar o eliminar la portada → 409 `PAGINA_ES_PORTADA`. Al cambiar de portada queda una sola y se publica `cms.portada.cambiada`.
- [ ] Eliminar una página nunca publicada responde 204 y borra sus versiones; una que se publicó → 409 `PAGINA_YA_PUBLICADA`.
- [ ] Descartar el borrador de una página publicada lo borra y deja la publicada intacta.
- [ ] Tras 22 publicaciones de una página quedan 1 publicada y 20 archivadas.
- [ ] Guardar, publicar, despublicar o marcar portada con una `version` vieja → 409 `CONFLICTO_VERSION`.
- [ ] Aislamiento (TR-RNF-010): un tenant no ve ni toca páginas, versiones ni imágenes de otro (prueba SQL y de integración).
- [ ] Crear, publicar, despublicar, marcar portada y eliminar dejan registro en auditoría; los tres eventos salen por outbox en la misma transacción y pasan su esquema.
- [ ] Las rutas exigen `plat.pagina.consultar` o `plat.pagina.editar` y todas tienen OpenAPI.
- [ ] Subir una imagen `CMS_IMAGEN` de más de 2 MB o de un MIME no permitido se rechaza en ARC; sin `plat.pagina.editar` no se puede subir a una página.
- [ ] Migración reversible y probada en CI contra PostgreSQL 16.
- [ ] Cobertura de dominio de `cms` ≥ 70 %.
- [ ] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`; persistencia con TypeORM, sin SQL crudo.
- [ ] `npx nx run-many -t lint test -p cms archivos api migrar` verde; `nx affected` verde en el CI del PR.

## Decisiones

- **Sí:** partir en 84 (back) y 84b (editor). Decisión del usuario. Mismo corte que 83 y 83b.
- **Sí:** bloques en JSON por versión, validados por esquema de tipo. Decisión del usuario. Publicar es congelar un JSON y la lectura pública no necesita joins.
- **No:** tabla `cms.bloque` como en T-08. Cada versión duplicaría filas y reordenar tocaría N filas.
- **Sí:** registro de tipos extensible por el token `TIPOS_BLOQUE` y el ejemplo `plat.sucursales`. Decisión del usuario. Ningún producto aporta bloques todavía; el punto de extensión queda probado.
- **Sí:** un tipo dinámico solo guarda configuración. Obtener los datos al renderizar es del 85.
- **Sí:** permisos `plat.pagina.consultar` y `plat.pagina.editar`; editar incluye publicar. Decisión del usuario. `plat.cms.pagina` del SRS no sigue `producto.recurso.accion`.
- **No:** permiso `plat.pagina.publicar` aparte. Ningún producto pide separar redactor y publicador.
- **Sí:** borrador único e historial de archivadas. Decisión del usuario. Deja base para restaurar versiones.
- **Sí:** tope de 30 bloques, 256 KB y 20 archivadas. Decisión del usuario.
- **Sí:** `es_portada` con índice único parcial. Decisión del usuario. La portada conserva su slug y el 85 la sirve en `/`.
- **Sí:** portada protegida. Decisión del usuario. El sitio nunca queda sin `/`, salvo antes de su primera publicación.
- **Sí:** slug fijo tras la primera publicación. Decisión del usuario. Sin enlaces rotos ni redirecciones.
- **Sí:** Markdown acotado sin HTML. Decisión del usuario. Nada que sanear al guardar; el 85 convierte con HTML desactivado.
- **Sí:** imágenes por ARC con categoría `CMS_IMAGEN` y `alt` obligatorio. Decisión del usuario.
- **Sí:** eliminar solo páginas nunca publicadas; las publicadas se despublican. Decisión del usuario.
- **Sí:** despublicar no archiva la versión; manda `cms.pagina.estado`. Republicar es cambiar el estado, sin copiar versiones.
- **Sí:** el borrador se valida completo al guardar. Una sola regla para guardar y publicar; el editor del 84b agrega un bloque cuando su formulario es válido.
- **Sí:** el título va en la versión, no en la página. Es contenido público y cambia con la publicación.
- **Sí:** validador Ajv propio en `cms`. El de `parametros` rechaza `minItems`, `maxItems` y `additionalProperties`, que los esquemas de bloques necesitan.
- **Sí:** lista sin paginar con tope de 200 páginas por sitio. Un sitio de producto tiene pocas páginas.
- **Sí:** `SLUGS_RESERVADOS` con `cuenta`, `noticias` y `vista-previa`. Son rutas que usarán el portal (90), las noticias (88) y la vista previa; cada spec ajusta la lista.
- **Sí:** eventos sin `hosts` en el payload. El 85 los resuelve por `sitio_id`; así el evento no envejece si cambia un dominio.
- **Sí:** evento `cms.pagina.publicada`, no `cms.pagina_publicada` del SRS. Sigue `cms.<entidad>.<hecho>` del 83.
- **Sí:** `GET /sitios-de-paginas` con `plat.pagina.consultar`. Agregada al redactar el 84b: las rutas de sitios exigen `plat.sitio.consultar` y un editor de contenido necesita listar su sitio y su marca.
- **No:** auditar cada guardado de borrador. Es ruido; se auditan los cambios que afectan al sitio público.
- **No:** columna `seo` ni `publicar_en`. El SEO es del 86 y solo las noticias se programan (88).
- **No:** lectura de imágenes sin sesión. El 85 decide cómo sirve las imágenes de un HTML en caché.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| El 85 necesita un campo que el esquema de un bloque no tiene | Los esquemas viven en constantes versionadas con el código; agregar un campo opcional no rompe versiones guardadas. |
| Un esquema cambia de forma incompatible y deja versiones publicadas inválidas | Los cambios a un tipo existente solo agregan campos opcionales; un cambio incompatible es un tipo nuevo. Se documenta en `tipo-bloque.ts`. |
| El spec 72 (registro de esquemas de evento, Aprobado) cambia cómo se declaran los eventos | Si el 72 llega antes a main, los tres eventos se declaran con su mecanismo al hacer rebase. |
| El manifiesto y la letra de migración chocan con 64, 65 o 72 | Se asignan al implementar; el segundo en llegar a main sube versión y letra. |
| Las políticas de `DELETE` por RLS se comportan distinto en PGlite | Si fallan en local, esas pruebas corren solo en el CI contra PostgreSQL 16 y se dice en el cierre. |
| Imágenes huérfanas al quitar bloques o descartar borradores | Quedan en ARC; su limpieza es de la retención (69). |

## Lo que **no** entra en este spec

- Editor y vista previa en `cms-ui`, y la opción de menú (84b).
- Lectura pública, render SSR, Markdown a HTML, datos de bloques dinámicos, purga de CDN e imágenes sin sesión (85).
- SEO, sitemap, menús, banners, noticias y programación (86, 87, 88).
- Restaurar o comparar versiones, cambiar el slug publicado, duplicar páginas y flujo de aprobación.

Cada uno, si llega, va en su propio spec.
