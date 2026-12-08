# SPEC 83b — CMS: pantalla «Sitio web» en la administración del cliente con direcciones, dominio propio y marca

> **Status:** Implementado
> **Depends on:** SPEC 83, SPEC 36, SPEC 17c, SPEC 15b, SPEC 15c, SPEC 15d, SPEC 15e
> **Date:** 2026-12-05
> **Objective:** Dar al administrador del cliente, en la app de administración, la lista de sus sitios públicos y una página por sitio donde crea el sitio con su subdominio, agrega, verifica y retira el dominio propio con los registros DNS a crear, y edita la marca (logo, favicon, colores y tipografía) con una vista previa (UI de TR-RF-119).

## Por qué existe este spec

Parte UI de la fila 83 de `docs/roadmap-specs.md`, separada del back por decisión del usuario al redactar el 83 (todavía sin fila propia en el roadmap). Contexto: `docs/spec-context/tr-cms/cms-sitio-dominio-seo.md`, parte A, área (c).

Estimado: 8-9 h (1,5 h de canvas, 0,5 h de manifiesto y guard compartido, 6-7 h de UI). Si se pasa de 10 h, se recorta en este orden: (1) la vista previa de la marca (quedan las muestras de color y la advertencia), (2) la vista de celular de la lista. Lo recortado pasa a un 83c.

Lo que hay en el código hoy (revisado al redactar):

- El back es el del spec 83 (Draft): `GET /v1/cms/sitios`, `GET /v1/cms/sitios/{id}`, `GET /v1/cms/sitios/disponibilidad`, `GET /v1/cms/productos-con-sitio`, `POST /v1/cms/sitios`, `PUT /v1/cms/sitios/{id}/marca` (con `advertencias[]`) y las tres rutas de dominio propio. Permisos `plat.sitio.consultar` y `plat.sitio.configurar`, no sensibles.
- `comprobantes-ui` (62) es el molde de lib feature: `models`, `services`, `utils`, `components`, `pages`, `<lib>.routes.ts`, y `index.ts` con las rutas y los permisos. `admin-cliente.routes.ts` la monta con `loadChildren` bajo `fe`.
- `archivos-ui` (36) exporta `ArchivoCargaComponent` (`vit-archivo-carga`, con `categoria`, `entidadTipo`, `entidadId` y la salida `disponible`) y `ArchivosCliente`.
- El logo de empresa del 17d queda como cambio pendiente del formulario hasta «Guardar cambios».
- `cambiosSinGuardarGuard` y `ConCambiosSinGuardar` viven dentro de `admin-cliente` y no se exportan.
- `shared/ui`: `TablaComponent` con `ColumnaTabla.movil`, `ChipEstadoComponent` y `TonoEstado`, `EstadoVacioComponent`, `CargandoComponent`, `AccionesFormularioComponent`, `AvisosService`, `PanelLateralService`, `GrupoPlegableComponent` y `SeccionPlegableComponent`, y la clase `vit-destructivo`.
- Menú del manifiesto: Seguridad (1), Configuración (2), Organización (3), Facturación (4), Consola (5).
- `apps/plataforma-admin/src/index.html` ya carga Roboto y Material Symbols de Google Fonts.

## Alcance

**Entra:**

- **Lib nueva `libs/plataforma/cms-ui`** (`scope:plataforma`, `type:feature`, alias `@vitrina/plataforma/cms-ui`, prefijo `vit`), molde de `comprobantes-ui`. `src/index.ts` exporta `CMS_ROUTES` y `PERMISOS_CMS_UI` por ruta explícita. `admin-cliente.routes.ts` la monta con `loadChildren` bajo `sitio`. Las UI de páginas (84), menús (87) y noticias (88) se suman aquí.
- **Guard compartido:** `cambiosSinGuardarGuard` y `ConCambiosSinGuardar` pasan de `admin-cliente` a `shared/ui`; `admin-cliente` los importa de ahí sin cambiar su comportamiento.
- **Manifiesto PLAT** (versión menor siguiente a la del 83):
  - padre «Sitio web» (`plat.contenidos`, módulo `contenidos`, ícono `language`, orden 5) e hija «Sitio y dominio» (`plat.contenidos.sitio`, ruta `/admin/sitio`, permiso `plat.sitio.consultar`, orden 1);
  - «Consola» pasa de orden 5 a 6.
- **Lista `/admin/sitio`** (pantalla tipo Lista, `permisoGuard(plat.sitio.consultar)`):
  - por fila: producto, subdominio, dominio propio con su chip de estado (o «Sin dominio propio») y tipografía; vista de celular con `ColumnaTabla.movil`; la fila abre el detalle;
  - botón «Crear sitio» (con `plat.sitio.configurar` y si `productos-con-sitio` no está vacío) que abre el panel lateral de crear sitio;
  - si hay exactamente un sitio y ningún producto disponible para crear otro, entra directo al detalle (`replaceUrl`);
  - sin sitios: `vit-estado-vacio` «Su empresa aún no tiene sitio web» con «Crear sitio», o «Ningún producto contratado incluye sitio web» si no hay productos disponibles.
- **Panel lateral «Crear sitio»** (`PanelLateralService`):
  - producto (si hay uno solo, fijo) y subdominio con el dominio base del producto como sufijo visible (`donlucho` + `.sazonpos.pe`);
  - validación local de formato (3 a 40, minúsculas, dígitos y guion, sin guion al borde) y consulta de disponibilidad con espera de 400 ms tras dejar de escribir: «Disponible» o «El subdominio no está disponible»;
  - al crear, cierra el panel y navega al detalle del sitio nuevo con el aviso «Sitio creado».
- **Detalle `/admin/sitio/:sitioId`** (pantalla tipo Formulario con secciones plegables, `permisoGuard(plat.sitio.consultar)` y `cambiosSinGuardarGuard`). Encabezado con el producto y el subdominio. Dos secciones en `vit-grupo-plegable`:
  1. **Direcciones.** Resumen contraído: «donlucho.sazonpos.pe · www.polleriadonlucho.pe pendiente de DNS».
     - Subdominio: host, chip «Activo» y botón de copiar.
     - Dominio propio: sin él, `vit-estado-vacio` con «Agregar dominio propio» (panel lateral con el campo `host` y su validación de FQDN). Con él: host, chip de estado, «Verificando desde», «Última verificación» (`ultima_verificacion_en`), «Plazo hasta» (`verificacion_desde` + 72 h) y `ultimo_error` si hay.
     - Tabla de registros DNS a crear (tipo, nombre, valor), cada valor con botón de copiar, y el texto «Cree estos registros en el proveedor de su dominio. Verificamos cada 10 minutos durante 72 horas.».
     - «Verificar ahora» en `PENDIENTE_DNS` y `ERROR`: llama a `/verificar` y refresca el sitio. No hay sondeo automático.
     - «Retirar dominio» con `vit-destructivo` y `AvisosService.confirmarDestructiva`.
  2. **Marca.** Resumen contraído: «Roboto · primario #0f766e · con logo».
     - Logo (`CMS_LOGO`) y favicon (`CMS_FAVICON`) con `vit-archivo-carga` (`entidadTipo` `cms_sitio`, `entidadId` el sitio) y miniatura. El archivo subido queda como cambio pendiente; «Quitar» también es un cambio (patrón del 17d).
     - Color primario y secundario: selector de color nativo más campo de texto `#rrggbb`, sincronizados.
     - Tipografía: `mat-select` con las seis fuentes de `TIPOGRAFIAS_SITIO`, cada opción escrita en su fuente.
     - Advertencia en vivo bajo el color primario si tiene menos de 4,5:1 contra blanco: «Contraste 2,0:1 sobre fondo blanco. Los enlaces y títulos en este color pueden leerse mal; los botones usarán el texto más legible.». Al guardar, se muestran las `advertencias[]` de la API.
     - Vista previa: franja de encabezado con el logo, un título y un botón con los colores y la tipografía elegidos, con la nota «Vista aproximada; el sitio real puede verse distinto.». La fuente se carga de Google Fonts solo al entrar a esta página, con `display=swap`.
     - `vit-acciones-formulario` con «Guardar cambios» y «Descartar»; `PUT` con `version`. 409 `CONFLICTO_VERSION` → aviso «Otro usuario modificó el sitio; recargue» con «Recargar».
  - Se expande «Direcciones» si el dominio propio está `PENDIENTE_DNS` o `ERROR`; si no, «Marca». Una sección contraída con error se expande sola.
- **Solo lectura** sin `plat.sitio.configurar`: sin «Crear sitio», sin acciones de dominio y la marca deshabilitada (la vista previa sí se ve).
- **Tonos de estado del dominio** (`TONOS_ESTADO_DOMINIO`): `ACTIVO` éxito, `VERIFICADO` info, `PENDIENTE_DNS` advertencia, `ERROR` error. Etiquetas: «Activo», «Verificado, emitiendo certificado», «Pendiente de DNS», «Error de verificación».
- **Mensajes en español** para cada código de error de las rutas del 83 (`PRODUCTO_SIN_SITIO`, `SUBDOMINIO_INVALIDO`, `SUBDOMINIO_NO_DISPONIBLE`, `SITIO_YA_EXISTE`, `DOMINIO_INVALIDO`, `DOMINIO_EN_USO`, `DOMINIO_PROPIO_EXISTENTE`, `TRANSICION_DOMINIO_INVALIDA`, `MARCA_INVALIDA`, `CONFLICTO_VERSION`, `SITIO_NO_ENCONTRADO`).
- **Canvas** «Vitrina · Diseño UI», página «83b · Sitio», antes del código: lista, lista vacía, detalle con «Direcciones» (dominio pendiente con registros DNS) y «Marca» (con vista previa y advertencia de contraste), panel de crear sitio y panel de dominio propio, en claro, oscuro y 600 px. Parte de las pantallas tipo Lista y Formulario y del detalle del 62.
- **Verificación** con Playwright en claro, oscuro y 600 px.

**No entra (specs futuros):**

- Render del sitio con la marca y enlace «Ver sitio» (spec 85).
- Páginas, SEO, menús y noticias (specs 84, 86, 87 y 88), aunque vivirán en `cms-ui`.
- Cambiar el subdominio, desactivar el sitio o tener varios dominios propios (el back no lo permite).
- Sondeo automático del estado del dominio.
- Recortar o redimensionar el logo en el navegador.
- Selector de paleta o colores sugeridos a partir del logo.

## Base de código reutilizada

| Pieza | Qué se hace |
| --- | --- |
| `comprobantes-ui` (62) | Molde de la lib: estructura, `solicitar.ts`, cliente HTTP, mapeo de errores y rutas. |
| `admin-cliente` (`empresa-formulario` del 17d) | Patrón del logo como cambio pendiente y del conflicto de versión. |
| `cambiosSinGuardarGuard`, `ConCambiosSinGuardar` | Se mueven a `shared/ui` para usarlos desde `cms-ui`. |
| `archivos-ui` (`ArchivoCargaComponent`) | Carga del logo y del favicon. |
| `shared/ui` (tabla, chip, vacío, carga, acciones, avisos, panel lateral, secciones plegables) | Lista, detalle, paneles y confirmaciones. |
| `shared/auth` (`permisoGuard`, `vitSiPermiso`) | Ruta y acciones según permiso. |
| Canvas: Lista, Formulario, detalle del 62 | Base visual de los artboards nuevos. |

## Modelo de datos

No hay tablas ni eventos nuevos. El back es el del 83 (ajustado en su Draft con `ultima_verificacion_en` y `GET /v1/cms/productos-con-sitio`).

Una migración de datos, `db/02n_seg_productos_sitio.sql` (inverso en `db/rollback/` y prueba en `db/tests/`): siembra REST «SazónPOS» y PSI «PsicoAgenda» en `seg.producto` con `ON CONFLICT DO NOTHING`, así que no pisa el nombre que ponga después el manifiesto de cada producto. Su inverso solo borra el producto que ningún manifiesto, permiso, rol ni parámetro usa. En `cms`, el puerto `NombresProductos` (adaptador `NombresProductosSeg`, lectura de `seg.producto` por TypeORM) suma `producto_nombre` a `SitioDto` y `ProductoConSitioDto`; sin nombre registrado devuelve el código.

### Manifiesto PLAT

```json
{ "codigo": "plat.contenidos", "modulo": "contenidos", "padre": null, "nombre": "Sitio web", "icono": "language", "orden": 5, "permisos": [] },
{ "codigo": "plat.contenidos.sitio", "modulo": "contenidos", "padre": "plat.contenidos", "nombre": "Sitio y dominio", "ruta": "/admin/sitio", "icono": "public", "orden": 1, "permisos": ["plat.sitio.consultar"] }
```

«Consola» pasa a orden 6. Si `manifiesto.aplicar.spec.ts` cuenta opciones, se actualiza.

### Front: `libs/plataforma/cms-ui/src/lib/`

| Carpeta | Archivo | Contiene |
| --- | --- | --- |
| `models/` | `sitio.ts` | `Sitio`, `DominioSitio`, `RegistroDns`, `MarcaSitio`, `ProductoConSitio`, `AdvertenciaMarca` en camelCase y sus mapeos desde los DTO. |
| `models/` | `estado-dominio.ts` | `ESTADOS_DOMINIO`, `TONOS_ESTADO_DOMINIO`, `ETIQUETAS_ESTADO_DOMINIO`. |
| `models/` | `tipografias.ts` | `TIPOGRAFIAS_SITIO` (copia de la lista del back; ver Decisiones). |
| `models/` | `mensajes-sitio.ts`, `error-cms.ts`, `permisos-cms.ts` | Textos, error tipado y `PERMISOS_CMS_UI`. |
| `services/` | `sitios.cliente.ts` | Las ocho rutas de `/v1/cms`. |
| `services/` | `fuentes-google.service.ts` | Inserta una vez el `<link>` de Google Fonts de las seis tipografías. |
| `utils/` | `contraste.ts` | `contraste(colorA, colorB)` WCAG 2.1 y `textoLegibleSobre(color)` (blanco o negro). |
| `utils/` | `formulario-marca.ts` | `FormGroup` de marca, valores desde el sitio y cuerpo del `PUT`. |
| `utils/` | `resumenes-sitio.ts` | Resúmenes de las secciones y sección que se expande. |
| `utils/` | `validar-subdominio.ts`, `validar-host.ts` | Validación local, mismas reglas que el back. |
| `utils/` | `solicitar.ts` | Igual que en `comprobantes-ui`. |
| `components/` | `seccion-direcciones/`, `seccion-marca/`, `registros-dns/`, `vista-previa-marca/`, `campo-color/` | Piezas del detalle. |
| `components/` | `panel-crear-sitio/`, `panel-dominio-propio/` | Paneles laterales. |
| `pages/` | `sitios-lista/`, `sitio-detalle/` | Páginas de ruta. |
| raíz | `cms-ui.routes.ts` | `''` → lista y `':sitioId'` → detalle con `cambiosSinGuardarGuard`. |

## Plan de implementación

1. **Canvas.** Página «83b · Sitio» con los artboards del alcance, en claro, oscuro y 600 px.
2. **Guard compartido.** Mover `cambiosSinGuardarGuard` y `ConCambiosSinGuardar` a `shared/ui`; `admin-cliente` importa de ahí. Sus pruebas pasan igual.
3. **Lib y manifiesto.** Generar `cms-ui` con el generador de libs Angular, montarla bajo `sitio` en `admin-cliente.routes.ts` y sumar el menú al manifiesto.
4. **Modelos, cliente y utilidades.** Mapeos, `sitios.cliente.ts`, contraste, validaciones, formulario de marca y resúmenes, con pruebas unitarias (contraste de valores conocidos WCAG, validaciones iguales a las del back, sección que se expande).
5. **Lista y crear sitio.** Página de lista, estados vacíos, entrada directa con un solo sitio y panel de crear con disponibilidad.
6. **Detalle, Direcciones.** Subdominio, dominio propio, registros DNS con copiar, «Verificar ahora», «Retirar» y panel de dominio propio.
7. **Detalle, Marca.** Logo y favicon pendientes, campos de color, tipografía, advertencia, vista previa, guardar y conflicto de versión; solo lectura sin permiso.
8. **Cierre.** `code-simplifier` sobre los archivos tocados; aplicar el manifiesto en dev; verificación con Playwright (abajo); `npx nx run-many -t lint test -p cms-ui plataforma-admin-cliente shared-ui plataforma-admin`.

## Criterios de aceptación

- [ ] Con `plat.sitio.consultar`, el menú muestra «Sitio web > Sitio y dominio»; sin él, no aparece y `/admin/sitio` lleva a `/403`.
- [ ] Sin sitios y con REST vigente, la lista muestra el estado vacío con «Crear sitio»; sin productos disponibles, muestra «Ningún producto contratado incluye sitio web» sin botón.
- [ ] TR-CA-289 (UI): crear el sitio con «donlucho» muestra el sufijo `.sazonpos.pe`, «Disponible», y al crear navega al detalle con el subdominio `Activo`.
- [ ] TR-CA-291 (UI): «donlucho» de otro tenant muestra «El subdominio no está disponible» y «Crear» queda deshabilitado.
- [ ] Un subdominio con mayúsculas o de 2 caracteres muestra el error de formato sin llamar a la API.
- [ ] Con un solo sitio y ningún producto disponible, `/admin/sitio` abre el detalle directamente.
- [ ] TR-CA-290 (UI): al agregar `www.polleriadonlucho.pe`, la sección «Direcciones» muestra «Pendiente de DNS», los registros a crear con botón de copiar, «Verificando desde», «Última verificación» y «Plazo hasta».
- [ ] «Verificar ahora» llama a `/verificar` y actualiza «Última verificación»; un dominio en `ERROR` vuelve a «Pendiente de DNS».
- [ ] «Retirar dominio» pide confirmación destructiva; cancelar no llama a la API; confirmar deja la sección con «Agregar dominio propio».
- [ ] Con el dominio propio pendiente o en error se expande «Direcciones»; si no, «Marca». Cada sección contraída muestra su resumen.
- [ ] Subir un logo no cambia el sitio hasta «Guardar cambios»; salir con cambios pendientes pide confirmación (`cambiosSinGuardarGuard`).
- [ ] Un primario con menos de 4,5:1 contra blanco muestra la advertencia en vivo; al guardar se guarda y se muestra la advertencia de la API.
- [ ] La vista previa cambia de colores, logo y tipografía al editar, sin guardar.
- [ ] Guardar con una versión vieja muestra «Otro usuario modificó el sitio; recargue» y «Recargar» trae lo guardado.
- [ ] Sin `plat.sitio.configurar` la lista no tiene «Crear sitio», el detalle no tiene acciones de dominio y la marca está deshabilitada.
- [ ] Cada código de error de las rutas del 83 se muestra con su mensaje en español.
- [ ] Verificado con Playwright en tema claro y oscuro y a 600 px: lista, lista vacía, panel de crear, detalle con dominio pendiente, marca con advertencia; consola sin errores; capturas de cada pantalla.
- [ ] Colores de la UI solo por tokens; los colores del cliente solo se aplican dentro de la vista previa y las muestras.
- [ ] `admin-cliente` sigue igual tras mover el guard (sus pruebas pasan).
- [ ] El código nuevo sigue «Código limpio» y «Estructura de libs Angular» de `CLAUDE.md` (sin `template` ni `styles` inline, un artefacto por archivo, `index.ts` sin `export *`).
- [ ] `npx nx run-many -t lint test -p cms-ui plataforma-admin-cliente shared-ui plataforma-admin` verde; `nx affected` verde en el CI del PR.

## Decisiones

- **Sí:** lib nueva `cms-ui`. Decisión del usuario. El CMS suma pantallas en 84, 87 y 88; `admin-cliente` no crece con todo.
- **Sí:** lista y detalle con dos secciones plegables; crear sitio y dominio propio en panel lateral. Decisión del usuario. Siguen las pantallas tipo y la regla de paneles de `CLAUDE.md`.
- **Sí:** entrar directo al detalle con un solo sitio y nada más por crear. El caso común es un solo producto con sitio.
- **Sí:** vista previa simple de la marca. Decisión del usuario. No es el render real (85); se avisa en la pantalla.
- **Sí:** sin sondeo; botón «Verificar ahora» y «Última verificación». Decisión del usuario. El worker ya verifica cada 10 min.
- **Sí:** columna `ultima_verificacion_en` y ruta `GET /v1/cms/productos-con-sitio` agregadas al 83 (Draft). Decisión del usuario para la primera; la segunda la necesita el panel de crear para mostrar el dominio base sin una consulta a CFG desde el front.
- **Sí:** menú «Sitio web > Sitio y dominio» en un módulo nuevo `contenidos`. Decisión del usuario. Las páginas, menús y noticias se suman como hijas.
- **Sí:** canvas primero. Decisión del usuario. La vista previa y la sección de registros DNS no tienen pantalla tipo.
- **Sí:** logo y favicon como cambio pendiente hasta «Guardar». Decisión del usuario. Mismo patrón que el 17d.
- **Sí:** mover `cambiosSinGuardarGuard` a `shared/ui`. `cms-ui` lo necesita y copiarlo sería código duplicado.
- **Sí:** contraste calculado también en el front para la advertencia en vivo. El back sigue siendo quien decide al guardar; el front no puede importar el dominio de `cms` (`scope:plataforma` de tipo backend).
- **Sí:** `TIPOGRAFIAS_SITIO` copiada en el front. Son seis valores fijos; si cambian, cambian en los dos lados en el mismo spec. Un endpoint solo para eso no se justifica.
- **Sí:** `producto_nombre` en las respuestas de `cms` y REST y PSI sembrados en `seg.producto`. Decisión del usuario en la implementación. El canvas muestra «SazónPOS» y «PsicoAgenda», y en dev `seg.producto` solo tenía PLAT porque esos manifiestos aún no existen.
- **No:** enlace «Ver sitio». No hay render hasta el 85.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Cargar seis familias de Google Fonts pesa en la página de marca | Solo pesos 400 y 600, `display=swap` y solo en el detalle; se mide en la verificación. |
| El SVG del logo en la miniatura y la vista previa | Se muestra en `<img>` con la URL firmada, nunca en línea. |
| El 83 cambia al aprobarse y deja desfasada esta UI | El 83b depende del 83: se revisa contra su versión final antes de `/spec-impl`. |
| La lista de tipografías del front y la del back se separan | Prueba unitaria en `cms-ui` con la lista esperada y la misma lista en la prueba de dominio del back. |
| Mover el guard rompe una importación de `admin-cliente` | Se mueve con la herramienta LSP y se corren las pruebas de `admin-cliente`. |

## Lo que **no** entra en este spec

- Render del sitio y «Ver sitio» (85).
- Páginas, SEO, menús y noticias (84, 86, 87, 88).
- Cambiar subdominio, desactivar el sitio, varios dominios propios y sondeo automático.
- Recorte de logo y paleta sugerida.

Cada uno, si llega, va en su propio spec.
