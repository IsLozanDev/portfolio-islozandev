# SPEC 84g — CMS: mapa real en el bloque «Mapa» y selector de ubicación en el editor

> **Status:** Implementado84h cms-mapa-geocodificacion
> **Depends on:** SPEC 84, SPEC 84b, SPEC 84e
> **Date:** 2026-12-20
> **Objective:** Pintar el bloque «Mapa» con un mapa real de MapLibre GL JS y teselas de OpenFreeMap, y dejar elegir sus coordenadas en el editor con clic y arrastre sobre el mapa.

## Por qué existe este spec

Sin historia en el plan. Pedido del usuario al cerrar el 84e: «teniendo la latitud y la longitud o a través de un selector, ¿se podría pintar el mapa?».

Hoy el bloque `mapa` (84) guarda `direccion`, `latitud`, `longitud` y `zoom`, pero `cms-bloque-mapa` solo muestra la dirección y las coordenadas en un recuadro (84b). En el editor hay que copiar las coordenadas desde otra aplicación. El 84b dejó «proveedor de mapas» y «selector de coordenadas» para el 85. Este spec los adelanta: el mapa se pinta solo en el navegador, así que ya se ve en la vista previa, y el 85 (SSR) lo hereda sin cambios.

Estimado: 9,5 h (1 h de canvas, 3 h de `cms-mapa` y el motor, 1 h del bloque en el sitio, 2,5 h del selector con la ubicación del navegador, 1 h de la vista previa y la configuración de la app y 1 h de verificación).

Diseño: canvas «Vitrina · Diseño UI», página «84b · Páginas».

## Alcance

**Entra:**

- **Mapa en `cms-render`:**
  - Componente nuevo `cms-mapa`: un mapa de MapLibre GL JS centrado en unas coordenadas, con su zoom y un marcador. Entradas: `centro`, `zoom`, `marcador` (o `null`), `interactivo`, `editable`, `colorMarcador` y `etiqueta`. Salidas (solo con `editable`): `marcadorCambiado` (latitud y longitud) y `zoomCambiado` (entero).
  - La librería se carga diferida (`import()` dinámico) la primera vez que se pinta un mapa: no entra en el bundle inicial de ninguna app.
  - Teselas de OpenFreeMap, estilo neutro claro Positron. La URL del estilo sale de un token de configuración (`CONFIG_MAPA`), con OpenFreeMap como valor por defecto: pasar a teselas propias es cambiar una URL.
  - La atribución que exige el estilo (OpenFreeMap, OpenMapTiles y OpenStreetMap) queda visible en el mapa, compacta.
  - Interactivo: arrastrar y hacer zoom con `cooperativeGestures`. La rueda solo hace zoom con Ctrl (⌘ en Mac) y, en el celular, el mapa se mueve con dos dedos, así que el mapa no atrapa el desplazamiento de la página.
  - El marcador toma el color primario de la marca del sitio.
  - Accesibilidad: el contenedor del mapa lleva `role="region"` y una etiqueta «Mapa: {dirección}». El marcador editable usa el marcador por defecto de MapLibre, que ya se enfoca con Tab y se mueve con las flechas.
  - Si el mapa no puede pintarse (navegador sin WebGL, red caída, error del estilo), el contenedor se oculta y queda lo que el bloque muestra debajo. Sin error en la consola más allá de un aviso.
- **Bloque `mapa` en el sitio (`cms-bloque-mapa`):**
  - Título, el mapa (`cms-mapa`, interactivo) y debajo el recuadro de hoy con la dirección, que sirve de alternativa accesible y de respaldo si el mapa no carga. Las coordenadas sueltas salen del recuadro.
  - Enlace «Cómo llegar» que abre Google Maps con la ruta hasta las coordenadas en una pestaña nueva (`https://www.google.com/maps/dir/?api=1&destination={latitud},{longitud}`, `target="_blank"` y `rel="noopener"`). Es una URL: sin API ni clave.
  - El mapa tiene 320 px de alto en escritorio y 240 px bajo 600 px de ancho, con el radio de las tarjetas del sitio.
  - Funciona con los fondos del 84e: el mapa y el recuadro son superficies claras sobre cualquier fondo de sección, como las tarjetas.
- **Vista previa del editor:** `cms-pagina` recibe `mapasInteractivos` (por defecto `true`). La vista previa lo pasa en `false`: el mapa se pinta con su marcador y su zoom, pero no se arrastra ni hace zoom (`interactive: false`). La previa se escala con `transform: scale` y eso desalinearía la interacción. La nota de la vista previa deja de decir que los mapas se completan en el sitio publicado.
- **Selector en el editor (`formulario-mapa`):**
  - Componente nuevo `campo-ubicacion` entre «Dirección» y los campos de latitud y longitud: un `cms-mapa` editable de 280 px de alto.
  - Un clic en el mapa pone el marcador ahí (o lo mueve). El marcador se arrastra y se mueve con el teclado. Cada cambio llena «Latitud» y «Longitud», redondeadas a 6 decimales (unos 10 cm).
  - Al cambiar el zoom del mapa se llena «Zoom», redondeado a entero y dentro de 1 a 20.
  - Los tres campos siguen editables a mano. Escribir coordenadas válidas mueve el marcador y centra el mapa en ellas; un valor inválido deja el marcador donde estaba.
  - Bloque con coordenadas: el mapa abre centrado en ellas, con su zoom y el marcador puesto.
  - Bloque nuevo sin coordenadas: al abrir el panel se pide la ubicación del navegador (`navigator.geolocation.getCurrentPosition`, 5 s de espera, sin alta precisión). Con permiso, el mapa abre centrado en esa ubicación con zoom 16. Si se niega, falla o vence, abre en la Plaza Mayor de Lima (-12.0464, -77.0300) con zoom 12. En los dos casos, sin marcador hasta el primer clic, y latitud y longitud siguen vacías: «Aceptar» avisa que faltan, como hoy.
  - El marcador toma el color primario de la marca, que el panel ya recibe en `DatosPanelBloque.colores` (84e).
  - Ayuda nueva bajo el mapa: «Haga clic en el mapa para marcar el local. Puede arrastrar el marcador o escribir las coordenadas.»
  - En tema oscuro el mapa sigue claro; el borde y la ayuda usan los tokens del tema.
- **App `plataforma-admin`:** la dependencia `maplibre-gl` y su hoja de estilos en los estilos globales de la app (ver Decisiones).
- **Constitución:** la regla 8 de `CLAUDE.md` suma una segunda excepción: el navegador pide el estilo, las teselas y las fuentes del mapa directo al proveedor de teselas configurado en `CONFIG_MAPA`. Son recursos públicos de solo lectura y no llevan datos del tenant.

**No entra:** ver «Lo que no entra en este spec».

## Base de código reutilizada

- `cms`: el esquema del tipo `mapa` (`domain/bloques/tipos-estaticos.ts`) ya valida `latitud` (-90 a 90), `longitud` (-180 a 180) y `zoom` entero de 1 a 20. No cambia: sin back ni migración.
- `cms-render`:
  - `components/bloque-mapa/` ya pinta el recuadro con la dirección; se le suma el mapa y el enlace;
  - `models/bloque.ts` ya tiene `ContenidoMapa`;
  - `cms-pagina` ya recibe la marca (`MarcaRender`) con el color primario y reparte entradas a los bloques.
- `cms-ui`:
  - `utils/formularios-bloque.ts` ya arma `formularioMapa` con los validadores de latitud, longitud y zoom;
  - `DatosPanelBloque.colores` (84e) ya trae el primario de la marca;
  - `components/vista-previa-pagina/` es donde se pinta `cms-pagina` en el editor.

## Modelo de datos

Sin tablas, migraciones ni cambios de esquema. El contenido del bloque sigue igual:

```ts
interface ContenidoMapa {
  titulo?: string;
  direccion: string;
  latitud: number;  // -90 a 90; el selector guarda 6 decimales
  longitud: number; // -180 a 180
  zoom: number;     // entero de 1 a 20
  animacion?: 'aparecer';
}
```

Configuración nueva en `cms-render`:

```ts
interface ConfigMapa {
  urlEstilo: string;                                  // por defecto 'https://tiles.openfreemap.org/styles/positron'
  urlWorker: string;                                  // por defecto '/maplibre/maplibre-gl-worker.mjs'
  centroPorDefecto: { latitud: number; longitud: number }; // Plaza Mayor de Lima
  zoomPorDefecto: number;                             // 12
  zoomConUbicacion: number;                           // 16
}
export const CONFIG_MAPA: InjectionToken<ConfigMapa>; // providedIn: 'root', con los valores por defecto
```

Archivos que aparecen o cambian:

**`libs/plataforma/cms-render`**

| Archivo | Cambio |
| --- | --- |
| `config/mapa.config.ts` | Nuevo: `ConfigMapa` y `CONFIG_MAPA` con los valores por defecto. |
| `services/motor-mapa.service.ts` | Nuevo: único archivo que importa `maplibre-gl` (con `import()` dinámico). Crea el mapa y el marcador y traduce sus eventos. Es el punto que las pruebas reemplazan, porque jsdom no tiene WebGL. |
| `components/mapa/` | Nuevo: `cms-mapa` (`.ts`, `.html`, `.css`). |
| `components/bloque-mapa/` | El mapa, el recuadro con la dirección y «Cómo llegar»; `.css` nuevo para las alturas. |
| `components/pagina/` | Entrada `mapasInteractivos`, que llega a `cms-bloque-mapa`. |
| `utils/enlace-como-llegar.ts` | Nuevo: arma la URL de Google Maps desde las coordenadas. |
| `src/testing/motor-mapa.doble.ts` | Nuevo: doble del motor para las pruebas. |
| `src/index.ts` | Exporta `CmsMapaComponent`, `CONFIG_MAPA` y `ConfigMapa`. El doble del motor no se exporta: queda en `src/testing/`. |

**`libs/plataforma/cms-ui`**

| Archivo | Cambio |
| --- | --- |
| `components/campo-ubicacion/` | Nuevo: el mapa editable que sincroniza latitud, longitud y zoom con los controles del formulario. |
| `services/ubicacion-navegador.service.ts` | Nuevo: envuelve `navigator.geolocation` con su espera y devuelve la ubicación o `null`. |
| `components/formulario-mapa/` | Suma `campo-ubicacion` y la ayuda nueva; recibe el color primario. |
| `components/panel-bloque/` | Pasa el color primario al formulario del mapa. |
| `components/vista-previa-pagina/` | `[mapasInteractivos]="false"` y la nota sin la mención a los mapas. |
| `models/mensajes-pagina.ts` | `ayudaMapa` nueva, etiqueta del mapa y textos de «Cómo llegar». |

**Otros**

| Archivo | Cambio |
| --- | --- |
| `package.json` | `maplibre-gl` (última 6.x estable al implementar; se confirma con ctx7). |
| `apps/plataforma-admin/project.json` | `node_modules/maplibre-gl/dist/maplibre-gl.css` en `styles` y `maplibre-gl-worker.mjs` en `assets` (carpeta `maplibre/`): MapLibre 6 carga su worker como archivo aparte y el build de Angular no lo incluye; el motor llama a `setWorkerUrl` con `CONFIG_MAPA.urlWorker` y la versión en `?v=`. Ajuste decidido al verificar en el navegador. |
| `CLAUDE.md` | Regla 8: la excepción del proveedor de teselas. |
| `docs/roadmap-specs.md` | Fila del 84g; el 85 suma la dependencia del 84g. |

## Plan de implementación

1. **Canvas.** Página «84b · Páginas»: el bloque «Mapa» en el sitio (mapa, dirección y «Cómo llegar») sobre un fondo de la marca y uno propio; el panel con el selector (bloque nuevo sin marcador y bloque con marcador); la vista previa con el mapa; claro, oscuro y 600 px. Se revisa con el usuario antes del paso 2.
2. **Motor y `cms-mapa`.** Dependencia `maplibre-gl`, `CONFIG_MAPA`, `motor-mapa.service.ts` y su doble, y `cms-mapa`. Pruebas con el doble: centro, zoom y marcador; color del marcador; sin interacción cuando `interactivo` es `false`; eventos de clic, arrastre y zoom solo con `editable`; el contenedor se oculta si el motor falla. Ninguna app usa todavía el componente.
3. **Bloque en el sitio y vista previa.** `cms-bloque-mapa` con el mapa, el recuadro y «Cómo llegar»; `enlace-como-llegar.ts`; `mapasInteractivos` en `cms-pagina`; la vista previa con `false` y la nota nueva; la hoja de estilos de MapLibre en la app. Pruebas del bloque, del enlace y de la entrada nueva.
4. **Selector en el editor.** `ubicacion-navegador.service.ts`, `campo-ubicacion` y `formulario-mapa`. Pruebas: clic y arrastre llenan los campos con 6 decimales; el zoom llena «Zoom» como entero; escribir coordenadas mueve el marcador; un bloque con coordenadas abre con el marcador; uno nuevo usa la ubicación del navegador o Lima si se niega o vence, sin marcador.
5. **Constitución y roadmap.** Excepción de la regla 8 en `CLAUDE.md` y filas del 84g y el 85 en el roadmap.
6. **Cierre.**
   - `code-simplifier` sobre los archivos tocados.
   - Playwright con las teselas reales: el mapa en el sitio y en la vista previa, el selector (clic, arrastre, teclado, zoom, ubicación concedida y negada) en claro, oscuro y 600 px; axe en el bloque; el chunk de `maplibre-gl` se carga solo al abrir una página con mapa; la consola sin errores.
   - `npx nx run-many -t lint test -p cms-render cms-ui plataforma-admin`. Sin migración.

## Criterios de aceptación

- [ ] Dada una página con un bloque «Mapa» (-12.1166, -77.0432, zoom 16), cuando se muestra en el sitio, entonces se ve el mapa centrado ahí con zoom 16, el marcador del color primario de la marca, la atribución de OpenStreetMap y, debajo, la dirección y «Cómo llegar».
- [ ] Dado ese bloque, cuando se hace clic en «Cómo llegar», entonces se abre en una pestaña nueva `https://www.google.com/maps/dir/?api=1&destination=-12.1166,-77.0432`.
- [ ] Dado el mapa del sitio, cuando se usa la rueda del ratón sin Ctrl sobre él, entonces la página se desplaza y el mapa no hace zoom.
- [ ] Dado un navegador sin WebGL o sin acceso a las teselas, cuando se muestra el bloque, entonces el mapa no aparece, la dirección y «Cómo llegar» sí, y la consola no tiene errores.
- [ ] Dada una página sin bloques «Mapa», cuando se carga, entonces no se descarga el chunk de `maplibre-gl`.
- [ ] Dada la vista previa del editor con un bloque «Mapa», cuando se muestra, entonces el mapa se ve con su marcador y no se arrastra ni hace zoom.
- [ ] Dado el panel de un bloque «Mapa» con coordenadas, cuando se abre, entonces el selector está centrado en ellas, con su zoom y el marcador puesto.
- [ ] Dado el selector, cuando se hace clic en otro punto del mapa, entonces el marcador va ahí y «Latitud» y «Longitud» muestran sus coordenadas con 6 decimales.
- [ ] Dado el selector, cuando se arrastra el marcador o se mueve con las flechas del teclado, entonces «Latitud» y «Longitud» se actualizan.
- [ ] Dado el selector, cuando se hace zoom hasta 14,6, entonces «Zoom» muestra 15.
- [ ] Dado el selector, cuando se escribe «-12.05» en «Latitud», entonces el marcador y el centro del mapa pasan a esa latitud.
- [ ] Dado un bloque «Mapa» nuevo y el permiso de ubicación concedido, cuando se abre el panel, entonces el mapa se centra en la ubicación del navegador con zoom 16, sin marcador, y «Latitud» y «Longitud» siguen vacías.
- [ ] Dado un bloque «Mapa» nuevo y el permiso de ubicación negado (o sin respuesta en 5 s), cuando se abre el panel, entonces el mapa se centra en la Plaza Mayor de Lima con zoom 12, sin marcador.
- [ ] Dado un bloque «Mapa» nuevo sin marcador, cuando se hace clic en «Aceptar», entonces el panel no se cierra y «Latitud» y «Longitud» marcan que son obligatorias.
- [ ] Dado el bloque «Mapa» en el sitio, cuando corre axe, entonces no hay fallas, y el mapa tiene la etiqueta «Mapa: {dirección}».
- [ ] El bloque en el sitio con cada fondo del 84e y el selector en el panel se ven bien en tema claro y oscuro y a 600 px, con la consola sin errores.
- [ ] `maplibre-gl` solo se importa en `motor-mapa.service.ts`, y el bundle inicial de `plataforma-admin` no crece por el JavaScript de la librería.
- [ ] La regla 8 de `CLAUDE.md` nombra la excepción del proveedor de teselas.
- [ ] El código nuevo sigue «Código limpio» de `CLAUDE.md` y la estructura de libs Angular (un artefacto por archivo, `.html` aparte, `.css` solo si hay estilos propios).
- [ ] `npx nx run-many -t lint test -p cms-render cms-ui plataforma-admin` en verde.

## Decisiones

- **Sí:** spec propio (84g) antes del 85. Decisión del usuario. El mapa se pinta en el navegador y el 85 lo hereda; el 85 suma la dependencia.
- **Sí:** MapLibre GL JS con teselas vectoriales de OpenFreeMap. Decisión del usuario. Código abierto, sin clave ni costo, sin cookies, y el estilo se puede ajustar.
- **No:** Leaflet con teselas raster. Necesita un proveedor con clave y topes de uso: los servidores de OpenStreetMap no permiten este uso.
- **No:** Google Maps. No toma la marca, pone cookies de Google (consentimiento por la Ley 29733) y el selector necesita la API de pago.
- **Sí:** URL del estilo configurable (`CONFIG_MAPA`). Decisión del usuario. Si OpenFreeMap deja de servir, se pasa a teselas propias (Protomaps PMTiles del Perú en Storage o un CDN) cambiando una URL.
- **No:** teselas propias desde ya. Suman montaje e infraestructura; quedan como plan B.
- **Sí:** el navegador pide las teselas directo al proveedor, como excepción escrita a la regla 8. Son recursos públicos de solo lectura y pasarlas por la API sumaría tráfico y latencia sin proteger nada.
- **Sí:** selector con clic, arrastre y teclado sobre el mapa. Decisión del usuario.
- **No:** búsqueda por dirección (geocodificación). Toca el back y una integración externa (puerto, adaptador y caché por los límites de Nominatim) y llevaría el spec a 13 h. Va en su propio spec.
- **Sí:** un bloque nuevo arranca en la ubicación del navegador; si no hay permiso, en Lima. Decisión del usuario.
- **Sí:** la ubicación del navegador solo centra el mapa y no pone el marcador. Evita guardar sin querer la ubicación de quien edita, que puede no estar en el local.
- **Sí:** mapa sin interacción en la vista previa del editor. Decisión del usuario. La escala de la previa desalinea los eventos del mapa.
- **Sí:** enlace «Cómo llegar» a Google Maps, dirección como texto debajo del mapa y marcador con el color primario. Decisión del usuario.
- **Sí:** estilo de teselas neutro claro (Positron), igual en tema claro y oscuro del editor. El sitio público no tiene tema oscuro, y el selector debe verse como el sitio.
- **Sí:** coordenadas con 6 decimales y zoom entero. Seis decimales son unos 10 cm, más que suficiente para un local, y el esquema del 84 exige zoom entero.
- **Sí:** la hoja de estilos de MapLibre en los estilos globales de la app. El presupuesto `anyComponentStyle` (8 kB) no admite meterla en el componente, y sin ella el marcador y la atribución se ven rotos. Son unos pocos kB comprimidos; el JavaScript, que es lo pesado, sí es diferido.
- **Sí:** un servicio (`motor-mapa.service.ts`) como único punto de contacto con `maplibre-gl`. Permite probar con un doble (jsdom no tiene WebGL) y cambiar de librería sin tocar los componentes.
- **Sí:** `cms-mapa` en `cms-render` y reutilizado por el selector de `cms-ui`. Un solo componente de mapa para el sitio, la previa y el editor.
- **Sí:** el canvas se actualiza antes de implementar. Decisión del usuario, como en el 84c, el 84d y el 84e.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| OpenFreeMap vive de donaciones y no garantiza disponibilidad | El bloque sigue útil sin mapa (dirección y «Cómo llegar»). La URL del estilo es configurable para pasar a teselas propias. |
| El 85 agrega una política de seguridad de contenido (CSP) y bloquea el mapa | Queda anotado para el 85: `connect-src` e `img-src` al proveedor de teselas y `worker-src blob:` para MapLibre. |
| La IP del visitante llega a OpenFreeMap al pedir las teselas | No hay cookies ni datos del tenant. Se menciona en el texto de privacidad cuando exista (fuera de este spec). |
| `maplibre-gl` choca con el SSR del 85 (usa `window` y WebGL) | Solo se importa en el motor, con `import()` dinámico y después del primer render en el navegador (`afterNextRender`). En el servidor no se pinta el mapa; la dirección sí. |
| La ubicación del navegador tarda o se pide fuera de HTTPS | Espera máxima de 5 s y caída a Lima. `127.0.0.1` y el sitio en HTTPS son contextos seguros. |
| El peso de la librería (unos 230 kB comprimidos) en el celular | Se descarga solo en páginas con mapa y después de pintar lo demás. |
| Se pasa de 10 h | Se recorta el teclado propio del selector (queda el del marcador por defecto) y el ajuste de alturas a 600 px. |

## Lo que **no** entra en este spec

- Búsqueda de direcciones (geocodificación) y autocompletar. Spec propio.
- Teselas propias (PMTiles en Storage o CDN).
- Varios marcadores por mapa, rutas, polígonos o el mapa de sucursales del bloque `plat.sucursales`.
- Estilos de teselas con los colores de la marca o en tema oscuro.
- La CSP y el SSR del sitio público (85).
- Cambios en el esquema del bloque `mapa` o en el back.
