# SPEC 61 — Parámetros: pantalla de parámetros con herencia por nivel, fijar y restablecer, y definiciones no editables

> **Status:** Implementado
> **Depends on:** SPEC 09, SPEC 17c, SPEC 15b, SPEC 15c, SPEC 15d
> **Date:** 2026-11-28
> **Objective:** Dar al administrador del cliente, en `admin-cliente`, la pantalla `/admin/parametros`: la lista de parámetros con su valor efectivo en la sucursal de la sesión y un panel lateral con los valores por nivel, fijar y restablecer. Además, marcar con `editable: false` las definiciones que el cliente no puede cambiar (UI de TR-RF-031 y TR-RF-033).

## Por qué existe este spec

Es la fila 61 de `docs/roadmap-specs.md` (deuda de D-05, R1). Su contexto es `docs/spec-context/tr-pendientes-base/README.md`, pendiente 3. El spec 09 dejó la pantalla fuera. El manifiesto PLAT ya tiene la opción `plat.configuracion.parametros` (`/admin/parametros`), pero no hay página: hoy un parámetro solo se cambia por la API.

Al redactar se encontró un riesgo. `plat.suscripcion.dias_gracia` se resuelve con el tenant del contexto (`apps/worker/src/vencimientos/dias-gracia.parametros.ts`), y con la pantalla el admin del cliente podría alargar su propio plazo de gracia. `plat.identidad.cuota_incluidas` dice «solo vale el valor por defecto», y `plat.suscripcion.dias_prueba` solo se lee al dar de alta el tenant. Por eso este spec suma un cambio chico en el back: el campo `editable` en la definición.

El roadmap lo dejó «por estimar». **Estimado: 7-8 h**, repartidas en 2 h de back (columna, función SQL, dominio, manifiesto) y 5-6 h de UI. Si pasa de 10 h, se recorta la vista de celular del panel, que queda como en series, y lo recortado pasa a un 61b.

Lo que hay en el código hoy (revisado al redactar):

- **`parametros`** (back, spec 09) tiene 4 rutas bajo `/v1/cfg/parametros`:
  - `GET` lista. Filtros `producto`, `q` y `obsoletos`. Trae el efectivo de la sucursal de `X-Sucursal-Id`.
  - `GET /{codigo}` devuelve la definición y los niveles con `entidad_nombre`, `modificado_por` (UUID), `modificado_en` y `fuera_de_alcance`.
  - `PUT /{codigo}/valores` fija un valor.
  - `DELETE /{codigo}/valores?confirmar=true` restablece y devuelve el efectivo del nivel.
  - Permisos: `plat.parametro.leer` y `plat.parametro.editar`, ninguno sensible, así que la pantalla no pide aal2.
- **Errores**: `PARAMETRO_NO_DEFINIDO` (404), `PARAMETRO_OBSOLETO` (409), `ALCANCE_NO_PERMITIDO` (400), `VALOR_INVALIDO` (400, mensajes en español de la tabla del spec 09), `AMBITO_INVALIDO` (400), `VALOR_NO_CONFIGURADO` (404), `ACTOR_SIN_ALCANCE` (403), `CONFIRMACION_REQUERIDA` (400), `NO_ENCONTRADO` (404) y `SOLICITUD_INVALIDA` (400).
- **`cfg.valor`** (`db/01c_cfg.sql`) resuelve en este orden: sucursal, empresa, tenant y defecto. Ignora los niveles más específicos que `alcance_maximo`.
- **Manifiesto PLAT `1.33.0`**, con 8 parámetros:
  - `minutos_inactividad`, `dias_gracia`, `dias_prueba`, `cuota_incluidas` (JSON) y `cuota_umbral_aviso`, todos hasta `TENANT`;
  - `sabado_habil` (booleano, hasta `SUCURSAL`);
  - `dias_aviso_certificado` (entero de 1 a 90);
  - `boleta_monto_identificacion` (hasta `EMPRESA`).
- **`shared/auth`**: `SesionService.sucursalId()` y `tiene(permiso)`. El contexto trae `sucursales` con `nombre`.
- **`shared/ui`**: `TablaComponent` (con `ColumnaTabla.movil`), `FiltrosComponent`, `ChipEstadoComponent`, `TonoEstado`, `EstadoVacioComponent`, `CargandoComponent`, `PanelLateralService`, `AvisosService` (`confirmarDestructiva`) y `MensajeValidacionPipe`.

## Requisitos que cubre

- **TR-RF-031** configurar valor por alcance (parte UI): elegir nivel y entidad, escribir el valor según el tipo y guardar.
- **TR-RF-033** ver la herencia y restablecer (parte UI): valores por nivel, origen del efectivo y restablecer con confirmación.
- **TR-RN-014**: el nivel se limita a `alcance_maximo`. El front no calcula la herencia: la muestra la API.
- **TR-RN-015**: tipo y esquema. En el front se valida solo el tipo y la sintaxis JSON; el esquema lo valida el servidor y su 400 sale bajo el campo.
- **TR-RNF-021**: confirmación explícita al restablecer.
- **TR-RNF-027**: un cliente se configura sin despliegue.
- Criterios GWT del SRS que se verifican también desde la UI: **TR-CA-080**, **TR-CA-081**, **TR-CA-082**, **TR-CA-086** y **TR-CA-087**. Los demás criterios de UI se proponen aquí.
- RNF heredados por `CLAUDE.md`: 001/002, 008, 010, 012, 024/119, 025 y 026.
- Historia del backlog: la parte de parámetros de **D-05** (R1, sin UI).

## Pantalla tipo

- **Lista** (pantalla tipo lista del canvas). Cambia en: no hay botón de alta, porque las definiciones vienen del manifiesto. La columna «Efectivo en <sucursal>» muestra el valor y un chip de origen. La acción por fila es «Configurar» o, sin permiso de edición o si no es editable, «Ver».
- **Panel lateral** (pantalla tipo formulario, dentro del panel). Cambia en: es de lectura y edición a la vez. Arriba muestra el efectivo, después la definición, luego los valores configurados por nivel y el formulario «Fijar un valor» al pie.
- Confirmación de restablecer con `AvisosService.confirmarDestructiva`.
- El panel no se encajaba del todo en las pantallas tipo, así que se diseñó primero en el canvas: página **«61 · Parámetros»** de «Vitrina · Diseño UI» (https://claude.ai/artifact/UGvcmiWUiBsMuWerqMiWxh). Tiene 8 artboards: lista, configurar, error de rango, 600 px, restablecer en oscuro, «Sin efecto» en oscuro, no editable y solo lectura a 600 px en oscuro.
- Se verifica en tema claro y oscuro y a 600 px de ancho.

## Alcance

**Entra:**

- **Back (`parametros`)**: columna `editable` en `cfg.parametro_def`, y `cfg.valor` ignora los valores de una definición no editable. `editable` viaja en el manifiesto, en el dominio y en las dos rutas `GET`. Fijar un no editable responde 409 `PARAMETRO_NO_EDITABLE`. Restablecerlo sí se permite.
- **Manifiesto PLAT `1.36.0`**: `editable: false` en `plat.identidad.cuota_incluidas`, `plat.suscripcion.dias_gracia` y `plat.suscripcion.dias_prueba`.
- **Ruta `/admin/parametros`** en `admin-cliente`, con `permisoGuard('plat.parametro.leer')`.
- **Lista** con estas columnas: descripción con el código debajo, tipo, «Se configura hasta», efectivo con chip de origen y acción. Filtros: producto, texto y «Mostrar retirados». Vista de celular. Sin paginación.
- **Panel lateral** con:
  - el efectivo en la sucursal de la sesión;
  - la definición (tipo, hasta, defecto y restricciones legibles);
  - los valores configurados por nivel, con entidad, valor y fecha;
  - el formulario «Fijar un valor»: nivel, entidad y valor según el tipo.
  - «Editar» en una fila llena el formulario. «Restablecer» pide confirmación destructiva.
- **Estados especiales**: un valor `fuera_de_alcance` sale con el chip «Sin efecto» y solo se puede restablecer. Un no editable se muestra en solo lectura. Con solo `plat.parametro.leer`, no hay acciones.

**No entra (specs futuros):**

- Historial de cambios con autor (TR-RF-034, `plat.parametro.historial`): spec 71.
- Nombre del autor en los niveles: hoy `modificado_por` es un UUID y solo se muestra la fecha.
- Formulario generado desde el esquema JSON: JSON se edita en un textarea.
- Ver el efectivo de otra sucursal o el árbol calculado de toda la herencia.
- Parámetros por unidad operativa (pendiente 23 de `tr-pendientes-base`).
- Configurar parámetros desde la consola de plataforma (`apps/plataforma`).
- Filtrar los niveles por el alcance del lector (riesgo aceptado en el spec 09).

## Base de código reutilizada

| Pieza | Qué se hace |
| --- | --- |
| API de parámetros (spec 09) | Se consume tal cual; las dos rutas `GET` suman `editable`. |
| `series-lista` + `serie-detalle` (spec 60) | Patrón de lista con panel lateral abierto desde la fila. |
| `plantillas-lista` (spec 47) | Patrón de `puedeEditar` con `SesionService.tiene`. |
| `EmpresasCliente`, `SucursalesCliente` | Opciones del selector de entidad del formulario. |
| `shared/ui` | Tabla, filtros, chips, vacío, cargando, panel lateral y avisos. |
| Canvas «61 · Parámetros» (`PAR-Parametros*.dc.html`) | Referencia visual; los datos del canvas son de ejemplo. |

## Modelo de datos

### Migración `db/02i_cfg_parametro_editable.sql`

```sql
ALTER TABLE cfg.parametro_def ADD COLUMN editable boolean NOT NULL DEFAULT true;

-- cfg.valor: misma firma y mismas reglas del spec 01c; los niveles solo cuentan si la definición es editable.
CREATE OR REPLACE FUNCTION cfg.valor(p_codigo varchar, p_tenant uuid, p_empresa uuid DEFAULT NULL, p_sucursal uuid DEFAULT NULL) ...
--   d suma def.editable; el CTE niveles suma `AND d.editable` al JOIN. Sin editable, cae siempre a DEFECTO.
```

- Inverso `db/rollback/02i_cfg_parametro_editable.sql`: vuelve a crear `cfg.valor` exactamente como en `01c_cfg.sql` y hace `DROP COLUMN editable`.
- Prueba `db/tests/02i_cfg_parametro_editable.test.sql`, con el rol `cfg_test_app`:
  - un valor de tenant en una definición `editable = false` resuelve `DEFECTO`;
  - con `editable = true`, resuelve `TENANT`;
  - `vt` sigue subiendo al fijar o borrar.
- No se borran filas existentes. Un valor guardado de un no editable queda sin efecto y se puede restablecer, con el mismo criterio que `fuera_de_alcance`.

### Back (`libs/plataforma/parametros`)

- `domain/definicion-parametro.ts`:
  - `crear` recibe `editable?: boolean` (defecto `true`);
  - `difiereDe` compara también `editable`;
  - el método nuevo `exigirEditable()` lanza `ParametroNoEditableError`.
- `domain/errores.ts`: `ParametroNoEditableError(codigo)`, con `code` `PARAMETRO_NO_EDITABLE`, HTTP 409 y el mensaje «Este parámetro lo fija la plataforma y no admite valores por cliente».
- `application/registrar-definiciones.ts`: lee `editable` del manifiesto. Si viene y no es booleano, el detalle es `parametros[i].editable: debe ser true o false`.
- `application/fijar-valor.ts`: después de rechazar un obsoleto, llama a `exigirEditable()`. `restablecer-valor.ts` no cambia.
- `application/consultar-niveles.ts`: `fueraDeAlcance` vale `true` también si la definición no es editable.
- `infrastructure/typeorm/entidades.ts` y `mapeo.ts`: suman la columna `editable`.
- `interface/parametros.controller.ts`: `editable` en `DefinicionDto`, con OpenAPI, y el código 409 en la ruta `PUT`. El filtro de errores mapea `PARAMETRO_NO_EDITABLE` a 409.
- Formato del manifiesto: `{ "codigo": "...", ..., "editable": false }`; sin la clave, la definición es editable.
- Manifiesto PLAT `1.36.0`: `"editable": false` en los tres códigos. Las descripciones no cambian, salvo `cuota_incluidas`, que pierde «(solo vale el valor por defecto)» porque ahora lo dice el campo.

### Front (`libs/plataforma/admin-cliente/src/lib/`)

`models/parametro.ts`:

```ts
export type TipoParametro = 'TEXTO' | 'NUMERO' | 'BOOLEANO' | 'JSON';
export type AlcanceParametro = 'TENANT' | 'EMPRESA' | 'SUCURSAL';
export type OrigenValor = AlcanceParametro | 'DEFECTO';
export const ALCANCES_EN_ORDEN: readonly AlcanceParametro[] = ['TENANT', 'EMPRESA', 'SUCURSAL'];

export interface Parametro {
  codigo: string; productoCodigo: string; descripcion: string;
  tipo: TipoParametro; alcanceMaximo: AlcanceParametro;
  valorDefecto: unknown; esquema: object | null; obsoleto: boolean; editable: boolean;
  efectivo: { valor: unknown; origen: OrigenValor };
}

export interface NivelParametro {
  alcance: AlcanceParametro; empresaId: string | null; sucursalId: string | null;
  entidadNombre: string | null; valor: unknown; modificadoEn: string; fueraDeAlcance: boolean;
}

export interface DetalleParametro { definicion: Omit<Parametro, 'efectivo'>; niveles: NivelParametro[] }
export interface FiltroParametros { producto?: string; q?: string; obsoletos?: boolean }
export interface NuevoValor { alcance: AlcanceParametro; empresaId: string | null; sucursalId: string | null; valor: unknown }
```

- El mapeo de snake_case a camelCase va en el mismo archivo. `modificado_por` no se mapea, porque no se muestra.
- `models/permisos-parametros.ts`: `PERMISOS_PARAMETROS = { leer: 'plat.parametro.leer', editar: 'plat.parametro.editar' }`.
- `models/tonos-parametro.ts`: `DEFECTO` en tono `neutro`, `TENANT` y `EMPRESA` en `info`, `SUCURSAL` en `exito`. «Sin efecto» va en `advertencia` y «Solo lectura» en `neutro`.
- `models/mensajes-parametros.ts` reúne las etiquetas y textos de la UI:
  - tipos: «Texto», «Número», «Sí / No» y «JSON»;
  - niveles: «Tenant», «Empresa» y «Sucursal»; origen «Por defecto»;
  - avisos y textos de ayuda.
- `utils/valor-parametro.ts` (funciones puras con pruebas):
  - `valorLegible(tipo, valor)`: «Sí» o «No»; número con formato es-PE; texto tal cual; JSON compacto.
  - `restriccionesLegibles(tipo, esquema)`: «Número entero entre 1 y 90», «Número mayor o igual a 0», «Uno de: a, b, c», «Sin restricciones». Para JSON, «Campos: BASICO, PRO, EMPRESA».
  - `leerValor(tipo, texto)`: convierte lo escrito al tipo, o devuelve el error «Se esperaba un número» o «El JSON no es válido: <posición>». No valida el esquema.
  - `nivelesPermitidos(alcanceMaximo)`: los alcances de `ALCANCES_EN_ORDEN` hasta el máximo.
- `services/parametros.cliente.ts`: `listar(filtro)`, `consultar(codigo)`, `fijar(codigo, nuevo)` y `restablecer(codigo, nivel)`. Los errores salen como `ErrorAdmin`.
- `pages/parametros-lista/` (`.page.ts`, `.page.html` y `.page.css` solo si hace falta).
- `components/parametro-panel/`: el contenido del panel lateral (efectivo, definición y niveles).
- `components/parametro-formulario/`: el formulario «Fijar un valor», dentro del panel.
- Ruta en `admin-cliente.routes.ts`: `parametros` con `canMatch: [permisoGuard(PERMISOS_PARAMETROS.leer)]` y `loadComponent` de `ParametrosListaPage`. Sin `aal2Guard`.

### Comportamiento de la lista

| Situación | Qué pasa |
| --- | --- |
| Carga | Se muestra `vit-cargando` y se llama a `listar` con los filtros. Sin parámetros, `vit-estado-vacio` dice «Aún no hay parámetros». Con filtros y sin resultados, dice «Ningún parámetro coincide con los filtros». |
| Filtros | Producto (los `producto_codigo` presentes; «Plataforma» para `PLAT`), texto (`q`) y «Mostrar retirados» (`obsoletos`). Los tres van a la API. |
| Encabezado del efectivo | «Efectivo en <nombre de la sucursal de la sesión>», con el nombre tomado de `SesionService`. Sin sucursal en la sesión, dice «Efectivo». |
| Fila retirada | Lleva el chip «Retirado» en tono `advertencia` junto a la descripción. |
| Fila no editable | Lleva el chip «Solo lectura» con el ícono `lock`. |
| Acción | «Configurar» si hay `plat.parametro.editar`, el parámetro es editable y no está retirado. Si no, «Ver». Las dos abren el panel. |
| Vista de celular | Descripción, código, valor con su chip de origen y un botón de ícono. |

### Comportamiento del panel

| Situación | Qué pasa |
| --- | --- |
| Abrir | Abre `PanelLateralService` y llama a `consultar(codigo)`. El efectivo sale de la fila de la lista, así no hace falta otra llamada. Un 404 muestra el aviso «El parámetro ya no existe», cierra el panel y recarga la lista. |
| Definición | Tipo, «Se configura hasta», defecto (con `valorLegible`) y restricciones (con `restriccionesLegibles`). En JSON, el defecto sale formateado en un bloque mono. |
| Valores configurados | Una fila por nivel, ordenadas tenant → empresa → sucursal, con alcance, entidad (`entidadNombre`; en el nivel tenant viene `null` y se muestra «Todo el tenant», porque el contexto de sesión no trae el nombre del tenant), valor y «Modificado el dd/mm/aa hh:mm» en hora de Perú. Sin niveles, dice «Ninguno: se usa el de por defecto». |
| Fila `fuera_de_alcance` | El valor sale tachado, con el chip «Sin efecto» y la nota «Ya no aplica: este parámetro se configura hasta <máximo>. Restablécelo para limpiarlo». Solo tiene «Restablecer». Si el no editable es el motivo, la nota dice «La plataforma fija este parámetro. Restablécelo para limpiarlo». |
| No editable | Franja `neutro`: «La plataforma fija este parámetro; solo cuenta el valor por defecto». Sin formulario. Si tiene filas viejas, solo «Restablecer». |
| Solo `plat.parametro.leer` | Sin formulario, sin botones en las filas y con «Ver» en la lista. |
| Retirado | Sin formulario, porque fijar responde 409. Sí tiene «Restablecer». |

### Comportamiento del formulario «Fijar un valor»

| Campo | Regla |
| --- | --- |
| Nivel | Selector con `nivelesPermitidos(alcanceMaximo)`, que nunca ofrece un nivel mayor (TR-CA-081). Por defecto, el más específico permitido. |
| Empresa | Solo con el nivel Empresa. Empresas activas. Por defecto, la de la sucursal de la sesión. |
| Sucursal | Solo con el nivel Sucursal. Sucursales activas de todas las empresas, con la empresa como texto secundario. Por defecto, la de la sesión. |
| Valor `BOOLEANO` | Interruptor (`role="switch"`) con la descripción como etiqueta. |
| Valor `NUMERO` | Input con `inputmode="decimal"`. `leerValor` muestra el error al perder el foco. Ayuda: las restricciones. |
| Valor `TEXTO` | Input. Ayuda: las restricciones. |
| Valor `JSON` | Textarea mono de 6 filas. `leerValor` revisa la sintaxis al perder el foco. |
| Valor inicial | Si ya hay valor en el nivel y la entidad elegidos, ese valor. Si no, el efectivo. |
| «Editar» en una fila | Llena nivel, entidad y valor con esa fila, marca la fila como `editando` y cambia el título a «Editar el valor de <entidad>». |
| «Limpiar» | Vuelve el formulario a su estado inicial. |

| Situación | Qué pasa |
| --- | --- |
| Guardar | Se deshabilita mientras hay un error local. Hace `PUT` con `alcance`, `empresa_id` o `sucursal_id`, y `valor`. |
| 200 `cambiado: true` | Aviso de éxito «Valor guardado en <entidad>». Recarga el panel (`consultar`) y la lista, porque el efectivo puede cambiar. El panel sigue abierto. |
| 200 `cambiado: false` | Aviso «El valor ya era ese; no hubo cambios». Sin recarga. |
| 400 `VALOR_INVALIDO` | El mensaje del servidor sale bajo el campo Valor; por ejemplo, «El valor debe estar entre 1 y 90» (TR-CA-082). |
| 400 `ALCANCE_NO_PERMITIDO` o `AMBITO_INVALIDO` | El mensaje sale bajo el campo Nivel. |
| 403 `ACTOR_SIN_ALCANCE` | Aviso de error: «No tienes alcance sobre ese nivel». El panel sigue abierto con los datos. |
| 409 `PARAMETRO_OBSOLETO` o `PARAMETRO_NO_EDITABLE` | Aviso con el mensaje. Recarga el panel, que queda sin formulario. |
| 404 `NO_ENCONTRADO` | La empresa o sucursal ya no existe. Aviso, y recarga las opciones del selector. |

### Restablecer

| Situación | Qué pasa |
| --- | --- |
| Pulsar «Restablecer» en una fila | `confirmarDestructiva` con el título «¿Restablecer el valor de <entidad>?». El texto dice: «Se borra el valor <valor> de <nivel en minúscula> <entidad>. <entidad> vuelve a heredar el valor de su nivel superior o el de por defecto». El botón dice «Restablecer» y usa `vit-destructivo`. |
| Confirmar | `DELETE` con `confirmar=true`. El 200 muestra el aviso «<entidad> ahora usa <valor legible> (<origen>)» con el efectivo de la respuesta (TR-CA-086 y TR-CA-087). Después recarga el panel y la lista. |
| 404 `VALOR_NO_CONFIGURADO` | Otra persona ya lo borró. Aviso informativo y recarga del panel. |
| 403 `ACTOR_SIN_ALCANCE` | Aviso de error. La fila no cambia. |

## Plan de implementación

1. **Migración.** `02i_cfg_parametro_editable.sql`, su inverso y su prueba SQL. Verificar con PGlite en local (memoria `pglite-verificacion-local`) y con `db:up`, `db:down` y `db:up` en CI. Las definiciones existentes quedan como editables, así que nada cambia.
2. **Dominio y casos de uso.**
   - `editable` en `DefinicionParametro`, `ParametroNoEditableError`, `RegistrarDefiniciones`, `FijarValor`, `ConsultarNiveles`, la entidad ORM y el mapeo.
   - Pruebas de dominio y de aplicación:
     - fijar un no editable da 409 y no escribe ni publica;
     - restablecerlo funciona;
     - `editable` no booleano rechaza el manifiesto;
     - pasar de `true` a `false` cuenta como «actualizada»;
     - repetir el registro da 0 cambios;
     - un nivel de un no editable sale con `fueraDeAlcance`.
3. **HTTP y manifiesto.** `editable` en `DefinicionDto` y el 409 en OpenAPI. Manifiesto PLAT `1.36.0`. Pruebas supertest: las dos rutas `GET` traen `editable`, y `PUT` sobre `plat.suscripcion.dias_gracia` responde 409 `PARAMETRO_NO_EDITABLE`. `ResolverParametro` sobre un no editable con valor de tenant devuelve `DEFECTO`; esa prueba de integración corre en CI.
4. **Modelos, utilidades y cliente del front.** `parametro.ts`, permisos, tonos, mensajes, `valor-parametro.ts` y `parametros.cliente.ts`, con pruebas:
   - mapeo;
   - `valorLegible` por tipo;
   - `restriccionesLegibles` con cada palabra clave del subconjunto del spec 09;
   - `leerValor` con número inválido, JSON roto y booleano;
   - `nivelesPermitidos` hasta Empresa no incluye Sucursal.
5. **Lista y ruta.** `parametros-lista`, con filtros, chips, columna del efectivo con el nombre de la sucursal, vista de celular, vacío y ruta `parametros` con `permisoGuard`. Pruebas de la página con dobles: los filtros van a la API, «Configurar» o «Ver» según el permiso y `editable`, y el vacío.
6. **Panel y restablecer.** `parametro-panel` con la definición, los niveles, «Sin efecto», el no editable y el modo solo lectura. Restablecer con `confirmarDestructiva` y el aviso del efectivo nuevo. Pruebas: fila fuera de alcance solo con «Restablecer», sin formulario cuando no es editable o está retirado, y 404 `VALOR_NO_CONFIGURADO`.
7. **Formulario.** `parametro-formulario` con las reglas de la tabla, «Editar» que llena el formulario y el mapeo de errores a campos. Pruebas:
   - el nivel no ofrece Sucursal con máximo Empresa;
   - 120 en un rango de 1 a 90 muestra el mensaje del 400 bajo Valor;
   - `cambiado: false` no recarga;
   - JSON roto no deja guardar;
   - el booleano envía `true` o `false`, no texto.
8. **Cierre.**
   - `code-simplifier` sobre los archivos tocados.
   - Verificación con el MCP Playwright: criterios de UI, tema claro y oscuro, 600 px, consola sin errores y capturas de la lista, el panel y la confirmación.
   - `pnpm db:up:remoto` y `pnpm manifiesto:aplicar:remoto` del PLAT `1.36.0`.
   - Humo contra dev: fijar `plat.calendario.sabado_habil` en una sucursal de prueba, ver el efectivo con origen Sucursal, restablecer y ver el efectivo heredado; y comprobar que `dias_gracia` sale en solo lectura. Los valores de prueba se restablecen; `cfg.parametro_valor` sí admite borrado.
   - `npx nx run-many -t lint test -p parametros api plataforma-admin-cliente plataforma-admin`.

## Criterios de aceptación

**Back:**

- [ ] `02i_cfg_parametro_editable.sql` suma `editable boolean NOT NULL DEFAULT true`. Su inverso deja `cfg.valor` igual que en `01c` y `db:up && db:down && db:up` termina con 0 en CI.
- [ ] Con un valor de tenant en una definición `editable = false`, `cfg.valor` y `ParametroPort` devuelven el defecto con origen `DEFECTO`.
- [ ] `PUT /v1/cfg/parametros/plat.suscripcion.dias_gracia/valores` responde 409 `PARAMETRO_NO_EDITABLE`, y no escribe fila ni evento.
- [ ] `DELETE` sobre un nivel guardado de un no editable responde 200 y publica `parametro.cambiado` con `restablecido: true`.
- [ ] `GET /v1/cfg/parametros` y `GET /v1/cfg/parametros/{codigo}` traen `editable`, con OpenAPI actualizado, y los niveles de un no editable salen con `fuera_de_alcance: true`.
- [ ] Un manifiesto con `"editable": "no"` sale con código 1 y el detalle `parametros[i].editable: debe ser true o false`. Aplicar dos veces el PLAT `1.36.0` da 0 cambios la segunda vez.
- [ ] En dev, el PLAT `1.36.0` figura en `seg.manifiesto_aplicado`, y `cuota_incluidas`, `dias_gracia` y `dias_prueba` tienen `editable = false`.

**UI:**

- [ ] Con `plat.parametro.leer`, el menú «Configuración» muestra «Parámetros» y lleva a `/admin/parametros`. Sin el permiso, la opción no aparece y la ruta no carga. La ruta no pide MFA.
- [ ] La lista muestra descripción, código, tipo, «Se configura hasta» y el efectivo con chip de origen. El encabezado dice «Efectivo en <sucursal de la sesión>».
- [ ] Los filtros de producto, texto y «Mostrar retirados» viajan como `producto`, `q` y `obsoletos`. Un retirado lleva el chip «Retirado».
- [ ] TR-CA-080 desde la UI, con el mismo caso sobre `plat.calendario.sabado_habil`, porque REST no está en dev: con «No» en el tenant, fijar «Sí» en una sucursal deja esa fila en el panel. Con la sesión en esa sucursal, la lista muestra «Sí» con origen Sucursal; con la sesión en otra, «No» con origen Tenant.
- [ ] TR-CA-081 desde la UI: en un parámetro que se configura hasta Empresa, el selector de nivel no ofrece Sucursal.
- [ ] TR-CA-082 desde la UI: fijar 120 en `plat.fe.dias_aviso_certificado` muestra «El valor debe estar entre 1 y 90» bajo el campo Valor, y el panel sigue abierto.
- [ ] Un booleano se edita con un interruptor y se guarda como `true` o `false`. Un JSON con sintaxis rota muestra el error local y «Guardar valor» queda deshabilitado.
- [ ] «Editar» en una fila llena nivel, entidad y valor, y cambia el título del formulario.
- [ ] TR-CA-086 y TR-CA-087 desde la UI: restablecer pide confirmación destructiva. Al confirmar, el aviso dice el efectivo nuevo con su origen, y el panel y la lista se recargan.
- [ ] Un nivel `fuera_de_alcance` sale tachado, con el chip «Sin efecto» y la nota. Solo tiene «Restablecer».
- [ ] `plat.suscripcion.dias_gracia` sale en la lista con «Solo lectura» y «Ver». Su panel muestra la franja y no tiene formulario.
- [ ] Con solo `plat.parametro.leer`, el panel no muestra ni formulario ni botones de fila.
- [ ] Un 403 `ACTOR_SIN_ALCANCE` al fijar o restablecer muestra su aviso y no cambia nada.
- [ ] Verificado con el MCP Playwright en tema claro y oscuro y a 600 px (vista de celular de la lista y panel a pantalla completa). La consola queda sin errores. Hay capturas de la lista, el panel, el error de rango y la confirmación.
- [ ] Los colores salen solo de tokens (`--color-*` y el tema M3), sin hex sueltos en los componentes nuevos.

**Calidad:**

- [ ] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md` y la estructura de libs Angular: un artefacto por archivo, `templateUrl` y `styleUrl`, y las pruebas junto a su archivo.
- [ ] La cobertura de líneas de `parametros/src/domain/**` sigue en 70 % o más.
- [ ] `npx nx run-many -t lint test -p parametros api plataforma-admin-cliente plataforma-admin` en verde, y `nx affected` en verde en el CI del PR.

## Decisiones

- **Sí:** el panel lateral reúne la herencia, el formulario y restablecer. Lo decidió el usuario. Es el mismo patrón que series (spec 60).
- **No:** una página `/admin/parametros/:codigo` ni filas expandibles. La página suma una ruta y horas. La fila expandible se ve mal a 600 px.
- **Sí:** el formulario «Fijar un valor» va al pie del panel, y «Editar» en una fila lo llena. Lo decidió el usuario.
- **No:** edición en la fila ni un segundo panel apilado.
- **Sí:** el panel muestra solo el efectivo de la sucursal de la sesión, el mismo que trae la lista. Lo decidió el usuario. No se calcula la herencia en el front: TR-RN-014 vive solo en `cfg.valor`.
- **No:** un selector «Ver efectivo en…» ni un árbol calculado en el front.
- **Sí:** JSON se edita en un textarea con validación de sintaxis local; el esquema lo valida el servidor. Lo decidió el usuario.
- **No:** un formulario generado desde el esquema. Suma 2 a 3 h para un solo parámetro JSON, que además no es editable.
- **Sí:** solo se valida el tipo en el front. El esquema se muestra como texto de ayuda y su 400 sale bajo el campo. Así no se duplica el subconjunto de Ajv del back (TR-RNF-024).
- **Sí:** los niveles muestran solo la fecha de modificación. Lo decidió el usuario. El autor llega con el historial del spec 71.
- **No:** sumar `modificado_por_nombre` al `GET` en este spec.
- **Sí:** el campo `editable` en la definición (manifiesto, `cfg.parametro_def` y la API), con 409 `PARAMETRO_NO_EDITABLE` al fijar. Lo decidió el usuario. Es la única forma de que la regla «solo vale el defecto» la cumpla el back y no una lista de códigos en el front.
- **No:** dejarlo como está, ni ocultar códigos desde el front.
- **Sí:** `editable: false` en `cuota_incluidas`, `dias_gracia` y `dias_prueba`. Lo decidió el usuario. `dias_gracia` dejaría que un tenant alargue su propia gracia, y `dias_prueba` solo se lee al dar de alta el tenant.
- **Sí:** `cfg.valor` ignora los valores de un no editable. Así un valor que ya estaba guardado deja de tener efecto, sin borrar datos del cliente desde un manifiesto. Es el mismo criterio que bajar `alcance_maximo` en el spec 09.
- **Sí:** un no editable se puede restablecer. Sirve para limpiar las filas viejas.
- **Sí:** restablecer usa `confirmarDestructiva`. Lo decidió el usuario. Cambia en el texto: no dice qué valor se va a heredar, porque saberlo obligaría a calcular la herencia en el front. Lo dice el aviso posterior, con el efectivo que devuelve el `DELETE`.
- **Sí:** un valor `fuera_de_alcance` sale con el chip «Sin efecto» y solo con «Restablecer». Lo decidió el usuario.
- **No:** ocultarlo. El cliente no se enteraría de una fila que el back guarda e ignora.
- **Sí:** la ruta sin `aal2Guard`. `plat.parametro.leer` y `plat.parametro.editar` no son sensibles (spec 09).
- **Sí:** el código vive en `admin-cliente`, como series. CFG es transversal y este es su único consumidor hoy.
- **No:** una lib nueva `parametros-ui`.
- **Sí:** el panel no usa `vit-grupo-plegable`. La regla de `CLAUDE.md` habla de páginas con tres o más secciones. El panel tiene bloques cortos que se leen en orden, y el formulario es lo que el usuario busca primero.
- **Sí:** sin paginación. Un tenant ve decenas de parámetros y la API no pagina.
- **Sí:** el selector de sucursal del formulario lista las de todas las empresas. El back valida el alcance del actor y su 403 se informa. Filtrar por alcance en el front duplicaría `actorCubre`.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Un tenant ya tiene valores guardados de `dias_gracia` en dev | `cfg.valor` los ignora desde la migración, y el panel los muestra «Sin efecto» para restablecerlos. Antes del humo se revisa en dev con el MCP (`SELECT` en `cfg.parametro_valor` por código). |
| La migración cambia `cfg.valor`, que usan todos los consumidores (`ParametroPort`) | Mantiene la misma firma. La prueba SQL repite los casos de herencia del `01c`, más el no editable. El inverso deja la función exacta del `01c`. |
| La caché de `ResolverParametro` sirve un valor viejo de un no editable | Aplicar el manifiesto con cambios sube `vd`, y eso invalida todas las claves (spec 09). |
| Las restricciones legibles del front no coinciden con el esquema | `restriccionesLegibles` solo traduce las palabras clave del subconjunto del spec 09. Una clave desconocida muestra «Ver restricciones en la API» y la validación real es la del servidor. |
| El admin de sucursal ve niveles de otras sucursales | Es de solo lectura, dentro del mismo tenant. Ya se aceptó en el spec 09. Fijar y restablecer verifican el alcance. |
| Otro frente cambia el manifiesto PLAT a la vez (versión `1.34.0` ocupada) | Al implementar se revisa la versión contra `main` y se usa la siguiente libre. |

## Lo que **no** entra en este spec

- Historial de cambios y autor de cada nivel (spec 71).
- Formulario generado desde el esquema JSON.
- Efectivo de otra sucursal o el árbol de herencia calculado.
- Parámetros por unidad operativa.
- Configurar parámetros desde la consola de plataforma.
- Filtrar los niveles por el alcance del lector.

Cada uno, si llega, va en su propio spec.
