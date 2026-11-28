# SPEC 60 — Correlativos: pantalla de series con filtros, alta en panel lateral, detalle y activar o inactivar

> **Status:** Implementado
> **Depends on:** SPEC 10, SPEC 17c, SPEC 15b, SPEC 15c, SPEC 15d
> **Date:** 2026-11-27
> **Objective:** Dar al administrador del cliente, en `admin-cliente`, la pantalla `/admin/series` con la lista de series del tenant filtrable por empresa, sucursal, grupo, tipo y estado, el alta en panel lateral (con la opción de crear a la vez las series de notas de una boleta o factura), el detalle de lectura y el cambio de estado, todo detrás de aal2 (UI de TR-RF-035).

## Por qué existe este spec

Fila 60 de `docs/roadmap-specs.md` (deuda de D-05, R1). Contexto: `docs/spec-context/tr-fe/fe-admin-ui.md`, parte A. El spec 10 dejó la pantalla fuera y 17c y 19e también; R2-11 («series de FE») supone que existe. Sin ella, las series de factura, boleta y notas solo se crean por la API o por la siembra del alta de tenant.

El roadmap da 4-5 h. Estimado: 5-6 h (1 h de back, 4-5 h de UI). Crece por el cambio chico en la lectura de la lista y por la creación de las series de notas junto con la de boleta o factura. Si se pasa de 10 h, se recorta el panel de detalle (la fila ya muestra casi todo); lo recortado pasa a un 60b.

Lo que hay en el código hoy (revisado al redactar):

- `correlativos` (back, spec 10): `GET /v1/seq/series` (filtros `empresa_id`, `sucursal_id`, `tipo`, `activa`; sin paginar; sin nombres de empresa, sucursal ni unidad), `GET /v1/seq/series/{id}` (con nombres, `creado_por`, `creado_en`, `modificado_por`, `modificado_en`), `POST /v1/seq/series` y `PUT /v1/seq/series/{id}/estado`. Las cuatro con `@Permiso('plat.serie.gestionar')`, que es sensible: sin aal2 responden 401 `MFA_REQUERIDA`.
- Tipos (`domain/tipos.ts`): `BOLETA`, `FACTURA`, `NOTA_CREDITO`, `NOTA_DEBITO` (comprobantes, 8 dígitos y sucursal obligatoria), `TICKET`, `KARDEX`, `EXPEDIENTE`, `HC`, `ESCRITURA`. Reinicios `NUNCA`, `ANUAL`, `DIARIO`. Dígitos 1-10, defecto 8.
- Errores: `SERIE_INVALIDA` y `AMBITO_INVALIDO` (400, mensajes de la tabla de validaciones del spec 10), `SERIE_DUPLICADA` (409), `SERIE_NO_ENCONTRADA` y `NO_ENCONTRADO` (404), `ACTOR_SIN_ALCANCE` (403), `SOLICITUD_INVALIDA` (400 con `errores`).
- El alta de tenant (spec 12) siembra solo `B001` y `F001` en la sucursal principal. No hay series de notas.
- Manifiesto PLAT `1.32.0`: la opción `plat.configuracion.series` («Series», `/admin/series`, `format_list_numbered`, orden 2, permiso `plat.serie.gestionar`) ya existe, sin página. `PLAT_PROPIETARIO` y `PLAT_ADMIN_CONFIGURACION` tienen el permiso.
- `admin-cliente`: rutas en `admin-cliente.routes.ts`; `EmpresasCliente.listar`, `SucursalesCliente.listar(empresaId, filtro)` y `UnidadesCliente.listar(filtro)` paginados; `ErrorAdmin` con `CODIGO_MFA_REQUERIDA`; mensajes por feature en `models/mensajes-*.ts`.
- `shared/auth`: `aal2Guard`, `permisoGuard`. `shared/ui`: `TablaComponent` (con `ColumnaTabla.movil`), `FiltrosComponent`, `ChipEstadoComponent` y `TonoEstado`, `EstadoVacioComponent`, `CargandoComponent`, `AccionesFormularioComponent`, `PanelLateralService`, `AvisosService` (`confirmar`, `confirmarDestructiva`), `MensajeValidacionPipe`.

## Requisitos que cubre

- **TR-RF-035** configurar series y correlativos (parte UI): crear serie (tipo, código, sucursal o unidad, dígitos, reinicio, último número), listar y activar o inactivar.
- **TR-RN-017**: formato de series de comprobantes, validado en el cliente antes de enviar con los mismos mensajes que el back.
- **TR-RN-009**: «cambiar series» es sensible: aal2 y MFA ≤ 15 min para entrar a la pantalla; la auditoría la registra el back (spec 20a, eventos `serie.creada` y `serie.estado_cambiado`).
- **TR-RNF-021**: confirmación explícita al inactivar.
- Criterios GWT del SRS: **TR-CA-090** y **TR-CA-091** se verifican también desde la UI. TR-CA-092 a 097 son del back (spec 10). Los demás criterios de UI se proponen aquí (sección «Criterios de aceptación»).
- RNF heredados por `CLAUDE.md`: 001/002, 012, 024/119, 025, 026.
- Historia del backlog: parte de **D-05** (R1, series sin UI) y la parte «series de FE» de **R2-11**.

## Pantalla tipo

- **Lista** (pantalla tipo lista del canvas «Vitrina · Diseño UI»): tabla de series con `vit-filtros`. Cambia en: dos acciones por fila («Ver» y «Activar»/«Inactivar») y el botón «Nueva serie» en la cabecera.
- **Alta** (pantalla tipo formulario, dentro del panel lateral, como manda `CLAUDE.md` para todo diálogo con formulario). Cambia en: campos que aparecen o se bloquean según el tipo, la vista previa del siguiente número y la casilla de series de notas.
- **Detalle**: panel lateral de solo lectura, con el botón de cambiar estado al pie.
- Encaja en pantallas tipo existentes: no se diseña antes en el canvas.
- Se verifica en tema claro y oscuro y a 600 px de ancho.

## Alcance

**Entra:**

- **Back (`correlativos`)**: la lista suma `empresa_nombre`, `sucursal_nombre` y `unidad_nombre`, como ya hace el detalle. Sin rutas, permisos ni migraciones nuevas.
- **Ruta `/admin/series`** en `admin-cliente`, con `permisoGuard('plat.serie.gestionar')` y `aal2Guard`.
- **Lista**: serie, tipo, ámbito (empresa, sucursal, unidad), dígitos, reinicio, último número, siguiente, estado (chip) y acciones. Filtros de empresa, sucursal (depende de la empresa), grupo («Comprobantes electrónicos» u «Otros»), tipo, estado y texto de serie. Vista de celular. Sin paginación.
- **Alta en panel lateral** con validación local de TR-RN-017, errores del servidor en su campo, vista previa del siguiente número y, para boleta o factura, la casilla «Crear también las series de nota de crédito y nota de débito con el mismo código».
- **Detalle en panel lateral** con `GET /{id}`.
- **Activar e inactivar** desde la fila y desde el detalle; inactivar con confirmación destructiva.

**No entra (specs futuros):**

- Editar código, ámbito, dígitos, reinicio o último número de una serie existente, y borrar series: el back no lo permite (spec 10, sin RF).
- Pantalla de parámetros (spec 61) y emisor electrónico (spec 62, ya implementado).
- Reserva de bloques offline (TR-RF-038, spec 135).
- Endpoint atómico para crear varias series en una transacción.
- Validar que la serie coincida con el código de establecimiento SUNAT de la sucursal (decisión del spec 10: SUNAT no lo exige).
- Filtrar la lista por el alcance del actor en el back: hoy lista todo el tenant (ver Riesgos).

## Base de código reutilizada

| Pieza | Qué se hace |
| --- | --- |
| API de series (spec 10) | Se consume tal cual; la lista suma los tres nombres. |
| `sucursales-lista`, `unidades-lista` y sus formularios (spec 17c) | Patrón de lista con filtros, chip de estado y selección de empresa y sucursal. |
| `plantillas-lista` + `plantilla-vista-rapida` (spec 47) | Patrón de panel lateral de lectura abierto desde la fila. |
| `comprobantes-ui.routes.ts` (spec 62) | Patrón de ruta con `permisoGuard` + `aal2Guard`. |
| `EmpresasCliente`, `SucursalesCliente`, `UnidadesCliente` | Opciones de los selectores de filtro y del alta. |
| `shared/ui` | Tabla, filtros, chips, vacío, cargando, acciones de formulario, panel lateral y avisos. |

## Modelo de datos

Sin tablas, migraciones, eventos ni permisos nuevos. El manifiesto no cambia: la opción de menú ya existe en `1.32.0`.

### Back (`libs/plataforma/correlativos`)

- `application/ports/lectura-series.ts`: `empresaNombre: string`, `sucursalNombre: string | null` y `unidadNombre: string | null` pasan de `SerieDetalle` a `SerieListada`.
- `infrastructure/typeorm/lectura-series.typeorm.ts`: `listar` hace los mismos `LEFT JOIN` a `org.empresa`, `org.sucursal` y `org.unidad_operativa` que `consultar` (entidades de solo lectura de `entidades-org.ts`). Si la consulta queda duplicada, se extrae un método privado común.
- `interface/series.controller.ts`: los tres campos pasan de `SerieDetalleDto` a `SerieDto`, con su OpenAPI; `serieDto()` los mapea.
- Pruebas: `lecturas.integracion.spec.ts` comprueba los nombres en la lista (con unidad, con solo sucursal y con solo empresa); `series.http.spec.ts` los ve en la respuesta de `GET /v1/seq/series`.

### Front (`libs/plataforma/admin-cliente/src/lib/`)

`models/serie.ts`:

```ts
export const TIPOS_COMPROBANTE = ['BOLETA', 'FACTURA', 'NOTA_CREDITO', 'NOTA_DEBITO'] as const;
export const TIPOS_OTROS = ['TICKET', 'KARDEX', 'EXPEDIENTE', 'HC', 'ESCRITURA'] as const;
export type TipoSerie = (typeof TIPOS_COMPROBANTE)[number] | (typeof TIPOS_OTROS)[number];
export type GrupoSerie = 'COMPROBANTES' | 'OTROS';
export type ReinicioSerie = 'NUNCA' | 'ANUAL' | 'DIARIO';

export interface Serie {
  id: string;
  empresaId: string; empresaNombre: string;
  sucursalId: string | null; sucursalNombre: string | null;
  unidadId: string | null; unidadNombre: string | null;
  tipo: TipoSerie; serie: string; digitos: number; reinicio: ReinicioSerie;
  ultimoNumero: number; periodo: string | null; activa: boolean; siguienteFormateado: string;
}

export interface DetalleSerie extends Serie {
  creadoPor: string; creadoEn: string; modificadoPor: string; modificadoEn: string;
}

export interface FiltroSeries { empresaId?: string; sucursalId?: string; tipo?: TipoSerie; activa?: boolean; }

export interface NuevaSerie {
  empresaId: string; sucursalId: string | null; unidadId: string | null;
  tipo: TipoSerie; serie: string; digitos: number; reinicio: ReinicioSerie; ultimoNumero: number;
}
```

- Mapeo snake_case → camelCase en el mismo archivo, como los demás modelos de la lib.
- `models/permisos-series.ts`: `PERMISOS_SERIES = { gestionar: 'plat.serie.gestionar' }`.
- `models/tonos-serie.ts`: activa → `exito`, inactiva → `neutro`.
- `models/mensajes-series.ts`: etiquetas de tipo («Boleta», «Factura», «Nota de crédito», «Nota de débito», «Ticket», «Kárdex», «Expediente», «Historia clínica», «Escritura»), de reinicio («Nunca», «Anual», «Diario»), de grupo y los mensajes de la UI.
- `utils/reglas-serie.ts` (funciones puras con pruebas):
  - `grupoDeTipo(tipo)` y `esComprobante(tipo)`;
  - `errorDeCodigo(tipo, codigo)`: mismas reglas y mismos textos que `Serie.crear` del spec 10 (1 a 10 `^[A-Z0-9]+$`; factura `^F[A-Z0-9]{3}$`; boleta `^B[A-Z0-9]{3}$`; notas `^[FB][A-Z0-9]{3}$`);
  - `errorDeUltimoNumero(ultimoNumero, digitos)`: «El último número no cabe en N dígitos»;
  - `siguienteFormateado(codigo, ultimoNumero, digitos)`: `B002-00000001`, para la vista previa del alta;
  - `seriesDeNotas(nueva)`: las dos `NuevaSerie` de `NOTA_CREDITO` y `NOTA_DEBITO` con el mismo código, ámbito, dígitos y reinicio, y `ultimoNumero` 0.
- `services/series.cliente.ts`: `listar(filtro)`, `consultar(id)`, `crear(nueva)`, `cambiarEstado(id, activa)`. Los errores salen como `ErrorAdmin`, como en los demás clientes de la lib.
- `pages/series-lista/` (`.page.ts`, `.page.html`, `.page.css` solo si hace falta).
- `components/serie-formulario/` (contenido del panel de alta) y `components/serie-detalle/` (contenido del panel de detalle).
- Ruta en `admin-cliente.routes.ts`: `series` con `canMatch: [permisoGuard(PERMISOS_SERIES.gestionar)]`, `canActivate: [aal2Guard]` y `loadComponent` de `SeriesListaPage`.

### Comportamiento del alta

| Campo | Regla |
| --- | --- |
| Empresa | Obligatoria. Por defecto la del filtro de la lista, o la única si hay una. |
| Tipo | Obligatorio. Selector con dos grupos: «Comprobantes electrónicos» y «Otros». |
| Serie | Obligatoria. Se pasa a mayúsculas al escribir. Error local con `errorDeCodigo` al perder el foco y al cambiar el tipo. |
| Sucursal | Sucursales activas de la empresa. Obligatoria para comprobantes; opcional para otros. |
| Unidad | Solo para «Otros». Unidades activas de la empresa; si hay sucursal elegida, solo las de esa sucursal. Al elegir unidad se toma su sucursal. |
| Dígitos | Comprobantes: 8 fijos, campo bloqueado con la ayuda «Los comprobantes electrónicos usan 8 dígitos». Otros: 1 a 10, defecto 8. |
| Reinicio | Obligatorio, defecto `NUNCA`. |
| Último número | Obligatorio, defecto 0, entero ≥ 0 que quepa en los dígitos. Ayuda: «0 en una serie nueva; el último ya emitido si migras una serie». |
| Vista previa | Texto «Siguiente número: B002-00000001» con `siguienteFormateado`, solo si el código y el último número son válidos. |
| Casilla de notas | Solo con `BOLETA` o `FACTURA`, marcada por defecto: «Crear también las series de nota de crédito y nota de débito con el mismo código». Ayuda: «Empiezan en 0». |

| Situación | Qué pasa |
| --- | --- |
| Guardar | Deshabilitado con errores locales. `POST` de la serie principal. |
| 201 sin casilla | Cierra el panel, aviso de éxito «Serie B002 creada» y recarga la lista. |
| 201 con casilla | `POST` de la NC y luego de la ND, en serie. Un 409 `SERIE_DUPLICADA` en una nota cuenta como «ya existía». Cierra el panel y un aviso resume cada una: creada, ya existía o error con su mensaje. Recarga la lista. |
| 400 `SERIE_INVALIDA` | Mensaje del servidor bajo el campo Serie (o Dígitos o Último número, según el texto). Panel abierto. |
| 400 `AMBITO_INVALIDO` | Mensaje bajo el campo Sucursal o Unidad. |
| 409 `SERIE_DUPLICADA` en la principal | «Ya existe la serie B002 de boleta en la empresa» bajo el campo Serie. No se intentan las notas. |
| 403 `ACTOR_SIN_ALCANCE` | Aviso de error con el mensaje; panel abierto. |
| 401 `MFA_REQUERIDA` (factor de más de 15 min) | El manejo existente de `ErrorAdmin`/step-up; los datos del panel no se pierden. |

### Comportamiento de la lista y el estado

| Situación | Qué pasa |
| --- | --- |
| Carga | `vit-cargando`; empresas para el filtro y `listar` con los filtros. Sin series → `vit-estado-vacio` «Aún no hay series» con «Nueva serie». Con filtros y sin resultados → «Ninguna serie coincide con los filtros». |
| Filtros | Empresa, sucursal, tipo y estado van a la API; grupo y texto de serie filtran la respuesta en el cliente. Cambiar la empresa limpia la sucursal. Elegir un tipo fija su grupo. |
| Columna ámbito | Empresa en la primera línea y «Sucursal · Unidad» debajo (lo que haya). |
| Vista de celular | Serie y tipo, ámbito debajo, chip de estado y menú de acciones. |
| «Ver» | Panel lateral con `consultar(id)`: ámbito con nombres, tipo, dígitos, reinicio, periodo, último número, siguiente, estado, creado y modificado (fecha en hora de Perú). 404 → aviso «La serie ya no existe» y recarga. |
| «Activar» | Directo, sin confirmación. 200 → aviso de éxito y actualiza la fila (y el panel si está abierto). |
| «Inactivar» | `confirmarDestructiva` sin motivo: «¿Inactivar la serie B002?». Si es comprobante, añade «La caja no podrá emitir comprobantes con esta serie hasta que la actives». Al confirmar, `PUT` y actualiza la fila. Botón con `vit-destructivo`. |
| Respuesta `cambiado: false` | Actualiza la fila sin aviso de error (otra persona ya lo cambió). |
| 403 `ACTOR_SIN_ALCANCE` | Aviso «No tienes alcance sobre la sucursal de esta serie»; la fila no cambia. |

## Plan de implementación

1. **Back.** Nombres en `SerieListada`, `listar` del adaptador TypeORM y `SerieDto` con OpenAPI. Pruebas de integración y HTTP de la sección «Back». El sistema sigue funcionando: solo se suman campos a la respuesta.
2. **Modelos, utilidades y cliente.** `serie.ts`, permisos, tonos, mensajes, `reglas-serie.ts` y `series.cliente.ts` con pruebas: mapeo, `errorDeCodigo` con los textos del spec 10 (TR-CA-091: «B001» como factura), dígitos fijos de comprobante, `siguienteFormateado` y `seriesDeNotas`.
3. **Lista.** `series-lista` con filtros, chip, vista de celular, vacío y ruta `series` con `permisoGuard` y `aal2Guard`. Pruebas de la página con dobles del cliente (filtros que van a la API, grupo y texto locales, vacío).
4. **Detalle y estado.** `serie-detalle` en panel lateral; activar directo e inactivar con `confirmarDestructiva`, en la fila y en el panel. Pruebas: texto extra para comprobantes, `cambiado: false`, 403 y 404.
5. **Alta.** `serie-formulario` con las reglas de la tabla, la vista previa, la casilla de notas y el mapeo de errores a campos. Pruebas: comprobante sin sucursal no deja guardar; dígitos bloqueados en 8; con casilla se hacen tres `POST`; un 409 en la ND se informa como «ya existía» y no anula las otras; 409 en la principal no intenta las notas.
6. **Cierre.** `code-simplifier` sobre los archivos tocados; verificación con el MCP Playwright (criterios de UI, claro, oscuro y 600 px, consola sin errores, capturas de lista, alta y detalle); humo contra dev: crear `B901` con notas en una sucursal de prueba, inactivarla y activarla (las series de prueba no se borran: se dejan inactivas); `npx nx run-many -t lint test -p correlativos plataforma-admin-cliente plataforma-admin`.

## Criterios de aceptación

- [ ] Con `plat.serie.gestionar`, el menú «Configuración» muestra «Series» y lleva a `/admin/series`; sin el permiso la opción no aparece y la ruta no carga.
- [ ] Entrar a `/admin/series` con sesión aal1 lleva a MFA y, al completarlo, vuelve a la lista (`aal2Guard`).
- [ ] `GET /v1/seq/series` devuelve `empresa_nombre`, `sucursal_nombre` y `unidad_nombre`, con OpenAPI actualizado.
- [ ] La lista muestra serie, tipo, ámbito con nombres, dígitos, reinicio, último número, siguiente y chip de estado (activa en tono `exito`, inactiva en `neutro`).
- [ ] El filtro «Comprobantes electrónicos» muestra solo boleta, factura y notas; «Otros», el resto. Empresa, sucursal, tipo y estado viajan como parámetros a la API.
- [ ] TR-CA-090 desde la UI: registrar B002 de boleta con reinicio «Nunca» en la sucursal «Cayma» la deja en la lista con último número 0 y siguiente `B002-00000001`.
- [ ] TR-CA-091 desde la UI: escribir «B001» con tipo factura muestra «Las series de factura deben iniciar con F y tener 4 caracteres» bajo el campo sin llamar a la API, y «Guardar» queda deshabilitado.
- [ ] Con un tipo de comprobante, la sucursal es obligatoria, la unidad no aparece y los dígitos quedan fijos en 8.
- [ ] El último número que no cabe en los dígitos muestra «El último número no cabe en N dígitos».
- [ ] La vista previa muestra el siguiente número formateado mientras se llena el alta.
- [ ] Crear F003 con la casilla de notas marcada deja F003 de factura, de nota de crédito y de nota de débito, las tres con último número 0 en las notas; si la de nota de débito ya existía, el aviso lo dice y las otras dos quedan creadas.
- [ ] Repetir empresa, tipo y serie muestra el mensaje de `SERIE_DUPLICADA` bajo el campo Serie y el panel sigue abierto con los datos.
- [ ] Inactivar pide confirmación destructiva, con el texto de la caja si es comprobante; activar no pide confirmación. La fila y el detalle reflejan el estado nuevo.
- [ ] «Ver» abre el panel lateral con ámbito, configuración, periodo, último número, siguiente, creado y modificado.
- [ ] Un 403 `ACTOR_SIN_ALCANCE` al crear o cambiar estado muestra su aviso y no cambia la lista.
- [ ] Verificado con el MCP Playwright en tema claro y oscuro y a 600 px (lista en vista de celular, panel a pantalla completa); consola sin errores; capturas de lista, alta y detalle.
- [ ] Colores solo por tokens (`--color-*` y tema M3); sin hex sueltos en los componentes nuevos.
- [ ] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md` y la estructura de libs Angular (un artefacto por archivo, `templateUrl` y `styleUrl`, pruebas junto al archivo).
- [ ] `npx nx run-many -t lint test -p correlativos plataforma-admin-cliente plataforma-admin` verde; `nx affected` verde en el CI del PR.

## Decisiones

- **Sí:** nombres de empresa, sucursal y unidad en la respuesta de la lista. Decisión del usuario. El detalle ya los calcula; unirlos en el front pediría tres listas paginadas más.
- **No:** cruzar ids en el front.
- **Sí:** código dentro de `admin-cliente`. Decisión del usuario. SEQ es transversal y no de FE; único consumidor hoy.
- **No:** lib nueva `series-ui`.
- **Sí:** casilla marcada por defecto para crear las series de notas con el mismo código, con tres `POST` en serie desde el front y el 409 de una nota tomado como «ya existía». Decisión del usuario. El alta de tenant no siembra notas y el spec 54 las va a necesitar; el spec 10 ya trata un 409 repetido como «ya creada».
- **No:** endpoint atómico en el back. Más horas para un caso que se repara creando la que falte.
- **No:** crear las notas siempre sin preguntar. Un cliente puede usar otra serie para sus notas (las notas aceptan F### o B###).
- **Sí:** las notas empiezan en 0 aunque la principal se migre con otro último número. El último número de una serie migrada es propio de ella; el de las notas se fija creándolas aparte.
- **Sí:** los nueve tipos en el alta, agrupados en «Comprobantes electrónicos» y «Otros», y el mismo grupo como filtro. Decisión del usuario. Son los que acepta la API.
- **Sí:** `aal2Guard` en la ruta. Decisión del usuario. Las cuatro rutas de `/v1/seq` exigen aal2, incluida la lista; mismo patrón que el emisor del spec 62.
- **Sí:** inactivar con `confirmarDestructiva` sin motivo y activar directo. Decisión del usuario. La API no recibe motivo y la auditoría registra quién y cuándo; inactivar corta la emisión, activar no rompe nada.
- **Sí:** detalle en panel lateral de solo lectura. Decisión del usuario. Da creado y modificado sin cargar la tabla.
- **Sí:** filtros de empresa, sucursal, tipo y estado en la API; grupo y texto en el cliente; sin paginación. Decisión del usuario. La API no pagina y un tenant tiene decenas de series.
- **Sí:** reglas de TR-RN-017 duplicadas en `utils/reglas-serie.ts` con los mismos textos del dominio. El front no importa libs de back (TR-RNF-024); el servidor sigue siendo la validación que vale y su 400 se pinta en el mismo campo.
- **Sí:** reinicio libre con defecto «Nunca» también en comprobantes. El spec 10 no lo restringe y este spec no cambia reglas del back.
- **No:** cambio de manifiesto. La opción `plat.configuracion.series` ya existe desde el spec 10.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| La lista muestra series de sucursales fuera del alcance del actor (el back lista todo el tenant) | Crear y cambiar estado sí verifican el alcance y responden 403 `ACTOR_SIN_ALCANCE`, que la UI informa. Filtrar la lista por alcance queda fuera de alcance. |
| Las reglas de TR-RN-017 del front se desalinean del dominio | Las pruebas de `reglas-serie.ts` usan los mismos casos y textos que `serie.spec.ts` del spec 10; el 400 del servidor se pinta igual. |
| Falla la creación de una nota tras crear la principal | El aviso dice qué quedó creado; la que falta se crea con el alta normal. No se deshace la principal. |
| El factor MFA vence con el panel de alta abierto | El step-up existente de `ErrorAdmin` reintenta sin cerrar el panel; se verifica con Playwright. |
| Otro frente en paralelo cambia `SerieDto` o la lectura de series | Se revisa contra `main` al implementar; el cambio solo suma campos. |

## Lo que **no** entra en este spec

- Editar o borrar series, ajustar el último número.
- Endpoint atómico para varias series.
- Parámetros (spec 61), bloques offline (spec 135).
- Validar la serie contra el establecimiento SUNAT.
- Filtrar la lista por el alcance del actor en el back.

Cada uno, si llega, va en su propio spec.
