# SPEC 84c — CMS: movimiento al desplazarse en los bloques (parallax, aparecer, secuencia por capas, cinta y galería lateral)

> **Status:** Implementado
> **Depends on:** SPEC 84, SPEC 84b
> **Date:** 2026-12-19
> **Objective:** Dar movimiento ligado al desplazamiento a las páginas del sitio, solo con CSS: una opción de animación en los bloques existentes, los bloques nuevos `secuencia` y `cinta` y la galería de avance lateral, elegibles en el editor y visibles en la vista previa.

## Por qué existe este spec

Sin historia en el plan: pedido del usuario al revisar el canvas del 84b, para que el sitio «no quede muy estático». Referencias vistas: un concepto de restaurante con narrativa por desplazamiento y la plantilla Mr. Bowlwala (videos generados que avanzan con el desplazamiento, GSAP y Lenis). De ahí se toma la estructura (sección fija que cuenta una historia, tramo que avanza de lado), no la técnica: un cliente del CMS no produce videos ni modelos 3D.

Diseño: canvas «Vitrina · Diseño UI», página «84b · Páginas», pantalla «Sitio publicado · con movimiento».

Estimado: 10-11 h (1 h de canvas, 1,5 h de esquemas en el back, 4,5 h de `cms-render`, 2,5 h de editor, 1,5 h de verificación). Si se pasa, se recorta en este orden: (1) galería de avance lateral, (2) bloque `cinta`. Lo recortado pasa a un 84d.

Lo que queda en el código tras el 84 y el 84b (los dos en Draft al redactar):

- `cms`: `TIPOS_BLOQUE_ESTATICOS` con siete tipos, fragmentos comunes de esquema (`imagen`, `accion`, `enlace`, `markdown`) y `validarBloques`. Categoría ARC `CMS_IMAGEN` (JPG, PNG, WebP; 2 MB).
- `cms-render`: `cms-pagina` y un componente por bloque, con CSS propio, variables `--sitio-*` y consultas de contenedor.
- `cms-ui`: un formulario por tipo en el panel lateral, `catalogo-bloques.ts`, `resumen-bloque.ts` y `vista-previa-pagina` (escritorio escalado completo, móvil en marco con desplazamiento).

## Alcance

**Entra:**

- **Campo `animacion` en bloques existentes** (opcional; ausente equivale a `ninguna`, así las páginas guardadas no cambian):

  | Tipo | Valores | Efecto |
  | --- | --- | --- |
  | `hero` | `ninguna`, `parallax` | Texto, imagen y fondo se mueven a distinta velocidad; la imagen entra girada en 3D y se endereza al bajar. |
  | `texto`, `llamada_accion`, `mapa` | `ninguna`, `aparecer` | El bloque sube y se hace visible al entrar en pantalla. |
  | `servicios`, `testimonios` | `ninguna`, `aparecer` | Igual, y además cada tarjeta se inclina en 3D al pasar el cursor. |
  | `galeria` | `ninguna`, `aparecer` | Igual que `texto`. Solo con `disposicion: rejilla`. |

- **Galería de avance lateral:** campo `disposicion` en `galeria` (`rejilla` por defecto, o `lateral`). Con `lateral`, la sección queda fija y las imágenes avanzan de lado mientras se desplaza. Exige de 3 a 24 imágenes.
- **Bloque `cinta`:** `frases[2-8]`, cada una de 1 a 60 caracteres. Una franja con las frases en fila que avanza de lado **con el desplazamiento** (no se mueve sola).
- **Bloque `secuencia`:**
  - `antetitulo?` (≤ 60), `titulo` (1-120), `base` (imagen) y `capas[2-6]`, cada capa `{ imagen, titulo (1-60), texto? (≤ 240) }`;
  - la sección queda fija; la base y las capas se apilan en un plano que gira en perspectiva, y cada tramo de desplazamiento deja caer una capa y muestra su texto, con una barra de avance;
  - las capas son imágenes con fondo transparente (PNG o WebP) del mismo tamaño y encuadre que la base; se muestran en un cuadro con `object-fit: contain`;
  - como máximo 2 bloques `secuencia` por página (`SECUENCIAS_MAXIMAS_POR_PAGINA`) → 422 `BLOQUE_INVALIDO`.
- **Reglas de movimiento en `cms-render`:**
  - solo CSS: animaciones ligadas al desplazamiento (`animation-timeline` con `scroll()` y `view()`), `position: sticky`, `perspective` y `transform`. Sin JavaScript de animación ni librerías;
  - todo dentro de `@media (prefers-reduced-motion: no-preference)` y `@supports (animation-timeline: view())`. Fuera de eso la página se ve completa y estática: la secuencia como lista de pasos junto al plato armado, la cinta como fila de frases, la galería lateral con desplazamiento horizontal propio;
  - solo se animan `transform` y `opacity` (sin saltos de diseño, TR-RNF-004);
  - el alto de las secciones fijas sale de la variable `--cms-alto-visor` (por defecto `100svh`), que la vista previa fija al alto de su marco;
  - entrada `movimiento` (booleana, por defecto `true`) en `cms-pagina`: en `false` no se aplica ninguna animación;
  - accesibilidad (TR-RNF-019): el contenido está en el DOM en orden de lectura; la escena de la secuencia lleva `role="img"` con una etiqueta armada con los `alt` de sus capas; nada se mueve solo, así que no hace falta control de pausa.
- **Editor (`cms-ui`):**
  - campo «Animación» (`mat-select`) en los formularios de los tipos de la tabla, y «Disposición» en la galería;
  - formularios `formulario-cinta` y `formulario-secuencia`. El de secuencia explica las imágenes: «Use imágenes del mismo tamaño, con fondo transparente (PNG o WebP). Recomendado: 1000 × 1000 px.»;
  - los dos tipos nuevos en el selector de tipo, con ícono, nombre («Secuencia por pasos», «Cinta de frases») y descripción;
  - resumen de fila para los dos tipos; una fila con animación muestra el ícono `animation` junto al nombre.
- **Vista previa (`vista-previa-pagina`):**
  - la vista de escritorio pasa a un marco con desplazamiento propio (1280 px de ancho escalado, 720 px de alto en pantalla), como la de móvil, para que las animaciones sigan el desplazamiento del marco;
  - interruptor «Movimiento» en la cabecera de la vista previa, encendido por defecto, ligado a la entrada `movimiento`;
  - en un navegador sin soporte, nota «Este navegador no muestra el movimiento; sus visitantes con navegador compatible sí lo verán.».
- **Canvas:** en la página «84b · Páginas», sumar el panel de `secuencia`, el campo «Animación» en el panel del encabezado destacado y la vista previa con el interruptor «Movimiento».
- **Verificación** con Playwright en Chromium: movimiento al desplazar el marco, y página estática con `prefers-reduced-motion: reduce`.

**No entra (specs futuros):**

- Video o secuencia de fotogramas que avanza con el desplazamiento, modelos 3D y WebGL. Si se quiere como pieza de vitrina, entra como bloque de producto por `TIPOS_BLOQUE`.
- Respaldo con JavaScript para navegadores sin soporte.
- Ajuste de movimiento por sitio o por página; velocidades, retardos y curvas configurables.
- Desplazamiento suavizado (Lenis o similar).
- Validar en el servidor el tamaño o la transparencia de las imágenes de las capas.
- Animación en bloques dinámicos de producto.
- Render SSR y medición de Core Web Vitals con movimiento (85).

## Base de código reutilizada

| Pieza | Qué se hace |
| --- | --- |
| `cms`: `tipos-estaticos.ts`, fragmentos `imagen` y demás, `validarBloques` (84) | Campos opcionales nuevos y dos tipos más. |
| `cms-render`: `cms-pagina`, componentes de bloque, variables `--sitio-*` (84b) | CSS de movimiento por clase y dos componentes nuevos. |
| `cms-ui`: formularios de bloque, `campo-imagen`, `catalogo-bloques.ts`, `resumen-bloque.ts`, `vista-previa-pagina` (84b) | Campos y formularios nuevos; marco de escritorio e interruptor. |
| Canvas: «Sitio publicado · con movimiento» | Referencia de cada efecto y de sus rangos de desplazamiento. |

## Modelo de datos

No hay tablas, migración, eventos ni permisos nuevos. Cambian los esquemas de bloque, que viven en código.

### Back (`libs/plataforma/cms/src/domain/bloques/`)

- `tipos-estaticos.ts`: propiedad opcional `animacion` (enum por tipo, según la tabla) y `disposicion` en `galeria`. `galeria` con `disposicion: lateral` exige al menos 3 imágenes (regla en `validarBloques`, el esquema no la expresa).
- `tipo-cinta.ts`: `TIPO_BLOQUE_CINTA`.
- `tipo-secuencia.ts`: `TIPO_BLOQUE_SECUENCIA`, con `archivosDe` que devuelve la base y las capas.
- `bloque.ts`: `SECUENCIAS_MAXIMAS_POR_PAGINA = 2`.

```json
{ "id": "…", "tipo": "secuencia", "contenido": {
  "antetitulo": "Paso a paso", "titulo": "Así se arma un cuarto de pollo",
  "base": { "archivo_id": "…", "alt": "Plato vacío" },
  "capas": [
    { "imagen": { "archivo_id": "…", "alt": "Papas fritas" }, "titulo": "Las papas", "texto": "Cortadas a mano cada mañana." },
    { "imagen": { "archivo_id": "…", "alt": "Cuarto de pollo" }, "titulo": "El pollo", "texto": "Dorado a la leña." }
  ] } }
```

### `libs/plataforma/cms-render/src/lib/`

| Carpeta | Archivo | Contiene |
| --- | --- | --- |
| `models/` | `bloque.ts` | `animacion`, `disposicion` y el contenido de `cinta` y `secuencia`. |
| `models/` | `animacion.ts` | `ANIMACIONES_POR_TIPO` y `claseDeAnimacion(tipo, animacion)`. |
| `components/` | `bloque-cinta/`, `bloque-secuencia/` | Componentes nuevos con su `.css`. |
| `components/` | `pagina/` | Entrada `movimiento` y clase `cms-con-movimiento` en el contenedor. |
| `estilos/` | `movimiento.css` | `@keyframes` y reglas comunes (aparecer, parallax, inclinar), importadas por los componentes que las usan. |

### `libs/plataforma/cms-ui/src/lib/`

| Carpeta | Archivo | Contiene |
| --- | --- | --- |
| `components/` | `formulario-cinta/`, `formulario-secuencia/` | Formularios nuevos. |
| `components/` | `campo-animacion/` | `mat-select` con las opciones del tipo. |
| `models/` | `catalogo-bloques.ts` | Entradas de `cinta` y `secuencia`; etiquetas de animación y disposición. |
| `utils/` | `resumen-bloque.ts` | Resumen de los dos tipos. |
| `utils/` | `soporte-movimiento.ts` | `navegadorAnimaPorDesplazamiento()` con `CSS.supports`. |

## Plan de implementación

1. **Canvas.** Panel de `secuencia`, campo «Animación» y vista previa con «Movimiento», en claro y oscuro.
2. **Back.** Campos opcionales, tipos `cinta` y `secuencia` y el tope de secuencias. Pruebas: un bloque de cada tipo sin `animacion` sigue siendo válido; valor fuera del enum del tipo → rechazo; `cinta` con 1 o 9 frases → rechazo; `secuencia` con 1 o 7 capas, sin base o con una capa sin `alt` → rechazo; tercera secuencia en la página → rechazo; galería `lateral` con 2 imágenes → rechazo; `archivosDe` de la secuencia devuelve base y capas.
3. **`cms-render`: movimiento en bloques existentes.** `movimiento.css`, `animacion.ts`, clases por bloque y entrada `movimiento`. Pruebas: cada bloque lleva la clase de su animación; con `movimiento` en `false` no lleva ninguna.
4. **`cms-render`: `cinta` y galería lateral.** Componente y modo, con su versión estática.
5. **`cms-render`: `secuencia`.** Escena en perspectiva, capas, pasos y barra de avance, con `--cms-alto-visor`. Pruebas: todas las capas y pasos están en el DOM en orden; la etiqueta de la escena reúne los `alt`.
6. **Editor.** `campo-animacion`, «Disposición», los dos formularios, catálogo y resúmenes.
7. **Vista previa.** Marco de escritorio con desplazamiento, `--cms-alto-visor`, interruptor «Movimiento» y nota de navegador sin soporte.
8. **Cierre.** `code-simplifier` sobre los archivos tocados; verificación con Playwright; `npx nx run-many -t lint test -p cms cms-render cms-ui plataforma-admin`.

## Criterios de aceptación

- [ ] Una página guardada antes de este spec se valida, se publica y se ve igual que antes.
- [ ] `animacion` fuera de los valores de su tipo (p. ej. `parallax` en `texto`) → 422 `BLOQUE_INVALIDO`.
- [ ] `cinta` con menos de 2 o más de 8 frases, `secuencia` con menos de 2 o más de 6 capas, o una tercera `secuencia` en la página → 422 `BLOQUE_INVALIDO`.
- [ ] Una capa o la base con un archivo de otra página, o sin `alt` → 422 `BLOQUE_INVALIDO`.
- [ ] Galería `lateral` con menos de 3 imágenes → 422 `BLOQUE_INVALIDO`.
- [ ] En el editor, el encabezado destacado ofrece «Ninguna» y «Parallax»; texto, servicios, testimonios, mapa, llamada a la acción y galería ofrecen «Ninguna» y «Aparecer».
- [ ] El selector de tipo ofrece «Secuencia por pasos» y «Cinta de frases»; «Aceptar» de la secuencia queda deshabilitado con menos de 2 capas o una imagen sin texto alternativo.
- [ ] En Chromium, al desplazar el marco de la vista previa: el banner con parallax mueve imagen y texto a distinta velocidad; un bloque con «Aparecer» pasa de invisible a visible al entrar; la cinta avanza solo mientras se desplaza.
- [ ] En Chromium, la secuencia queda fija mientras se recorren sus pasos: al inicio solo se ve la base, cada tramo suma una capa y cambia el texto, y al final se ven todas.
- [ ] La galería `lateral` queda fija y recorre todas sus imágenes de lado; la última imagen se ve completa antes de soltar la sección.
- [ ] Con el interruptor «Movimiento» apagado, o con `prefers-reduced-motion: reduce`, todo el contenido se ve sin animar: la secuencia muestra todas las capas y todos los pasos, y la galería lateral se desplaza a mano.
- [ ] Con `animation-timeline` no soportado (prueba unitaria con `CSS.supports` simulado), la vista previa muestra la nota de navegador sin soporte.
- [ ] Las animaciones solo cambian `transform` y `opacity` (revisión del CSS de `cms-render`).
- [ ] La vista previa de móvil (390 px) muestra la secuencia con el texto arriba y la escena abajo, sin desbordes.
- [ ] `cms-render` sigue sin `HttpClient`, sin Material y sin JavaScript de animación.
- [ ] Verificado con Playwright en tema claro y oscuro y a 600 px: panel de secuencia, campo «Animación» y vista previa con movimiento; consola sin errores; capturas en tres puntos del desplazamiento de la secuencia.
- [ ] El código nuevo sigue «Código limpio» y «Estructura de libs Angular» de `CLAUDE.md`.
- [ ] `npx nx run-many -t lint test -p cms cms-render cms-ui plataforma-admin` verde; `nx affected` verde en el CI del PR.

## Decisiones

- **Sí:** spec aparte del 84b. Decisión del usuario. El 84b ya va en 17-19 h.
- **Sí:** todo en un spec: animación de bloques existentes, `secuencia`, `cinta` y galería lateral. Decisión del usuario.
- **Sí:** secuencia por capas apiladas en 3D. Decisión del usuario. Es el efecto de «armar el plato» de la referencia.
- **No:** una imagen por paso con fundido. Descartado por el usuario; no arma nada.
- **Sí:** control por bloque, con `ninguna` por defecto. Decisión del usuario. Las páginas publicadas no cambian solas.
- **Sí:** solo CSS; sin soporte, página estática completa. Decisión del usuario. Cero peso extra y nada en el hilo principal.
- **No:** GSAP, ScrollTrigger o Lenis. Suman peso y JavaScript a un sitio con LCP de 2,5 s en móvil (TR-RNF-004).
- **No:** video o fotogramas que avanzan con el desplazamiento, ni modelos 3D. Recursos que el cliente no produce y que pasan el tope de 2 MB por archivo.
- **Sí:** la cinta avanza con el desplazamiento, no sola. Contenido que se mueve solo más de 5 s exige un control de pausa (WCAG 2.2.2); atarla al desplazamiento lo evita sin sumar un botón.
- **Sí:** la inclinación de tarjetas viene con `aparecer` en servicios y testimonios. Un solo campo por bloque en vez de dos.
- **Sí:** `--cms-alto-visor` para el alto de las secciones fijas. `100vh` mide la ventana, no el marco de la vista previa.
- **Sí:** la vista previa de escritorio pasa a marco con desplazamiento. Cambia el 84b (que la mostraba completa): sin marco, la animación seguiría el desplazamiento del admin.
- **Sí:** interruptor «Movimiento» en la vista previa. Permite revisar el contenido sin esperar a que cada capa entre.
- **Sí:** máximo 2 secuencias por página. Cada una carga hasta 7 imágenes de 2 MB y ocupa varios altos de pantalla.
- **Sí:** el servidor no valida tamaño ni transparencia de las capas. ARC no entrega dimensiones; el formulario lo explica y `object-fit: contain` evita deformar.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| El soporte de `animation-timeline` es menor del esperado en los navegadores de los visitantes | Se confirma con la documentación vigente al implementar. Sin soporte la página es estática y completa; si el alcance resulta bajo, el respaldo con JavaScript es un spec aparte. |
| El cliente sube capas de distinto tamaño o sin transparencia y la secuencia se ve mal | Texto de ayuda con medidas recomendadas, vista previa inmediata y `object-fit: contain`. |
| Una secuencia con 7 imágenes de 2 MB sube el peso de la página | Tope de 2 secuencias, `loading="lazy"` en las capas y medición en el 85. |
| `position: sticky` o las líneas de tiempo no funcionan dentro del marco escalado de la vista previa | Se prueba en el paso 7; si falla, la vista de escritorio usa `zoom` en vez de `transform: scale`. |
| El 84 o el 84b cambian al aprobarse | Este spec depende de los dos: se revisa contra sus versiones finales antes de `/spec-impl`. |
| El SSR del 85 pinta la secuencia antes de que cargue el CSS | Todo el contenido es visible sin animación por defecto; las reglas de movimiento solo suman. |

## Lo que **no** entra en este spec

- Video o fotogramas por desplazamiento, modelos 3D y WebGL.
- Respaldo con JavaScript y desplazamiento suavizado.
- Ajustes de movimiento por sitio, velocidades y curvas configurables.
- Validación de imágenes de capas en el servidor y animación en bloques de producto.

Cada uno, si llega, va en su propio spec.
