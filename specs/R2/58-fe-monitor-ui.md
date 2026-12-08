# SPEC 58 — Facturación electrónica: pantallas del monitor de comprobantes con reenvío, descargas, exportación y baja

> **Status:** Implementado
> **Depends on:** SPEC 57, SPEC 62, SPEC 55, SPEC 53, SPEC 17c, SPEC 15b, SPEC 15c, SPEC 15d, SPEC 15e
> **Date:** 2026-12-06
> **Objective:** Dar al encargado de facturación, en `comprobantes-ui`, la lista del monitor con filtros y totales por estado clicables y una página de detalle con intentos, descarga de XML, CDR y PDF, reenvío con seguimiento, exportación XLSX y comunicación de baja (UI de TR-RF-063).

## Por qué existe este spec

Fila 58 de `docs/roadmap-specs.md` (R2-08, parte C). Contexto en `docs/spec-context/tr-fe/fe-contingencia-monitor.md`. El back es el 57 (aprobado, sin implementar): el 58 no se implementa hasta que el 57 esté implementado.

Al redactar, el usuario pidió la nota de crédito manual con todos los tipos y editor de líneas. Eso lleva la parte C a 10-11 h, así que se parte: este spec lleva lista, detalle y acciones simples; la nota de crédito va en el **58b `fe-nota-credito-ui`** (sin fila en el roadmap todavía), que monta su panel en el detalle de este spec.

Estimado: 7-8 h (1 h de canvas, 0,5 h de manifiesto y utilidades compartidas, 2,5 h de lista, 2 h de detalle, 1,5 h de acciones). Si pasa de 10 h, se recorta en este orden: (1) el sondeo tras el reenvío (queda «Actualizar»), (2) la vista de celular del detalle de intentos.

Lo que hay en el código hoy (revisado al redactar):

- `libs/plataforma/comprobantes-ui` (62): `FE_ROUTES` con `emisores` y `emisores/:empresaId`, montadas por `admin-cliente.routes.ts` bajo `fe`; `PERMISOS_FE_UI` con `consultar`, `configurar` y `catalogoLeer`; `utils/solicitar.ts`, `models/error-fe.ts`, `services/seguimiento-prueba.service.ts` (sondeo con `timer` cada 3 s, 40 consultas).
- API del 57: `/v1/fe/monitor/comprobantes` con lista, `totales`, `:id`, `:id/reenvio`, `:id/xml`, `:id/cdr` y `exportacion`; permisos `plat.fe.monitorear`, `plat.fe.reenviar` y `plat.fe.exportar` (sensible, aal2). El 57 no dice a qué roles se asignan.
- API del 55: `POST /v1/fe/comprobantes/:id/baja` con `{ motivo }` (5 a 100 caracteres), `plat.fe.baja` sensible; 409 `COMPROBANTE_NO_ACEPTADO` y `BAJA_EN_CURSO`; 422 `PLAZO_BAJA_VENCIDO` y `COMPROBANTE_CON_NOTAS`; 202 con la solicitud.
- API del 53: `GET /v1/fe/comprobantes/:id/representacion?formato=A4` → `{ url, expira_en }`, permiso `plat.fe.pdf`; 409 `COMPROBANTE_RECHAZADO`.
- Patrón de lista con filtros en la URL, sucursales de `sesion.contexto()`, exportación con paso por MFA y descarga de blob: `admin-cliente/src/lib/pages/auditoria-lista` (20c). Usa `utils/descarga.ts` (`descargarArchivo`) y `utils/error-de-blob.ts` (`conCuerpoJson`), que viven dentro de `admin-cliente`; `consola-catalogos` tiene otra copia de `descargarArchivo`.
- El plazo de baja es el parámetro `plat.fe.plazo_baja_dias` (7 por defecto), por tenant.
- Manifiesto PLAT `1.40.0`: «Facturación» (`plat.facturacion`, orden 4) con una hija, «Emisor electrónico» (orden 1). Rol `PLAT_ENCARGADO_FACTURACION`.

## Alcance

**Entra:**

- **Rutas** en `FE_ROUTES`:
  - `monitor` → lista, `permisoGuard(plat.fe.monitorear)`.
  - `monitor/:comprobanteId` → detalle, `permisoGuard(plat.fe.monitorear)`. Sin `aal2Guard` al entrar: solo la exportación y la baja lo exigen, al pulsarlas.
- **Manifiesto PLAT** (versión menor siguiente a la del 57): hija «Monitor de comprobantes» (`plat.facturacion.monitor`, ruta `/admin/fe/monitor`, ícono `monitor_heart`, orden 2, permiso `plat.fe.monitorear`). `PLAT_ENCARGADO_FACTURACION` tiene `plat.fe.monitorear`, `plat.fe.reenviar` y `plat.fe.exportar`; si el 57 no se los asignó, se asignan aquí.
- **Lista `/admin/fe/monitor`** (pantalla tipo Lista):
  - **Filtros** en `vit-filtros`, guardados en la URL: rango de fechas (por defecto, los últimos 7 días contando hoy; máximo 92), sucursal (las de `sesion.contexto()`, con «Todas»), tipo (Factura 01, Boleta 03, Nota de crédito 07, Nota de débito 08) y «Solo vencidos».
  - **Totales por estado** sobre la tabla: seis contadores (`GET /totales`) con su chip de estado. Un clic aplica ese estado como filtro; otro clic en el mismo lo quita. El contador activo se marca. Los totales no dependen del filtro de estado, así que no cambian al pulsar.
  - **Tabla** `vit-tabla`, paginada de 50 por página: serie-número, tipo, fecha de emisión, sucursal (código), adquirente (documento y nombre), total con moneda, estado (chip), código y descripción de respuesta (recortada, completa en `title`), intentos y marca «Vencido». Vista de celular con `ColumnaTabla.movil`: serie-número, estado, total y fecha. La fila abre el detalle conservando los filtros para volver.
  - **Exportar XLSX** (con `plat.fe.exportar`): mismos filtros, incluido el de estado. Sin aal2, va a la ruta de MFA y vuelve a la lista (patrón del 20c). 422 `EXPORTACION_DEMASIADO_GRANDE` → «Hay más de 10 000 comprobantes con estos filtros. Acorte el rango.».
  - Estados: `vit-cargando`; sin resultados, `vit-estado-vacio` «No hay comprobantes con estos filtros»; 403 `SucursalFueraDeAlcanceError` → aviso «Solo puede consultar su sucursal» y el filtro vuelve a la sucursal actual.
- **Detalle `/admin/fe/monitor/:comprobanteId`** (pantalla tipo Detalle). Encabezado: serie-número, tipo, chip de estado, «Vencido» si aplica, y «Volver al monitor». Barra de acciones (abajo). Secciones en `vit-grupo-plegable`:
  1. **Comprobante.** Fecha, sucursal, adquirente, total y moneda, modo de envío. Resumen: «Factura · S/ 236,00 · Cliente SAC».
  2. **Respuesta de SUNAT.** Código, descripción, observaciones (lista) y `respondido_en`. Resumen: «2033 · El dato ingresado…» o «Sin respuesta». Se expande sola si el estado es `RECHAZADO` o `ACEPTADO_CON_OBSERVACIONES`.
  3. **Envíos.** Tabla de intentos (fecha, resultado, código, descripción, duración), `proximo_intento_en` y `vence_envio_en`. Resumen: «3 intentos · próximo 10:45» o «1 intento». Se expande sola si el estado es `PENDIENTE_ENVIO`.
  4. **Archivos.** Botones XML, CDR y PDF A4 (este último con `plat.fe.pdf`); sin XML o CDR (`tiene_xml`/`tiene_cdr` falsos) el botón queda deshabilitado con «CDR aún no disponible». Abren la URL firmada en una pestaña nueva. Resumen: «XML · CDR · PDF».
  - Si ninguna se expande por estado, se expande «Comprobante».
- **Acciones del detalle** (barra del encabezado, cada una según permiso y estado):
  - **Reenviar** (`plat.fe.reenviar`, solo `PENDIENTE_ENVIO` con modo `INDIVIDUAL`): confirmación simple de `AvisosService` «¿Reenviar F001-00000123 a SUNAT?». Al 202, aviso «Reenvío encolado» y sondeo del detalle cada 5 s, 12 veces como máximo, hasta que el estado cambie; al terminar sin cambio, «Sigue pendiente. Pulse Actualizar en un momento.». 422 `COMPROBANTE_RECHAZADO_NO_REENVIABLE` y `COMPROBANTE_NO_REENVIABLE` muestran el mensaje de la API.
  - **Comunicar baja** (`plat.fe.baja`, solo `ACEPTADO` y `ACEPTADO_CON_OBSERVACIONES`, clase `vit-destructivo`): `AvisosService.confirmarDestructiva` con motivo obligatorio de 5 a 100 caracteres. Sin aal2, va a MFA y vuelve al detalle. Al 202, aviso «Baja solicitada. El comprobante quedará anulado cuando SUNAT la acepte.» y recarga del detalle. `PLAZO_BAJA_VENCIDO` → aviso con el mensaje de la API y, si el 58b está implementado y hay `plat.fe.nota_credito`, el botón «Emitir NC 01» que abre su panel con el tipo 01 elegido. `BAJA_EN_CURSO`, `COMPROBANTE_NO_ACEPTADO` y `COMPROBANTE_CON_NOTAS` muestran el mensaje de la API.
  - **Actualizar:** recarga el detalle.
  - **Punto de montaje para el 58b:** la barra expone un lugar para la acción «Nota de crédito»; este spec no la implementa.
- **Tonos de estado** (`TONOS_ESTADO_COMPROBANTE`): `ACEPTADO` éxito, `ACEPTADO_CON_OBSERVACIONES` advertencia, `ENVIADO` info, `PENDIENTE_ENVIO` advertencia, `RECHAZADO` error, `ANULADO` neutro. Etiquetas: «Aceptado», «Aceptado con observaciones», «Enviado», «Pendiente de envío», «Rechazado», «Anulado».
- **Mensajes en español** para cada código de error que usan estas pantallas: los del 57 (`SucursalFueraDeAlcanceError`, `COMPROBANTE_RECHAZADO_NO_REENVIABLE`, `COMPROBANTE_NO_REENVIABLE`, `ARCHIVO_CPE_NO_DISPONIBLE`, `EXPORTACION_DEMASIADO_GRANDE`, rango inválido), los de la baja del 55 y `COMPROBANTE_RECHAZADO` del 53.
- **Utilidades compartidas:** `descargarArchivo` y `conCuerpoJson` pasan de `admin-cliente` a `shared/ui` (exportadas por ruta explícita); `admin-cliente` y `comprobantes-ui` las importan de ahí. También `provideFechaPeru`, `AdaptadorFechaPeru` y `CalendarioEnEspanol`, para el selector del rango de fechas (decidido al implementar). Las copias de `consola-catalogos` no se tocan.
- **Canvas** «Vitrina · Diseño UI», página «58 · Monitor FE» (ya diseñada): lista con totales (uno activo), lista vacía, detalle de un rechazado, detalle de un pendiente con reenvío en seguimiento, confirmación de baja con motivo; claro, oscuro y 600 px. Es la referencia visual de la implementación.
- **Verificación** con Playwright en claro, oscuro y 600 px.

**No entra (specs futuros):**

- Nota de crédito manual con todos los tipos y editor de líneas: spec 58b `fe-nota-credito-ui`.
- Nota de débito manual.
- Reenvío en lote y reenvío de boletas que van por resumen diario (el 57 no lo permite).
- Actualización en vivo de la lista (SSE) y sondeo en la lista.
- Ocultar «Comunicar baja» según el plazo de baja del tenant (ver Decisiones).
- PDF en formato TICKET80.
- Conciliación diaria, tablero de RNF-104 y alertas de negocio (TR-OBS, R3).

## Base de código reutilizada

| Pieza | Qué se hace |
| --- | --- |
| `comprobantes-ui` (62) | Lib destino: `solicitar.ts`, `error-fe.ts`, `PERMISOS_FE_UI`, rutas. |
| `seguimiento-prueba.service.ts` (62) | Patrón del sondeo tras el reenvío, con intervalo y máximo propios. |
| `auditoria-lista` y `auditoria-detalle` (20c) | Filtros en la URL, sucursales de la sesión, exportación con paso por MFA y descarga de blob. |
| `descarga.ts`, `error-de-blob.ts` (`admin-cliente`) | Se mueven a `shared/ui`. |
| `shared/ui` (tabla, filtros, chip, vacío, carga, avisos, secciones plegables, `vit-destructivo`) | Lista, detalle y confirmaciones. |
| `shared/auth` (`permisoGuard`, `vitSiPermiso`, `CONFIG_AUTH.rutas.mfa`) | Rutas, acciones según permiso y paso por MFA. |

## Modelo de datos

No hay tablas, migraciones ni eventos nuevos. Consume el back del 57, del 55 y del 53.

### Manifiesto PLAT

```json
{ "codigo": "plat.facturacion.monitor", "modulo": "facturacion", "padre": "plat.facturacion", "nombre": "Monitor de comprobantes", "ruta": "/admin/fe/monitor", "icono": "monitor_heart", "orden": 2, "permisos": ["plat.fe.monitorear"] }
```

Si `manifiesto.aplicar.spec.ts` cuenta opciones o permisos de roles, se actualiza.

### Front: `libs/plataforma/comprobantes-ui/src/lib/`

| Carpeta | Archivo | Contiene |
| --- | --- | --- |
| `models/` | `comprobante-monitor.ts` | `FilaMonitor`, `DetalleMonitor`, `IntentoEnvio`, `TotalesPorEstado`, `UrlFirmada` en camelCase y sus mapeos desde los DTO del 57. |
| `models/` | `filtro-monitor.ts` | `FiltroMonitor`, `PARAMETRO_URL_MONITOR`, `DIAS_RANGO_POR_DEFECTO = 7`, `TAMANO_PAGINA_MONITOR = 50`. |
| `models/` | `estado-comprobante.ts` | `ESTADOS_COMPROBANTE`, `TONOS_ESTADO_COMPROBANTE`, `ETIQUETAS_ESTADO_COMPROBANTE`, `TIPOS_COMPROBANTE` con etiquetas. |
| `models/` | `mensajes-monitor.ts` | Textos y mensajes por código de error. |
| `models/` | `permisos-fe.ts` | Suma `monitorear`, `reenviar`, `exportar`, `pdf` y `baja`. |
| `services/` | `monitor.cliente.ts` | Las siete rutas de `/v1/fe/monitor/comprobantes`. |
| `services/` | `acciones-comprobante.cliente.ts` | `solicitarBaja` y `urlRepresentacion` sobre `/v1/fe/comprobantes`. |
| `services/` | `seguimiento-reenvio.service.ts` | Sondeo del detalle: `INTERVALO_SEGUIMIENTO_REENVIO_MS = 5000`, `MAXIMO_CONSULTAS_REENVIO = 12`. |
| `utils/` | `filtro-monitor-url.ts` | Filtro desde y hacia los parámetros de la URL, con el rango por defecto. |
| `utils/` | `acciones-disponibles.ts` | Qué acciones muestra el detalle según estado, modo de envío y permisos. |
| `utils/` | `resumenes-monitor.ts` | Resúmenes de las secciones y cuál se expande. |
| `components/` | `totales-estado/` | Fila de contadores clicables. |
| `components/` | `seccion-envios/`, `seccion-respuesta/`, `seccion-archivos/` | Piezas del detalle. |
| `pages/` | `monitor-lista/`, `monitor-detalle/` | Páginas de ruta. |

`index.ts` no cambia: sigue exportando `FE_ROUTES` y `PERMISOS_FE_UI`.

## Plan de implementación

1. **Canvas.** La página «58 · Monitor FE» ya existe (hecha al redactar el spec). Solo se ajusta si el spec cambia antes de implementarse.
2. **Utilidades compartidas.** Mover `descargarArchivo` y `conCuerpoJson` a `shared/ui`; `admin-cliente` importa de ahí y sus pruebas pasan igual.
3. **Manifiesto.** Opción «Monitor de comprobantes» y permisos del rol, versión siguiente; rutas `monitor` y `monitor/:comprobanteId` en `FE_ROUTES` con páginas vacías. Prueba de rutas: con `plat.fe.monitorear` abre; sin él, `/403`.
4. **Modelos, clientes y utilidades** con pruebas: mapeos desde los DTO del 57; filtro por defecto de 7 días y viaje de ida y vuelta por la URL; acciones disponibles (pendiente individual con `reenviar` → Reenviar; pendiente por resumen → nada; aceptado con `baja` → Comunicar baja; rechazado → ninguna de las dos); sección que se expande por estado.
5. **Lista.** Filtros, totales clicables, tabla con vista de celular, paginación, vacío, 403 de sucursal y exportación con paso por MFA.
6. **Detalle.** Encabezado, cuatro secciones plegables, descargas de XML, CDR y PDF.
7. **Acciones.** Reenvío con sondeo y «Actualizar»; baja con motivo, paso por MFA y manejo de `PLAZO_BAJA_VENCIDO`; punto de montaje para el 58b.
8. **Cierre.** `code-simplifier` sobre los archivos tocados; manifiesto aplicado en Supabase dev; verificación con Playwright (abajo); `npx nx run-many -t lint test -p comprobantes-ui plataforma-admin-cliente shared-ui seguridad plataforma-admin`.

### Verificación con Playwright

Con `nx serve` de `api` y `plataforma-admin`, sesión de `PLAT_ENCARGADO_FACTURACION` y comprobantes sembrados en dev por el simulador (uno aceptado, tres rechazados, un pendiente individual): recorrer los criterios de UI de abajo, revisar la consola sin errores y tomar capturas de la lista y del detalle en claro, oscuro y 600 px.

## Criterios de aceptación

- [ ] Con `plat.fe.monitorear`, el menú muestra «Facturación > Monitor de comprobantes»; sin él, no aparece y `/admin/fe/monitor` lleva a `/403`.
- [ ] Al entrar sin parámetros, el rango es de los últimos 7 días, sin filtro de estado, y la URL lo refleja.
- [ ] TR-CA-159 (UI): con 3 rechazados en la semana, pulsar el contador «Rechazado» lista los 3 con código y descripción de SUNAT; pulsarlo otra vez quita el filtro.
- [ ] Los seis contadores suman lo mismo que el total de la lista sin filtro de estado.
- [ ] Recargar la página conserva filtros, página y estado elegido; volver desde el detalle también.
- [ ] Un usuario cuyo permiso no alcanza el tenant que elige otra sucursal ve «Solo puede consultar su sucursal» y la lista vuelve a la suya.
- [ ] «Exportar» sin aal2 lleva a MFA y vuelve a la lista; con aal2 descarga el XLSX; con más de 10 000 filas muestra el mensaje de acortar el rango.
- [ ] El detalle de un rechazado abre con «Respuesta de SUNAT» expandida; el de un pendiente, con «Envíos» expandida.
- [ ] XML, CDR y PDF abren en una pestaña nueva; sin CDR, su botón está deshabilitado; sin `plat.fe.pdf`, no hay botón PDF.
- [ ] TR-CA-160 (UI): un rechazado no muestra «Reenviar».
- [ ] Reenviar un pendiente individual muestra «Reenvío encolado» y el detalle cambia de estado sin recargar cuando el envío termina dentro del minuto.
- [ ] «Comunicar baja» exige un motivo de 5 a 100 caracteres, pide MFA si falta aal2 y, al aceptarse la solicitud, muestra el aviso de baja solicitada.
- [ ] Con el plazo de baja vencido, el aviso muestra «El plazo para dar de baja venció. Emita una nota de crédito tipo 01».
- [ ] Lista y detalle se ven bien en tema claro y oscuro y a 600 px de ancho, solo con tokens de color.
- [ ] La consola del navegador no tiene errores en los recorridos de la verificación.
- [ ] `comprobantes-ui` sigue la estructura de libs Angular de `CLAUDE.md`; el detalle usa `vit-grupo-plegable`; las confirmaciones usan `AvisosService` y no hay diálogos con formulario.
- [ ] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`.
- [ ] `npx nx run-many -t lint test -p comprobantes-ui plataforma-admin-cliente shared-ui seguridad plataforma-admin` verde; `nx affected` verde en el CI del PR.

## Decisiones

- **Sí:** partir la parte C en 58 y 58b. Decisión del usuario. La NC con todos los tipos y editor de líneas sumaba 3-4 h y una cuarta área.
- **Sí:** detalle en página propia (`monitor/:comprobanteId`). Decisión del usuario. Cuatro secciones y varias acciones no caben en un panel lateral, que es para formularios.
- **Sí:** totales como contadores clicables que aplican el filtro de estado. Decisión del usuario.
- **Sí:** rango por defecto de 7 días sin filtro de estado, y filtros en la URL. Decisión del usuario.
- **Sí:** sondeo de 60 s tras el reenvío y luego «Actualizar». Decisión del usuario. El simulador y SUNAT suelen responder en segundos.
- **Sí:** PDF A4 en el detalle si hay `plat.fe.pdf`. Decisión del usuario.
- **Sí:** ante `PLAZO_BAJA_VENCIDO`, aviso y acceso a la NC 01 cuando el 58b exista. Decisión del usuario.
- **No:** ocultar «Comunicar baja» al pasar el plazo. Se ofreció en la pregunta, pero al redactar se vio que el plazo es el parámetro `plat.fe.plazo_baja_dias` por tenant: la UI tendría que leerlo con otro permiso o repetir el 7 por defecto, que podría no ser el vigente. Decide el back y la UI muestra su mensaje.
- **Sí:** mover `descargarArchivo` y `conCuerpoJson` a `shared/ui`. Una tercera copia rompería la regla de código duplicado; `comprobantes-ui` no puede importar de `admin-cliente`.
- **Sí:** mover también `provideFechaPeru` y su adaptador y calendario a `shared/ui`. Decisión del usuario al implementar: la lista necesita el selector de fechas en es-PE y una tercera copia rompería la misma regla.
- **Sí:** baja con `AvisosService.confirmarDestructiva` y motivo, no con panel lateral. Es una confirmación con un solo campo, como las revocaciones de SEG.
- **Sí:** aal2 al pulsar exportar y baja, no al entrar. La lista y el detalle no son sensibles; el patrón es el del 20c.
- **No:** sondeo o SSE en la lista. El monitor se revisa a demanda; el sondeo solo tiene sentido tras una acción del usuario.
- **No (por ahora):** que XML, CDR y PDF se vean en la pestaña nueva. Visto al verificar: el back (53 y 57) firma las tres URL como adjunto (`DESCARGA_COMO_ADJUNTO`) y el navegador las descarga, con lo que la pestaña nueva puede quedar en blanco. Decisión del usuario: firmar el PDF y el XML en línea va en otro spec; este deja la pestaña nueva.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| El 57 cambia nombres de campos o códigos al implementarse | El 58 se implementa después del 57 y toma los DTO reales; los mapeos aíslan los nombres. |
| `X-Sucursal-Id` de la sesión no coincide con la sucursal del comprobante y la baja responde 403 | Se muestra el mensaje de alcance; la baja usa el alcance del permiso, como en el 55. Se prueba en la verificación con un usuario de sucursal. |
| Choque de versión del manifiesto con el 57 u otro spec de la ola | El segundo PR se rebasa y toma la versión siguiente. |
| Mover las utilidades rompe pruebas de `admin-cliente` | Paso 2 aislado, con sus pruebas en verde antes de seguir. |
| El detalle del 57 no lista `modo_envio`, que decide si se muestra «Reenviar» | Al implementar el 57 se suma `modo_envio` al detalle (cambio de una línea en su DTO). Si no, se muestra «Reenviar» en todo `PENDIENTE_ENVIO` y el 422 `COMPROBANTE_NO_REENVIABLE` da el mensaje. |
| Sin datos en dev para los estados del monitor | Se siembran con el simulador del 50 antes de la verificación. |

## Lo que **no** entra en este spec

- Nota de crédito manual (spec 58b) y nota de débito manual.
- Reenvío en lote y de boletas por resumen.
- Lista en vivo por SSE.
- Ocultar la baja según el plazo del tenant.
- PDF TICKET80.
- Firmar en línea (no como adjunto) las URL del PDF y del XML para verlas en el navegador: toca el back de los specs 53 y 57.
- Conciliación, tablero y alertas de TR-OBS.

Cada uno, si llega, va en su propio spec.
