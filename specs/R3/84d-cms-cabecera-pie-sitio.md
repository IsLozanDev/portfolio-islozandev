# SPEC 84d — CMS: cabecera y pie del sitio, configurados una vez y mostrados en todas las páginas

> **Status:** Aprobado
> **Depends on:** SPEC 83, SPEC 83b, SPEC 84, SPEC 84b
> **Date:** 2026-12-19
> **Objective:** Dar al sitio una cabecera y un pie propios (nombre, frase, contacto, horario, redes, navegación y enlaces legales) que se configuran una vez en «Sitio web» y `cms-render` muestra en todas las páginas.

## Por qué existe este spec

Sin historia en el plan: pedido del usuario al revisar el canvas del 84b («en el footer no veo diseño, lo veo muy pobre»). Hasta el 84c la página termina en su último bloque y la cabecera del canvas no tiene datos detrás: `cms.sitio` no guarda ni el nombre del negocio.

La cabecera y el pie son del sitio, no de una página: no son bloques. Aquí se llaman juntos **marco del sitio**.

Diseño: canvas «Vitrina · Diseño UI».

- Página «83b · Sitio web», fila «Propuesta: pie de página del sitio»: sección del formulario.
- Página «84b · Páginas», pantalla «Sitio publicado · con movimiento»: cómo se ve el pie.
- Página «84b · Páginas», editor: el pie al final de la vista previa, bloqueado.

Estimado: 10 h (0,5 h de canvas, 3 h de back, 3,5 h de formulario, 2 h de `cms-render`, 1 h de verificación). Si se pasa, se recorta la vista previa pequeña del formulario.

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
  | `navegacion[0-6]` | `pagina_id` de páginas del mismo sitio, sin repetir, en el orden elegido. |
  | `legales.libro_reclamaciones`, `legales.privacidad`, `legales.terminos` | Opcionales; cada uno `{ pagina_id }` o `{ url }` (`https://`, ≤ 300). |
  | `razon_social` | Opcional, ≤ 160. Texto libre: «Inversiones Don Lucho S.A.C. · RUC 20512345678». |

  - Un `pagina_id` que no es del sitio → 422 `MARCO_INVALIDO`. Se puede elegir una página en borrador: no se muestra hasta que esté publicada.
  - Sin HTML en ningún campo: se guarda y se muestra como texto.
- **API** bajo `/v1/cms`:
  - `PUT /sitios/{id}/marco` (`plat.sitio.configurar`): reemplaza el marco completo, con bloqueo optimista por `version` como `PUT /marca`; 200 con la vista del sitio;
  - la vista del sitio (`GET /sitios/{id}` y `GET /sitios-de-paginas`) suma `marco` **resuelto**: `navegacion` como `[{ pagina_id, titulo, ruta, publicada }]` y cada enlace legal con su `href`;
  - `GET /sitios/{id}/paginas-enlazables` (`plat.sitio.consultar`): `[{ id, titulo, slug, estado }]` de las páginas del sitio, para los selectores;
  - evento `cms.marco.actualizado` por outbox (ids y `producto_codigo`; sin datos de contacto) y auditoría del cambio, como la marca.
- **`cms-render`:**
  - `cms-cabecera-sitio`: logo, nombre y enlaces de `navegacion` publicados; fija arriba. En móvil los enlaces pasan a un `<details>` «Menú», sin JavaScript;
  - `cms-pie-sitio`: cuatro columnas (marca con frase y redes; contacto; horario; «El sitio»), franja legal (`© año razon_social` y enlaces legales, con «Libro de reclamaciones» destacado) y el nombre en letra grande al fondo. En móvil, una columna;
  - una columna sin datos no se pinta; con el marco vacío no hay pie y la cabecera muestra solo el logo;
  - teléfono con `tel:`, WhatsApp con `https://wa.me/51…`, correo con `mailto:`; redes y enlaces externos con `rel="noopener noreferrer"` y `target="_blank"`;
  - `cms-pagina` recibe la entrada `marco` y pinta cabecera, bloques y pie; usa las variables `--sitio-*` de la marca;
  - accesibilidad (TR-RNF-019): `<header>`, `<nav aria-label>`, `<footer>`; íconos de redes con nombre accesible; contraste AA sobre el fondo oscuro del pie; el nombre grande con `aria-hidden`.
- **`cms-ui`, detalle del sitio:** tercera sección plegable «Cabecera y pie» (`seccion-marco`), contraída por defecto:
  - resumen contraído: «Pollería Don Lucho · contacto, horario y 2 redes · libro de reclamaciones enlazado», o «Sin configurar»;
  - campos de la tabla; horario como filas con «Agregar fila» y «Quitar»; navegación como lista ordenable (arrastrar y botones «Subir» y «Bajar») con selector de páginas;
  - cada enlace legal: selector «Sin enlace», una página del sitio o «Otra dirección» (muestra un campo de URL);
  - ayuda en el libro de reclamaciones: «Obligatorio si vende al público.»; si está sin enlace, chip de advertencia «Sin libro de reclamaciones» en la cabecera de la sección. No bloquea el guardado;
  - una página elegida que no está publicada lleva la nota «No se muestra hasta publicarla»;
  - vista previa pequeña del pie al lado, con la marca actual;
  - «Guardar cambios» y «Descartar»; sin `plat.sitio.configurar`, todo en solo lectura.
- **`cms-ui`, editor de páginas:** `vista-previa-pagina` pasa el `marco` a `cms-pagina`; cabecera y pie salen atenuados con el aviso «Es el mismo en todas las páginas; se edita en Sitio web › Cabecera y pie».
- **Canvas:** ajustar la sección al alcance final (título «Cabecera y pie», campo «Nombre del sitio», lista de navegación, «Razón social y RUC» como campo, enlaces legales con «Otra dirección»).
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

## Base de código reutilizada

| Pieza | Qué se hace |
| --- | --- |
| `cms`: `Sitio`, `cambiar-marca.ts`, `vista-sitio.ts`, `ESQUEMAS_CMS` (83) | Mismo patrón para `cambiarMarco`; la vista suma `marco`. |
| `cms`: repositorio de páginas (84) | Lectura de título, slug y estado para resolver enlaces. |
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
| `domain/` | `marco.ts` | VO `MarcoSitio`, `MARCO_VACIO`, límites con nombre (`NAVEGACION_MAXIMA = 6`, `FILAS_HORARIO_MAXIMAS = 7`) y validación. |
| `domain/` | `sitio.ts` | `cambiarMarco`, evento `cms.marco.actualizado`. |
| `domain/` | `errores.ts` | `MARCO_INVALIDO`. |
| `application/` | `cambiar-marco.ts` | Caso de uso: valida, comprueba que las páginas son del sitio, guarda, outbox y auditoría. |
| `application/` | `resolver-marco.ts` | Arma `navegacion` y `href` legales con título, slug y estado de las páginas. |
| `application/` | `consultar-paginas-enlazables.ts` | Páginas del sitio para los selectores. |
| `infrastructure/typeorm/` | entidad del sitio | Columna `marco`. |
| `interface/` | controlador y DTO | Las dos rutas nuevas, con OpenAPI. |

Manifiesto PLAT: evento nuevo; versión siguiente a la vigente al implementar.

### `libs/plataforma/cms-render/src/lib/`

| Carpeta | Archivo | Contiene |
| --- | --- | --- |
| `models/` | `marco.ts` | `MarcoResuelto` y `EnlaceSitio`. |
| `components/` | `cabecera-sitio/`, `pie-sitio/` | Componentes nuevos con su `.css`. |
| `components/` | `pagina/` | Entrada `marco`. |
| `utils/` | `enlaces-contacto.ts` | `enlaceTelefono`, `enlaceWhatsapp`, `enlaceCorreo`. |

### `libs/plataforma/cms-ui/src/lib/`

| Carpeta | Archivo | Contiene |
| --- | --- | --- |
| `components/` | `seccion-marco/` | La sección con su formulario. |
| `components/` | `campo-enlace-legal/`, `lista-navegacion/`, `filas-horario/` | Piezas del formulario. |
| `components/` | `vista-previa-marco/` | Vista previa pequeña del pie. |
| `models/` | `marco.ts` | DTO, mapeo y `resumenDeMarco(marco)`. |
| `services/` | servicio de sitios existente | `guardarMarco` y `paginasEnlazables`. |

## Plan de implementación

1. **Canvas.** Ajustar la sección al alcance final, en claro y a 600 px oscuro.
2. **Dominio.** `marco.ts` y `cambiarMarco`. Pruebas: marco mínimo solo con `nombre`; cada límite de la tabla; WhatsApp que no empieza en 9; red con dominio ajeno; enlace legal con `pagina_id` y `url` a la vez; navegación repetida o con 7 páginas.
3. **Persistencia y casos de uso.** Migración y su inverso, entidad, `cambiar-marco`, `resolver-marco`, `consultar-paginas-enlazables`. Pruebas de integración: página de otro sitio → `MARCO_INVALIDO`; página en borrador se guarda y sale con `publicada: false`; conflicto de `version` → 409.
4. **HTTP.** Rutas, DTO, OpenAPI, evento en `ESQUEMAS_CMS` y manifiesto. Pruebas HTTP: 200, 403, 404, 409 y 422.
5. **`cms-render`.** `cabecera-sitio`, `pie-sitio`, utilidades de enlaces y entrada `marco`. Pruebas: columna sin datos no se pinta; marco vacío no pinta pie; página no publicada fuera de la navegación; enlaces `tel:`, `wa.me` y `mailto:` correctos.
6. **Formulario.** `seccion-marco` y sus piezas, resumen, chip de advertencia y solo lectura.
7. **Editor de páginas.** `marco` en la vista previa, con el aviso.
8. **Cierre.** `code-simplifier` sobre los archivos tocados; Playwright; `npx nx run-many -t lint test -p cms cms-render cms-ui plataforma-admin`; migración aplicada en Supabase dev.

## Criterios de aceptación

- [ ] Un sitio creado antes de este spec tiene `marco = {}`, se consulta sin error y su vista previa no muestra pie.
- [ ] `PUT /sitios/{id}/marco` solo con `nombre` → 200; sin `nombre` → 422 `MARCO_INVALIDO`.
- [ ] Un `pagina_id` de otro sitio en `navegacion` o en un enlace legal → 422 `MARCO_INVALIDO`.
- [ ] Séptima página en `navegacion`, octava fila de horario, WhatsApp `812345678` o `redes.instagram` con otro dominio → 422 `MARCO_INVALIDO`.
- [ ] Sin `plat.sitio.configurar` → 403; con `version` vieja → 409.
- [ ] El cambio deja el evento `cms.marco.actualizado` en el outbox y un registro de auditoría, en la misma transacción.
- [ ] La vista del sitio devuelve `navegacion` con `titulo`, `ruta` y `publicada`, y cada enlace legal con su `href`.
- [ ] En «Sitio web», la sección «Cabecera y pie» muestra su resumen contraída y «Sin configurar» en un sitio nuevo.
- [ ] Sin enlace al libro de reclamaciones, la sección muestra el chip «Sin libro de reclamaciones» y deja guardar.
- [ ] En un enlace legal, «Otra dirección» muestra el campo de URL; una URL sin `https://` marca el campo y no guarda.
- [ ] La navegación se reordena arrastrando y con «Subir» y «Bajar»; el selector no ofrece una página ya elegida.
- [ ] Sin `plat.sitio.configurar`, los campos están deshabilitados y no hay «Guardar cambios».
- [ ] En la vista previa del editor de páginas se ven la cabecera y el pie del sitio, atenuados y con el aviso; no se pueden editar ahí.
- [ ] El pie muestra solo las columnas con datos; una página en borrador no aparece en «El sitio» ni en la cabecera.
- [ ] A 390 px el pie va en una columna y la cabecera agrupa sus enlaces en «Menú», sin desbordes.
- [ ] `cms-render` sigue sin `HttpClient` y sin Material.
- [ ] Verificado con Playwright en tema claro y oscuro y a 600 px: sección «Cabecera y pie» y vista previa del editor; consola sin errores; capturas.
- [ ] Migración reversible: el inverso quita la columna y pasa en CI contra PostgreSQL 16.
- [ ] El código nuevo sigue «Código limpio» y «Estructura de libs Angular» de `CLAUDE.md`.
- [ ] `npx nx run-many -t lint test -p cms cms-render cms-ui plataforma-admin` verde; `nx affected` verde en el CI del PR.

## Decisiones

- **Sí:** cabecera y pie del sitio, no un bloque. Decisión del usuario. Un bloque habría que repetirlo en cada página y republicar todas por un cambio de teléfono.
- **Sí:** pie y cabecera en el mismo spec. Decisión del usuario. Comparten el nombre y la lista de páginas.
- **Sí:** todos los datos propios del marco, incluida la razón social. Decisión del usuario. Un sitio no está ligado a una empresa y el contacto del sitio puede no ser el fiscal.
- **No:** leer razón social, RUC o contacto de `org.empresa` (17d). Exige un puerto de CMS hacia ORG y elegir empresa.
- **Sí:** navegación elegida a mano, hasta 6 páginas. Decisión del usuario. Evita que salgan «Privacidad» o «Términos» y da control del orden.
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

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| El 84 o el 84b cambian al implementarse | Este spec depende de los dos: se revisa contra su código antes de `/spec-impl`. |
| El 87 (menús) reemplaza `navegacion` | El campo es una lista simple de `pagina_id`; migrarla a un menú es una conversión directa. |
| Se borra una página enlazada | Un borrador nunca publicado se puede eliminar (84): `resolver-marco` omite los `pagina_id` que ya no existen y el formulario los quita al guardar. |
| Datos de contacto en eventos o logs | El evento lleva solo ids; el marco no se registra en logs (TR-RNF-026). |
| Choque de letra de migración o de versión de manifiesto con specs en curso | Las dos son tentativas y se fijan al implementar. |

## Lo que **no** entra en este spec

- Entrega pública del marco (85) y menús con submenús (87).
- «Abierto ahora», horario estructurado y datos tomados de `org.empresa`.
- Movimiento en el pie, franja de llamada a la acción del sitio, mapa y boletín.
- Otras redes, WhatsApp de otros países y borrador del marco.

Cada uno, si llega, va en su propio spec.
