# SPEC 67b — Auditoría: cumplimiento mensual de solicitudes ARCO en admin-cliente

> **Status:** Implementado
> **Depends on:** SPEC 65, SPEC 67
> **Date:** 2026-12-20
> **Objective:** Dar al responsable de datos del tenant, en `arco-ui`, una página de solo lectura con el cumplimiento mensual de las solicitudes ARCO de un año: total, en plazo, fuera de plazo, en curso y porcentaje por mes, más el total anual, sobre `GET /v1/aud/arco/cumplimiento` del spec 65 (UI de TR-RNF-116).

## Por qué existe este spec

Fila 67b de `docs/roadmap-specs.md`. El 67 dejó la tabla de cumplimiento fuera para no pasar el tope de 10 h (decisión del usuario). El 65 ya expone la consulta. Sin pantalla, el responsable no puede ver si cumple los plazos de la Ley 29733.

Estimado: 2 a 3 h (0,5 h modelo, cliente y utilidad; 1 h página; 0,5 h verificación; 0,5 h cierre).

Lo que hay en el código hoy (revisado al redactar):

- `libs/plataforma/auditoria/src/interface/arco.controller.ts` (65): `GET /v1/aud/arco/cumplimiento?anio` con `plat.arco.atender`, declarado antes de `:id`. Sin `anio`, toma el año actual en hora de Perú. El año va de 2000 a 9999 (400 fuera de rango).
- `arco.http.ts`: `CumplimientoArcoDto { anio, meses: CumplimientoMensualArcoDto[] }`, siempre los doce meses (con ceros en los que no recibieron solicitudes). Cada mes trae `mes`, `total`, `en_plazo`, `fuera_de_plazo`, `en_curso` y `porcentaje_en_plazo` (dos decimales; `null` si ninguna tiene resultado).
- `domain/arco/cumplimiento-arco.ts`: el porcentaje es en plazo sobre en plazo más fuera de plazo. Una abierta con el plazo vencido cuenta como fuera de plazo.
- `arco-ui` (67): bandeja, registro y detalle, cliente `arco.cliente.ts` sin la ruta de cumplimiento y `utils/hoy-en-peru.ts`.

## Alcance

**Entra:**

- **Ruta** `admin/arco/cumplimiento` en `arco-ui.routes.ts`, antes de `:id`, con `plat.arco.atender` (la misma guarda de la bandeja, aal2 incluido).
- **Enlace** desde la cabecera de la bandeja: botón «Cumplimiento» (icono `insights`), junto a «Registrar solicitud».
- **Página** `arco-cumplimiento` (pantalla tipo «lista», sin filtros ni paginado):
  - Selector de año con botones «año anterior» y «año siguiente» y el año al medio. «Año siguiente» se deshabilita en el año actual de Perú; «año anterior», en 2000. El año va en la URL (`?anio=2025`); sin parámetro, el actual.
  - `vit-tabla` con los doce meses: mes (nombre en español), total, en plazo, fuera de plazo, en curso y porcentaje en plazo. Porcentaje `null`: «—». Un «fuera de plazo» mayor que cero se muestra con el token de color de error.
  - Fila final «Total del año» con las sumas y el porcentaje calculado con la misma regla del back (en plazo sobre en plazo más fuera de plazo, dos decimales, «—» si no hay ninguna con resultado).
  - Texto de ayuda bajo el título: «Por mes de recepción. Las abiertas con el plazo vencido cuentan como fuera de plazo».
  - Año sin solicitudes (total anual 0): `vit-estado-vacio` «Sin solicitudes recibidas en AAAA», con el selector de año visible.
  - Carga con `vit-cargando`; error de red con el manejo general del shell.
- **Diseño UI**: parte de la pantalla tipo «lista» del canvas «Vitrina · Diseño UI». Cambia en que no tiene filtros ni paginado, lleva el selector de año y una fila de total. Se verifica en tema claro y oscuro y a 600 px (`ColumnaTabla.movil`: mes, total, fuera de plazo y porcentaje).

**No entra (specs futuros):**

- Clic en un mes para abrir la bandeja filtrada: el listado no filtra por fecha de recepción. Decisión del usuario.
- Gráficos. Decisión del usuario: solo tabla.
- Exportar a XLSX o tablero en reportes (TR-REP).
- Cambios en el back.

## Base de código reutilizada

| Pieza | Qué se hace |
| --- | --- |
| `arco-ui` (67) | Rutas, cliente, `hoy-en-peru.ts` y la cabecera de la bandeja. |
| `ConsultarCumplimientoArco` y `GET /v1/aud/arco/cumplimiento` (65) | Fuente de los datos, sin cambios. |
| `shared/ui` (15, 15b-e) | `vit-tabla`, `vit-estado-vacio`, `vit-cargando`. |

## Modelo de datos

Sin tablas, migraciones ni cambios de API. Front en `libs/plataforma/arco-ui/src/lib/`:

- `models/cumplimiento-arco.ts`: `CumplimientoArcoDto`, `CumplimientoMensualArcoDto` y su mapeo a `CumplimientoArco { anio, meses: CumplimientoMensualArco[] }` en camelCase.
- `services/arco.cliente.ts`: `cumplimiento(anio)`.
- `utils/total-cumplimiento.ts`: `totalAnual(meses)` (sumas y porcentaje) y `porcentajeEnPlazo(enPlazo, fueraDePlazo)`. Funciones puras con la regla del back.
- `utils/rango-anios.ts`: `ANIO_MINIMO_CUMPLIMIENTO = 2000` y `anioValido(texto, anioActual)` para el parámetro de la URL (fuera de rango o no numérico: el actual).
- `pages/arco-cumplimiento/arco-cumplimiento.page.*`.
- `models/mensajes-arco.ts`: textos de la página.
- `src/testing/`: respuesta de ejemplo de cumplimiento.

## Plan de implementación

1. **Modelo, cliente y utilidades.** Mapeo, `cumplimiento(anio)`, `totalAnual` y `anioValido`, con pruebas: total de un año con meses vacíos, porcentaje `null` sin resultados, redondeo a dos decimales igual al back, año fuera de rango.
2. **Página y ruta.** Ruta antes de `:id`, botón en la bandeja, selector de año con la URL, tabla con fila de total, vacío y carga. Prueba de la página con el doble del cliente.
3. **Verificación con Playwright** (abajo).
4. **Cierre.** `code-simplifier` sobre los archivos tocados; `npx nx run-many -t lint test -p arco-ui plataforma-admin`.

### Verificación con Playwright

Con `plataforma-admin` levantada y la sesión falsa con `PLAT_RESPONSABLE_DATOS` y aal2, y solicitudes de ejemplo del 67:

- Desde la bandeja, «Cumplimiento» abre la página del año actual con los doce meses y la fila de total.
- «Año anterior» cambia la URL a `?anio=AAAA-1` y recarga; «año siguiente» está deshabilitado en el año actual.
- Un año sin solicitudes muestra el estado vacío.
- `admin/arco/cumplimiento` no cae en la ruta del detalle.
- Consola sin errores; capturas en claro, oscuro y a 600 px.

## Criterios de aceptación

- [ ] «Cumplimiento» aparece en la bandeja y abre `admin/arco/cumplimiento`; sin `plat.arco.atender` la ruta va a sin permiso; sin aal2 pide el segundo factor.
- [ ] La tabla muestra los doce meses con total, en plazo, fuera de plazo, en curso y porcentaje; el porcentaje `null` se ve «—».
- [ ] La fila «Total del año» suma cada columna y calcula el porcentaje con la regla del back.
- [ ] El año va en la URL; «año siguiente» se deshabilita en el año actual de Perú y «año anterior» en 2000; un `?anio` inválido muestra el actual.
- [ ] Un año sin solicitudes muestra el estado vacío con el selector visible.
- [ ] Sin cambios en el back.
- [ ] Solo tokens de color; verificado con Playwright en tema claro y oscuro y a 600 px; consola sin errores.
- [ ] El código nuevo sigue la sección «Código limpio» y la estructura de libs Angular de `CLAUDE.md`; la página con `templateUrl` y `styleUrl`.
- [ ] `npx nx run-many -t lint test -p arco-ui plataforma-admin` verde; `nx affected` verde en el CI del PR.

## Decisiones

- **Sí:** página propia enlazada desde la bandeja, con tabla y total anual. Decisión del usuario.
- **Sí:** solo lectura, sin clic por mes. Decisión del usuario: no toca el back.
- **No:** gráfico. Decisión del usuario; no hay lib de gráficos en el front.
- **Sí:** el total anual se calcula en el front con la regla del back. La API no lo trae y sumar doce filas no justifica cambiarla.
- **Sí:** año en la URL, para recargar o compartir el enlace sin perderlo.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| La regla del porcentaje cambia en el back y el total del front queda distinto | La prueba de `totalAnual` usa los mismos casos que `test/arco-atencion.casos-de-uso.spec.ts` (redondeo y `null`); si el back cambia, el spec que lo cambie actualiza los dos. |
| El año actual se toma en hora del navegador y no de Perú en la noche del 31 de diciembre | Se usa `hoy-en-peru.ts` del 67. |

## Lo que **no** entra en este spec

- Bandeja filtrada por mes.
- Gráficos.
- Exportación y tablero en reportes.

Cada uno, si llega, va en su propio spec.
