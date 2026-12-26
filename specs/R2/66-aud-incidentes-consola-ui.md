# SPEC 66 — Auditoría: incidentes de seguridad de datos en la consola, con plazo de 48 h, registro, confirmación, notificación a la ANPD e informe

> **Status:** Implementado
> **Depends on:** SPEC 63, SPEC 17b, SPEC 15, SPEC 15b, SPEC 15c, SPEC 15d, SPEC 15e
> **Date:** 2026-12-20
> **Objective:** Dar al operador de plataforma, en la lib nueva `consola-incidentes` de `plataforma-consola`, la lista de incidentes de seguridad de datos con el plazo de 48 h a la vista y un detalle desde el que registra, confirma o descarta, actualiza medidas, anota la notificación a la ANPD, cierra y descarga el informe, sobre la API del spec 63 (UI de TR-RF-091).

## Por qué existe este spec

Fila 66 de `docs/roadmap-specs.md` (R2-17, parte «b» de incidentes). Contexto en `docs/spec-context/tr-aud-arco/arco-incidentes-datos.md`. El 63 dejó toda la API en `/v1/aud/incidentes` y el `BORRADOR` automático por `aud.integridad.rota`, pero ninguna pantalla: hoy el operador solo recibe el correo.

Estimado: 6 a 7 h (0,5 h back y manifiesto, 1 h lib y cliente, 1,5 h lista, 2 h detalle y paneles, 0,5 h informe, 1 h verificación y cierre).

Lo que hay en el código hoy (revisado al redactar):

- `libs/plataforma/auditoria/src/interface/incidentes.controller.ts` y `incidentes.http.ts` (63): `GET /` (filtro `estado`, paginado; cada fila trae `codigo`, `estado`, `origen`, `fecha_conocimiento`, `vence_en`, `horas_restantes`, `tenants_afectados` como cantidad y `creado_en`), `GET /:id` (suma `descripcion`, `tenants_afectados_ids`, `categorias_datos`, `titulares_estimados`, `medidas`, `notificado_anpd_en`, `justificacion_tardia`, `motivo_descarte`, `alertas` y `version`), `POST /`, `POST /:id/confirmacion`, `POST /:id/descarte`, `PUT /:id/medidas`, `POST /:id/notificacion-anpd`, `POST /:id/cierre` y `GET /:id/informe` (XLSX). Todo con `plat.incidente.gestionar` (sensible, aal2) y operador de plataforma.
- El detalle solo trae los ids de los tenants afectados. El puerto `DatosTenantsAfectados` (razón social y RUC, adaptador sobre ORG en `apps/api`) ya existe para el informe.
- `apps/plataforma-consola/src/app/app.routes.ts`: rutas lazy por lib bajo `consola/…`, todas con `aal2Guard`.
- `plat.manifiesto.json` (versión 1.50.0): opciones `plat.consola.*` de orden 1 a 6. No existe `plat.consola.incidentes`.
- `libs/plataforma/consola-soporte`: `tenants-soporte.cliente.ts` busca tenants por `q` en la lista de ORG (17a) para un autocompletado.
- `shared/ui`: `vit-tabla`, `vit-filtros`, `vit-chip-estado` con `TonoEstado`, `vit-estado-vacio`, `vit-cargando`, `vit-acciones-formulario`, `PanelLateralService`, `AvisosService`, `vit-grupo-plegable` y `vit-seccion-plegable`.

## Alcance

**Entra:**

- **Lib nueva** `libs/plataforma/consola-incidentes` (`type:feature`, `scope:plataforma`), con la estructura de libs Angular de `CLAUDE.md`, y ruta lazy `consola/incidentes` en `plataforma-consola` con `aal2Guard` y `permisoGuard('plat.incidente.gestionar')`.
- **Opción de menú** `plat.consola.incidentes` («Incidentes de datos», icono `gpp_maybe`, orden 7, ruta `/consola/incidentes`, permiso `plat.incidente.gestionar`) en el manifiesto, versión siguiente.
- **Lista** (pantalla tipo «lista»): código, estado, origen, fecha de conocimiento, plazo, tenants afectados (cantidad) y fecha de registro. Filtro por estado, paginada. Por defecto muestra los activos (`BORRADOR` y `ABIERTO`) primero, ordenados por `vence_en`. Botón «Registrar incidente».
- **Chip de plazo** (componente `chip-plazo-incidente`), en la lista y en el detalle:
  - `ABIERTO`: «Quedan N h» calculado en el front desde `vence_en` y refrescado cada minuto con un signal. Tono `info` con más de 24 h, `advertencia` entre 24 y 8 h, `error` con 8 h o menos y «Vencido hace N h» después.
  - `BORRADOR`: «Sin plazo» (tono `neutro`), con el aviso de que el plazo corre desde que se confirma.
  - `NOTIFICADO`: «En plazo» (`exito`); `NOTIFICADO_FUERA_DE_PLAZO`: «Fuera de plazo» (`advertencia`); `DESCARTADO` y `CERRADO`: sin chip.
- **Chip de estado** con el mapa `TONOS_ESTADO_INCIDENTE`.
- **Detalle** (pantalla tipo «detalle») con `vit-grupo-plegable`:
  - Encabezado: código, estado, chip de plazo, origen y acciones según el estado.
  - «Datos del incidente»: fecha de conocimiento, `vence_en`, descripción, categorías y titulares estimados.
  - «Tenants afectados»: razón social y RUC de cada uno.
  - «Medidas»: texto de medidas.
  - «Notificación a la ANPD»: `notificado_anpd_en` y la justificación tardía si la hay.
  - «Alertas emitidas»: umbral (24, 40, 48 h) y fecha.
  - Expandida por defecto la sección del paso pendiente: «Datos del incidente» en `BORRADOR`, «Medidas» en `ABIERTO`, «Notificación a la ANPD» en los notificados. Las demás contraídas con un resumen útil.
  - `BORRADOR` de origen `INTEGRIDAD`: aviso arriba «Creado por la verificación de integridad. Confirma si afectó datos personales o descártalo».
- **Acciones**, cada una con su formulario en el panel lateral (`PanelLateralService`) salvo las confirmaciones:

  | Acción | Estado de origen | Formulario |
  | --- | --- | --- |
  | Registrar | — | Fecha y hora de conocimiento (no futura), descripción, tenants afectados, categorías, titulares estimados y medidas |
  | Confirmar | `BORRADOR` | Fecha y hora de conocimiento y los datos del incidente, prellenados |
  | Descartar | `BORRADOR` | Motivo (`vit-destructivo`) |
  | Actualizar medidas | `ABIERTO`, `NOTIFICADO`, `NOTIFICADO_FUERA_DE_PLAZO` | Categorías, titulares estimados y medidas |
  | Registrar notificación ANPD | `ABIERTO` | Fecha y hora de notificación; si pasa `vence_en`, la justificación aparece y es obligatoria |
  | Cerrar | `NOTIFICADO`, `NOTIFICADO_FUERA_DE_PLAZO` | Confirmación con `AvisosService` (TR-RNF-021) |
  | Descargar informe | Todos salvo `DESCARTADO` | Descarga el XLSX |

  La notificación a la ANPD también pide confirmación explícita antes de enviar (TR-RNF-021).
- **Tenants afectados** en el formulario: autocompletado múltiple con chips que busca en la lista de tenants del 17a por código o nombre, lo que ya ofrece `q` (mismo patrón que `tenants-soporte.cliente.ts`); cada chip muestra nombre y código. La razón social y el RUC se ven en el detalle. Al menos uno.
- **Categorías de datos**: chips de texto libre (`mat-chip-grid`) con sugerencias fijas en el front (identificación, contacto, financieros, salud, ubicación, credenciales). Se pueden escribir otras.
- **Back, único cambio**: el detalle de `GET /v1/aud/incidentes/:id` suma `tenants: [{ id, razon_social, ruc }]` con el puerto `DatosTenantsAfectados` que ya existe. `tenants_afectados_ids` se mantiene.
- **Errores**: 409 por `version` muestra «Otro operador cambió este incidente» y recarga; 422 muestra el mensaje en el campo que corresponde; 403 lleva a la página de sin permiso del shell.
- **Diseño UI**: parte de las pantallas tipo «lista», «detalle» y «formulario» del canvas «Vitrina · Diseño UI», sin páginas nuevas en el canvas. Cambia en el chip de plazo, el aviso del `BORRADOR` de integridad y el campo de tenants con chips. Se verifica en tema claro y oscuro y a 600 px (`ColumnaTabla.movil`: código, estado y plazo).

**No entra (specs futuros):**

- Vista o registro de incidentes por el responsable de datos del cliente en `admin-cliente`.
- Comunicación a los titulares afectados (paso 4 de TR-RF-091).
- Envío electrónico a la ANPD, informe en PDF o guardado en ARC.
- Edición de la descripción o de los tenants de un incidente `ABIERTO`: la API del 63 no la ofrece.
- Notificaciones en el navegador o un contador de incidentes en el shell.
- Diseño en el canvas.

## Base de código reutilizada

| Pieza | Qué se hace |
| --- | --- |
| `consola-soporte` (18, 17b) | Estructura de la lib, `tenants-soporte.cliente.ts` para el autocompletado, `solicitar()` y el arnés `http-de-prueba.ts`. |
| `comprobantes-ui` (58, 58b) | Patrón de lista con filtros y detalle con acciones en el panel lateral. |
| `shared/ui` (15, 15b-e) | Tabla, chips, filtros, vacío, carga, acciones de formulario, panel lateral, avisos y secciones plegables. |
| `DatosTenantsAfectados` (63) | Nombres y RUC de los tenants en el detalle. |
| `aal2Guard`, `permisoGuard` (13) | Rutas. |

## Modelo de datos

Sin tablas ni migraciones. Cambios de contrato:

### Back: `libs/plataforma/auditoria/src/`

- `interface/incidentes.http.ts`: `TenantAfectadoDto { id, razon_social, ruc }` y `IncidenteDetalleDto.tenants: TenantAfectadoDto[]`.
- `application/incidentes/consultar-incidente.ts`: resuelve los tenants con `DatosTenantsAfectados` en la misma consulta. Un tenant que ya no existe sale con `razon_social` y `ruc` nulos.

### Manifiesto PLAT

- Opción `plat.consola.incidentes` (padre `plat.consola`, orden 7). Versión 1.50.0 → la siguiente libre al llegar a main.

### Front: `libs/plataforma/consola-incidentes/src/lib/`

- `consola-incidentes.routes.ts`: `''` (lista) y `':id'` (detalle).
- `models/`: `incidente.ts` (`IncidenteListado`, `IncidenteDetalle`, `TenantAfectado`, `AlertaIncidente`, mapeo desde los DTO), `estados-incidente.ts` (`ESTADOS_INCIDENTE`, `ESTADOS_ACTIVOS`, `TONOS_ESTADO_INCIDENTE`, etiquetas), `plazo-incidente.ts` (umbrales de tono 24 y 8 h), `categorias-datos.ts` (sugerencias), `mensajes-incidentes.ts`, `error-incidente.ts`.
- `services/`: `incidentes.cliente.ts` (las nueve rutas del 63; el informe como `Blob`), `tenants-incidente.cliente.ts` (búsqueda por `q`), `reloj-minuto.service.ts` (signal con la hora actual que cambia cada minuto; uno solo para toda la lista).
- `utils/`: `plazo.ts` (`textoPlazo(venceEn, ahora)`, `tonoPlazo(…)`; funciones puras), `descargar-archivo.ts` si `shared/ui` no tiene uno.
- `components/`: `chip-plazo-incidente/`, `campo-tenants/` (autocompletado con chips), `campo-categorias/`, `panel-registrar-incidente/`, `panel-confirmar-incidente/`, `panel-descartar-incidente/`, `panel-medidas-incidente/`, `panel-notificacion-anpd/`.
- `pages/`: `incidentes-lista/incidentes-lista.page.*`, `incidente-detalle/incidente-detalle.page.*`.
- `src/testing/`: doble del cliente y arnés HTTP.

## Plan de implementación

1. **Back.** `tenants` en el detalle con prueba de integración (incluye un tenant inexistente). Opción de menú en el manifiesto. `npx nx run-many -t lint test -p auditoria api`.
2. **Lib.** Generar `consola-incidentes` con el generador de `nx.json`, etiquetas, ruta en `plataforma-consola`, modelos, cliente y utilidades de plazo con pruebas: 40 h → «Quedan 8 h» en tono `error`; 30 h → `advertencia`; vencido → «Vencido hace N h».
3. **Lista.** Tabla, filtro, paginado, chip de plazo con el reloj por minuto, vacío y carga. Prueba: el chip cambia de tono al cruzar el umbral sin recargar.
4. **Detalle.** Secciones plegables con el criterio de expansión por estado, aviso del `BORRADOR` de integridad y acciones visibles según el estado.
5. **Paneles.** Registrar, confirmar, descartar, medidas y notificación ANPD, con validación local (fecha no futura, al menos un tenant, justificación si es tardía), confirmación antes de notificar y de cerrar, y manejo de 409 y 422. Descarga del informe.
6. **Verificación con Playwright** (abajo).
7. **Cierre.** `code-simplifier` sobre los archivos tocados; `npx nx run-many -t lint test -p consola-incidentes auditoria api plataforma-consola`.

### Verificación con Playwright

Con la consola levantada (`nx serve plataforma-consola`) y la sesión falsa de operador con aal2:

- Registrar un incidente con dos tenants: aparece `ABIERTO` con «Quedan 48 h».
- Con un incidente sembrado a 41 h de su conocimiento: chip «Quedan 7 h» en tono error.
- Un `BORRADOR` de integridad: aviso visible; confirmarlo y descartar otro con motivo.
- Notificar fuera de plazo sin justificación: el campo la exige; con ella queda `NOTIFICADO_FUERA_DE_PLAZO`.
- Cerrar con confirmación y descargar el informe.
- Consola sin errores; capturas de la lista y el detalle en claro, oscuro y a 600 px.

## Criterios de aceptación

- [ ] La opción «Incidentes de datos» aparece en la consola solo con `plat.incidente.gestionar`; sin aal2 la ruta pide el segundo factor.
- [ ] La lista muestra primero los incidentes `BORRADOR` y `ABIERTO`, ordenados por vencimiento, con filtro por estado y paginado.
- [ ] El chip de plazo de un `ABIERTO` se actualiza cada minuto sin recargar y cambia de tono a 24 h y a 8 h; a las 40 h dice «Quedan 8 h» (TR-CA-224).
- [ ] Un `BORRADOR` muestra «Sin plazo» y el aviso de origen por integridad; se confirma con fecha de conocimiento o se descarta con motivo.
- [ ] Registrar exige fecha de conocimiento no futura, descripción y al menos un tenant elegido por código o nombre.
- [ ] Registrar la notificación después de `vence_en` pide la justificación como obligatoria; antes de enviar se confirma de forma explícita.
- [ ] Cerrar pide confirmación; un incidente cerrado o descartado no muestra acciones salvo el informe (solo cerrado).
- [ ] El detalle muestra razón social y RUC de cada tenant afectado (cambio de back en `GET /v1/aud/incidentes/:id`).
- [ ] Las secciones del detalle se expanden según el paso pendiente y las contraídas muestran un resumen.
- [ ] Un 409 avisa que otro operador cambió el incidente y recarga; un 422 marca el campo.
- [ ] El informe se descarga como XLSX con el nombre que da la API.
- [ ] Solo tokens de color; verificado con Playwright en tema claro y oscuro y a 600 px; consola sin errores.
- [ ] El código nuevo sigue la sección «Código limpio» y la estructura de libs Angular de `CLAUDE.md`; componentes y páginas con `templateUrl` y `styleUrl`.
- [ ] `npx nx run-many -t lint test -p consola-incidentes auditoria api plataforma-consola` verde; `nx affected` verde en el CI del PR.

## Decisiones

- **Sí:** lib nueva `consola-incidentes`, como `consola-soporte`. Decisión del usuario.
- **Sí:** parte de las pantallas tipo, sin diseño previo en el canvas. Decisión del usuario.
- **Sí:** chip de plazo con tono y reloj por minuto en el front. Decisión del usuario. Se calcula desde `vence_en` y no desde `horas_restantes`, que queda viejo apenas se pinta.
- **Sí:** tenants afectados con autocompletado múltiple. Decisión del usuario. Busca por código o nombre, como `q` del 17a: buscar por razón social o RUC pedía cambiar `org.tenants_listar` (decidido al implementar).
- **Sí:** el detalle trae nombre y RUC de los tenants desde el back. Pedirlos desde el front serían N llamadas a ORG; el puerto ya existe.
- **Sí:** categorías como chips de texto libre con sugerencias en el front. El 63 las guarda como `text[]` libre y no hay catálogo; crear uno es otro spec.
- **Sí:** umbrales de tono 24 h y 8 h, los mismos de las alertas del 63 (24 y 40 h).
- **No:** página en el canvas. Las pantallas tipo cubren lista, detalle y panel.
- **No:** editar descripción o tenants de un incidente `ABIERTO`. La API no lo permite y cambiarlo mueve evidencia.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| Reloj del navegador desfasado del servidor | El chip es una ayuda visual; el estado de plazo que vale es el de la API (`NOTIFICADO` o `NOTIFICADO_FUERA_DE_PLAZO`), y las alertas las emite el worker. |
| Muchos tenants en el autocompletado | Búsqueda en el servidor por `q` con página de 10, igual que soporte. |
| Choque de versión del manifiesto con otros specs | El segundo en llegar a main sube la suya. |

## Lo que **no** entra en este spec

- Incidentes en `admin-cliente`.
- Comunicación a titulares.
- Envío a la ANPD, informe en PDF o en ARC.
- Edición de descripción o tenants.
- Avisos en el navegador.

Cada uno, si llega, va en su propio spec.
