# SPEC 119b — Facturación electrónica: panel «Registro de ventas» en el monitor para descargar el TXT SIRE o el XLSX del periodo

> **Status:** Implementado
> **Depends on:** SPEC 119, SPEC 58, SPEC 62, SPEC 15b, SPEC 15c, SPEC 15d
> **Date:** 2026-12-07
> **Objective:** Permitir al encargado de facturación descargar, desde la lista del monitor de comprobantes, el registro de ventas de una empresa y un mes en TXT de reemplazo SIRE o en XLSX, con un panel lateral que pide empresa, periodo y formato sobre la API del spec 119 (UI de TR-RF-064).

## Por qué existe este spec

Sale de dejar la UI fuera del 119 (decisión del usuario, para no pasar de 10 h). No tiene fila en `docs/roadmap-specs.md` todavía. Se escribe antes de implementar el 119; **no se implementa hasta que el 119 esté en main** y hasta que el 58b haya llegado a main (los dos tocan `comprobantes-ui`).

Estimado: 4 h (0,5 h modelos y cliente, 1,5 h panel, 1 h acción en el monitor y paso por MFA, 1 h verificación). El canvas ya está hecho.

Lo que hay en el código hoy (revisado al redactar):

- `libs/plataforma/comprobantes-ui`: `monitor-lista.page` (58) con el botón «Exportar XLSX» bajo `*siPermiso="permisos.exportar"`, `PasoMfaService` (`vigente()`, `verificar(retorno)`), `monitor.cliente.ts` (`exportar` pide un blob, toma el nombre de `Content-Disposition` y convierte el 422 en `ErrorFe`), `emisores.cliente.ts` (`listar()` devuelve todas las empresas activas con su emisor), `models/permisos-fe.ts`, `utils/solicitar.ts`.
- 58b (en curso en la rama `spec-58b-fe-nota-credito-ui`): patrón de acción con MFA al pulsar y retorno con `?accion=nota-credito`, que al volver abre el panel y quita el parámetro con `replaceUrl`. Toca `monitor-detalle`, no `monitor-lista`.
- `shared/ui`: `PanelLateralService` (ancho `min(480px, 100vw)`), `vit-acciones-formulario`, `AvisosService`, `descargarArchivo` y `conCuerpoJson`; `provideFechaPeru` y `AdaptadorFechaPeru`.
- Rol `PLAT_ENCARGADO_FACTURACION` con `plat.fe.consultar` y `plat.fe.exportar`; el 119 le suma `plat.fe.registro_ventas`.
- API del 119: `GET /v1/fe/registro-ventas?empresa_id&periodo=AAAA-MM&formato=SIRE_TXT|XLSX`, permiso `plat.fe.registro_ventas` (sensible, aal2); errores 422 `EXPORTACION_DEMASIADO_GRANDE`, 422 o 404 por periodo o empresa, 403, 401 `MFA_REQUERIDA` y 503 `AUDITORIA_NO_DISPONIBLE`; nombre del archivo en `Content-Disposition`.

## Alcance

**Entra:**

- **Acción «Registro de ventas»** en la barra de la lista del monitor (`/admin/fe/monitor`), visible solo con `plat.fe.registro_ventas`, junto a «Exportar XLSX».
- **Paso por MFA al abrir el panel:** sin MFA vigente, va a la ruta de MFA con retorno `/admin/fe/monitor?…filtros…&accion=registro-ventas`. Al volver, la lista abre el panel y quita `accion` de la URL (`replaceUrl`), conservando los filtros. Con MFA vigente, abre el panel directo.
- **Panel lateral «Registro de ventas»** (`PanelLateralService`, ancho estándar), pantalla tipo Formulario:
  - **Empresa:** `mat-select` con las empresas de `emisores.listar()` que tienen emisor configurado (razón social y RUC). Con una sola, viene elegida y el campo queda de solo lectura. Sin ninguna, el panel muestra `vit-estado-vacio` «No hay empresas con emisor configurado», con el enlace «Ir a Emisor electrónico» (`/admin/fe/emisores`, solo con `plat.fe.configurar`) y sin botón de descarga.
  - **Periodo:** dos `mat-select` lado a lado, «Mes» y «Año» (el actual y los dos anteriores), en hora de Perú; por defecto el mes anterior; se permite el mes en curso, los meses futuros salen deshabilitados. Ayuda: «Del 1 al {último día} de {mes} de {año}, por fecha de emisión.».
  - **Formato:** `mat-radio-group` en tarjetas con ícono y una línea de detalle: «Excel (detalle y totales)» (`XLSX`, por defecto) y «TXT para SIRE» (`SIRE_TXT`).
  - **Nota fija:** «Los comprobantes pendientes de respuesta de SUNAT no se incluyen. El Excel indica cuántos quedaron fuera.»
  - **Pie** `vit-acciones-formulario` con el resumen de lo elegido (empresa · mes año · formato), «Cerrar» y «Descargar». Mientras descarga, el botón queda deshabilitado con indicador de progreso y el texto «Descargando…».
- **Después de descargar:** el archivo se descarga con el nombre de `Content-Disposition`, el panel sigue abierto y sale un aviso breve «Registro descargado · {mes} de {año} · {Excel|TXT}».
- **Canvas** «Vitrina · Diseño UI», página «119b · Registro de ventas»: panel con varias empresas, una empresa fija y descargado en oscuro, más de 10 000 comprobantes, sin empresas, auditoría no disponible en oscuro y a 600 px. Es la referencia visual.
- **Errores en el panel** (mensaje sobre el pie, el panel no se cierra):
  - 422 `EXPORTACION_DEMASIADO_GRANDE`: «El periodo tiene más de 10 000 comprobantes y no se puede descargar desde aquí. Pida el registro por otra vía mientras llega la exportación en segundo plano.».
  - 422 o 404 por periodo o empresa: el mensaje del código de error en español.
  - 503 `AUDITORIA_NO_DISPONIBLE`: «No se pudo registrar la descarga en la auditoría. Intente en unos minutos.».
  - 401 `MFA_REQUERIDA` (el MFA venció con el panel abierto): mismo camino que sin MFA, con retorno `?accion=registro-ventas`.
- **Mensajes en español** en `models/mensajes-registro-ventas.ts`.
- **Verificación** con Playwright en claro, oscuro y 600 px.

**No entra:**

- Página propia u opción de menú nueva; el manifiesto no cambia.
- Acción desde la lista de emisores.
- Recordar la última empresa, periodo o formato entre sesiones.
- Ver el registro en pantalla, enviarlo a SUNAT o compararlo con la propuesta.
- Exportación asíncrona para más de 10 000 filas (spec 81).

## Base de código reutilizada

| Pieza | Qué se hace |
| --- | --- |
| `monitor-lista.page` (58) | Suma la acción, el paso por MFA y la apertura por `?accion=registro-ventas`. |
| `PasoMfaService` (58) | `vigente()` y `verificar(retorno)` con la URL de retorno que lleva la acción. |
| Patrón `?accion=nota-credito` del 58b | Mismo mecanismo para reabrir el panel tras MFA. |
| `monitor.cliente.ts` `exportar` (58) | Patrón de blob, `Content-Disposition` y error de blob con `conCuerpoJson`. |
| `emisores.cliente.ts` `listar()` (62) | Empresas con emisor para el select. |
| `PanelLateralService`, `vit-acciones-formulario`, `vit-estado-vacio`, `AvisosService`, `descargarArchivo`, `provideFechaPeru` (`shared/ui`) | Panel, pie, vacío, aviso, descarga y fechas en hora de Perú. |

## Modelo de datos

Sin datos persistidos ni cambios de API. Tipos nuevos en el front:

| Carpeta | Archivo | Contiene |
| --- | --- | --- |
| `models/` | `registro-ventas.ts` | `FORMATOS_REGISTRO_VENTAS` (`XLSX`, `SIRE_TXT`), `SolicitudRegistroVentas` (`empresaId`, `periodo` `AAAA-MM`, `formato`) y `CODIGOS_ERROR_REGISTRO_VENTAS`. |
| `models/` | `mensajes-registro-ventas.ts` | Textos del panel, la nota, el aviso y los errores. |
| `models/` | `permisos-fe.ts` | Suma `registroVentas: 'plat.fe.registro_ventas'`. |
| `utils/` | `periodo-registro.ts` | `periodoPorDefecto(hoy)` (mes anterior en hora de Perú), `esPeriodoPermitido(periodo, hoy)` y `aTextoPeriodo`. |
| `services/` | `registro-ventas.cliente.ts` | `descargar(solicitud)`: blob con nombre de `Content-Disposition`; errores como `ErrorFe`. |
| `components/` | `panel-registro-ventas/` | `.component.ts` + `.component.html` (+ `.css` solo si hace falta). |
| `pages/` | `monitor-lista/` | Acción, paso por MFA y apertura por `accion`. |

`index.ts` no cambia.

## Plan de implementación

1. **Modelos, utilidades y cliente.** Permiso, formatos, mensajes, `periodo-registro.ts` y `registro-ventas.cliente.ts`, con pruebas: mes anterior en enero da diciembre del año anterior; mes futuro no permitido; el 422 llega como blob y sale como `ErrorFe` con su mensaje.
2. **Panel.** Select de empresas (una sola preseleccionada y de solo lectura; ninguna, vacío), periodo, formato, nota, pie, descarga con aviso, errores en el panel. Pruebas del componente.
3. **Acción en el monitor.** Botón según permiso; sin MFA, a MFA con `?accion=registro-ventas` y los filtros; al volver, abre el panel y quita `accion`; 401 `MFA_REQUERIDA` con el panel abierto toma el mismo camino. Pruebas de la página.
4. **Verificación en el navegador** (MCP Playwright, con la app y la API del 119 levantadas): recorrer los criterios de abajo, consola sin errores, capturas del panel en claro, oscuro y 600 px.
5. **Cierre.** `code-simplifier` sobre los archivos tocados; `npx nx run-many -t lint test -p comprobantes-ui shared-ui plataforma-admin-cliente`.

## Criterios de aceptación

- [ ] Con `plat.fe.registro_ventas`, la lista del monitor muestra «Registro de ventas»; sin él, no aparece.
- [ ] Sin MFA vigente, «Registro de ventas» lleva a MFA y al volver el panel está abierto, los filtros de la lista siguen y la URL ya no tiene `accion`.
- [ ] Con una sola empresa con emisor, viene elegida y no se puede cambiar; con varias, se elige del select; sin ninguna, el panel muestra el estado vacío y no tiene «Descargar».
- [ ] El periodo viene en el mes anterior (en hora de Perú) y no se pueden elegir meses futuros.
- [ ] «Descargar» en XLSX y en TXT baja el archivo con el nombre que manda la API, deja el panel abierto y muestra «Registro descargado».
- [ ] Con más de 10 000 comprobantes, el panel muestra el mensaje de `EXPORTACION_DEMASIADO_GRANDE` y no se cierra.
- [ ] Un 503 de auditoría muestra su mensaje en el panel.
- [ ] Si el MFA vence con el panel abierto, «Descargar» lleva a MFA y al volver el panel está abierto otra vez.
- [ ] El panel se ve bien en tema claro y oscuro y a 600 px, solo con tokens de color, y usa `PanelLateralService` y `vit-acciones-formulario`.
- [ ] Consola del navegador sin errores en el recorrido.
- [ ] El código nuevo sigue la sección «Código limpio» y la estructura de libs Angular de `CLAUDE.md` (un artefacto por archivo, plantillas en `.html`, pruebas junto a su archivo).
- [ ] `npx nx run-many -t lint test -p comprobantes-ui shared-ui plataforma-admin-cliente` verde; `nx affected` verde en el CI del PR.

## Decisiones

- **Sí:** panel lateral desde la lista del monitor, sin página ni menú nuevo. Decisión del usuario. No toca el manifiesto ni `monitor-detalle`, que es lo que cambia el 58b.
- **Sí:** select con las empresas que tienen emisor configurado; si hay una, preseleccionada y de solo lectura. Decisión del usuario. El registro necesita el RUC del emisor.
- **Sí:** por defecto el mes anterior; se permite el mes en curso; nada futuro. Decisión del usuario. El registro se presenta el mes siguiente.
- **Sí:** MFA al abrir el panel, con retorno `?accion=registro-ventas` (patrón del 58b). Decisión del usuario. Así no se pierde lo llenado.
- **Sí:** pantalla tipo Formulario en panel lateral, dibujada en el canvas (página «119b · Registro de ventas»). Al principio se decidió no dibujarla; el usuario pidió después el diseño en el canvas.
- **Sí:** mes y año en dos selects, no un calendario. Un registro es siempre un mes completo; un selector de días sobra.
- **Sí:** después de descargar, panel abierto y aviso breve; nota fija sobre los pendientes excluidos. Decisión del usuario. Permite bajar el otro formato u otro mes sin reabrir.
- **Sí:** XLSX como formato por defecto. Es el que lee el encargado; el TXT es para subir a SIRE.
- **No:** mostrar en el panel la cantidad de pendientes excluidos. La API devuelve un archivo, no un resumen; el XLSX ya la trae.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| El paso 1 del 119 cambia la API (parámetros o errores) | Este spec se revisa contra el 119 implementado antes de empezar. |
| El 58b cambia `PasoMfaService` o el patrón de `accion` | Se implementa después de que el 58b llegue a main y se usa lo que haya quedado. |
| `emisores.listar()` exige un permiso que el usuario no tiene | El rol `PLAT_ENCARGADO_FACTURACION` ya tiene `plat.fe.consultar`; si otro rol recibe `plat.fe.registro_ventas` sin él, el panel muestra el error de carga. Se revisa en la verificación. |

## Lo que **no** entra en este spec

- Página u opción de menú propia.
- Acción desde la lista de emisores.
- Recordar la última selección.
- Envío a SUNAT o comparación con la propuesta.
- Exportación asíncrona (spec 81).

Cada uno, si llega, va en su propio spec.
