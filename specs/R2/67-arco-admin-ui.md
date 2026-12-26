# SPEC 67 — Auditoría: bandeja de solicitudes ARCO en admin-cliente, con registro, plazo en días hábiles, aportes legibles y pasos de atención

> **Status:** Implementado
> **Depends on:** SPEC 64, SPEC 65, SPEC 36, SPEC 17c, SPEC 20c, SPEC 15, SPEC 15b, SPEC 15c, SPEC 15d, SPEC 15e
> **Date:** 2026-12-20
> **Objective:** Dar al responsable de datos del tenant, en la lib nueva `arco-ui` de `admin-cliente`, la bandeja de solicitudes ARCO con su plazo en días hábiles, el registro con documento de identidad y un detalle desde el que inicia la atención, revisa los aportes de cada sistema, decide, prorroga, marca la ejecución, responde y descarga el compilado, sobre la API de los specs 64 y 65 (UI de TR-RF-088 y TR-RF-089).

## Por qué existe este spec

Fila 67 de `docs/roadmap-specs.md` (R2-17, parte «c» de ARCO). Contexto en `docs/spec-context/tr-aud-arco/arco-registro-atencion.md`. El 64 dejó el registro, la lista y el detalle; el 65, la atención completa y el cumplimiento mensual. Hoy no hay pantalla: el responsable no puede usar nada de eso.

Estimado: 9,5 a 10 h (1 h back y manifiesto, 1 h lib y cliente, 1,5 h bandeja, 2 h registro con documento, 2 h detalle y aportes, 2 h acciones, 1 h verificación y cierre).

Lo que hay en el código hoy (revisado al redactar):

- `libs/plataforma/auditoria/src/interface/arco.controller.ts` y `arco.http.ts` (64, 65):
  - `POST /v1/aud/arco` con `plat.arco.registrar`: `id` (lo genera el cliente), `derecho`, `descripcion`, `canal`, `recibida_en`, `titular { tipo_documento, numero_documento, nombre, correo }` y `documento_archivo_id`.
  - Con `plat.arco.atender`: `GET /` (filtros `estado`, `derecho`, `vencidas`; filas con `numero`, `derecho`, `canal`, `estado`, `recibida_en`, `plazo_dias_habiles`, `vence_en`, `dias_habiles_restantes`, `vencida`), `GET /:id` (titular, documento, alertas, decisión, fundamento, prórroga, ejecución, respuesta, `compilado_archivo_id`, `aportes [{ aportante, estado, aportado_en, intentos }]`, `version`), `POST /:id/atencion`, `/decision`, `/ejecucion`, `/prorroga`, `/respuesta` y `GET /cumplimiento`.
  - Los dos permisos son sensibles: toda la API exige aal2.
- Los datos de cada aporte están en `aud.aporte_arco.datos` (`jsonb`), pero el detalle no los devuelve.
  - Aportante `PER`: datos de la persona, roles, `contactos [{ tipo, valor, principal }]`, `direcciones […]` y `consentimientos [{ finalidad, version_texto, canal, otorgado_en }]`.
  - Aportante `AUD`: `{ desde, hasta, accesos [{ fecha, recurso_tipo, recurso_id, finalidad }], truncado }`.
- Categoría ARC `DOCUMENTO_IDENTIDAD` (64) para `entidadTipo = 'aud.solicitud_arco'`; el autorizador deja subir con `plat.arco.registrar` si la solicitud no existe y leer con `plat.arco.atender`. `vit-archivo-carga` (36) recibe `categoria`, `entidadTipo` y `entidadId` y emite `disponible`.
- `admin-cliente` carga las libs feature por `loadChildren` (`fe`, `sitio`, `paginas`). El manifiesto (1.50.0) no tiene opción de menú para ARCO.
- Rol `PLAT_RESPONSABLE_DATOS` (64) con los dos permisos y los de archivos.

## Alcance

**Entra:**

- **Lib nueva** `libs/plataforma/arco-ui` (`type:feature`, `scope:plataforma`), con la estructura de libs Angular de `CLAUDE.md`, cargada en `admin-cliente` en `admin/arco` con `aal2Guard`. La bandeja y el detalle piden `plat.arco.atender`; el botón y la ruta de registro, `plat.arco.registrar`.
- **Opción de menú** `plat.seguridad.arco` («Solicitudes ARCO», icono `privacy_tip`, padre `plat.seguridad`, orden 8, ruta `/admin/arco`, permiso `plat.arco.atender`) en el manifiesto, versión siguiente.
- **Bandeja** (pantalla tipo «lista»): número, derecho, titular (nombre y documento), canal, estado, fecha de recepción, plazo y vencimiento. Filtros por estado, derecho y «solo vencidas». Paginada. Por defecto, las abiertas (`REGISTRADA`, `EN_ATENCION`, `EN_EJECUCION`) ordenadas por `vence_en`. Botón «Registrar solicitud».
- **Chip de plazo** (`chip-plazo-arco`) con el dato de la API: «Quedan N días hábiles» en tono `info`; `advertencia` desde el 50 % del plazo consumido; `error` desde el 80 % y «Vencida» después. Abiertas solo; en las respondidas, «En plazo» o «Fuera de plazo» según `respondida_en <= vence_en`. Prorrogada suma la marca «Prorrogada».
- **Registro** en página propia `admin/arco/nueva` (pantalla tipo «formulario»: tiene un archivo que subir y no cabe cómodo en el panel lateral):
  1. Al abrir se genera el `id` de la solicitud (UUID v4 en el navegador).
  2. Datos: derecho, canal (`PRESENCIAL` o `CORREO`), fecha de recepción (por defecto hoy en hora de Perú, no futura), descripción (10 a 2000), titular (tipo y número de documento, nombre y correo; correo obligatorio en canal `CORREO`).
  3. Documento de identidad con `vit-archivo-carga` (categoría `DOCUMENTO_IDENTIDAD`, entidad `aud.solicitud_arco` y el `id`). «Registrar» queda deshabilitado hasta que el archivo esté `DISPONIBLE`.
  4. Al registrar, aviso de éxito con número y vencimiento, y se va al detalle.
  - Salir con cambios pide confirmación (`cambiosSinGuardarGuard`). Un 409 por el mismo id con otros datos muestra el error y deja corregir.
- **Detalle** (pantalla tipo «detalle») con `vit-grupo-plegable`:
  - Encabezado: número, derecho, estado, chip de plazo y las acciones que admite el estado.
  - «Solicitud»: canal, recepción, descripción, plazo, vencimiento (y el original si se prorrogó) y alertas emitidas.
  - «Titular»: nombre, documento, correo, enlace a la ficha de la persona si hay `persona_titular_id` y descarga del documento de identidad.
  - «Aportes»: una `vit-seccion-plegable` anidada por aportante con chip de estado (`PENDIENTE`, `APORTADO`, `SIN_DATOS`, `ERROR`), fecha e intentos, y sus datos legibles (ver abajo).
  - «Decisión y respuesta»: decisión, fundamento, prórroga con justificación, ejecución, `respondida_en` y descarga del compilado.
  - Se expande la sección del paso pendiente: «Solicitud» en `REGISTRADA`, «Aportes» en `EN_ATENCION` sin decisión, «Decisión y respuesta» después.
- **Aportes legibles** (componente `vista-datos-aporte`): un renderizador genérico del JSON sin pantalla por aportante.
  - Objeto: lista de campo y valor, con la clave pasada a etiqueta («version_texto» → «Versión texto»).
  - Lista de objetos: `vit-tabla` con una columna por clave.
  - Lista vacía: «Sin registros».
  - Fechas ISO: en hora de Perú.
  - `truncado: true` del aportante `AUD`: aviso «Se muestran los últimos 5 000 accesos».
  - Sirve igual para los aportantes de productos que lleguen después.
- **Acciones** con sus formularios en el panel lateral (`PanelLateralService`) y confirmación explícita donde la decisión no se deshace (TR-RNF-021):

  | Acción | Cuándo se ve | Formulario |
  | --- | --- | --- |
  | Iniciar atención | `REGISTRADA` | Confirmación; recolecta los aportes |
  | Reintentar aportes | `EN_ATENCION` con algún aporte en `ERROR` | Confirmación |
  | Decidir | `EN_ATENCION` sin decisión | Decisión (`PROCEDE`, `PROCEDE_PARCIAL`, `IMPROCEDENTE`) y fundamento (20 a 2000). Con un aporte en `ERROR` solo se ofrece `PROCEDE_PARCIAL` o `IMPROCEDENTE`. `IMPROCEDENTE` avisa que responde al titular en el mismo paso |
  | Prorrogar | Abierta, no vencida y sin prórroga | Justificación (20 a 2000); muestra el vencimiento nuevo después de guardar |
  | Marcar ejecutada | `EN_EJECUCION` sin ejecución, derecho `RECTIFICACION` u `OPOSICION` | Confirmación «Confirmo que el cambio se hizo en los sistemas» |
  | Responder | `EN_ATENCION` con decisión en `ACCESO`, o `EN_EJECUCION` ya ejecutada | Confirmación; avisa si el titular no tiene correo y el compilado se entrega a mano |
  | Descargar compilado | `compilado_archivo_id` presente | Descarga por ARC (auditada) |

  La ejecución de una `CANCELACION` no se ofrece aquí: es el spec 68 (back) y el 68b (botón).
- **Back**, dos cambios detrás de `plat.arco.atender` con aal2, sin tocar eventos ni logs:
  - `AporteArcoDto` suma `datos` (objeto o nulo) en el detalle de `GET /v1/aud/arco/:id`. No entra en la lista.
  - La fila de `GET /v1/aud/arco` suma `titular { tipo_documento, numero_documento, nombre }` (sin correo), `prorrogada` y `respondida_en`, y la consulta acepta `abiertas=true|false`. Con `abiertas=true` ordena por `vence_en` ascendente; si no, sigue por `creado_en` descendente. Decisión del usuario al implementar: la bandeja pide titular, abiertas por defecto ordenadas por vencimiento y el chip de las respondidas, y la lista no los daba.
- **Errores**: 409 por `version` o transición avisa «La solicitud cambió» y recarga; 422 marca el campo; 403 va a la página de sin permiso.
- **Diseño UI**: parte de las pantallas tipo «lista», «detalle» y «formulario» del canvas «Vitrina · Diseño UI», sin páginas nuevas en el canvas. Cambia en el chip de plazo y en la vista genérica de aportes. Se verifica en tema claro y oscuro y a 600 px (`ColumnaTabla.movil`: número, titular, estado y plazo).

**No entra (specs futuros):**

- Tabla de cumplimiento mensual (`GET /v1/aud/arco/cumplimiento`): spec aparte (67b) o reportes (TR-REP). Decisión del usuario.
- Ejecución de la cancelación y su botón: specs 68 y 68b.
- Presentación por el titular desde el portal (TR-POR, R3-07).
- Pantallas específicas por aportante, o editar los datos del titular después de registrar.
- Diseño en el canvas.

## Base de código reutilizada

| Pieza | Qué se hace |
| --- | --- |
| `comprobantes-ui` (58, 58b, 62) | Patrón de lib feature cargada por `loadChildren` en `admin-cliente`, lista con filtros y detalle con acciones en el panel lateral. |
| `vit-archivo-carga` (36) | Documento de identidad en el registro. |
| Descarga de `archivos-ui` (36) | Documento de identidad y compilado. |
| `admin-cliente` `auditoria-detalle` (20c) | Lista de campo y valor en el detalle. |
| `shared/ui` (15, 15b-e) | Tabla, chips, filtros, vacío, carga, acciones de formulario, panel lateral, avisos, secciones plegables y `cambiosSinGuardarGuard`. |
| `aal2Guard`, `permisoGuard`, `*siPermiso` (13) | Rutas y botón de registro. |

## Modelo de datos

Sin tablas ni migraciones. Cambios de contrato:

### Back: `libs/plataforma/auditoria/src/`

- `interface/arco.http.ts`: `AporteArcoDto.datos: Record<string, unknown> | null` en el detalle; base común `SolicitudArcoConPlazoDto` con `prorrogada` y `respondida_en`; la fila suma `TitularListadoArcoDto` y el detalle sigue con `TitularArcoDto` (con correo); filtro `abiertas`.
- Lectura del detalle: el repositorio de aportes ya devolvía `datos`.
- `FiltroSolicitudesArco.abiertas` y el orden por `vence_en` en el repositorio TypeORM y en el doble de memoria.

### Manifiesto PLAT

- Opción `plat.seguridad.arco` (padre `plat.seguridad`, orden 8). Versión 1.50.0 → la siguiente libre al llegar a main.

### Front: `libs/plataforma/arco-ui/src/lib/`

- `arco-ui.routes.ts`: `''` (bandeja), `'nueva'` (registro, con `permisoGuard('plat.arco.registrar')` y `cambiosSinGuardarGuard`) y `':id'` (detalle). `nueva` va antes de `:id`.
- `models/`: `solicitud-arco.ts` (listado, detalle, titular, aporte y mapeo), `estados-arco.ts` (`ESTADOS_ARCO`, `ESTADOS_ABIERTOS`, `TONOS_ESTADO_ARCO`, `TONOS_ESTADO_APORTE`, etiquetas), `derechos-arco.ts` (derechos, canales, decisiones y etiquetas), `limites-arco.ts` (largos de descripción, fundamento y justificación), `mensajes-arco.ts`, `error-arco.ts`.
- `services/`: `arco.cliente.ts` (las rutas del 64 y 65 salvo cumplimiento).
- `utils/`: `plazo-arco.ts` (texto y tono del chip desde `dias_habiles_restantes` y `plazo_dias_habiles`), `acciones-arco.ts` (qué acciones admite un detalle; función pura), `etiqueta-campo.ts` (clave a etiqueta), `hoy-en-peru.ts`.
- `components/`: `chip-plazo-arco/`, `vista-datos-aporte/`, `panel-decidir-arco/`, `panel-prorrogar-arco/`.
- `pages/`: `arco-bandeja/arco-bandeja.page.*`, `arco-registro/arco-registro.page.*`, `arco-detalle/arco-detalle.page.*`.
- `src/testing/`: doble del cliente y aportes de ejemplo de `PER` y `AUD`.

## Plan de implementación

1. **Back.** `datos` en el detalle, y titular, `prorrogada`, `respondida_en` y `abiertas` en la lista, con pruebas HTTP y de integración; opción de menú en el manifiesto. `npx nx run-many -t lint test -p auditoria api`.
2. **Lib.** Generar `arco-ui`, etiquetas, `loadChildren` en `admin-cliente`, modelos, cliente y utilidades con pruebas: `acciones-arco` para cada estado y derecho (una `CANCELACION` en `EN_EJECUCION` no ofrece «Marcar ejecutada»); `plazo-arco` en 50 % y 80 % (rectificación con 2 de 10 días restantes en tono `error`, TR-CA-220).
3. **Bandeja.** Tabla, filtros, paginado, chip de plazo, vacío y carga.
4. **Registro.** Formulario, id en el navegador, `vit-archivo-carga`, validaciones (correo por canal, fecha no futura) y guard de cambios sin guardar.
5. **Detalle.** Secciones plegables con expansión por estado, `vista-datos-aporte` con pruebas sobre los aportes de ejemplo, descargas.
6. **Acciones.** Paneles y confirmaciones, manejo de 409 y 422.
7. **Verificación con Playwright** (abajo).
8. **Cierre.** `code-simplifier` sobre los archivos tocados; `npx nx run-many -t lint test -p arco-ui auditoria api admin-cliente plataforma-admin`.

### Verificación con Playwright

Con `plataforma-admin` levantada y la sesión falsa con `PLAT_RESPONSABLE_DATOS` y aal2:

- Registrar una solicitud `ACCESO` por `CORREO` con documento: aparece en la bandeja con «Quedan 20 días hábiles».
- Sin documento, «Registrar» queda deshabilitado; en canal `CORREO` sin correo, el campo lo exige.
- Iniciar la atención de una solicitud con persona enlazada: los aportes `PER` y `AUD` se ven como listas y tablas legibles.
- Decidir `PROCEDE`, responder y descargar el compilado.
- Una `RECTIFICACION`: decidir, marcar ejecutada y responder. Otra: prorrogar y ver el vencimiento nuevo.
- `IMPROCEDENTE` con fundamento corto: el campo lo rechaza.
- Consola sin errores; capturas de la bandeja, el registro y el detalle en claro, oscuro y a 600 px.

## Criterios de aceptación

- [ ] La opción «Solicitudes ARCO» aparece en Seguridad solo con `plat.arco.atender`; sin aal2 la ruta pide el segundo factor; «Registrar solicitud» solo se ve con `plat.arco.registrar`.
- [ ] La bandeja muestra por defecto las abiertas ordenadas por vencimiento, con filtros por estado, derecho y vencidas, y paginado.
- [ ] El chip de plazo cambia de tono al 50 % y al 80 % del plazo; una rectificación con 2 de 10 días hábiles restantes sale en tono de error (TR-CA-220); una prorrogada lleva la marca.
- [ ] El registro no se envía sin documento `DISPONIBLE`; en canal `CORREO` exige correo; la fecha de recepción no puede ser futura; la descripción va de 10 a 2000.
- [ ] Al registrar se muestra el número `ARCO-AAAA-NNNNN` y el vencimiento, y se abre el detalle.
- [ ] El detalle muestra los aportes de `PER` y `AUD` como listas y tablas, sin JSON crudo, y avisa cuando `AUD` viene truncado.
- [ ] Las acciones visibles coinciden con lo que admite la API para el estado y el derecho; una `CANCELACION` en ejecución no ofrece marcar ejecutada.
- [ ] Decidir exige fundamento de 20 a 2000 y confirmación; con un aporte en `ERROR` no se ofrece `PROCEDE`.
- [ ] Prorrogar exige justificación de 20 a 2000, no se ofrece si ya se prorrogó o está vencida, y muestra el vencimiento nuevo.
- [ ] Responder avisa cuando el titular no tiene correo; el compilado se descarga desde el detalle.
- [ ] Un 409 avisa y recarga; un 422 marca el campo.
- [ ] `GET /v1/aud/arco/:id` trae `datos` en cada aporte; la lista no los trae.
- [ ] La fila de `GET /v1/aud/arco` trae titular sin correo, `prorrogada` y `respondida_en`; `abiertas=true` filtra las abiertas ordenadas por `vence_en`.
- [ ] Solo tokens de color; verificado con Playwright en tema claro y oscuro y a 600 px; consola sin errores.
- [ ] El código nuevo sigue la sección «Código limpio» y la estructura de libs Angular de `CLAUDE.md`; componentes y páginas con `templateUrl` y `styleUrl`.
- [ ] `npx nx run-many -t lint test -p arco-ui auditoria api admin-cliente plataforma-admin` verde; `nx affected` verde en el CI del PR.

## Decisiones

- **Sí:** lib nueva `arco-ui`, como `comprobantes-ui` y `cms-ui`. Decisión del usuario.
- **Sí:** pantallas tipo, sin diseño previo en el canvas. Decisión del usuario.
- **Sí:** chip de plazo con tono por porcentaje consumido, con el dato de la API. Decisión del usuario. Los días hábiles dependen de feriados y del sábado del tenant: el front no los recalcula.
- **Sí:** aportes como resumen legible con un renderizador genérico. Decisión del usuario. Un renderizador por aportante obligaría a tocar la UI con cada producto nuevo.
- **Sí:** la lista suma titular (sin correo), `prorrogada`, `respondida_en` y el filtro `abiertas` con orden por vencimiento. Decisión del usuario al implementar (opción A): sin eso la bandeja no muestra titular ni abre por defecto en las abiertas por vencimiento.
- **Sí:** el detalle devuelve `datos` de cada aporte. Sin eso el responsable no ve qué decide. Va detrás del mismo permiso sensible y aal2 que ya ve titular y documento.
- **Sí:** registro en página propia y no en el panel lateral. La regla de `CLAUDE.md` pide panel para diálogos con formulario; este es el alta principal de la pantalla, con un archivo que subir y diez campos, como el alta de empresa con logo (17d).
- **Sí:** opción de menú en el grupo «Seguridad», junto a «Auditoría».
- **No:** cumplimiento mensual en este spec. Decisión del usuario: va en un spec aparte o en reportes.
- **No:** botón de cancelación. Va en el 68b, cuando exista la API del 68.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| El JSON del aporte `AUD` trae miles de filas | `vit-tabla` pagina en el cliente de a 50; el tope de 5 000 ya lo pone el 65. |
| El archivo queda en análisis antivirus y no llega a `DISPONIBLE` | `vit-archivo-carga` muestra el estado; el botón espera a `disponible`. Si el análisis falla, se sube otro con el mismo id de solicitud. |
| Choque de versión del manifiesto con el 66 u otros | El segundo en llegar a main sube la suya. |
| El estimado roza el tope de 10 h | Si se pasa, la descarga de documentos y compilado sale primero a un spec chico. |

## Lo que **no** entra en este spec

- Cumplimiento mensual.
- Cancelación (68 y 68b).
- Portal del titular.
- Pantallas por aportante o edición del titular.

Cada uno, si llega, va en su propio spec.
