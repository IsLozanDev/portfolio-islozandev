# SPEC 84b — CMS: lista de páginas, editor de bloques y vista previa en la administración del cliente

> **Status:** Implementado
> **Depends on:** SPEC 84, SPEC 83b, SPEC 36, SPEC 15b, SPEC 15c, SPEC 15d
> **Date:** 2026-12-19
> **Objective:** Dar al editor de contenidos, en la app de administración, la lista de páginas de su sitio y un editor donde agrega, ordena y edita bloques, ve la página con la marca del sitio en escritorio y móvil, y la publica (UI de TR-RF-120).

## Por qué existe este spec

Fila 84b de `docs/roadmap-specs.md`: parte UI de la parte B de `docs/spec-context/tr-cms/cms-paginas-bloques-render.md`, área (c). El back es el del spec 84.

Por decisión del usuario, el editor, la lib de render y la vista previa van en un solo spec. Estimado: 17-19 h (2 h de canvas, 4-5 h de `cms-render`, 2 h de lista, 4 h de editor, 4 h de formularios de bloque, 1,5 h de verificación). Pasa el tope de 10 h por decisión del usuario.

Lo que hay en el código hoy (revisado al redactar):

- El back es el del spec 84 (Draft): rutas de páginas, `GET /v1/cms/tipos-bloque` y `GET /v1/cms/sitios-de-paginas` (agregada al 84 al redactar este spec). Permisos `plat.pagina.consultar` y `plat.pagina.editar`.
- `cms-ui` (83b): `CMS_ROUTES` montadas bajo `sitio`, `solicitar.ts`, `error-cms.ts`, `utils/contraste.ts` (`contraste`, `textoLegibleSobre`), `FuentesGoogleService` y `vista-previa-marca`.
- `archivos-ui` (36): `vit-archivo-carga` con `categoria`, `entidadTipo`, `entidadId`, `archivoId` y la salida `disponible`.
- `shared/ui`: tabla, chip de estado, filtros, estado vacío, carga, acciones de formulario, `AvisosService`, `PanelLateralService` y `cambiosSinGuardarGuard`.
- `@angular/cdk` 21 instalado; nadie usa todavía `@angular/cdk/drag-drop`.
- No hay librería de Markdown en el front ni lib `cms-render`.
- Límites Nx: `type:feature` importa `type:ui`; `type:ui` solo importa `type:ui` y `type:util`.
- Menú: «Sitio web» (`plat.contenidos`) con una hija, «Sitio y dominio» (orden 1).

## Alcance

**Entra:**

- **Lib nueva `libs/plataforma/cms-render`** (`scope:plataforma`, `type:ui`, alias `@vitrina/plataforma/cms-render`, prefijo `cms`). Sin `HttpClient`, sin Material y sin tokens `--color-*` del admin: recibe datos y pinta. La reutiliza el SSR del 85.
  - `cms-pagina`: entradas `bloques`, `marca`, `imagenes` (mapa `archivo_id` → URL) y `tiposDinamicos` (código → nombre). Pinta los bloques en orden.
  - Un componente por tipo estático: `cms-bloque-hero`, `-texto`, `-galeria`, `-servicios`, `-testimonios`, `-mapa` y `-llamada-accion`.
  - `cms-bloque-marcador` para los dinámicos y para un tipo desconocido: recuadro con el nombre del tipo y «Se completa en el sitio publicado».
  - `cms-bloque-mapa` muestra la dirección y las coordenadas en un recuadro, sin proveedor de mapas.
  - Marca por variables CSS en el contenedor: `--sitio-color-primario`, `--sitio-color-secundario`, `--sitio-tipografia` y `--sitio-texto-sobre-primario` (blanco o negro, el de mayor contraste).
  - Adaptación al ancho con consultas de contenedor (`container-type: inline-size`), no con `@media`: el mismo CSS responde en la vista previa de 390 px y en el sitio real.
  - Markdown con `marked`: HTML desactivado y solo párrafos, negrita, cursiva, listas, enlaces y títulos h2 y h3. La salida entra por `[innerHTML]`, que pasa por el saneador de Angular.
  - Imágenes con `alt`, `loading="lazy"` y dimensiones reservadas; una imagen sin URL muestra un recuadro gris con el `alt`.
  - `utils/contraste.ts` se muda aquí desde `cms-ui`, que lo importa de esta lib.
- **Manifiesto PLAT** (versión menor siguiente a la del 84): hija «Páginas» de «Sitio web» (`plat.contenidos.paginas`, ruta `/admin/paginas`, ícono `article`, orden 2, permiso `plat.pagina.consultar`).
- **Rutas:** `cms-ui` exporta `CMS_PAGINAS_ROUTES`; `admin-cliente.routes.ts` las monta con `loadChildren` bajo `paginas`.
- **Lista `/admin/paginas`** (pantalla tipo Lista, `permisoGuard(plat.pagina.consultar)`):
  - sitios desde `GET /v1/cms/sitios-de-paginas`. Con uno solo, sin selector; con varios, un `mat-select` de sitio arriba, guardado en la URL como `?sitio=`;
  - sin sitios: `vit-estado-vacio` «Primero cree el sitio web», con enlace a `/admin/sitio` si el usuario tiene `plat.sitio.consultar`;
  - por fila: título con chip «Portada», slug como `/especialistas`, chip de estado, «Publicada el» y «Actualizada el». Vista de celular con `ColumnaTabla.movil`. La fila abre el editor;
  - una página `PUBLICADA` con borrador suma el chip «Cambios sin publicar»;
  - `vit-filtros` con texto (título o slug) y estado, aplicados en el navegador (la lista llega completa, hasta 200);
  - menú por fila, con `plat.pagina.editar`: «Publicar», «Despublicar», «Marcar como portada» y «Eliminar». Cada una solo aparece cuando el back la admite. «Despublicar» y «Eliminar» con `vit-destructivo` y `AvisosService.confirmarDestructiva`;
  - sin páginas: `vit-estado-vacio` «Este sitio aún no tiene páginas» con «Crear página».
- **Panel lateral «Crear página»:** título (3-120) y slug. El slug se propone desde el título (minúsculas, sin tildes, guiones) hasta que el usuario lo edita. Validación local con las reglas del 84. 409 `SLUG_EN_USO` → «El slug ya está en uso en este sitio» bajo el campo (TR-CA-293). Al crear, navega al editor.
- **Editor `/admin/paginas/:paginaId`** (pantalla nueva, diseñada en el canvas; `permisoGuard(plat.pagina.consultar)` y `cambiosSinGuardarGuard`):
  - parte del borrador si existe; si no, de la versión publicada. El primer guardado crea el borrador;
  - **encabezado:** enlace «Páginas», título editable, slug (editable si la página nunca se publicó; si no, de solo lectura con la nota «El slug no cambia después de publicar»), chips de estado y de «Portada»;
  - **acciones:** «Guardar borrador» y «Descartar cambios» (vuelve a lo último guardado) con `vit-acciones-formulario`; «Publicar»; y un menú con «Descartar borrador» (borra el borrador del servidor y vuelve a la publicada) y «Despublicar»;
  - «Publicar» pide confirmación con `AvisosService` («La página quedará visible en el sitio»). Con cambios locales guarda primero y luego publica; si el guardado falla, no publica;
  - **columna izquierda, bloques:** lista ordenada con asa de arrastre, ícono y nombre del tipo, resumen del contenido (título o primeras palabras) y botones de fila «Subir», «Bajar», «Editar» y «Quitar». Arrastre con `cdkDropList`. Contador «12 de 30 bloques»; con 30, «Agregar bloque» se deshabilita;
  - sin bloques: `vit-estado-vacio` «Agregue el primer bloque»; «Publicar» deshabilitado;
  - **columna derecha, vista previa:** `cms-pagina` con el borrador local, la marca del sitio y las imágenes. Conmutador «Escritorio» (1280 px, escalado al ancho disponible con `transform: scale`) y «Móvil» (390 px). Se actualiza al cambiar un bloque, sin guardar. Nota: «Vista previa del contenido; los mapas y los bloques del producto se completan en el sitio publicado.»;
  - clic en un bloque de la vista previa lo resalta en la lista;
  - bajo 1024 px de ancho, las dos columnas pasan a dos pestañas, «Contenido» y «Vista previa»;
  - la fuente de la marca se carga con `FuentesGoogleService`;
  - 409 `CONFLICTO_VERSION` → aviso «Otro usuario modificó la página; recargue» con «Recargar»;
  - 422 `BLOQUE_INVALIDO` → la fila del bloque indicado se marca con error y muestra el mensaje; 422 `PAGINA_DEMASIADO_GRANDE` → aviso con el límite.
- **Panel lateral de bloque** (`PanelLateralService`):
  - «Agregar bloque» muestra primero el selector de tipo (ícono, nombre y una línea de descripción; los dinámicos con la etiqueta «Del producto») y luego el formulario;
  - «Editar» abre directo el formulario del tipo;
  - «Aceptar» solo se habilita con el formulario válido y cambia el borrador local; «Cancelar» no cambia nada;
  - un formulario por tipo estático, con los límites del 84. Las listas internas (imágenes de la galería, servicios, testimonios) con «Agregar», «Quitar», «Subir» y «Bajar», sin arrastre;
  - imágenes con `vit-archivo-carga` (`categoria` `CMS_IMAGEN`, `entidadTipo` `CMS_PAGINA`, `entidadId` la página) y campo «Texto alternativo» obligatorio;
  - texto largo en `textarea` con la ayuda «Admite Markdown: **negrita**, *cursiva*, listas, enlaces y títulos con ##.» y contador de caracteres;
  - enlaces con validación local (ruta `/…`, `https://`, `mailto:` o `tel:`);
  - `mapa`: dirección, latitud, longitud y zoom como campos; sin selector en mapa;
  - **formulario genérico** para los dinámicos, desde el `esquema` de `GET /tipos-bloque`: propiedades de primer nivel `string`, `number`, `integer`, `boolean` y `enum`, con `title` como etiqueta y `minLength`, `maxLength`, `minimum`, `maximum` y `required` como validadores. Una propiedad de otro tipo muestra «Este campo no se puede editar aquí» y conserva su valor.
- **URLs de imágenes:** `ImagenesPaginaService` guarda el mapa `archivo_id` → URL de `GET /paginas/{id}`, suma la de cada archivo recién subido (la entrega `disponible`) y vuelve a pedir el detalle cuando pasa `urls_expiran_en`.
- **Solo lectura** sin `plat.pagina.editar`: lista sin «Crear página» ni menú de fila; editor sin acciones, sin arrastre ni botones de fila, con la vista previa visible.
- **Tonos de estado** (`TONOS_ESTADO_PAGINA`): `PUBLICADA` éxito, `BORRADOR` neutro, `DESPUBLICADA` advertencia; «Cambios sin publicar» info.
- **Mensajes en español** para cada código de error del 84.
- **Canvas** «Vitrina · Diseño UI», página «84b · Páginas», antes del código: lista, lista vacía, panel de crear, editor lado a lado (escritorio y móvil en la vista previa), editor a 600 px con pestañas, panel con selector de tipo, panel de `hero` y de `galeria`, y fila de bloque con error; en claro y oscuro. La lista parte de la pantalla tipo Lista; el editor no encaja en ninguna.
- **Verificación** con Playwright en claro, oscuro y 600 px.

**No entra (specs futuros):**

- Lectura pública, SSR, datos reales de bloques dinámicos, proveedor de mapas, purga de CDN y axe-core en CI (85). TR-CA-292 y TR-CA-294 se cierran ahí.
- Componentes de render de bloques de producto y su registro en el front (85).
- SEO por página (86), menús, banners y noticias (87, 88).
- Editor enriquecido de texto, edición en línea sobre la vista previa y selector de coordenadas en mapa.
- Historial y restauración de versiones, duplicar página y programar publicaciones.
- Recorte o redimensionado de imágenes en el navegador.
- Enlace «Ver sitio» y vista previa con el sitio real.

## Base de código reutilizada

| Pieza | Qué se hace |
| --- | --- |
| `cms-ui` (83b): `solicitar.ts`, `error-cms.ts`, `FuentesGoogleService`, `mensajes-sitio.ts` | Mismo patrón de cliente, errores y mensajes; la fuente de la marca en la vista previa. |
| `cms-ui`: `utils/contraste.ts` | Se muda a `cms-render`; `cms-ui` lo importa de ahí. |
| `archivos-ui`: `vit-archivo-carga` | Carga de imágenes de bloques. |
| `shared/ui` (tabla, chip, filtros, vacío, carga, acciones, avisos, panel lateral, `cambiosSinGuardarGuard`) | Lista, editor, paneles y confirmaciones. |
| `shared/auth` (`permisoGuard`, `vitSiPermiso`) | Rutas y acciones según permiso. |
| `@angular/cdk/drag-drop` | Orden de bloques. |
| Canvas: pantalla tipo Lista y página «83b · Sitio» | Base visual de la lista y de los paneles. |

## Modelo de datos

No hay tablas ni eventos nuevos. Dependencia nueva del monorepo: `marked` (versión y API se confirman con `ctx7` al implementar).

### Manifiesto PLAT

```json
{ "codigo": "plat.contenidos.paginas", "modulo": "contenidos", "padre": "plat.contenidos", "nombre": "Páginas", "ruta": "/admin/paginas", "icono": "article", "orden": 2, "permisos": ["plat.pagina.consultar"] }
```

### `libs/plataforma/cms-render/src/lib/`

| Carpeta | Archivo | Contiene |
| --- | --- | --- |
| `models/` | `bloque.ts` | `BloquePagina`, el contenido tipado de cada tipo estático y `TIPOS_ESTATICOS`. |
| `models/` | `marca-sitio.ts` | `MarcaRender` (`colorPrimario`, `colorSecundario`, `tipografia`, `logoUrl`) y `MARCA_RENDER_POR_DEFECTO`. |
| `utils/` | `contraste.ts` | `contraste` y `textoLegibleSobre` (mudados de `cms-ui`). |
| `utils/` | `variables-marca.ts` | Marca → variables CSS. |
| `utils/` | `markdown.ts` | `convertirMarkdown(texto)` con `marked` y la lista de reglas permitidas. |
| `pipes/` | `markdown.pipe.ts` | Pipe puro sobre `convertirMarkdown`. |
| `components/` | `pagina/`, `bloque-hero/`, `bloque-texto/`, `bloque-galeria/`, `bloque-servicios/`, `bloque-testimonios/`, `bloque-mapa/`, `bloque-llamada-accion/`, `bloque-marcador/` | Un componente por carpeta, con su `.css`. |

`src/index.ts` exporta `PaginaComponent`, los modelos y las utilidades por ruta explícita.

### `libs/plataforma/cms-ui/src/lib/` (archivos nuevos)

| Carpeta | Archivo | Contiene |
| --- | --- | --- |
| `models/` | `pagina.ts` | `PaginaResumen`, `PaginaDetalle`, `VersionPagina`, `SitioDePaginas`, `TipoBloque` y sus mapeos desde los DTO. |
| `models/` | `estado-pagina.ts` | `TONOS_ESTADO_PAGINA`, `ETIQUETAS_ESTADO_PAGINA`. |
| `models/` | `mensajes-pagina.ts`, `rutas-pagina.ts` | Textos por código de error y parámetros de ruta. |
| `models/` | `permisos-cms.ts` | Suma `consultarPaginas` y `editarPaginas`. |
| `models/` | `catalogo-bloques.ts` | Ícono, nombre, descripción y contenido inicial de cada tipo estático. |
| `services/` | `paginas.cliente.ts` | Las rutas de páginas, `tipos-bloque` y `sitios-de-paginas`. |
| `services/` | `borrador-pagina.service.ts` | Estado del editor con signals: borrador local, último guardado, `hayCambios`, agregar, cambiar, quitar y mover bloques. Se provee en la página del editor. |
| `services/` | `imagenes-pagina.service.ts` | Mapa `archivo_id` → URL y su renovación. |
| `utils/` | `slug.ts` | `proponerSlug(titulo)` y `validarSlug`. |
| `utils/` | `validar-enlace.ts`, `resumen-bloque.ts`, `acciones-pagina.ts` | Enlaces, resumen por tipo y acciones que admite una página según su estado. |
| `utils/` | `formulario-esquema.ts` | `FormGroup` y validadores desde un esquema JSON de primer nivel. |
| `components/` | `panel-crear-pagina/`, `panel-bloque/`, `selector-tipo-bloque/` | Paneles laterales. |
| `components/` | `formulario-hero/`, `formulario-texto/`, `formulario-galeria/`, `formulario-servicios/`, `formulario-testimonios/`, `formulario-mapa/`, `formulario-llamada-accion/`, `formulario-esquema/` | Un formulario por tipo y el genérico. |
| `components/` | `campo-imagen/`, `campo-accion/` | Imagen con texto alternativo y acción (texto y enlace), compartidos por los formularios. |
| `components/` | `lista-bloques/`, `vista-previa-pagina/` | Columnas del editor. |
| `pages/` | `paginas-lista/`, `pagina-editor/` | Páginas de ruta. |
| raíz | `cms-paginas.routes.ts` | `''` → lista y `':paginaId'` → editor con `cambiosSinGuardarGuard`. |

## Plan de implementación

1. **Canvas.** Página «84b · Páginas» con los artboards del alcance, en claro y oscuro.
2. **`cms-render`: base.** Generar la lib, mudar `contraste.ts`, modelos, variables de marca y `convertirMarkdown` con pruebas (HTML en el texto no sale como etiqueta; un enlace `javascript:` no sale como `href`; h1 y tablas no se convierten).
3. **`cms-render`: bloques.** `cms-pagina`, los siete bloques y el marcador, con CSS propio y consultas de contenedor. Pruebas: cada bloque pinta su contenido; tipo desconocido pinta el marcador; imagen sin URL pinta el recuadro con `alt`.
4. **`cms-ui`: modelos, cliente y utilidades.** Mapeos, `paginas.cliente.ts`, `slug.ts`, `acciones-pagina.ts`, `resumen-bloque.ts` y `formulario-esquema.ts`, con pruebas (slug propuesto desde «Nuestros especialistas» → `nuestros-especialistas`; acciones por estado iguales a las reglas del 84).
5. **Manifiesto y rutas.** Opción «Páginas» y `CMS_PAGINAS_ROUTES` montadas bajo `paginas`.
6. **Lista y crear página.** Selector de sitio, filtros, chips, menú de fila con sus confirmaciones, estados vacíos y panel de crear.
7. **Editor: estado y bloques.** `BorradorPaginaService`, encabezado, lista de bloques con arrastre y botones, guardar, descartar, publicar, descartar borrador, despublicar, conflicto de versión y errores por bloque.
8. **Panel de bloque.** Selector de tipo, `campo-imagen`, `campo-accion`, los siete formularios y el genérico.
9. **Vista previa.** `vista-previa-pagina` con `cms-pagina`, marca, imágenes, conmutador, resaltado y pestañas bajo 1024 px.
10. **Cierre.** `code-simplifier` sobre los archivos tocados; aplicar el manifiesto en dev; verificación con Playwright; `npx nx run-many -t lint test -p cms-render cms-ui plataforma-admin-cliente plataforma-admin`.

## Criterios de aceptación

- [ ] Con `plat.pagina.consultar`, el menú muestra «Sitio web > Páginas»; sin él, no aparece y `/admin/paginas` lleva a `/403`. Un usuario sin `plat.sitio.consultar` llega igual a sus páginas.
- [ ] Con un solo sitio no hay selector; con dos, cambiar de sitio cambia la lista y deja `?sitio=` en la URL.
- [ ] Sin sitios se ve «Primero cree el sitio web»; sin páginas, «Este sitio aún no tiene páginas» con «Crear página».
- [ ] TR-CA-292 (UI): crear «Nuestros especialistas» propone el slug `nuestros-especialistas`, que se cambia a `especialistas`; tras agregar un bloque y publicar, la lista la muestra «Publicada».
- [ ] TR-CA-293 (UI): crear otra página con slug `contacto` muestra «El slug ya está en uso en este sitio» y el panel no se cierra.
- [ ] Un slug con mayúsculas o espacios muestra el error de formato sin llamar a la API.
- [ ] TR-CA-294 (UI): el selector de tipo ofrece «Sucursales» con la etiqueta «Del producto», su formulario sale del esquema y la vista previa lo muestra como marcador.
- [ ] Agregar, editar y quitar un bloque cambia la lista y la vista previa sin llamar a la API hasta «Guardar borrador».
- [ ] Arrastrar un bloque y los botones «Subir» y «Bajar» cambian el orden en la lista y en la vista previa; el primero no tiene «Subir» ni el último «Bajar».
- [ ] Con 30 bloques, «Agregar bloque» queda deshabilitado.
- [ ] «Aceptar» del panel de bloque está deshabilitado con el formulario inválido; una imagen sin texto alternativo lo invalida.
- [ ] Una imagen subida se ve en la vista previa antes de guardar.
- [ ] El conmutador cambia la vista previa entre 1280 px escalado y 390 px, y el contenido se reacomoda.
- [ ] La vista previa usa los colores, la tipografía y el logo del sitio.
- [ ] Un texto con `**negrita**` se ve en negrita; un texto con `<script>` no ejecuta nada ni aparece como etiqueta.
- [ ] «Publicar» con cambios locales guarda y luego publica; sin bloques está deshabilitado.
- [ ] Editar una página publicada y guardar muestra «Cambios sin publicar»; «Descartar borrador» vuelve al contenido publicado.
- [ ] El slug de una página ya publicada no es editable.
- [ ] «Despublicar», «Marcar como portada» y «Eliminar» solo aparecen cuando aplican: la portada no ofrece «Despublicar» ni «Eliminar», y una página publicada no ofrece «Eliminar».
- [ ] Salir del editor con cambios sin guardar pide confirmación.
- [ ] Guardar con una versión vieja muestra «Otro usuario modificó la página; recargue»; un `BLOQUE_INVALIDO` marca la fila del bloque.
- [ ] Sin `plat.pagina.editar`, la lista y el editor son de solo lectura y la vista previa se ve.
- [ ] A 600 px el editor muestra las pestañas «Contenido» y «Vista previa».
- [ ] Verificado con Playwright en tema claro y oscuro y a 600 px: lista, lista vacía, panel de crear, editor con vista previa de escritorio y de móvil, panel de bloque y fila con error; consola sin errores; capturas de cada pantalla.
- [ ] Colores de la UI del admin solo por tokens; los colores del cliente solo dentro de `cms-pagina`.
- [ ] `cms-render` no importa `HttpClient`, Material ni `shared/ui`, y pasa `enforce-module-boundaries` como `type:ui`.
- [ ] `cms-ui` sigue igual tras mudar `contraste.ts` (sus pruebas pasan).
- [ ] El código nuevo sigue «Código limpio» y «Estructura de libs Angular» de `CLAUDE.md`.
- [ ] `npx nx run-many -t lint test -p cms-render cms-ui plataforma-admin-cliente plataforma-admin` verde; `nx affected` verde en el CI del PR.

## Decisiones

- **Sí:** editor, `cms-render` y vista previa en un solo spec de 17-19 h. Decisión del usuario.
- **Sí:** `cms-render` nace aquí, no en el 85. La vista previa necesita los componentes de bloque y el 85 los reutiliza para el SSR.
- **Sí:** panel lateral por bloque. Decisión del usuario. Sigue la regla de paneles de `CLAUDE.md`.
- **No:** un formulario plegable por bloque en la página. Hasta 30 formularios vivos a la vez.
- **Sí:** arrastrar con el CDK más botones «Subir» y «Bajar». Decisión del usuario. Los botones cubren teclado y celular.
- **Sí:** guardado manual con `cambiosSinGuardarGuard`. Decisión del usuario. Mismo patrón que la marca del 83b.
- **No:** autoguardado. Más conflictos de versión y sin «Descartar cambios».
- **Sí:** vista previa lado a lado, con pestañas bajo 1024 px. Decisión del usuario. Es la excepción de pantallas que comparan, así que no usa secciones plegables.
- **Sí:** consultas de contenedor en `cms-render`. Con `@media` la vista previa de 390 px dentro de una pantalla ancha no se reacomodaría.
- **No:** `iframe` para la vista previa. Exigiría una ruta aparte y pasar el borrador entre documentos.
- **Sí:** `marked` con HTML desactivado y saneador de Angular. Decisión del usuario.
- **Sí:** marcadores para `mapa` y bloques dinámicos. Decisión del usuario. El proveedor de mapas y los datos son del 85.
- **Sí:** formulario genérico desde el esquema para los dinámicos. Decisión del usuario. Un producto nuevo no toca `cms-ui`.
- **Sí:** opción de menú «Páginas» en `/admin/paginas`. Decisión del usuario. Quien edita contenido no necesita permiso sobre dominio y marca.
- **Sí:** marca del sitio en la vista previa por variables CSS. Decisión del usuario.
- **Sí:** la marca y los sitios llegan por `GET /v1/cms/sitios-de-paginas` (`plat.pagina.consultar`), agregada al 84. Cambia lo conversado («sin `plat.sitio.consultar`, marca por defecto»): las rutas de sitios exigen `plat.sitio.consultar` y sin esta ruta un editor de contenido no podría ni listar su sitio.
- **Sí:** `cms-render` con CSS propio, sin Material ni tokens del admin. El sitio público lleva la marca del cliente, no el tema de la plataforma.
- **Sí:** filtros en el navegador. La lista del 84 llega completa, con tope de 200.
- **Sí:** slug propuesto desde el título. Ahorra un campo en el caso común y sigue siendo editable.
- **No:** axe-core en este spec. TR-RNF-019 aplica al portal público y se mide en el 85, sobre el sitio real.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| El spec pasa de 19 h | Los pasos 2-3 (`cms-render`) y 6-9 (`cms-ui`) son commits separados; si se alarga, la vista previa (paso 9) sale en un segundo PR. |
| El 84 cambia al aprobarse y desfasa esta UI | El 84b depende del 84: se revisa contra su versión final antes de `/spec-impl`. |
| El SSR del 85 necesita algo que `cms-render` no previó (hidratación, imágenes por otra vía) | `cms-pagina` solo recibe datos por entradas; el 85 cambia de dónde salen, no los componentes. |
| `marked` cambia su API o su forma de desactivar HTML | Se confirma con `ctx7` al implementar; `convertirMarkdown` es el único punto que la toca y tiene pruebas de inyección. |
| Las URLs firmadas de 300 s vencen con el editor abierto | `ImagenesPaginaService` las renueva al pasar `urls_expiran_en`. |
| El arrastre del CDK dentro de una lista con botones falla en celular | Asa de arrastre dedicada (`cdkDragHandle`) y los botones «Subir» y «Bajar» como alternativa. |
| Las reglas de slug, enlace y límites del front y del back se separan | Pruebas unitarias con los mismos casos que las pruebas de dominio del 84. |

## Lo que **no** entra en este spec

- Lectura pública, SSR, datos de bloques dinámicos, mapas reales y axe-core (85).
- SEO, menús, banners y noticias (86, 87, 88).
- Editor enriquecido, edición sobre la vista previa y selector de coordenadas.
- Historial de versiones, duplicar página, programar publicaciones y recorte de imágenes.

Cada uno, si llega, va en su propio spec.
