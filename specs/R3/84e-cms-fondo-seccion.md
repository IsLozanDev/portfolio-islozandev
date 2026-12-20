# SPEC 84e — CMS: fondo elegible por sección e ítems plegables en el panel de bloques

> **Status: Implementado
> **Depends on:** SPEC 84, SPEC 84b, SPEC 84c, SPEC 84d
> **Date:** 2026-12-20
> **Objective:** Dejar que cada bloque elija su fondo entre los colores de la marca (ninguno, suave, primario o secundario) o un color propio con un selector, y que los ítems de los formularios del panel (testimonios, capas y servicios) se puedan contraer y expandir.

## Por qué existe este spec

Sin historia en el plan. Son dos pedidos del usuario al verificar el 84d:

- **Fondo.** «Veo que en cada sección… ¿existe un color de background en cada sección?». Hoy no existe. Solo tres tipos traen un fondo fijo en su CSS: `hero` con el 6 % del primario, `cinta` con el primario y `llamada_accion` con el secundario. Los demás van sobre el blanco del sitio, y una página larga se lee como una sola franja.
- **Ítems plegables.** «En cada ítem sería bueno agregar un collapsible». Una secuencia con 6 capas o una galería con 24 imágenes obliga a desplazarse mucho por el panel lateral.

- **Color propio.** Al revisar el canvas (paso 1): «¿Qué pasa si ninguno de los colores se parece a un color institucional? Debería permitirme seleccionar un color a través de un control de selector de colores».

Van juntos porque los dos tocan el panel del bloque y sus formularios. Estimado: 11 h (1 h de canvas, 1,25 h de back, 3,25 h de `cms-render`, 2,5 h del campo «Fondo» con el selector, 2 h de ítems plegables y 1 h de verificación). El color propio suma unas 2 h; para compensarlas, los ítems plegables de la galería salen a un spec aparte (eran el recorte previsto) y el spec queda 1 h sobre el tope.

Diseño: canvas «Vitrina · Diseño UI», página «84b · Páginas».

## Alcance

**Entra:**

- **Campo `fondo` en el bloque**, al mismo nivel que `ancla` (84d) y no dentro de `contenido`:
  - Valores: `ninguno`, `suave`, `primario`, `secundario` o un color propio `#rrggbb`. El color se guarda en minúsculas.
  - Vale para todos los tipos, también los del producto (`plat.sucursales`), sin tocar sus esquemas.
  - Opcional. Sin `fondo`, el bloque usa el **fondo por defecto de su tipo**: `hero` → `suave`, `cinta` → `primario`, `llamada_accion` → `secundario` y los demás → `ninguno`. Así las páginas guardadas se ven igual que hoy.
  - Un valor que no es de la lista ni un `#rrggbb` (por ejemplo `rojo`, `#fff` o `#12345g`) da 422 `BLOQUE_INVALIDO` con `indice` y `campo: "fondo"`.
- **Render (`cms-render`):**
  - Cada `<section>` de `cms-pagina` lleva la clase del fondo que le corresponde (`cms-fondo-<valor>`). Esa clase fija las variables de la sección: `--seccion-fondo`, `--seccion-texto`, `--seccion-texto-suave` y `--seccion-acento`.
  - `suave`: 6 % del primario sobre el fondo del sitio, con el texto normal. `primario` y `secundario`: el color de la marca, con el texto de contraste que ya calcula `variablesMarca` (`--sitio-texto-sobre-primario`, `--sitio-texto-sobre-secundario`).
  - Color propio: la sección lleva `cms-fondo-propio` y las variables en línea (`variablesFondo(color)`): `--seccion-fondo` es el color y el texto, el texto suave y el acento son el blanco o el negro que más contraste tenga (`textoLegibleSobre`, de `utils/contraste.ts`). Con blanco o negro el contraste siempre pasa de 4,5:1, así que cualquier color es legible y no hace falta bloquear ninguno.
  - Los fondos fijos de `hero`, `cinta` y `llamada_accion` salen de su CSS y pasan a la sección. El degradado decorativo del hero se queda.
  - Sobre `primario`, `secundario` o un color propio:
    - las tarjetas de servicios, testimonios y mapa siguen claras, con su texto oscuro;
    - el título de la sección y los textos fuera de las tarjetas toman el texto de contraste;
    - los acentos que usan el mismo color del fondo (enlaces, barra de avance de la secuencia, botón de acción) pasan a `--seccion-acento`, para que no desaparezcan.
- **Editor, campo «Fondo»:**
  - Grupo «Apariencia» al final del panel del bloque, común a todos los tipos. Lleva «Fondo» y debajo el campo «Ancla» del 84d.
  - Componente nuevo `campo-fondo`: una fila de cinco muestras (radio) con su nombre debajo: «Ninguno», «Suave», «Primario» y «Secundario» con los colores reales de la marca del sitio, y «Otro», para un color propio. Bajo 400 px de ancho las muestras pasan a dos filas.
  - Al elegir «Otro» aparece, debajo de las muestras, un selector de color nativo (`<input type="color">`) junto a un campo «Color» con el `#rrggbb`, que se editan juntos. Arranca con el color de la muestra que estaba elegida. Un hex mal escrito en el campo marca el error y no deja aceptar. La muestra «Otro» toma el color elegido.
  - El panel recibe los colores en `DatosPanelBloque.colores`.
  - Sin `fondo` guardado, la muestra elegida es la del tipo. Al aceptar, si el valor es el del tipo, el bloque no lleva la clave `fondo`. Así un bloque sin cambios compara igual que el guardado.
  - La vista previa muestra el fondo al aceptar el panel, como cualquier otro cambio del bloque.
- **Editor, ítems plegables** en los formularios de testimonios, capas de la secuencia y servicios:
  - Cada ítem es una `vit-seccion-plegable` dentro de un `vit-grupo-plegable` (`multiple`), con `nivelTitulo` 3.
  - Título: el número del ítem («Capa 2», «Testimonio 1», «Servicio 3»).
  - Resumen cuando está contraído: el texto principal (capa: `titulo`; testimonio: `autor`; servicio: `nombre`) y, en los que tienen imagen, su miniatura en la ranura `vitSeccionEntrada`.
  - Los botones de subir, bajar y quitar van en la ranura `vitSeccionFin`, a la vista contraído o no.
  - Estado inicial: al abrir el panel, los ítems que ya existen arrancan contraídos. Un ítem recién agregado se abre solo. Un ítem con un control inválido y tocado (por ejemplo, después de «Aceptar») se expande solo.
  - Cada ítem se abre y se cierra por separado. No hay «expandir todos».
  - Reemplaza el encabezado de tarjeta con número y botones que se agregó en el cierre del 84d a capas y testimonios. Se conserva `vit-campo-imagen` con `anidado`.
- **API:** `BloqueDto` documenta en OpenAPI `ancla` (que faltaba desde el 84d) y `fondo`.
- **Canvas:** en la página «84b · Páginas» se suman:
  - el panel con el grupo «Apariencia», también con «Otro» elegido y el selector a la vista;
  - el formulario de la secuencia con un ítem contraído y uno expandido;
  - la vista previa con secciones de distinto fondo, una de ellas con color propio.
- **Verificación** con Playwright: los cuatro fondos de la marca y dos colores propios (uno claro y uno oscuro) en cada tipo, con axe sin fallas de contraste; tema claro y oscuro del editor; 600 px.

**No entra (para specs futuros):**

- Imagen de fondo, degradados elegibles y separadores entre secciones.
- Ítems plegables en la galería: recortados para hacer lugar al color propio; van en su propio spec.
- Paleta de colores guardados del sitio (reusar un color propio en otros bloques sin volver a elegirlo).
- Fondo del marco del sitio (cabecera y pie).
- Indicador del fondo en la fila de la lista de bloques.
- «Expandir todos» y «contraer todos» en los formularios del panel.
- Ítems plegables en la cinta: sus frases son de una sola línea.
- Fondo en el render público: llega con el 85, que reutiliza `cms-render`.

## Base de código reutilizada

- `cms`: `domain/bloques/ancla.ts` es el modelo de `fondo.ts` (validación opcional con `BloqueInvalidoError` y `campo`). `domain/contraste.ts` ya valida el formato `#rrggbb` de la marca. `bloque.ts` ya arma el bloque validado con `ancla`. No hay migración: los bloques viven en el jsonb de la versión de página (`db/02u_cms_paginas.sql`).
- `cms-render`:
  - `utils/variables-marca.ts` ya da `--sitio-texto-sobre-primario` y `--sitio-texto-sobre-secundario`;
  - `utils/contraste.ts` ya tiene `esColorValido` y `textoLegibleSobre`, que usa el color propio;
  - `cms-pagina` ya arma la clase de animación de cada `<section>` (`claseDeAnimacion`) y suma la del fondo de la misma forma.
- `cms-ui`:
  - `panel-bloque` ya tiene el control `ancla` fuera del formulario del contenido; `fondo` sigue el mismo camino;
  - `borrador-pagina.service.ts` tiene `conAncla`, que se generaliza a ancla y fondo;
  - los formularios de ítems usan `ListaEditable` (`utils/lista-editable.ts`) y `vit-botones-item`.
- `shared/ui`: `vit-grupo-plegable` y `vit-seccion-plegable`, con sus ranuras `vitSeccionEntrada` y `vitSeccionFin`.

## Modelo de datos

Sin tablas ni migraciones nuevas. El bloque dentro de `bloques` (jsonb de la versión de página):

```ts
type FondoMarca = 'ninguno' | 'suave' | 'primario' | 'secundario';
type FondoBloque = FondoMarca | `#${string}`; // #rrggbb en minúsculas

interface Bloque {
  id: string;
  tipo: string;
  contenido: Record<string, unknown>;
  ancla?: string;      // 84d
  fondo?: FondoBloque; // 84e: sin él, el del tipo
}

// cms-render/models/fondo.ts
const FONDOS_MARCA = ['ninguno', 'suave', 'primario', 'secundario'] as const;
const FONDO_POR_TIPO: Partial<Record<string, FondoMarca>> = { hero: 'suave', cinta: 'primario', llamada_accion: 'secundario' };
const FONDO_SIN_TIPO: FondoMarca = 'ninguno';
function fondoDeBloque(bloque: { tipo: string; fondo?: FondoBloque }): FondoBloque;
function esFondoPropio(fondo: FondoBloque): boolean;     // un #rrggbb
function claseDeFondo(fondo: FondoBloque): string;       // cms-fondo-<nombre> o cms-fondo-propio

// cms-render/utils/variables-fondo.ts
function variablesFondo(color: string): Readonly<Record<string, string>>; // --seccion-* de un color propio
```

`FONDOS_MARCA` vive en el dominio de `cms` (`domain/bloques/fondo.ts`) y en `cms-render` (`models/fondo.ts`). `cms-render` no importa del back. Los dos los cubre una prueba que compara las listas.

Sin eventos nuevos: el cambio viaja en el borrador de la página, como cualquier otro campo del bloque. Sin permisos nuevos. El manifiesto PLAT no cambia.

### Back (`libs/plataforma/cms/src/`)

| Archivo | Cambio |
| --- | --- |
| `domain/bloques/fondo.ts` | Nuevo: `FONDOS_MARCA`, `FondoBloque` y `exigirFondo(valor, indice)`: acepta un nombre de la lista o un `#rrggbb` (lo pasa a minúsculas). |
| `domain/bloques/bloque.ts` | `fondo?` en `Bloque`; lo valida y lo conserva como `ancla`. |
| `interface/paginas.dto.ts` | `BloqueDto` con `ancla?` y `fondo?` en OpenAPI: `oneOf` del enum de la marca y un string con `pattern` `^#[0-9a-fA-F]{6}$`. |
| `domain/bloques/fondo.spec.ts`, `test/paginas.http.spec.ts` | Nombres válidos, hex válido (mayúsculas → minúsculas), ausente, inválido (`rojo`, `#fff`, `#12345g`) → 422 con `campo: "fondo"`. |

### `libs/plataforma/cms-render/src/lib/`

| Archivo | Cambio |
| --- | --- |
| `models/fondo.ts` | Nuevo: `FONDOS_MARCA`, `FONDO_POR_TIPO`, `fondoDeBloque`, `esFondoPropio`, `claseDeFondo`. |
| `utils/variables-fondo.ts` | Nuevo: `variablesFondo(color)` con `textoLegibleSobre`. |
| `models/bloque.ts` | `fondo?` en `BloquePagina`. |
| `components/pagina/` | Clase `cms-fondo-*` en cada `<section>`; variables `--seccion-*` en el CSS; con color propio, las variables en línea (`[style]`). |
| `components/bloque-hero`, `bloque-cinta`, `bloque-llamada-accion` | Quitan su fondo fijo y usan `--seccion-*`. |
| `components/bloque-*` restantes | Título, textos fuera de tarjetas y acentos con `--seccion-texto`, `--seccion-texto-suave` y `--seccion-acento`. |
| `index.ts` | Exporta `FONDOS_MARCA`, `FondoMarca`, `FondoBloque`, `FONDO_POR_TIPO`, `fondoDeBloque` y `esFondoPropio`. |

### `libs/plataforma/cms-ui/src/lib/`

| Archivo | Cambio |
| --- | --- |
| `components/campo-fondo/` | Nuevo: `.ts` y `.html`, y `.css` para las muestras; «Otro» con `<input type="color">` y el campo «Color» (hex). |
| `components/panel-bloque/` | Grupo «Apariencia» con `campo-fondo` y `campo-ancla`; control `fondo`; `DatosPanelBloque.colores`. |
| `services/borrador-pagina.service.ts` | `agregar` y `cambiar` reciben la apariencia (`ancla`, `fondo`); omite `fondo` cuando es el del tipo. |
| `pages/pagina-editor/` | Pasa los colores de la marca al abrir el panel. |
| `components/formulario-testimonios`, `formulario-secuencia`, `formulario-servicios` | Ítems en `vit-grupo-plegable` y `vit-seccion-plegable`; estado inicial y expansión por error. |
| `utils/resumen-item.ts` | Nuevo: título y resumen de cada ítem por tipo. |
| `utils/lista-editable.ts` | Qué ítems están expandidos: los existentes contraídos, el nuevo abierto, el inválido y tocado se expande (escucha los eventos de la raíz del formulario). |
| `components/miniatura-item/` | Nuevo: miniatura de 40 px en la cabecera del ítem, o el ícono del tipo si no tiene imagen. |
| `utils/fondo-bloque.ts` | Nuevo: el grupo de controles del fondo, el paso a «Otro» y el color de cada muestra. |
| `models/mensajes-pagina.ts` | Textos de «Apariencia», «Fondo», nombres de las muestras (con «Otro»), «Color», el error del hex y «Servicio» como título de ítem. |

## Plan de implementación

1. **Canvas.** Página «84b · Páginas»: el panel con «Apariencia» (también con «Otro» y el selector), la secuencia con un ítem contraído y uno expandido, y la vista previa con secciones de distinto fondo, una con color propio, en claro, oscuro y 600 px. Se revisa con el usuario antes del paso 2.
2. **Back.** `fondo.ts` y sus pruebas, `bloque.ts` y `BloqueDto`. Pruebas HTTP del 422. El sistema sigue igual para quien no manda `fondo`.
3. **`cms-render`.** `models/fondo.ts`, `variablesFondo`, clases y variables `--seccion-*` en `cms-pagina`, y los fondos fijos de hero, cinta y llamada pasan a la sección. Acentos con contraste bloque por bloque, con pruebas de la clase según tipo y `fondo` y de las variables de un color claro y uno oscuro. Sin `fondo`, la página se ve igual que antes.
4. **Campo «Fondo» en el editor.** `campo-fondo` con «Otro» y el selector, el grupo «Apariencia» en `panel-bloque`, los colores desde el editor y la apariencia en el borrador. Pruebas del panel (elegir, omitir el del tipo, color propio, hex inválido) y del borrador.
5. **Ítems plegables.** `resumen-item.ts` y los tres formularios. Pruebas: contraídos al abrir, nuevo abierto, el inválido se expande al aceptar, resumen y miniatura, botones a la vista.
6. **Cierre.**
   - `code-simplifier` sobre los archivos tocados.
   - Playwright: los cuatro fondos en cada tipo de la vista previa con axe, el panel y los ítems plegables en claro, oscuro y 600 px, y la consola sin errores.
   - `npx nx run-many -t lint test -p cms cms-render cms-ui plataforma-admin`. Sin migración.

## Criterios de aceptación

- [ ] Dado un bloque sin `fondo` guardado antes del 84e, cuando se muestra la página, entonces se ve igual que antes (hero suave, cinta primario, llamada secundario, el resto sin fondo).
- [ ] Dado un borrador con un bloque `fondo: "primario"`, cuando se guarda, entonces se acepta y se devuelve con `fondo: "primario"`.
- [ ] Dado un borrador con `fondo: "#1E6FD9"`, cuando se guarda, entonces se acepta y se devuelve con `fondo: "#1e6fd9"`.
- [ ] Dado un borrador con `fondo: "rojo"` (o `"#fff"`) en el bloque 3, cuando se guarda, entonces responde 422 `BLOQUE_INVALIDO` con `indice: 2` y `campo: "fondo"`.
- [ ] Dado un bloque de un tipo del producto (`plat.sucursales`), cuando se le pone `fondo: "suave"`, entonces se acepta sin tocar su esquema.
- [ ] Dado cada tipo con cada uno de los cuatro fondos de la marca y con un color propio claro (`#f5e6a8`) y uno oscuro (`#1e3a5f`) en la vista previa, cuando corre axe, entonces no hay fallas de contraste. Ningún acento queda del mismo color que su fondo.
- [ ] Dados servicios o testimonios con fondo `primario`, `secundario` o un color propio, cuando se muestran, entonces las tarjetas siguen claras y el título de la sección usa el texto de contraste.
- [ ] Dado el panel de un bloque, cuando se abre, entonces al final aparece «Apariencia» con «Fondo» (cinco muestras: las cuatro con los colores de la marca del sitio y «Otro») y «Ancla».
- [ ] Dado el panel de un bloque, cuando se elige «Otro», entonces aparecen el selector de color y el campo «Color» con el color de la muestra anterior; al elegir un color en el selector, el campo muestra su `#rrggbb` y la muestra toma ese color.
- [ ] Dado «Otro» con `#12zz00` escrito en «Color», cuando se hace clic en «Aceptar», entonces el campo marca el error y el panel no se cierra.
- [ ] Dado un hero sin `fondo`, cuando se abre su panel, entonces «Suave» está elegido. Si se acepta sin cambiarlo, el bloque no lleva la clave `fondo` y la página no queda con cambios sin guardar.
- [ ] Dado un texto con «Secundario» elegido, cuando se acepta el panel, entonces la vista previa muestra la sección con el color secundario y el borrador lleva `fondo: "secundario"`.
- [ ] Dado el panel de una secuencia con 4 capas, cuando se abre, entonces las 4 capas están contraídas y cada una muestra «Capa N», su título y su miniatura, con subir, bajar y quitar a la vista.
- [ ] Dado ese panel, cuando se hace clic en «Agregar capa», entonces la capa nueva aparece expandida y las demás siguen como estaban.
- [ ] Dada una capa contraída con el título vacío, cuando se hace clic en «Aceptar», entonces esa capa se expande y muestra el error.
- [ ] Dados los formularios de testimonios y servicios, cuando se abren, entonces sus ítems se comportan igual (contraídos, el nuevo abierto, el inválido expandido) con su título y resumen.
- [ ] El panel y los ítems plegables se ven bien en tema claro y oscuro y a 600 px, con la consola sin errores.
- [ ] `BloqueDto` documenta `ancla` y `fondo` en OpenAPI.
- [ ] El código nuevo sigue «Código limpio» de `CLAUDE.md` y la estructura de libs Angular (un artefacto por archivo, `.html` aparte, `.css` solo si hay estilos propios).
- [ ] `npx nx run-many -t lint test -p cms cms-render cms-ui plataforma-admin` en verde.

## Decisiones

- **Sí:** `fondo` a nivel de bloque, como `ancla`. Decisión del usuario. Vale para todos los tipos, incluidos los del producto, sin tocar sus esquemas.
- **No:** `fondo` dentro de `contenido`. Habría que tocar nueve esquemas y los del producto.
- **Sí:** cuatro valores que salen de la marca: ninguno, suave, primario y secundario. Decisión del usuario. Mantiene la coherencia con la marca y el contraste ya calculado.
- **Sí:** además, un color propio (`#rrggbb`) con selector. Decisión del usuario al revisar el canvas: si ningún color de la marca se parece al institucional, debe poder elegirlo. Antes estaba descartado.
- **Sí:** el color propio va en el mismo campo `fondo` (nombre o hex), no en un campo aparte. Un solo valor que validar y comparar, sin combinaciones inválidas como `fondo: "propio"` sin color.
- **Sí:** con color propio, el texto es blanco o negro según cuál contraste más (`textoLegibleSobre`). Siempre pasa de 4,5:1, así que no se bloquea ningún color.
- **Sí:** selector nativo (`<input type="color">`) con el campo hex al lado. Angular Material no trae selector de color, y una librería no se justifica para un campo.
- **No:** un tono oscuro fijo. Lo cubre el color propio.
- **Sí:** los ítems plegables de la galería salen del spec. Eran el recorte previsto en los riesgos y compensan parte de las 2 h del color propio.
- **Sí:** el fondo que hoy traen hero, cinta y llamada pasa a ser su valor por defecto. Decisión del usuario. Las páginas guardadas no cambian.
- **Sí:** si el fondo elegido es el del tipo, no se guarda la clave. Un bloque sin cambios compara igual que el guardado (el criterio de `conAncla` del 84d), y si un día cambia el fondo por defecto de un tipo, lo siguen los bloques que no lo eligieron.
- **Sí:** grupo «Apariencia» común, al final del panel, con «Fondo» y «Ancla». Decisión del usuario. Un solo componente nuevo en vez de repetir el campo en nueve formularios.
- **Sí:** muestras con los colores reales de la marca del sitio. El usuario ve qué elige; el nombre debajo lo hace accesible sin depender del color.
- **Sí:** tarjetas claras sobre fondos de color; el título y los textos sueltos toman el contraste. Decisión del usuario. Menos riesgo de contraste que volver transparentes las tarjetas.
- **Sí:** ítems contraídos al abrir el panel, el nuevo abierto y el inválido expandido. Decisión del usuario; sigue la regla de diseño de secciones plegables de `CLAUDE.md`.
- **Sí:** resumen con número, texto principal y miniatura. Decisión del usuario.
- **Sí:** reutilizar `vit-grupo-plegable` y `vit-seccion-plegable` de `shared/ui`. `CLAUDE.md` pide reutilizar `shared/ui` antes de crear algo.
- **No:** ítems plegables en la cinta. Sus frases son de una sola línea.
- **Sí:** «Aceptar» del panel de bloque queda siempre habilitado (cambia el 84b). Al hacer clic marca todos los campos; si algo es inválido no cierra, muestra los errores y expande los ítems con error. Decisión del usuario durante la implementación: con el botón deshabilitado no había forma de llevar al usuario al ítem contraído que falla.
- **Sí:** fondo e ítems plegables en un mismo spec. Decisión del usuario. Tocan el mismo panel; con el color propio el spec queda en 11 h.
- **Sí:** el canvas se actualiza antes de implementar. Decisión del usuario, como en el 84c y el 84d.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Un acento queda del mismo color que su fondo (enlace primario sobre fondo primario) | `--seccion-acento` por fondo, y axe sobre cada tipo con cada fondo en el paso 6. |
| Quitar el fondo fijo de hero, cinta o llamada cambia su aspecto | El fondo por defecto de cada tipo reproduce el de hoy. Hay un criterio que compara una página sin `fondo` antes y después. |
| `vit-seccion-plegable` está pensada para secciones de página y queda pesada dentro del panel | El canvas (paso 1) lo valida primero. Si hace falta, se usa su densidad actual sin sobreescribir alturas, como pide `CLAUDE.md`. |
| Un error del servidor (422 con `campo` dentro de un ítem) cae en un ítem contraído | El ítem cuyo control queda marcado con el error se expande, con la misma regla que un control inválido y tocado. |
| `FONDOS_MARCA` duplicado entre `cms` y `cms-render` se desincroniza | Una prueba compara las dos listas. |
| Un color propio deja el acento o el botón sin contraste | El acento usa el mismo blanco o negro del texto; el botón de acción sigue con su propio contraste (primario con su texto), y axe lo revisa con un color claro y uno oscuro. |
| El selector nativo se ve distinto en cada navegador | Solo abre la paleta; el valor se ve y se edita en el campo hex, igual en todos. |
| Se pasa de 11 h | Se recortan los ítems plegables de servicios y pasan al spec de la galería. |

## Lo que **no** entra en este spec

- Imagen de fondo, degradados y separadores entre secciones.
- Paleta de colores guardados del sitio.
- Ítems plegables de la galería.
- Fondo de la cabecera y el pie del sitio.
- Indicador del fondo en la lista de bloques.
- «Expandir todos» o «contraer todos» y los ítems plegables de la cinta.
- Render público del fondo (85).

Cada uno, si llega, va en su propio spec.
