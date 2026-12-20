# SPEC 84d — CMS: cabecera y pie del sitio, configurados una vez y mostrados en todas las páginas

> **Status:** Implementado
> **Depends on:** SPEC 83, SPEC 83b, SPEC 84, SPEC 84b
> **Date:** 2026-12-19
> **Objective:** Dar al sitio una cabecera y un pie propios (nombre, frase, contacto, horario, redes, navegación y enlaces legales) que se configuran una vez en «Sitio web» y `cms-render` muestra en todas las páginas; la navegación puede llevar a otra página o bajar a una sección de una página.

## Por qué existe este spec

Sin historia en el plan: pedido del usuario al revisar el canvas del 84b («en el footer no veo diseño, lo veo muy pobre»). Hasta el 84c la página termina en su último bloque y la cabecera del canvas no tiene datos detrás: `cms.sitio` no guarda ni el nombre del negocio.

La cabecera y el pie son del sitio, no de una página: no son bloques. Aquí se llaman juntos **marco del sitio**.

Diseño: canvas «Vitrina · Diseño UI».

- Página «83b · Sitio web», fila «Propuesta: pie de página del sitio»: sección del formulario.
- Página «84b · Páginas», pantalla «Sitio publicado · con movimiento»: cómo se ve el pie.
- Página «84b · Páginas», editor: el pie al final de la vista previa, bloqueado.
- Página «83b · Sitio web», vista previa de la marca: la cabecera con logo, nombre y enlaces «Carta», «Locales» y «Contacto». Hoy esos enlaces son texto fijo; con este spec salen de `navegacion` y pueden bajar a una sección (pedido del usuario al revisar el 84c: «al hacer clic en Carta, Locales o Contacto, que se desplace a la sección de cada uno»).

Estimado: 12 h (0,5 h de canvas, 3,5 h de back, 4 h de formulario y editor, 2,5 h de `cms-render`, 1,5 h de verificación). Pasa de las 10 h por los enlaces a secciones, sumados a pedido del usuario. Si se pasa, se recorta en este orden: (1) la vista previa pequeña del formulario, (2) las anclas sugeridas en el selector de navegación (queda el campo de texto).

Lo que hay en el código (83 y 83b implementados; 84 y 84b sin implementar al redactar):

- `cms`: agregado `Sitio` con `cambiarMarca`, `PUT /sitios/{id}/marca`, evento `cms.marca.actualizada`, permisos `plat.sitio.consultar` y `plat.sitio.configurar`.
- `cms-ui`: detalle del sitio con las secciones plegables «Direcciones» (`seccion-direcciones`) y «Marca» (`seccion-marca`).
- Del 84: `cms.pagina` con `estado` y `version_publicada`; ruta `GET /v1/cms/sitios-de-paginas`.
- Del 84b: `cms-render` con `cms-pagina`, y `vista-previa-pagina` en `cms-ui`.

## Alcance

**Entra:**

- **Marco del sitio** en `cms.sitio.marco` (jsonb, por defecto `{}`):

  | Campo | Regla |
  | --- | --- |
  | `nombre` | 1-60. Único obligatorio para guardar. |
  | `frase` | Opcional, ≤ 120. |
  | `contacto.direccion` | Opcional, ≤ 200. |
  | `contacto.telefono` | Opcional, ≤ 20; dígitos, espacios, `+`, `(`, `)` y `-`. |
  | `contacto.whatsapp` | Opcional; celular peruano de 9 dígitos que empieza en 9. |
  | `contacto.correo` | Opcional, correo válido, ≤ 120. |
  | `horario[0-7]` | Filas `{ dias (1-40), horas (1-40) }`, texto libre. |
  | `redes.facebook`, `redes.instagram`, `redes.tiktok` | Opcionales; URL `https://` del dominio de cada red, ≤ 200. |
  | `navegacion[0-6]` | Enlaces `{ pagina_id, ancla?, etiqueta? }` en el orden elegido. `pagina_id` de una página del mismo sitio; `ancla` opcional, de un bloque de esa página; `etiqueta` opcional (1-30), obligatoria si hay `ancla`. Sin repetir el par `pagina_id` + `ancla`. |
  | `legales.libro_reclamaciones`, `legales.privacidad`, `legales.terminos` | Opcionales; cada uno `{ pagina_id }` o `{ url }` (`https://`, ≤ 300). |
  | `razon_social` | Opcional, ≤ 160. Texto libre: «Inversiones Don Lucho S.A.C. · RUC 20512345678». |

  - Un `pagina_id` que no es del sitio → 422 `MARCO_INVALIDO`. Se puede elegir una página en borrador: no se muestra hasta que esté publicada.
  - Un `ancla` que no existe en el contenido actual de la página (borrador o publicado) → 422 `MARCO_INVALIDO`.
  - Sin `etiqueta`, el enlace muestra el título de la página.
  - Sin HTML en ningún campo: se guarda y se muestra como texto.
- **Ancla de sección en los bloques** (páginas, 84):
  - cada bloque admite `ancla` opcional junto a `id`, `tipo` y `contenido`: minúsculas, dígitos y guiones (`^[a-z0-9]+(-[a-z0-9]+)*$`), 1-40;
  - única dentro de la página; repetida → 422 `BLOQUE_INVALIDO` en el campo `ancla` del segundo bloque;
  - se guarda con la versión de la página: cambiarla exige republicar, como cualquier contenido;
  - el bloque `plat.sucursales` también la admite (es el «Locales» del ejemplo).
- **API** bajo `/v1/cms`:
  - `PUT /sitios/{id}/marco` (`plat.sitio.configurar`): reemplaza el marco completo, con bloqueo optimista por `version` como `PUT /marca`; 200 con la vista del sitio;
  - la vista del sitio (`GET /sitios/{id}` y `GET /sitios-de-paginas`) suma `marco` **resuelto**: `navegacion` como `[{ pagina_id, ancla, etiqueta, ruta, href, publicada }]` (`etiqueta` ya resuelta con el título; `href` es `ruta` o `ruta#ancla`; `publicada` es falso si la página no está publicada o su versión publicada no tiene esa ancla) y cada enlace legal con su `href`;
  - `GET /sitios/{id}/paginas-enlazables` (`plat.sitio.consultar`): `[{ id, titulo, slug, estado, anclas: [{ ancla, tipo, titulo }] }]` de las páginas del sitio, para los selectores; `anclas` sale del contenido actual y `titulo` es el título del bloque si lo tiene;
  - evento `cms.marco.actualizado` por outbox (ids y `producto_codigo`; sin datos de contacto) y auditoría del cambio, como la marca.
- **`cms-render`:**
  - `cms-cabecera-sitio`: logo, nombre y enlaces de `navegacion` publicados; fija arriba. En móvil los enlaces pasan a un `<details>` «Menú», sin JavaScript;
  - un enlace a una sección de la página que se está mostrando usa solo `#ancla`; a otra página, `ruta#ancla`;
  - cada bloque con `ancla` pinta su `<section>` con `id` igual al ancla y `scroll-margin-top` del alto de la cabecera, para que esta no tape el título;
  - desplazamiento suave solo con CSS (`scroll-behavior: smooth`), dentro de `prefers-reduced-motion: no-preference`; con movimiento reducido, salto directo;
  - `cms-pie-sitio`: cuatro columnas (marca con frase y redes; contacto; horario; «El sitio»), franja legal (`© año razon_social` y enlaces legales, con «Libro de reclamaciones» destacado) y el nombre en letra grande al fondo. En móvil, una columna;
  - una columna sin datos no se pinta; con el marco vacío no hay pie y la cabecera muestra solo el logo;
  - teléfono con `tel:`, WhatsApp con `https://wa.me/51…`, correo con `mailto:`; redes y enlaces externos con `rel="noopener noreferrer"` y `target="_blank"`;
  - `cms-pagina` recibe la entrada `marco` y pinta cabecera, bloques y pie; usa las variables `--sitio-*` de la marca;
  - accesibilidad (TR-RNF-019): `<header>`, `<nav aria-label>`, `<footer>`; íconos de redes con nombre accesible; contraste AA sobre el fondo oscuro del pie; el nombre grande con `aria-hidden`.
- **`cms-ui`, detalle del sitio:** tercera sección plegable «Cabecera y pie» (`seccion-marco`), contraída por defecto:
  - resumen contraído: «Pollería Don Lucho · contacto, horario y 2 redes · libro de reclamaciones enlazado», o «Sin configurar»;
  - campos de la tabla; horario como filas con «Agregar fila» y «Quitar»; navegación como lista ordenable (arrastrar y botones «Subir» y «Bajar»);
  - cada enlace de la navegación: selector de página, selector «Sección» con «Toda la página» y las anclas de esa página (`tipo · título`), y campo «Texto del enlace» (obligatorio si se elige una sección; si no, sugiere el título de la página);
  - si la página elegida no tiene anclas, el selector «Sección» muestra la ayuda «Esta página no tiene secciones con ancla; se agregan en el editor de páginas.»;
  - cada enlace legal: selector «Sin enlace», una página del sitio o «Otra dirección» (muestra un campo de URL);
  - ayuda en el libro de reclamaciones: «Obligatorio si vende al público.»; si está sin enlace, chip de advertencia «Sin libro de reclamaciones» en la cabecera de la sección. No bloquea el guardado;
  - una página elegida que no está publicada lleva la nota «No se muestra hasta publicarla»;
  - vista previa pequeña del pie al lado, con la marca actual;
  - «Guardar cambios» y «Descartar»; sin `plat.sitio.configurar`, todo en solo lectura.
- **`cms-ui`, editor de páginas:**
  - `vista-previa-pagina` pasa el `marco` a `cms-pagina`; cabecera y pie salen atenuados con el aviso «Es el mismo en todas las páginas; se edita en Sitio web › Cabecera y pie»;
  - en la vista previa, un clic en un enlace a una sección de esta página desplaza el marco hasta ella; cualquier otro enlace del marco no navega (la app de administración no debe salir del editor);
  - el panel de cada bloque suma el campo «Ancla (opcional)» con prefijo `#`, ayuda «Para enlazar esta sección desde el menú del sitio, por ejemplo carta.» y error si se repite en la página;
  - la lista de bloques muestra `#ancla` junto al resumen del bloque que la tiene.
- **Canvas:** ajustar la sección al alcance final (título «Cabecera y pie», campo «Nombre del sitio», lista de navegación con página, sección y texto del enlace, «Razón social y RUC» como campo, enlaces legales con «Otra dirección») y el campo «Ancla» en el panel de bloque del 84b.
- **Verificación** con Playwright en claro, oscuro y 600 px.

**No entra (specs futuros):**

- Entrega pública del marco al sitio publicado: va con el render SSR (85).
- Menús con submenús y enlaces libres (87); cuando llegue, reemplaza `navegacion`.
- «Abierto ahora» y horario estructurado por día.
- Tomar razón social, RUC o contacto de `org.empresa`.
- Movimiento en el pie (el nombre que aparece al llegar): se suma con el 84c.
- Franja de llamada a la acción del sitio, mapa, boletín y formulario en el pie.
- Otras redes (YouTube, X, LinkedIn) y WhatsApp de otros países.
- Borrador y versiones del marco: se guarda y aplica de inmediato.
- Marcar en la cabecera la sección que se está viendo: exige JavaScript o líneas de tiempo por desplazamiento que aún no todos los navegadores soportan.
- Anclas generadas solas a partir del título del bloque.

## Base de código reutilizada

| Pieza | Qué se hace |
| --- | --- |
| `cms`: `Sitio`, `cambiar-marca.ts`, `vista-sitio.ts`, `ESQUEMAS_CMS` (83) | Mismo patrón para `cambiarMarco`; la vista suma `marco`. |
| `cms`: repositorio de páginas (84) | Lectura de título, slug, estado y anclas para resolver enlaces. |
| `cms`: `validarBloques` y `Bloque` (84, 84c) | Suma `ancla` y la regla de unicidad. |
| `cms-ui`: `panel-bloque`, `lista-bloques` (84b) | Campo «Ancla» y `#ancla` en el resumen. |
| `cms-ui`: `seccion-marca`, `vit-seccion-plegable`, `vit-acciones-formulario` (83b) | Patrón de la sección nueva. |
| `cms-ui`: lista ordenable del editor (84b, `cdkDropList`) | Mismo patrón para la navegación. |
| `cms-render`: `cms-pagina`, variables `--sitio-*` (84b) | Envuelve los bloques con cabecera y pie. |

## Modelo de datos

Migración tentativa `db/02u_cms_marco_sitio.sql` (la letra se confirma al implementar), con su inverso en `db/rollback/`:

```sql
ALTER TABLE cms.sitio ADD COLUMN marco jsonb NOT NULL DEFAULT '{}'::jsonb;
```

Sin tablas, políticas ni permisos nuevos: la columna hereda la RLS de `cms.sitio`.

### Back (`libs/plataforma/cms/src/`)

| Carpeta | Archivo | Contiene |
| --- | --- | --- |
| `domain/` | `marco.ts` | VO `MarcoSitio`, `MARCO_VACIO`, límites con nombre (`NAVEGACION_MAXIMA = 6`, `FILAS_HORARIO_MAXIMAS = 7`, `ETIQUETA_ENLACE_MAXIMA = 30`) y validación. |
| `domain/bloques/` | `bloque.ts`, `ancla.ts` | `ancla?` en `Bloque`, `PATRON_ANCLA`, `ANCLA_MAXIMA = 40` y `exigirAnclasUnicas`. |
| `domain/` | `sitio.ts` | `cambiarMarco`, evento `cms.marco.actualizado`. |
| `domain/` | `errores.ts` | `MARCO_INVALIDO`. |
| `application/` | `cambiar-marco.ts` | Caso de uso: valida, comprueba que las páginas son del sitio y que cada ancla existe en su contenido actual, guarda, outbox y auditoría. |
| `application/` | `resolver-marco.ts` | Arma `navegacion` (etiqueta, `href` con ancla, `publicada`) y `href` legales con título, slug, estado y anclas publicadas de las páginas. |
| `application/` | `consultar-paginas-enlazables.ts` | Páginas del sitio con sus anclas, para los selectores. |
| `infrastructure/typeorm/` | entidad del sitio | Columna `marco`. |
| `interface/` | controlador y DTO | Las dos rutas nuevas, con OpenAPI. |

Evento nuevo en `libs/plataforma/eventos-arranque/esquemas-registrados.json` (`pnpm eventos:instantanea`). El manifiesto PLAT no cambia (sigue en 1.50.0): no lista eventos y el spec no suma permisos ni menús.

### `libs/plataforma/cms-render/src/lib/`

| Carpeta | Archivo | Contiene |
| --- | --- | --- |
| `models/` | `marco.ts` | `MarcoResuelto` y `EnlaceSitio`. |
| `components/` | `cabecera-sitio/`, `pie-sitio/` | Componentes nuevos con su `.css`. |
| `components/` | `pagina/` | Entrada `marco`; `id` y `scroll-margin-top` en los bloques con `ancla`. |
| `models/` | `bloque.ts` | `ancla?` en `BloquePagina`. |
| `utils/` | `enlaces-navegacion.ts` | `hrefDeEnlace(enlace, rutaActual)`: `#ancla` en la misma página, `ruta#ancla` en otra. |
| `utils/` | `enlaces-contacto.ts` | `enlaceTelefono`, `enlaceWhatsapp`, `enlaceCorreo`. |

### `libs/plataforma/cms-ui/src/lib/`

| Carpeta | Archivo | Contiene |
| --- | --- | --- |
| `components/` | `seccion-marco/` | La sección con su formulario. |
| `components/` | `campo-enlace-legal/`, `lista-navegacion/`, `filas-horario/` | Piezas del formulario; `lista-navegacion` con página, sección y texto del enlace. |
| `components/` | `campo-ancla/` | Campo «Ancla» del panel de bloque. |
| `components/` | `vista-previa-pagina/`, `lista-bloques/`, `panel-bloque/` | Clic en enlaces de la vista previa, `#ancla` en la lista, campo en el panel. |
| `components/` | `vista-previa-marco/` | Vista previa pequeña del pie. |
| `models/` | `marco.ts` | DTO, mapeo y `resumenDeMarco(marco)`. |
| `services/` | servicio de sitios existente | `guardarMarco` y `paginasEnlazables`. |

## Plan de implementación

1. **Canvas.** Ajustar la sección al alcance final, en claro y a 600 px oscuro.
2. **Dominio.** `marco.ts`, `cambiarMarco` y `ancla` en los bloques. Pruebas: marco mínimo solo con `nombre`; cada límite de la tabla; WhatsApp que no empieza en 9; red con dominio ajeno; enlace legal con `pagina_id` y `url` a la vez; navegación repetida (mismo par página y ancla) o con 7 enlaces; enlace con ancla y sin etiqueta; ancla con mayúsculas o espacios; ancla repetida en la página.
3. **Persistencia y casos de uso.** Migración y su inverso, entidad, `cambiar-marco`, `resolver-marco`, `consultar-paginas-enlazables`. Pruebas de integración: página de otro sitio → `MARCO_INVALIDO`; ancla que la página no tiene → `MARCO_INVALIDO`; página en borrador se guarda y sale con `publicada: false`; ancla solo en el borrador sale con `publicada: false`; conflicto de `version` → 409.
4. **HTTP.** Rutas, DTO, OpenAPI, evento en `ESQUEMAS_CMS` y manifiesto. Pruebas HTTP: 200, 403, 404, 409 y 422.
5. **`cms-render`.** `cabecera-sitio`, `pie-sitio`, utilidades de enlaces, entrada `marco` e `id` de las secciones con ancla. Pruebas: columna sin datos no se pinta; marco vacío no pinta pie; página no publicada fuera de la navegación; enlaces `tel:`, `wa.me` y `mailto:` correctos; enlace a una sección de la misma página con `#ancla` y de otra con `ruta#ancla`; bloque con ancla pinta su `id`.
6. **Formulario.** `seccion-marco` y sus piezas (navegación con página, sección y texto del enlace), resumen, chip de advertencia y solo lectura.
7. **Editor de páginas.** `marco` en la vista previa, con el aviso y el clic en enlaces; campo «Ancla» en el panel de bloque y `#ancla` en la lista.
8. **Cierre.** `code-simplifier` sobre los archivos tocados; Playwright; `npx nx run-many -t lint test -p cms cms-render cms-ui plataforma-admin`; migración aplicada en Supabase dev.

## Criterios de aceptación

- [ ] Un sitio creado antes de este spec tiene `marco = {}`, se consulta sin error y su vista previa no muestra pie.
- [ ] `PUT /sitios/{id}/marco` solo con `nombre` → 200; sin `nombre` → 422 `MARCO_INVALIDO`.
- [ ] Un `pagina_id` de otro sitio en `navegacion` o en un enlace legal → 422 `MARCO_INVALIDO`.
- [ ] Séptimo enlace en `navegacion`, octava fila de horario, WhatsApp `812345678` o `redes.instagram` con otro dominio → 422 `MARCO_INVALIDO`.
- [ ] Un enlace de navegación con un `ancla` que la página no tiene, o con `ancla` y sin `etiqueta` → 422 `MARCO_INVALIDO`.
- [ ] Dos bloques de una página con la misma `ancla`, o un ancla `Carta` o `la carta` → 422 `BLOQUE_INVALIDO` en el campo `ancla`.
- [ ] Sin `plat.sitio.configurar` → 403; con `version` vieja → 409.
- [ ] El cambio deja el evento `cms.marco.actualizado` en el outbox y un registro de auditoría, en la misma transacción.
- [ ] La vista del sitio devuelve `navegacion` con `etiqueta`, `ruta`, `href` y `publicada`, y cada enlace legal con su `href`; un ancla que solo está en el borrador sale con `publicada: false`.
- [ ] En el sitio, «Carta» en la cabecera (enlace a la sección `carta` de la portada) baja con desplazamiento suave hasta ese bloque, con su título visible bajo la cabecera fija; con `prefers-reduced-motion: reduce` salta sin animación.
- [ ] En la vista previa del editor, el clic en un enlace a una sección de esa página desplaza el marco; un enlace a otra página no saca al usuario del editor.
- [ ] En «Cabecera y pie», el selector «Sección» ofrece las anclas de la página elegida; elegir una sección exige el texto del enlace.
- [ ] En el editor de páginas, el campo «Ancla» de un bloque marca el error si se repite en la página, y la lista de bloques muestra `#ancla`.
- [ ] En «Sitio web», la sección «Cabecera y pie» muestra su resumen contraída y «Sin configurar» en un sitio nuevo.
- [ ] Sin enlace al libro de reclamaciones, la sección muestra el chip «Sin libro de reclamaciones» y deja guardar.
- [ ] En un enlace legal, «Otra dirección» muestra el campo de URL; una URL sin `https://` marca el campo y no guarda.
- [ ] La navegación se reordena arrastrando y con «Subir» y «Bajar»; el selector no ofrece un par página y sección ya elegido.
- [ ] Sin `plat.sitio.configurar`, los campos están deshabilitados y no hay «Guardar cambios».
- [ ] En la vista previa del editor de páginas se ven la cabecera y el pie del sitio, atenuados y con el aviso; no se pueden editar ahí.
- [ ] El pie muestra solo las columnas con datos; una página en borrador no aparece en «El sitio» ni en la cabecera.
- [ ] A 390 px el pie va en una columna y la cabecera agrupa sus enlaces en «Menú», sin desbordes.
- [ ] `cms-render` sigue sin `HttpClient` y sin Material.
- [ ] Verificado con Playwright en tema claro y oscuro y a 600 px: sección «Cabecera y pie», vista previa del editor con un clic a una sección y campo «Ancla»; consola sin errores; capturas.
- [ ] Migración reversible: el inverso quita la columna y pasa en CI contra PostgreSQL 16.
- [ ] El código nuevo sigue «Código limpio» y «Estructura de libs Angular» de `CLAUDE.md`.
- [ ] `npx nx run-many -t lint test -p cms cms-render cms-ui plataforma-admin` verde; `nx affected` verde en el CI del PR.

## Decisiones

- **Sí:** cabecera y pie del sitio, no un bloque. Decisión del usuario. Un bloque habría que repetirlo en cada página y republicar todas por un cambio de teléfono.
- **Sí:** pie y cabecera en el mismo spec. Decisión del usuario. Comparten el nombre y la lista de páginas.
- **Sí:** todos los datos propios del marco, incluida la razón social. Decisión del usuario. Un sitio no está ligado a una empresa y el contacto del sitio puede no ser el fiscal.
- **No:** leer razón social, RUC o contacto de `org.empresa` (17d). Exige un puerto de CMS hacia ORG y elegir empresa.
- **Sí:** navegación elegida a mano, hasta 6 enlaces. Decisión del usuario. Evita que salgan «Privacidad» o «Términos» y da control del orden.
- **Sí:** enlaces de la navegación a una sección de una página (`#ancla`). Decisión del usuario al revisar el 84c: el sitio típico es de una sola página y «Carta», «Locales» y «Contacto» bajan a su sección.
- **Sí:** el ancla la pone el usuario en el bloque, no se genera del título. Un título que cambia rompería los enlaces ya compartidos.
- **Sí:** `ancla` a nivel de bloque, no dentro de `contenido`. Vale para todos los tipos, incluidos los del producto, sin tocar sus esquemas.
- **Sí:** desplazamiento suave con CSS. `cms-render` sigue sin JavaScript propio; el clic en la vista previa lo resuelve `cms-ui`.
- **Sí:** enlaces legales a una página del sitio o a una dirección externa. Decisión del usuario. Muchos negocios ya tienen su libro de reclamaciones en otro servicio.
- **Sí:** campo `nombre` en el marco. `cms.sitio` no guarda el nombre del negocio y la cabecera lo necesita.
- **Sí:** una columna jsonb en `cms.sitio`. Se lee y se escribe siempre entero, con el sitio.
- **Sí:** se guarda y aplica de inmediato, sin borrador. Igual que la marca.
- **Sí:** el libro de reclamaciones no es obligatorio para guardar; solo advierte. No todo cliente vende al público.
- **Sí:** se puede elegir una página en borrador; no se muestra hasta publicarla. Permite armar el sitio antes de publicar.
- **Sí:** el marco se devuelve resuelto en la vista del sitio. El navegador no necesita `plat.pagina.consultar` para mostrar títulos.
- **Sí:** ruta `paginas-enlazables` con `plat.sitio.consultar`. Quien configura el sitio puede no tener permiso sobre páginas.
- **Sí:** WhatsApp solo de Perú. El sitio es `es-PE`; otros países, cuando haga falta.
- **No:** franja de llamada a la acción del sitio. La página ya puede cerrar con el bloque `llamada_accion`.
- **No:** «Abierto ahora». Exige horario estructurado y calcular la hora; el horario queda como texto.
- **Sí:** menú de móvil con `<details>`. `cms-render` sigue sin JavaScript propio.
- **Sí:** la entrega pública queda para el 85. Antes del SSR no hay sitio público que la consuma.
- **Sí:** ajuste de alineamiento en los formularios de capas (secuencia) y testimonios del 84c. Decisión del usuario al verificar el paso 8: cada ítem lleva un encabezado con su número y los botones, el contenido usa todo el ancho y `vit-campo-imagen` tiene la variante `anidado`, sin borde propio dentro de la tarjeta.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| El 84 o el 84b cambian al implementarse | Este spec depende de los dos: se revisa contra su código antes de `/spec-impl`. |
| El 87 (menús) reemplaza `navegacion` | El campo es una lista simple de `{ pagina_id, ancla, etiqueta }`; migrarla a un menú es una conversión directa. |
| Se quita o renombra un ancla enlazada | `resolver-marco` marca el enlace `publicada: false` y no se muestra; el formulario de «Cabecera y pie» lo señala con la nota «Esta sección ya no existe en la página». |
| Un `<a href="#carta">` dentro de la app de administración navega fuera del editor (la `base href` es `/`) | La vista previa intercepta el clic en los enlaces del marco y desplaza solo el marco con `scrollTo` (`scrollIntoView` movía también la página del editor); se prueba en el paso 7. |
| El `id` del ancla choca con otro `id` del documento | En el sitio público la página es el documento; en la vista previa la búsqueda del ancla se limita al marco. |
| Se borra una página enlazada | Un borrador nunca publicado se puede eliminar (84): `resolver-marco` omite los `pagina_id` que ya no existen y el formulario los quita al guardar. |
| Datos de contacto en eventos o logs | El evento lleva solo ids; el marco no se registra en logs (TR-RNF-026). |
| Choque de letra de migración o de versión de manifiesto con specs en curso | Las dos son tentativas y se fijan al implementar. |

## Lo que **no** entra en este spec

- Entrega pública del marco (85) y menús con submenús (87).
- «Abierto ahora», horario estructurado y datos tomados de `org.empresa`.
- Movimiento en el pie, franja de llamada a la acción del sitio, mapa y boletín.
- Otras redes, WhatsApp de otros países y borrador del marco.
- Color de fondo por sección (bloque) e ítems plegables en los formularios del panel. Decisión del usuario al verificar el paso 8: van en el 84e.

Cada uno, si llega, va en su propio spec.
