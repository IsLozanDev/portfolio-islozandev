# SazónPOS · integración mínima: checklist de contexto

Checklist de los paquetes de contexto para `/spec` (no son specs) de la hoja `docs/roadmap-sazonpos.md`. Estado: **Draft** (2026-12-27). Escrito: `sp-linea-base-y-cc00.md`.

Fuentes comunes, fuera del repo:

- Estado e integración: `D:\Proyecto\_isLozanDev\_vitrina-isdev\restaurant-status-pendiente-e-integracion` (informe de brechas, control de cambios, zip con SQL, código y `datos/endpoints.tsv`, `datos/matriz.json`).
- SRS: `D:\Proyecto\_isLozanDev\_vitrina-isdev\rf-rnf\SRS_REST_SazonPOS.xlsx` (hojas RF, Criterios GWT, Reglas de negocio, RNF, Componentes).
- Código: `D:\Proyecto\_isLozanDev\restaurant` (`backend/src/modules`, `restaurant-frontend/src/app`).
- Plan: `3_plan.json`, PL-07, PL-08.

## Qué trae cada paquete

- [ ] Alcance, dependencias y partición en specs de 10 h como máximo.
- [ ] RF del SRS REST con permiso, reglas (REST-RN) y RNF propios.
- [ ] Criterios GWT del SRS por ID y los que faltan.
- [ ] RFC del control de cambios: qué se conserva del SQL y del código del zip y qué cambia frente al modelo real de plataforma.
- [ ] Código actual del restaurante que se toca: archivos, entidades, endpoints del Anexo A.
- [ ] Contrato con la plataforma: tabla, función, endpoint o evento, con el spec que lo implementó.
- [ ] Migración y su reversión; interruptor si cambia comportamiento.
- [ ] Dudas abiertas para el usuario.

## Checklist de paquetes

| | Archivo (`docs/spec-context/sazonpos/`) | Specs | RFC e historias | Fuentes propias | Estado |
|---|---|---|---|---|---|
| [x] | `sp-linea-base-y-cc00.md` | SP-01, SP-02 | CC-00, F-01; hallazgos P0, P1 y P2 | Informe de brechas §4; control de cambios §3 y CC-00; `git status` del repo; `backend/fix-*.js`, `db_backup/` | Escrito (2026-12-27) |
| [ ] | `sp-base-compartida-org.md` | SP-03 a SP-06 | CC-01, C-01; ADR-21; PL-08 | `10_cc01_organizacion.sql`, `datos/matriz.json`; specs 03, 06, 07, 12, 17a; `db/01a_org*.sql`, `db/01b_seg*.sql`; `plat.manifiesto.json` | Pendiente |
| [ ] | `sp-auth-supabase.md` | SP-07, SP-08 | CC-10, C-03, U-06; PL-07 | Specs 04, 05, 08, 13, 14; `backend/src/modules/auth`; `restaurant-frontend/src/app/core/auth.service.ts` | Pendiente |
| [ ] | `sp-permisos-y-shell.md` | SP-09 a SP-12 | CC-02, CC-08, C-04, C-07; ADR-23 | `11_cc02_seguridad.sql`, `codigo/src/plataforma`, `datos/endpoints.tsv`; specs 07, 13, 15; `main-layout.component.ts` | Pendiente |
| [ ] | `sp-correlativos-parametros-eventos.md` | SP-13, SP-14 | CC-03, CC-05, CC-07, C-02, C-08 | `12_cc03`, `14_cc05`, `16_cc07`; specs 09, 10, 11, 20a, 72; `core.restaurants` (análisis del 2026-11-27) | Pendiente |
| [ ] | `sp-caja-multipago.md` | SP-15 | Hallazgo P1 de caja | `backend/src/modules/pos`, `payments`; RF-054 a 058 | Pendiente |
| [ ] | `sp-facturacion-desde-caja.md` | SP-16 a SP-20 | CC-04 (mínimo), CC-09, R2-13, R2-14 | `13_cc04_catalogos.sql` (solo códigos); specs 28, 48, 49 a 59, 60, 62; `docs/spec-context/tr-fe/README.md`; `pos-checkout.service.ts` | Pendiente |
| [x] | `../tr-edge/edge-enrolamiento-impresion.md` | 132, 133 | TR-RF-134, 135 | Ya existe; revisar que `apps/edge` cubra el canal con un backend de producto fuera del monorepo | Escrito |
| [ ] | `sp-estaciones-impresion.md` | SP-21, SP-22 | — | RF-022, 045, 046, 049, 136; `orders.gateway.ts`; panel de producción; ticket del spec 53 | Pendiente |
| [ ] | `sp-brechas-producto.md` | SP-23 a SP-26 | — | RF-011, 032, 039, 040, 063, 104, 105 con sus GWT; `pos-report.service.ts`, `table-sessions.service.ts` | Pendiente |
| [ ] | `sp-salida-produccion.md` | SP-27 a SP-31 | Q-01 a Q-04, P-01 a P-04, R2-15 | `docs/ops/staging.md`, `docs/ops/supabase-ambientes.md`; control de cambios §6 y §9.1; pendientes de staging de la plataforma | Pendiente |

## Checklist de specs

| | SP | Slug | Paquete | Estado |
|---|---|---|---|---|
| [x] | 01 | linea-base-repo | sp-linea-base-y-cc00 | Implementado el 2026-12-28 (`specs/SazonPOS/SP-01-linea-base-repo.md`; PR #1 de `project-restaurant`) |
| [x] | 02 | cc00-parche-seguridad | sp-linea-base-y-cc00 | Implementado el 2026-12-28 (`specs/SazonPOS/SP-02-cc00-parche-seguridad.md`; PR #2 de `project-restaurant`, abierto con el CI en verde; falta el humo manual) |
| [x] | 03 | plat-manifiesto-rest | sp-base-compartida-org | Implementado el 2026-12-28 (`specs/SazonPOS/SP-03-plat-manifiesto-rest.md`, redactado sin el paquete de contexto; aplicado en Supabase dev; PR #100) |
| [x] | 04 | plat-contrato-bd-producto | sp-base-compartida-org | Implementado el 2026-12-28 (`specs/SazonPOS/SP-04-plat-contrato-bd-producto.md`, redactado sin el paquete de contexto; aplicado en Supabase dev con humo por el pooler; PR #101) |
| [x] | 05 | bd-en-proyecto-plataforma | sp-base-compartida-org | Implementado el 2026-12-28 (`specs/SazonPOS/SP-05-bd-en-proyecto-plataforma.md`; PR #3 de `project-restaurant`; aplicado en Supabase dev con humo en el navegador) |
| [x] | 06 | cc01-organizacion | sp-base-compartida-org | Implementado el 2026-12-28 (`specs/SazonPOS/SP-06-cc01-organizacion.md`, redactado sin el paquete de contexto; PR #103 y PR #4 de `project-restaurant`; aplicado en Supabase dev con humo en el navegador) |
| [x] | 07 | cc10-auth-supabase-back | sp-auth-supabase | Implementado el 2026-12-30 (`specs/SazonPOS/SP-07-cc10-auth-supabase-back.md`, redactado sin el paquete de contexto; PR #105 y PR #6 de `project-restaurant`; aplicado en Supabase dev con humo contra la API) |
| [x] | 08 | cc10-auth-supabase-front | sp-auth-supabase | Implementado el 2026-12-30 (`specs/SazonPOS/SP-08-cc10-auth-supabase-front.md`, redactado sin el paquete de contexto; PR #107 y PR #7 de `project-restaurant`; probado en Supabase dev) |
| [x] | 09 | cc02-contexto-y-guard | sp-permisos-y-shell | Implementado el 2026-12-30 (`specs/SazonPOS/SP-09-cc02-contexto-y-guard.md`, redactado sin el paquete de contexto; PR #109 y PR #8 de `project-restaurant`; probado en Supabase dev) |
| [x] | 10 | cc02-permisos-controladores-a | sp-permisos-y-shell | Implementado el 2026-12-30 (`specs/SazonPOS/SP-10-cc02-permisos-controladores-a.md`, redactado sin el paquete de contexto; PR #9 de `project-restaurant`; probado en Supabase dev) |
| [x] | 11 | cc02-permisos-controladores-b | sp-permisos-y-shell | Implementado el 2026-12-30 (`specs/SazonPOS/SP-11-cc02-permisos-controladores-b.md`; PR #10 y #11 de `project-restaurant`; probado en Supabase dev) |
| [x] | 12 | cc08-shell-minimo | sp-permisos-y-shell | Implementado el 2026-12-30 (`specs/SazonPOS/SP-12-cc08-shell-minimo.md`; PR #12 de `project-restaurant`; probado en Supabase dev) |
| [x] | 12b | cc08-acciones-por-permiso | sp-permisos-y-shell | Implementado el 2026-12-30 (`specs/SazonPOS/SP-12b-cc08-acciones-por-permiso.md`; PR #13 de `project-restaurant`; probado en Supabase dev) |
| [x] | 13 | cc03-cc05-correlativos-parametros | sp-correlativos-parametros-eventos | Implementado el 2026-12-30 (`specs/SazonPOS/SP-13-cc03-cc05-correlativos-parametros.md`; PR #15 de `project-restaurant`; probado en Supabase dev) |
| [x] | 14 | cc07-eventos-auditoria | sp-correlativos-parametros-eventos | Implementado el 2026-12-31 (`specs/SazonPOS/SP-14-cc07-eventos-auditoria.md`; PR #16 de `project-restaurant`; probado en Supabase dev) |
| [x] | 15 | caja-multipago-arqueo | sp-caja-multipago | Implementado el 2026-12-31 (`specs/SazonPOS/SP-15-caja-multipago-arqueo.md`, redactado sin el paquete de contexto; PR #17 de `project-restaurant`; probado en Supabase dev) |
| [x] | 15b | caja-ingresos-egresos | — | Implementado el 2026-12-31 (`specs/SazonPOS/SP-15b-caja-ingresos-egresos.md`; PR #18 de `project-restaurant`; probado en Supabase dev) |
| [x] | 16 | cc04-codigos-sunat | CC-04 | Implementado el 2027-01-01 (`specs/SazonPOS/SP-16-cc04-codigos-sunat.md`; PR #19 de `project-restaurant` y #125; probado en Supabase dev) |
| [x] | 16b | unidades-de-insumos | CC-04 | Implementado el 2027-01-01 (`specs/SazonPOS/SP-16b-unidades-de-insumos.md`; PR #21 de `project-restaurant`; probado en Supabase dev) |
| [x] | 17 | cc09-fe-emision-caja | CC-09 | Implementado el 2027-01-01 (`specs/SazonPOS/SP-17-cc09-fe-emision-caja.md`; PR #22 de `project-restaurant` y #128; probado en Supabase dev) |
| [x] | 18 | cc09-fe-caja-ui | CC-09 | Implementado el 2027-01-01 (`specs/SazonPOS/SP-18-cc09-fe-caja-ui.md`; PR #23 de `project-restaurant` y #129; probado en Supabase dev) |
| [x] | 18b | cc09-fe-comprobantes-ui | CC-09 | Implementado el 2027-01-01 (`specs/SazonPOS/SP-18b-cc09-fe-comprobantes-ui.md`; PR #24 de `project-restaurant` y #130; probado en Supabase dev) |
| [x] | 19 | cc09-nota-credito-reembolso | sp-facturacion-desde-caja | Implementado el 2027-01-02 (`specs/SazonPOS/SP-19-cc09-nota-credito-reembolso.md`; PR #25 de `project-restaurant` y #131; probado en Supabase dev) |
| [x] | 19b | cc09-reembolso-ui | sp-facturacion-desde-caja | Implementado el 2027-01-02 (`specs/SazonPOS/SP-19b-cc09-reembolso-ui.md`; PR #26 de `project-restaurant` y #132; probado en Supabase dev) |
| [x] | 20 | fe-habilitacion-emisor-piloto | sp-facturacion-desde-caja | Implementado el 2027-01-02 (`specs/SazonPOS/SP-20-fe-habilitacion-emisor-piloto.md`; PR #133; probado en Supabase dev y en la beta de SUNAT; el certificado y el usuario SOL del piloto pasan a SP-30) |
| [x] | 132 | edge-enrolamiento | tr-edge/edge-enrolamiento-impresion | Implementado el 2027-01-02 (`specs/R4/132-edge-enrolamiento.md`; probado en Supabase dev con un equipo Windows) |
| [ ] | 133 | edge-impresion-cajon | tr-edge/edge-enrolamiento-impresion | Pendiente |
| [x] | 21 | estaciones-y-kds | sp-estaciones-impresion | Implementado el 2027-01-02 (`specs/SazonPOS/SP-21-estaciones-y-kds.md`, redactado sin el paquete de contexto; PR #27 de `project-restaurant` y #134; probado en Supabase dev) |
| [ ] | 22 | impresion-edge | sp-estaciones-impresion | Pendiente |
| [ ] | 23 | supervisor-pin-anulaciones | sp-brechas-producto | Pendiente |
| [ ] | 24 | descuentos-cortesias | sp-brechas-producto | Pendiente |
| [ ] | 25 | transferir-mesa | sp-brechas-producto | Pendiente |
| [ ] | 26 | reportes-ventas | sp-brechas-producto | Pendiente |
| [ ] | 27 | despliegue-staging | sp-salida-produccion | Pendiente |
| [ ] | 28 | e2e-y-pruebas-dominio | sp-salida-produccion | Pendiente |
| [ ] | 29 | produccion-infra | sp-salida-produccion | Pendiente |
| [ ] | 30 | alta-piloto-uat | sp-salida-produccion | Pendiente |
| [ ] | 31 | pase-produccion | sp-salida-produccion | Pendiente |

## Checklist de RFC del control de cambios

| | RFC | Cambio | Specs | En el mínimo |
|---|---|---|---|---|
| [x] | CC-00 | Parche de seguridad | SP-02 | Sí |
| [x] | CC-01 | Organización: restaurante = sucursal | SP-05, SP-06 | Sí, sin almacenes |
| [ ] | CC-02 | Seguridad y contexto | SP-03, SP-09 a SP-11 | Sí |
| [x] | CC-03 | Correlativos | SP-13 | Sí |
| [ ] | CC-04 | Catálogos | SP-16, SP-16b | Códigos SUNAT en SP-16 y unidades de insumos en SP-16b, hechos; vistas diferidas |
| [x] | CC-05 | Parámetros | SP-13 | Sí |
| [ ] | CC-06 | Personas por tenant | — | No (después del piloto) |
| [x] | CC-07 | Eventos y auditoría | SP-14 | Sí |
| [x] | CC-08 | Shell del frontend | SP-12, SP-12b | Sí, sin botón de ayuda |
| [x] | CC-09 | Facturación electrónica | SP-17 a SP-20 | Sí |
| [x] | CC-10 | Autenticación con Supabase Auth | SP-07, SP-08 | Sí, sin migrar usuarios |

## Match de RF del MVP (90 de 137)

Estado SRS: columna «Estado actual» de la hoja RF. «En mínimo»: Sí = queda operativo al salir a producción; **No** = Must del MVP que queda fuera (confirmar con el piloto); No = Should o Could fuera. Los RF implementados sin RFC solo reciben el cambio de permisos (SP-10 y SP-11).

Resumen: 78 entran, 6 Must quedan fuera, 6 Should quedan fuera. El informe de brechas (23 RF de alto nivel) y la hoja RF no coinciden en RF-058: el informe dice que cada venta registra un solo medio y la hoja lo da por implementado. Valía el código: SP-15 lo resolvió.

| RF | Módulo | Nombre | Prio. | Estado SRS | RFC | Componentes | Spec | En mínimo | Nota |
|---|---|---|---|---|---|---|---|---|---|
| 001 | MOD-01 | Registrar datos generales del restaurante | Must | Implementado | CC-01 | TR-ORG, TR-IDN, TR-ARC, TR-AUD | SP-06 | Sí | Datos de la empresa en `plataforma-admin` (17c, 17d) |
| 002 | MOD-01 | Configurar horarios de atención | Must | Implementado | CC-05 | TR-CFG, TR-CAT | — | Sí | Horarios siguen en `core.restaurants` |
| 003 | MOD-01 | Administrar sucursales del restaurante | Must | Nuevo | CC-01 | TR-ORG, TR-CAT, TR-AUD | SP-06 | Sí | UI de sucursales de plataforma (17c) |
| 004 | MOD-01 | Configurar parámetros operativos por sucursal | Must | Parcial | CC-05 | TR-CFG, TR-AUD | SP-13 | Sí |  |
| 005 | MOD-01 | Configurar series de comprobantes por sucursal | Must | Nuevo | CC-03 | TR-SEQ, TR-FE, TR-CAT | SP-17 | Sí | UI de series de plataforma (60) |
| 006 | MOD-01 | Completar asistente de configuración inicial | Should | Nuevo | CC-01 | TR-ORG, TR-CFG, TR-SEQ | — | No | Lo reemplaza el alta manual de SP-30 |
| 007 | MOD-02 | Iniciar sesión con correo y contraseña | Must | Implementado | CC-00 | TR-SEG, TR-AUD | SP-07, SP-08 | Sí |  |
| 008 | MOD-02 | Iniciar sesión con Google o Microsoft | Should | Implementado | CC-00 | TR-SEG | SP-07, SP-08 | Sí | Google; Microsoft pendiente en plataforma |
| 009 | MOD-02 | Administrar usuarios del restaurante | Must | Implementado | CC-02 | TR-SEG, TR-NOT, TR-AUD | SP-12 | Sí | UI de usuarios de plataforma (16a) |
| 010 | MOD-02 | Administrar roles y permisos por sucursal | Must | Parcial | CC-02 | TR-SEG, TR-AUD | SP-03, SP-09 a 12b | Sí | UI de roles y perfiles de plataforma (16b, 16c) |
| 011 | MOD-02 | Autorizar acciones sensibles con PIN de supervisor | Must | Nuevo | CC-02 | TR-SEG, TR-AUD | SP-23 | Sí |  |
| 012 | MOD-02 | Revocar sesiones activas de un usuario | Should | Parcial | CC-00 | TR-SEG, TR-AUD | SP-07 | Sí | Cierre de sesión de Supabase; sesiones activas es el 111 (R4) |
| 014 | MOD-03 | Administrar categorías de la carta | Must | Implementado | — | NU-POS, TR-ARC | SP-10, SP-11 | Sí | Solo permisos |
| 015 | MOD-03 | Registrar producto de la carta | Must | Implementado | CC-04 | NU-POS, TR-CAT, TR-ARC | SP-16 | Sí | Unidad y afectación de IGV, y exoneración de la Amazonía por sucursal |
| 016 | MOD-03 | Cambiar disponibilidad de un producto | Must | Implementado | — | NU-POS, TR-EVT | SP-10, SP-11 | Sí | Solo permisos |
| 017 | MOD-03 | Administrar variantes de producto | Must | Implementado | — | NU-POS | SP-10, SP-11 | Sí | Solo permisos |
| 018 | MOD-03 | Administrar grupos de modificadores | Must | Parcial | — | NU-POS | — | **No** | Variantes y opciones cubren el uso actual |
| 020 | MOD-03 | Importar carta desde plantilla Excel | Must | Parcial | — | NU-POS, TR-ARC, TR-REP | — | **No** | Ya importa; faltan validaciones |
| 022 | MOD-03 | Asignar estación de producción a productos | Must | Nuevo | — | NU-POS, TR-EDGE | SP-21 | Sí |  |
| 024 | MOD-04 | Publicar menú del día con componentes | Must | Implementado | — | NU-POS | SP-10, SP-11 | Sí | Solo permisos |
| 025 | MOD-04 | Definir cuota diaria de producción | Must | Implementado | — | NU-POS, TR-EVT | SP-10, SP-11 | Sí | Solo permisos |
| 026 | MOD-04 | Bloquear la venta al agotarse la cuota | Must | Implementado | — | NU-POS | SP-10, SP-11 | Sí | Solo permisos |
| 027 | MOD-04 | Configurar capacidad de producción por franja | Should | Implementado | — | NU-POS, TR-CFG | SP-10, SP-11 | Sí | Solo permisos |
| 028 | MOD-05 | Administrar áreas del salón | Must | Implementado | — | NU-POS, TR-ORG | SP-10, SP-11 | Sí | Solo permisos |
| 029 | MOD-05 | Administrar mesas y plano del salón | Must | Parcial | — | NU-POS | — | **No** | Mesas sin plano |
| 030 | MOD-05 | Abrir sesión de mesa | Must | Implementado | — | NU-POS, TR-EVT | SP-10, SP-11 | Sí | Solo permisos |
| 031 | MOD-05 | Visualizar estado de mesas en tiempo real | Must | Implementado | — | NU-POS, TR-EVT | SP-10, SP-11 | Sí | Solo permisos |
| 032 | MOD-05 | Transferir sesión o ítems entre mesas | Must | Parcial | — | NU-POS, TR-AUD | SP-25 | Sí |  |
| 034 | MOD-05 | Registrar reserva de mesa | Must | Implementado | CC-06 | NU-AGE, TR-PER, TR-NOT | SP-10, SP-11 | Sí | Solo permisos; CC-06 diferido |
| 035 | MOD-05 | Gestionar estados de la reserva | Must | Parcial | — | NU-AGE, TR-NOT | — | **No** | Estados actuales |
| 036 | MOD-05 | Solicitar la cuenta desde la mesa | Must | Implementado | — | NU-POS, TR-EVT | SP-10, SP-11 | Sí | Solo permisos |
| 037 | MOD-06 | Registrar pedido en mesa | Must | Implementado | — | NU-POS | SP-10, SP-11 | Sí | Solo permisos |
| 038 | MOD-06 | Confirmar pedido y enviar a producción | Must | Implementado | CC-03 | NU-POS, TR-EVT, TR-SEQ | SP-13 | Sí |  |
| 039 | MOD-06 | Anular ítem de un pedido | Must | Parcial | CC-02 | NU-POS, TR-SEG, TR-AUD | SP-23 | Sí |  |
| 040 | MOD-06 | Anular pedido completo | Must | Implementado | CC-07 | NU-POS, TR-AUD, TR-EVT | SP-14, SP-23 | Sí |  |
| 041 | MOD-06 | Registrar pedido de mostrador o para llevar | Must | Implementado | — | NU-POS, TR-PER | SP-10, SP-11 | Sí | Solo permisos |
| 042 | MOD-06 | Consultar tablero de pedidos | Must | Implementado | — | NU-POS, TR-EVT | SP-10, SP-11 | Sí | Solo permisos |
| 043 | MOD-06 | Despachar y entregar pedidos | Must | Implementado | — | NU-POS, TR-NOT | SP-10, SP-11 | Sí | Solo permisos |
| 045 | MOD-06 | Emitir precuenta | Must | Implementado | — | NU-POS, TR-EDGE | SP-22 | Sí | Impresión de la precuenta |
| 046 | MOD-07 | Visualizar comandas por estación | Must | Parcial | — | NU-POS, TR-EVT | SP-21 | Sí |  |
| 047 | MOD-07 | Marcar ítems en preparación y listos | Must | Implementado | — | NU-POS, TR-EVT | SP-10, SP-11 | Sí | Solo permisos |
| 048 | MOD-07 | Controlar tiempos con semáforo de demora | Should | Nuevo | — | NU-POS, TR-CFG | — | No |  |
| 049 | MOD-07 | Imprimir comandas en impresora térmica por estación | Must | Nuevo | — | TR-EDGE, NU-POS | 133, SP-22 | Sí |  |
| 050 | MOD-07 | Notificar al mozo plato listo | Should | Parcial | — | NU-POS, TR-NOT, TR-EVT | — | No |  |
| 051 | MOD-08 | Administrar terminales POS | Must | Implementado | CC-01 | NU-POS, TR-ORG, TR-EDGE | SP-06 | Sí | Terminal = unidad CAJA |
| 052 | MOD-08 | Abrir sesión de caja | Must | Implementado | — | NU-POS, TR-AUD | SP-10, SP-11 | Sí | Solo permisos |
| 053 | MOD-08 | Registrar ingresos y egresos manuales de caja | Must | Implementado | — | NU-POS, TR-AUD | SP-15b | Sí | Sin foto del comprobante (TR-ARC) |
| 054 | MOD-08 | Realizar arqueo con desglose de efectivo | Must | Implementado | — | NU-POS | SP-15 | Sí |  |
| 055 | MOD-08 | Cerrar sesión de caja | Must | Implementado | CC-02 | NU-POS, TR-AUD, TR-SEG | SP-15 | Sí |  |
| 056 | MOD-08 | Consultar reportes de sesión y diario de caja | Must | Implementado | — | NU-POS, TR-REP | SP-15 | Sí |  |
| 058 | MOD-09 | Cobrar cuenta con múltiples medios de pago | Must | Implementado | CC-04 | NU-POS, TR-PAG, TR-CAT | SP-15 | Sí |  |
| 063 | MOD-09 | Aplicar descuentos y cortesías | Must | Parcial | CC-02 | NU-POS, TR-AUD, TR-SEG | SP-24 | Sí |  |
| 066 | MOD-09 | Registrar reembolso | Must | Implementado | CC-09 | NU-POS, TR-PAG, TR-FE, TR-AUD | SP-19, SP-19b | Sí |  |
| 067 | MOD-10 | Emitir boleta de venta electrónica | Must | Nuevo | CC-09 | TR-FE, TR-SEQ, TR-IDN, NU-POS | SP-17, SP-18 | Sí |  |
| 068 | MOD-10 | Emitir factura electrónica con consulta de RUC | Must | Nuevo | CC-09 | TR-FE, TR-IDN, TR-SEQ | SP-17, SP-18 | Sí | RUC por TR-IDN |
| 069 | MOD-10 | Emitir nota de crédito electrónica | Must | Nuevo | CC-09 | TR-FE, TR-SEQ, TR-AUD | SP-19, SP-19b | Sí |  |
| 070 | MOD-10 | Encolar comprobantes en contingencia y reenviar | Must | Nuevo | CC-09 | TR-FE, TR-EDGE, TR-OBS | SP-17 | Sí | Reintentos y contingencia de plataforma (56, 56b) |
| 071 | MOD-10 | Consultar comprobantes y descargar XML, CDR y PDF | Must | Nuevo | CC-09 | TR-FE, TR-ARC | SP-18b | Sí | Monitor de plataforma (58) |
| 072 | MOD-10 | Enviar comprobante al cliente | Should | Nuevo | CC-09 | TR-NOT, TR-FE, TR-ARC | SP-18, SP-18b | Sí | Entrega de plataforma (59): correo al emitir en SP-18, reenvío en SP-18b |
| 074 | MOD-11 | Registrar cliente persona natural | Must | Implementado | CC-06 | TR-PER, TR-IDN | SP-10, SP-11 | Sí | Solo permisos; CC-06 diferido |
| 075 | MOD-11 | Registrar cliente persona jurídica | Must | Implementado | CC-06 | TR-PER, TR-IDN | SP-10, SP-11 | Sí | Solo permisos; CC-06 diferido |
| 076 | MOD-11 | Administrar direcciones de entrega del cliente | Must | Implementado | CC-06 | TR-PER, TR-CAT | SP-10, SP-11 | Sí | Solo permisos; CC-06 diferido |
| 077 | MOD-11 | Registrar invitado desde la carta digital | Must | Implementado | CC-08 | TR-POR, TR-PER | SP-07 | Sí | Invitado queda público |
| 081 | MOD-12 | Configurar zonas de delivery | Must | Implementado | — | NU-POS, TR-CFG | SP-10, SP-11 | Sí | Solo permisos |
| 082 | MOD-12 | Configurar parámetros de delivery | Must | Implementado | — | TR-CFG | SP-13 | Sí |  |
| 083 | MOD-12 | Registrar pedido delivery | Must | Implementado | — | NU-POS, TR-PER | SP-10, SP-11 | Sí | Solo permisos |
| 084 | MOD-12 | Asignar repartidor y seguir su ubicación | Must | Implementado | — | NU-POS, TR-EVT | SP-10, SP-11 | Sí | Solo permisos |
| 086 | MOD-13 | Administrar insumos y unidades de medida | Must | Implementado | CC-04 | NU-POS, TR-CAT | SP-16b | Sí | Lista única de 14 unidades; la de un insumo en uso no cambia |
| 087 | MOD-13 | Definir receta de producto | Must | Implementado | — | NU-POS | SP-10, SP-11 | Sí | Solo permisos |
| 088 | MOD-13 | Descontar insumos automáticamente por venta | Must | Parcial | CC-07 | NU-POS, TR-EVT | SP-14, SP-16b | Sí | Evento en SP-14; conversión a la unidad del insumo en SP-16b |
| 089 | MOD-13 | Registrar movimientos de inventario | Must | Implementado | — | NU-POS, TR-AUD | SP-10, SP-11 | Sí | Solo permisos |
| 090 | MOD-13 | Consultar kardex valorizado | Should | Parcial | — | NU-POS, TR-REP | — | No |  |
| 091 | MOD-13 | Alertar stock bajo mínimo | Should | Parcial | — | NU-POS, TR-NOT | — | No |  |
| 093 | MOD-13 | Importar insumos desde Excel | Should | Implementado | — | NU-POS, TR-ARC | SP-10, SP-11, SP-16b | Sí | Unidades validadas; no actualiza insumos existentes |
| 094 | MOD-14 | Administrar proveedores | Must | Implementado | CC-06 | TR-PER, TR-IDN | SP-10, SP-11 | Sí | Solo permisos; CC-06 diferido |
| 095 | MOD-14 | Registrar orden de compra | Must | Implementado | CC-03 | NU-POS, TR-SEQ | SP-13 | Sí |  |
| 096 | MOD-14 | Aprobar y enviar orden de compra | Should | Parcial | — | NU-POS, TR-NOT, TR-REP | — | No |  |
| 097 | MOD-14 | Recepcionar orden de compra | Must | Implementado | — | NU-POS, TR-ARC | SP-10, SP-11 | Sí | Solo permisos |
| 099 | MOD-15 | Registrar empleados | Must | Implementado | CC-06 | TR-PER, TR-IDN, TR-SEG | SP-12b | Sí | El usuario del empleado se invita desde plataforma |
| 100 | MOD-15 | Programar turnos del personal | Must | Implementado | — | TR-NOT, TR-CFG | SP-10, SP-11 | Sí | Solo permisos |
| 101 | MOD-15 | Registrar licencias y ausencias | Should | Implementado | — | TR-ARC | SP-10, SP-11 | Sí | Solo permisos |
| 102 | MOD-15 | Registrar compensación del empleado | Could | Implementado | — | TR-AUD | SP-10, SP-11 | Sí | Solo permisos |
| 104 | MOD-16 | Reporte de ventas por periodo, canal y medio de pago | Must | Parcial | — | TR-REP, NU-POS | SP-26 | Sí |  |
| 105 | MOD-16 | Reporte de ventas por producto y categoría | Must | Parcial | — | TR-REP, NU-POS | SP-26 | Sí |  |
| 115 | MOD-17 | Configurar la carta digital publicada | Must | Parcial | — | TR-CMS, NU-POS | — | **No** | Depende de TR-CMS |
| 116 | MOD-17 | Generar e imprimir códigos QR por mesa | Must | Implementado | — | TR-CMS, TR-REP | SP-10, SP-11 | Sí | Solo permisos |
| 118 | MOD-18 | Consultar la carta digital | Must | Parcial | — | TR-CMS, NU-POS | — | **No** | Depende de TR-CMS |
| 119 | MOD-18 | Pedir desde la mesa con la carta digital | Must | Implementado | — | NU-POS, TR-POR, TR-EVT | SP-10, SP-11 | Sí | Solo permisos |
| 134 | MOD-20 | Publicar eventos de dominio del restaurante | Must | Nuevo | CC-07 | TR-EVT, TR-OBS | SP-14 | Sí |  |
| 136 | MOD-20 | Registrar impresoras y agente local | Must | Nuevo | — | TR-EDGE, TR-OBS | 132, SP-22 | Sí |  |

## RF de R2 y R3 (47): diferidos

27 Should y 8 Could de R2, 6 Could de R3 y 6 Must de R2. Los Must de R2:

| RF | Nombre | Depende de |
|---|---|---|
| 080 | Consentimientos de datos personales | TR-PER (37), CC-06 |
| 107 | Costo y margen por plato | Kardex valorizado (RF-090), TR-REP |
| 117, 126 | Libro de Reclamaciones virtual | TR-CMS (85 a 89), TR-SEQ |
| 120 | Pedido para llevar o delivery en línea | TR-POR (90 a 93), TR-CMS |
| 121 | Pago en línea | TR-PAG (73 a 79) |
