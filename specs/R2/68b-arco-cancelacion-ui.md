# SPEC 68b — Auditoría: botón de ejecución de la cancelación ARCO y resultado por sistema en admin-cliente

> **Status:** Implementado
> **Depends on:** SPEC 67, SPEC 68, SPEC 16a
> **Date:** 2026-12-20
> **Objective:** Agregar al detalle de `arco-ui` el botón para ejecutar o reintentar la cancelación de una solicitud ARCO procedente, con MFA reciente y confirmación destructiva, y una sección con el resultado de cada sistema, sobre `POST /v1/aud/arco/:id/cancelacion` del spec 68 (UI de TR-RF-090).

## Por qué existe este spec

Fila 68b de `docs/roadmap-specs.md`. El 68 hace la anonimización en el back y deja la UI fuera para no pasar el tope de 10 h (decisión del usuario). El 67 no ofrece «Marcar ejecutada» en una `CANCELACION`. Sin este spec, una cancelación decidida queda en `EN_EJECUCION` sin forma de ejecutarla desde la pantalla.

Estimado: 2 a 3 h (0,5 h modelo, cliente y acciones; 1 h botón, confirmación y sección; 0,5 h verificación; 0,5 h cierre).

Lo que habrá en el código al empezar (68 y 67 implementados):

- `POST /v1/aud/arco/:id/cancelacion` con `plat.arco.cancelar` (sensible: aal2 y MFA de 15 min como máximo), cuerpo `{ version, confirmado: true }`:
  - 409 si no es `CANCELACION` en `EN_EJECUCION` con decisión `PROCEDE` o `PROCEDE_PARCIAL` y sin `ejecutada_en`, o si cambió la versión.
  - 422 sin `confirmado`.
  - 401 `MFA_REQUERIDA` sin MFA reciente.
  - Corre los ejecutores pendientes o en `ERROR`; si ninguno queda en `ERROR`, pone `ejecutada_en`. El mismo pedido repetido no vuelve a correr un ejecutor terminado.
- `GET /v1/aud/arco/:id` suma `cancelacion: [{ ejecutor, resultado, detalle, ejecutado_en, intentos }]`. `resultado`: `PENDIENTE`, `ANONIMIZADO`, `BLOQUEADO_LEGAL`, `SIN_DATOS` o `ERROR`. `detalle`: conteos sin datos personales (`{ contactos: 2, direcciones: 1, consentimientos_revocados: 3 }`, `{ comprobantes: 3 }`).
- `arco-ui` (67): `utils/acciones-arco.ts` (qué acciones admite un detalle), `utils/etiqueta-campo.ts`, detalle con `vit-grupo-plegable` y la regla de qué sección se expande por estado. «Responder» ya se ofrece en `EN_EJECUCION` con `ejecutada_en`.
- `AccionSensibleService.exigirMfa()` (`shared/shell`, 16a y 17b): si el MFA no está vigente avisa y va a la verificación con retorno. El `authInterceptor` (13) lleva a la verificación ante un 401 `MFA_REQUERIDA`.
- `AvisosService.confirmarDestructiva` (`shared/ui`): título, texto, botón de confirmar propio y estilo destructivo.

## Alcance

**Entra:**

- **Acción «Ejecutar cancelación»** en el encabezado del detalle, con la clase `vit-destructivo`:
  - Se ve con `plat.arco.cancelar` (`*siPermiso`), derecho `CANCELACION`, estado `EN_EJECUCION`, decisión `PROCEDE` o `PROCEDE_PARCIAL` y sin `ejecutada_en`.
  - Si algún ejecutor está en `ERROR`, se llama «Reintentar cancelación» y la confirmación dice que solo corren los sistemas con error.
- **Flujo al pulsar**:
  1. `AccionSensibleService.exigirMfa()`; si devuelve `false`, no sigue.
  2. `AvisosService.confirmarDestructiva`:
     - título «Ejecutar la cancelación de ARCO-AAAA-NNNNN»;
     - texto «Personas y notificaciones: se anonimizan los datos del titular. Facturación: los comprobantes se conservan por obligación legal. No se puede deshacer.»;
     - botón «Ejecutar cancelación».
  3. `POST …/cancelacion` con la `version` del detalle y `confirmado: true`; el botón se deshabilita mientras corre.
  4. Recarga el detalle. Sin `ERROR`: toast de éxito «Cancelación ejecutada; ya puedes responder al titular». Con algún `ERROR`: aviso de advertencia «N sistemas con error. Reintenta la cancelación».
  - Errores:
    - 409: «La solicitud cambió» y recarga, como el resto del 67.
    - 401 `MFA_REQUERIDA`: lo maneja el `authInterceptor`.
    - 403: va a sin permiso.
- **Sección «Cancelación»** (`vit-seccion-plegable`) en el detalle:
  - Solo en derecho `CANCELACION` con decisión `PROCEDE` o `PROCEDE_PARCIAL`.
  - `vit-tabla` con una fila por ejecutor: sistema, resultado, detalle, fecha de ejecución e intentos.
    - Sistema: etiqueta legible (`PER` «Personas», `NOT` «Notificaciones», `FE` «Facturación»). Un código sin etiqueta se muestra tal cual, para los productos futuros.
    - Resultado: `vit-chip-estado` con `TONOS_RESULTADO_CANCELACION`.
    - Detalle: los conteos en texto («Contactos: 2 · Direcciones: 1»), con `etiqueta-campo.ts`.
    - Fecha en hora de Perú.
  - Sin filas (todavía no se ejecutó): «Sin ejecutar».
  - Resumen en la cabecera de la sección: «Pendiente», «Ejecutada el …» o «N con error».
  - **Expansión** (amplía la regla del 67): en una `CANCELACION` en `EN_EJECUCION` sin `ejecutada_en`, o con algún `ERROR`, se expande «Cancelación» en vez de «Decisión y respuesta».
- **Tonos** de `TONOS_RESULTADO_CANCELACION`: `PENDIENTE` `info`, `ANONIMIZADO` `exito`, `BLOQUEADO_LEGAL` `advertencia`, `SIN_DATOS` `neutro` y `ERROR` `error`.
- **Diseño UI**: parte de la pantalla tipo «detalle» y de la «confirmación» del canvas «Vitrina · Diseño UI», sin páginas nuevas. Cambia en la sección nueva y en el botón destructivo del encabezado. Se verifica en tema claro y oscuro y a 600 px (`ColumnaTabla.movil`: sistema y resultado).

**No entra (specs futuros):**

- Cambios en el back: todo lo pone el 68.
- Confirmaciones asíncronas de productos y su alerta de 24 h (TR-CA-222).
- Escribir el número de la solicitud para confirmar. Decisión del usuario.
- Pantalla de la persona anonimizada en PER.

## Base de código reutilizada

| Pieza | Qué se hace |
| --- | --- |
| `arco-ui` (67) | Cliente, modelo del detalle, `acciones-arco.ts`, `etiqueta-campo.ts`, manejo de 409 y expansión de secciones. |
| `AccionSensibleService` (`shared/shell`, 16a, 17b) | MFA vigente antes de confirmar, como en la aprobación de soporte. |
| `AvisosService.confirmarDestructiva`, `vit-destructivo` (`shared/ui`) | Confirmación de la acción irreversible. |
| `vit-tabla`, `vit-chip-estado`, `vit-seccion-plegable` (15, 15b-e) | Sección de resultado. |

## Modelo de datos

Sin tablas, migraciones ni cambios de API. Front en `libs/plataforma/arco-ui/src/lib/`:

- `models/solicitud-arco.ts`: `EjecucionCancelacionArcoDto` y su mapeo a `EjecucionCancelacionArco { ejecutor, resultado, detalle: Record<string, number> | null, ejecutadoEn, intentos }`. `cancelacion` en el detalle (lista vacía si la API no la trae).
- `models/estados-arco.ts`: `RESULTADOS_CANCELACION`, `TONOS_RESULTADO_CANCELACION` y etiquetas.
- `models/ejecutores-cancelacion.ts`: `ETIQUETAS_EJECUTOR` (`PER`, `NOT`, `FE`).
- `models/mensajes-arco.ts`: textos del botón, la confirmación, los avisos y la sección.
- `services/arco.cliente.ts`: `ejecutarCancelacion(id, version)`.
- `utils/acciones-arco.ts`: acción `ejecutarCancelacion` con su variante de reintento.
- `utils/resumen-cancelacion.ts`: resumen de la sección y si hay ejecutores en `ERROR` (función pura).
- `components/seccion-cancelacion-arco/`: la tabla de resultados.
- `pages/arco-detalle/`: botón, flujo y la sección.
- `src/testing/`: detalles de ejemplo de cancelación: sin ejecutar, completa y con un `ERROR`.

## Plan de implementación

1. **Modelo, cliente y acciones.** Mapeo de `cancelacion`, `ejecutarCancelacion`, `acciones-arco` y `resumen-cancelacion` con pruebas:
   - se ofrece solo en `CANCELACION` + `EN_EJECUCION` + decisión procedente + sin `ejecutada_en`;
   - no se ofrece en `IMPROCEDENTE` ni en rectificación;
   - pasa a «Reintentar» con un `ERROR`;
   - desaparece con `ejecutada_en`.
2. **Botón y flujo.** `exigirMfa`, `confirmarDestructiva`, envío y recarga, avisos según el resultado y 409. Pruebas de la página con el doble del cliente:
   - cancelar la confirmación no envía nada;
   - `exigirMfa` en `false` no abre la confirmación.
3. **Sección.** Componente, tonos, etiquetas, conteos y regla de expansión.
4. **Verificación con Playwright** (abajo).
5. **Cierre.** `code-simplifier` sobre los archivos tocados; `npx nx run-many -t lint test -p arco-ui plataforma-admin`.

### Verificación con Playwright

Con `plataforma-admin` levantada, la API del 68 y la sesión falsa con `PLAT_RESPONSABLE_DATOS` (con `plat.arco.cancelar`), aal2 y MFA vigente:

- Una `CANCELACION` decidida `PROCEDE` en `EN_EJECUCION`:
  - la sección «Cancelación» está expandida y dice «Sin ejecutar»;
  - «Ejecutar cancelación» abre la confirmación destructiva; al cancelar no pasa nada;
  - al confirmar, la tabla muestra `PER` «Anonimizado», `NOT` y `FE` con su resultado y conteos;
  - el botón desaparece y aparece «Responder».
- Con la respuesta de la API simulada con `page.route`, un detalle con `NOT` en `ERROR` muestra «Reintentar cancelación», la sección expandida y el resumen «1 con error».
- Sesión sin MFA vigente: el botón lleva a la verificación sin abrir la confirmación.
- Sesión sin `plat.arco.cancelar`: el botón no se ve.
- Una `RECTIFICACION` no muestra la sección ni el botón.
- Consola sin errores; capturas del detalle con la sección y de la confirmación en claro, oscuro y a 600 px.

## Criterios de aceptación

- [ ] «Ejecutar cancelación» solo se ve con `plat.arco.cancelar` en una `CANCELACION` en `EN_EJECUCION`, con decisión `PROCEDE` o `PROCEDE_PARCIAL` y sin `ejecutada_en`.
- [ ] Sin MFA vigente lleva a la verificación con retorno y no abre la confirmación; un 401 `MFA_REQUERIDA` de la API también lleva a verificar.
- [ ] La confirmación es destructiva, dice qué pasa en cada sistema y que no se puede deshacer; cancelarla no envía nada.
- [ ] El pedido lleva la `version` del detalle y `confirmado: true`; el botón no admite doble envío.
- [ ] Al terminar, el detalle se recarga: sin errores avisa que ya se puede responder; con errores, cuántos sistemas fallaron, y el botón pasa a «Reintentar cancelación».
- [ ] Un 409 avisa «La solicitud cambió» y recarga.
- [ ] La sección «Cancelación» muestra sistema, resultado con su tono, conteos legibles, fecha e intentos; un código de ejecutor desconocido se muestra tal cual.
- [ ] La sección se expande en una cancelación pendiente o con error y no aparece en otros derechos ni en una cancelación `IMPROCEDENTE`.
- [ ] Sin cambios en el back.
- [ ] Solo tokens de color; verificado con Playwright en tema claro y oscuro y a 600 px; consola sin errores.
- [ ] El código nuevo sigue la sección «Código limpio» y la estructura de libs Angular de `CLAUDE.md`; componentes con `templateUrl` y `styleUrl`.
- [ ] `npx nx run-many -t lint test -p arco-ui plataforma-admin` verde; `nx affected` verde en el CI del PR.

## Decisiones

- **Sí:** `exigirMfa` y después `confirmarDestructiva`, sin escribir el número. Decisión del usuario. Es el mismo patrón de las demás acciones sensibles.
- **Sí:** sección propia «Cancelación» en el detalle. Decisión del usuario. No se mezcla con la respuesta.
- **Sí:** el mismo botón reintenta los ejecutores en `ERROR`. El endpoint del 68 ya corre solo los pendientes o fallidos.
- **Sí:** etiqueta por código de ejecutor con respaldo al código crudo. Un producto que sume su ejecutor no obliga a tocar la UI para verse.
- **No:** confirmación con texto escrito ni panel lateral. Decisión del usuario.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| El MFA vence entre la confirmación y el envío | La API responde 401 `MFA_REQUERIDA` y el `authInterceptor` lleva a verificar; al volver, el reintento no repite lo ya hecho. |
| El 68 cambia la forma de `cancelacion` en el detalle al implementarse | Este spec se implementa después del 68 y toma el contrato real; el mapeo está en un solo archivo. |
| La ejecución tarda varios segundos con muchos mensajes | El botón queda deshabilitado con indicador de carga; el back es idempotente si se repite. |

## Lo que **no** entra en este spec

- Cambios en el back.
- Confirmaciones de productos y alerta de 24 h.
- Confirmación con texto escrito.
- Vista de la persona anonimizada en PER.

Cada uno, si llega, va en su propio spec.
