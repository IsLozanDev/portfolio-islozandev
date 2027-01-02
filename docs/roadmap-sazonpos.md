# Hoja de ruta de SazónPOS: integración mínima para producción

Estado: **Draft** (2026-12-27), pendiente de aprobación. Reemplaza a los specs 22 a 27 de `docs/roadmap-specs.md` y a la sección «Al final: SazónPOS».

Objetivo: llevar a producción el sistema de restaurante que ya existe (`D:\Proyecto\_isLozanDev\restaurant`, repo `project-restaurant`) integrado con los componentes transversales ya implementados, con lo mínimo necesario. No se reescribe: se integra por los bordes (ADR-22, PL-08).

Checklist de contexto y match de RF: `docs/spec-context/sazonpos/README.md`.

## Fuentes

| Fuente | Qué aporta |
|---|---|
| `SazonPOS_Informe_Brechas.docx` (2026-10-08) | 23 RF de alto nivel, hallazgos P0/P1/P2, plan de 6 sprints |
| `SazonPOS_Control_Cambios_Integracion_Transversal.docx` (2026-10-09) | RFC CC-00 a CC-09, ADR-21 a 24, Anexo A (321 endpoints) |
| `SazonPOS_Control_Cambios_SQL_Codigo_y_Mermaid.zip` | SQL `10_cc01` a `16_cc07`, `codigo/src/plataforma` (guard, decoradores, adaptadores), `datos/endpoints.tsv`, `datos/matriz.json` |
| `SRS_REST_SazonPOS.xlsx` (2026-10-10) | 137 RF (90 MVP), 306 criterios GWT, 34 reglas, 30 RNF propios, hoja Componentes |
| `3_plan.json`, PL-07, PL-08 | Historias F-01, C-01 a C-08, Q-01 a Q-04, P-01 a P-04, R2-12 a R2-16; CC-10 |
| Repo `restaurant` | Sin cambios desde el informe: último commit `b0300eb` (2026-06-25), 37 archivos sin commit |

Si chocan: manda el plan (PL-08 y ADR-22) sobre el SRS. El SRS describe cinco apps Nx y backend hexagonal; eso es el destino, no el mínimo.

## Decisiones tomadas (2026-12-27)

1. **Cambia el orden del 2026-11-16.** SazónPOS pasa delante del resto del bloque transversal. Los componentes que necesita ya están en main; el único que falta es TR-EDGE.
2. **Datos:** de la base actual solo se conserva carta, recetas, insumos, mesas y configuración. Usuarios, clientes y ventas de prueba se descartan. Los usuarios se invitan desde la plataforma (spec 08): no hay script de migración con bcrypt (PL-07 se simplifica) ni fusión de personas.
3. **Impresión:** se adelanta TR-EDGE mínimo (specs 132 y 133), porque lo reutilizan los demás productos. El resto de TR-EDGE (134 a 138) sigue en R4.
4. **Brechas de producto que entran:** arqueo por medio de pago, autorización de supervisor, comandas por estación, transferir mesa y reportes de ventas.
5. **Arquitectura (del plan, no se reabre):** el restaurante sigue en su repo, NestJS 11 y Angular 19, con un módulo `src/plataforma`. Comparte el proyecto Supabase de cada ambiente con la plataforma: sus esquemas (`core`, `menu`, `orders`, `inventory`, `pos`, `payments`, `restaurant`, `customers`, `maestros`, `employees`, `delivery`) conviven con los de plataforma. El restaurante es la sucursal con el mismo UUID (ADR-21).

## Qué da cada componente transversal

| TR | Estado en plataforma | En el mínimo | Cómo lo usa el restaurante |
|---|---|---|---|
| TR-ORG | Implementado | Sí | Tenant, empresa (RUC) y sucursal = restaurante; terminal POS = unidad CAJA. Alta y edición en `plataforma-admin` |
| TR-SEG | Implementado (faltan 018 y 021, R4) | Sí | Supabase Auth, manifiesto `rest.*`, permisos efectivos por sucursal. Usuarios, roles y perfiles en `plataforma-admin` |
| TR-CFG | Implementado | Sí, 8 parámetros | IGV, precios con IGV, moneda, zona horaria, delivery |
| TR-SEQ | Implementado | Sí | Pedido (reinicio diario en hora local), orden de compra, series B y F por establecimiento |
| TR-CAT | Implementado | Parcial | Solo códigos SUNAT (catálogos 03, 06, 07) y medios de pago. `maestros` no se migra todavía |
| TR-IDN | Implementado | Sí | Consulta de RUC y DNI al facturar |
| TR-FE | Implementado (SUNAT directo) | Sí | `POST /v1/fe/comprobantes` desde la caja; notas de crédito, resumen, baja, reintentos, monitor y entrega ya resueltos en plataforma |
| TR-NOT | Correo implementado | Indirecto | Envío del comprobante al cliente (spec 59) e invitaciones |
| TR-ARC | Implementado | Indirecto | XML, CDR y PDF de comprobantes. Las imágenes de la carta siguen en su bucket actual |
| TR-EVT, TR-AUD | Implementados | Sí | Triggers al outbox y auditoría de anulaciones, descuentos, reembolsos y cierres |
| TR-EDGE | **132 implementado; 133 pendiente** | Sí: 132 y 133 | Enrolamiento, impresión ESC/POS y cajón |
| TR-OBS | Base técnica | Indirecto | Sentry y Grafana en el despliegue |
| TR-PER | Implementado | No | Los clientes siguen en `customers.personas` por restaurante; CC-06 se difiere |
| TR-PAG, TR-REP, TR-CMS, TR-POR, TR-IA | Pendientes o parciales | No | Diferidos; ver «Fuera del mínimo» |

## Specs

Serie propia `SP-NN`, en orden de construcción. Archivos en `specs/SazonPOS/SP-NN-slug.md`. Columna Repo: R = `restaurant`, P = monorepo `portfolio`. Cada spec cabe en 10 h y toca tres áreas como máximo. 132 y 133 conservan su número del roadmap transversal.

### Fase 0 · Línea base y parche de seguridad

| SP | Slug | Cubre | Repo | h | Depende de |
|---|---|---|---|---|---|
| 01 ✅ | linea-base-repo | Commit de los 37 archivos pendientes, etiqueta `v1.0-pre-integracion`, migración baseline del esquema real y retiro de los `fix-*.js`, eliminar `restaurant-new.entity.ts`, entornos sin devtunnels ni `defaultRestaurantId` fijo, PEN y es-PE, CI mínimo (lint, build, test). Hallazgos P1 de repositorio y configuración, P2 de deriva y entidad duplicada | R | 6 | — |
| 02 ✅ | cc00-parche-seguridad | CC-00 (F-01): guard global con `@Public` (ya empezado sin commit), roles en users, roles, menu, maestros y tables, `assign-role` restringido, validación de `restaurantId` contra los del usuario, Socket.IO con handshake autenticado y salas por restaurante, helmet, throttler, Swagger fuera de producción. Cierra los P0 de seguridad | R | 9 | 01 |

Cierre de SP-01 (2026-12-28): PR #1 de `project-restaurant` integrado con el CI en verde; línea base previa en la etiqueta `v1.0-pre-integracion`. Horas reales: pendiente de registrar (estimado 6 h). Lo que deja para los siguientes:

- SP-02: el login devuelve `password_hash` y el frontend lo guarda en `localStorage`; `orders.gateway.ts` acepta cualquier origen; `backend/src/config/database.config.ts` es código muerto con una contraseña por defecto.
- SP-05: la base actual del restaurante vive en el proyecto Supabase de staging (`cswftpxqkuxgtzfmqhzl`), junto a los esquemas de la plataforma; el destino es el proyecto dev. El baseline deja fuera `public.person`.
- Sin número: `backend/fix-database-direct.js` y `backend/script/customers.sql` se conservan porque sus vistas, funciones y 9 índices no están en la base; ningún código los usa.

Cierre de SP-02 (2026-12-28): PR #2 de `project-restaurant` con el CI en verde y la prueba E2E de seguridad (25 casos) en `baseline`; abierto, sin integrar al escribir esto. Falta el humo manual contra la base actual. Horas reales: pendiente de registrar (estimado 9 h). Lo que deja para los siguientes:

- SP-09: un `customer` con rol en el restaurante puede leer por id cualquier pedido de ese restaurante; el guard de pertenencia no cubre recursos por id.
- SP-07: retirar la administración local de usuarios y roles, y reemplazar `?token=` del SSE.
- SP-27: `trust proxy`, o el límite de tasa por IP cuenta a todos como uno detrás de un proxy.
- Sin número: el frontend usa `environment.defaultRestaurantId` fijo (un usuario de otro restaurante recibe 403 en mesas, y `waiter.component.ts` filtra `order:ready` con ese id); `GET /tables/reservations/my` lee `req.user.id`, que el token no trae; `POST /customers/guest` con cuerpo vacío responde 500; `menu/services/menu.service.ts` quedó sin uso.

### Fase 1 · Base compartida y organización

| SP | Slug | Cubre | Repo | h | Depende de |
|---|---|---|---|---|---|
| 03 ✅ | plat-manifiesto-rest | Producto REST en TR-SEG: manifiesto `rest.manifiesto.json` (103 permisos en 21 recursos, 7 roles predefinidos `REST_*`, 3 módulos y 14 pantallas, desde `datos/matriz.json`), carga con el CLI del manifiesto, equivalencias de roles legados (`rest.roles-legados.json`), rol `PLAT_CAJA` para emitir comprobantes y consultar RUC, menú de `mi-contexto` por producto (`?producto=`) y `REST_ADMIN_LOCAL` para el propietario en el alta de un tenant REST | P | 10 | 06, 07, 12 |
| 04 ✅ | plat-contrato-bd-producto | Contrato para el backend de SazónPOS, que comparte la base (PL-08): rol `sazonpos_app`, que solo ejecuta 9 funciones del esquema `contrato_rest`, aisladas por `app.tenant_id`. Lecturas: permisos efectivos, sucursales accesibles, parámetros, catálogos y versiones para la caché. Escrituras: correlativo interno, evento `rest.*` al outbox, auditoría y acceso denegado. Privilegio mínimo probado en CI contra PostgreSQL 16. Define qué va por SQL y qué por HTTP (FE, IDN) | P | 10 | 07, 09, 10, 11, 19a, 20a |
| 05 ✅ | bd-en-proyecto-plataforma | Esquemas del restaurante sobre el proyecto Supabase dev de la plataforma con la migración baseline; copia de carta, recetas, insumos, mesas y configuración desde la base actual; se descartan usuarios, clientes y ventas | R | 9 | 01, 04 |
| 06 ✅ | cc01-organizacion | CC-01 (C-01): restaurante = sucursal con el mismo UUID, FK `core.restaurants` → `org.sucursal`, alta en dos pasos (sucursal en plataforma y luego restaurante), terminal POS = unidad CAJA, código de establecimiento SUNAT, tenant resuelto desde la sucursal. RF-001, 003, 051. `almacen_id` queda fuera | R y P | 10 | 04, 05 |

Cierre de SP-03 (2026-12-28): migración `02y` y manifiestos PLAT `1.54.0` y REST `1.0.0` aplicados en Supabase dev. PR #100 integrado con el CI en verde. Horas reales: pendiente de registrar (estimado 10 h). Lo que deja para los siguientes:

- SP-06 y SP-07: asignar los roles en pareja; un cajero necesita `REST_CAJERO` en su sucursal y `PLAT_CAJA` en el tenant. Contrastar `rest.roles-legados.json` con los roles de la base real antes de migrar usuarios; `customer` y `super_admin` no tienen rol REST.
- SP-09 y SP-23: siete permisos `rest.*` son sensibles y los tienen cajero y cocina; falta decidir si el restaurante exige aal2 o PIN de supervisor.
- SP-12: pedir el menú con `?producto=REST`; sin el parámetro llega el de PLAT.
- SP-27 y SP-29: aplicar los dos manifiestos en staging y producción antes de dar de alta un tenant REST; sin `REST_ADMIN_LOCAL` el alta falla y revierte.

Cierre de SP-04 (2026-12-28): migración `02z` aplicada y rol `sazonpos_app` activo en Supabase dev, con humo por el pooler. Guía: `docs/ops/contrato-bd-producto.md`. PR #101 integrado con el CI en verde. Horas reales: pendiente de registrar (estimado 10 h). Lo que deja para los siguientes:

- SP-05: la cadena de conexión de dev está en el `.env` local del monorepo (`DATABASE_SAZONPOS_URL`); falta dar a `sazonpos_app` permisos sobre los esquemas del restaurante y decidir con qué rol corren sus migraciones. La prueba de privilegio mínimo recorre toda la base: si esos esquemas se crean con `db/`, hay que ampliar su lista.
- SP-09: la caché de permisos necesita una vigencia corta además de `versiones()`, que no sube al llegar una fecha de fin, bloquear un usuario o editar una sucursal.
- SP-13 (resuelto): probar en dev `siguiente_numero` con una serie interna; `humo-14` no tiene ninguna.
- SP-14 (resuelto): un `event_id` repetido da `23505` y aborta la transacción. Los triggers generan uno por fila, así que no hace falta un `SAVEPOINT`. El contrato solo enmascara 8 claves en la auditoría y nada en los eventos.
- SP-27 y SP-29: aplicar `02z` y activar el rol en staging y producción.

Cierre de SP-05 (2026-12-28): PR #3 de `project-restaurant` integrado con el CI en verde. En Supabase dev: 12 esquemas, copia del restaurante principal (1772 insumos, 15 productos, 12 mesas) y humo en el navegador, del ingreso al cobro. La base anterior quedó intacta. Guía: `docs/ops/supabase-ambientes.md`, sección 25. Horas reales: pendiente de registrar (estimado 9 h). Lo que deja para los siguientes:

- SP-07: retirar el administrador temporal y el script `datos:sembrar-admin`.
- SP-11: `GET /inventory/purchase-orders` responde 500 porque `GET /inventory/:id` captura la ruta. Ya pasaba antes de SP-05.
- SP-15 (resuelto): cobrar una mesa suma a la sesión de caja, pero no escribe en `payments.payments`.
- SP-27: las imágenes siguen en el bucket del proyecto de staging; `tsc` no copia los `.sql` del baseline a `dist`; hay que limpiar los esquemas viejos del restaurante en staging.
- SP-29: aplicar migraciones y copia en producción.

Cierre de SP-06 (2026-12-28): PR #103 del monorepo y PR #4 de `project-restaurant` integrados con el CI en verde. En Supabase dev, el restaurante es la sucursal `PRINCIPAL` del tenant `rincon-del-blady` y `TERM-001` es su `CAJA-01`. Guía: `docs/ops/supabase-ambientes.md`, sección 26. Horas reales: pendiente de registrar (estimado 10 h). Lo que deja para los siguientes:

- **REST-CA-009 pendiente, sin spec:** la plataforma deja inactivar una sucursal o caja con sesión abierta. Impedirlo exige que TR-ORG consulte al producto.
- SP-09: `PATCH /restaurants/:id/status`, `/location` y `/delivery-settings` no comprueban que el restaurante sea de quien llama. `POST /restaurants` acepta la sucursal de otro tenant.
- SP-10: `restaurant_admin` recibe 403 al buscar clientes desde la caja, así que todos aparecen como nuevos.
- SP-13 (resuelto): retirar la pestaña «Configuraciones» del restaurante cuando impuesto y moneda salgan de los parámetros. Hoy responde 200 y no guarda.
- Alta en `plataforma-consola`: no propone la razón social al escribir el RUC, como sí hace `plataforma-admin` (28b lo dejó fuera). Sin spec.
- Un usuario con varios tenants no tiene pantalla para elegir el activo; en dev se cambió por SQL. Sin spec.
- Sin número: la carta QR muestra un ícono fijo en vez de la imagen del producto.

### Fase 2 · Identidad y permisos

| SP | Slug | Cubre | Repo | h | Depende de |
|---|---|---|---|---|---|
| 07 ✅ | cc10-auth-supabase-back | CC-10 (C-03): el backend verifica el JWT ES256 de Supabase por JWKS (`jwks-rsa` ya es dependencia), lee `tenant_id` y `tipo_usuario`, retira el emisor propio, `/auth/login` y la administración local de usuarios. Carta QR e invitado quedan públicos; el OAuth propio del comensal sale del MVP. RF-007, 008, 012 | R y P | 10 | 02, 04, 06 |
| 08 ✅ | cc10-auth-supabase-front | Ingreso del frontend con Supabase Auth (correo, Google), sesión compartida con `plataforma-admin` (U-06), recuperar clave, MFA e invitación delegados a `/auth` de la plataforma, interceptor con el token nuevo | R y P | 10 | 07 |
| 09 ✅ | cc02-contexto-y-guard | CC-02 (C-04), parte 1: función `contrato_rest.accesos_usuario`, `ContextoSucursalGuard`, `@Permiso`, `@SoloSucursal`, `@Propio`, `@PermiteTerminar`, `@SucursalActiva`, cabecera `X-Sucursal-Id`, caché de accesos, `SEGURIDAD_MODO` (sombra o permisos), registro de denegaciones, `/restaurants` migrado y terminar lo abierto con la suscripción vencida o la sucursal inactiva | R y P | 12 | 03, 04, 06, 07 |
| 10 ✅ | cc02-permisos-controladores-a | CC-02, parte 2: `@Permiso` junto a `@Roles` y recursos buscados dentro de la sucursal activa en customers, delivery, employees, maestros y tables (79 rutas; se retiran 15), sueldo con su permiso sensible y repartidor limitado a sus entregas | R | 10 | 09 |
| 11 ✅ | cc02-permisos-controladores-b | CC-02, parte 3: inventory, menu, orders, payments y pos (145 rutas contadas al cerrar SP-10, incluidas las públicas), rutas duplicadas de `ProductController` y customers; agrega `@Permiso` sin quitar `@Roles` y retira `contrato_rest.roles_usuario` | R | 9 | 10 |
| 12 ✅ | cc08-shell-minimo | CC-08 (C-07), primera parte: sucursal activa con selector y cabecera `X-Sucursal-Id`, menú, guards y portada por permiso, moneda del restaurante activo, enlaces a `plataforma-admin` según permisos `plat.*` (usuarios, roles, sucursales, series, emisor, monitor de comprobantes), última actividad común entre apps; se retiran las pantallas propias de usuarios y roles. RF-009, 010 | R y P | 10 | 08, 09, 11 |
| 12b ✅ | cc08-acciones-por-permiso | CC-08 (C-07), segunda parte: botones por permiso (`*siPermiso` adaptado a Angular 19), alta y edición de empleados con `contrato_rest.usuarios_sucursal`, disponibilidad de la carta para cocina, cierre de caja con cifras actuales, maestros y delivery en solo lectura. RF-010, 099 | R y P | 10 | 04, 10, 11, 12 |

El retiro de `RolesGuard`, `@Roles` y las tablas `app_auth.roles` va después del corte de SP-30 y no tiene spec: el modo sombra los necesita hasta entonces. Con él, quien solo tiene roles propios del tenant podrá entrar.

Cierre de SP-07 (2026-12-30): PR #105 del monorepo y PR #6 de `project-restaurant` integrados con el CI en verde. En Supabase dev, el backend acepta solo el token de la plataforma, y un cajero invitado abrió caja, cobró y cerró. Guía: `docs/ops/supabase-ambientes.md`, sección 27. Horas reales: pendiente de registrar (estimado 10 h). Lo que deja para los siguientes:

- SP-08: el frontend del restaurante no permite ingresar en dev hasta este spec.
- SP-09: con la sucursal inactiva o la suscripción vencida, el usuario recibe 403 y no puede cerrar una caja abierta. Para la sucursal, choca con lo que dejó SP-06.
- SP-09 o SP-10: `GET /restaurants` responde 500 (ordena por `createdAt`) y no filtra por tenant. Corregir las dos cosas juntas.
- SP-10: `GET /deliveries` responde 500 (relación `user` inexistente).
- SP-11: `POST /payments` sin `payment_type` responde 500: el DTO lo marca opcional y la base lo exige.
- SP-12b: `POST /employees` ya no recibe `firstName`, `lastName` ni `phone`; el formulario debe elegir a un usuario que ya ingresó.
- SP-27: medir la latencia en staging. En dev, con la API local y la base en `us-west-2`, varias peticiones tardaron entre 3 y 19 s; no se midió la causa.
- **Antes del piloto, sin spec:** verificar un dominio en Resend; sin él no se puede invitar a nadie más que al dueño de la cuenta. Además, si el correo falla, la invitación muestra «El proveedor de identidad no respondió (sin_usuario)» y oculta la causa.
- La suscripción REST de `rincon-del-blady` está en `PRUEBA` hasta el 2027-01-12. Si vence, todos sus usuarios reciben 403.

Cierre de SP-09 (2026-12-30): PR #109 del monorepo y PR #8 de `project-restaurant` integrados con el CI en verde, y humo en Supabase dev. Guía: `docs/ops/supabase-ambientes.md`, sección 29. Horas reales: 11 h (estimado 12 h). Lo que deja para los siguientes:

- SP-10 o SP-11: con la sucursal no operativa, `GET /pos/terminals` responde 403 y el selector de caja dice «No hay terminales disponibles». El navegador que abrió la caja la recuerda y la cierra; desde otro equipo no se puede retomar. `GET /pos/terminals/active` sí responde.
- SP-12b: el diálogo de cierre de caja muestra las ventas y el efectivo esperado de cuando se cargó la página. Tras cobrar una mesa quedan desactualizados; el backend guarda los correctos.

Cierre de SP-15 (2026-12-31): PR #17 de `project-restaurant` con el CI en verde y humo en Supabase dev con el administrador; con un cajero no se probó. Cobrar una mesa ya guarda sus pagos, y pagos, pedidos y caja van en una sola transacción. Corrige además que la cuenta de la mesa sumara pedidos anulados. Guía: `docs/ops/supabase-ambientes.md`, sección 36. Horas reales: 13 h (estimado 13 h). Lo que deja para los siguientes:

- SP-15b (resuelto): ingresos y egresos manuales de caja (RF-053).
- Sin spec, pedidos: validar que la mesa siga abierta al crear un pedido. Uno agregado mientras se cobra queda en una mesa ya cerrada.
- ~~SP-19b: el reembolso no tiene pantalla, solo la ruta de la API.~~ Resuelto en SP-19b.
- Sin spec, mesas: un pedido reembolsado en una mesa abierta sigue sumando al total.
- ~~SP-19: enlazar el reembolso con su venta. Anular un pedido cobrado no devuelve el dinero al arqueo.~~ Resuelto en SP-19: un pedido cobrado se reembolsa, no se anula.

Cierre de SP-15b (2026-12-31): PR #18 de `project-restaurant` y #122 de este repo con el CI en verde, y humo en Supabase dev con administrador y cajero. Los ingresos y egresos cuentan en el efectivo esperado, se auditan y salen en el cierre, el historial y los Excel. Guía: `docs/ops/supabase-ambientes.md`, sección 37. Horas reales: 10 h. Quedan sin spec la foto del comprobante (TR-ARC) y los conceptos por tenant (TR-CAT).
- SP-26: el táper sube el total después de `rest.pedido.registrado`, así que el evento queda con el total anterior. Los pagos llevan el monto real.

Cierre de SP-14 (2026-12-31): PR #120 del monorepo y PR #16 de `project-restaurant`, con el CI en verde y humo en Supabase dev con cajero y administrador. Corrige además que un cambio de estado simultáneo deshiciera una anulación. Guía: `docs/ops/supabase-ambientes.md`, sección 35. Horas reales: 9 h (estimado 9,5 h). Lo que deja para los siguientes:

- **Antes del piloto, sin spec:** purga del outbox. Cada insumo descontado deja una fila.
- SP-15 (resuelto): al cobrar una mesa, `paySession` ignora los errores al avanzar cada pedido. Si falla un evento, la mesa queda cobrada con pedidos sin entregar.
- Sin spec, inventario: retirar más stock del que hay lo deja en 0, pero el movimiento, el evento y la auditoría guardan la cantidad pedida.
- Sin spec, inventario: la acción de ajustar stock solo aparece en la pestaña «Alertas». Un insumo sin alerta no se puede ajustar desde la pantalla.
- Sin spec, pedidos: la hora de anulación no se guarda en `orders.orders`; queda en la auditoría y en el evento.

Cierre de SP-13 (2026-12-30): PR #118 del monorepo y PR #15 de `project-restaurant` integrados con el CI en verde, y humo en Supabase dev con propietario y cajero. Cierra también la tasa de IGV de 2027 y los problemas de caja, moneda del pago y radio que aparecieron al implementar. Guía: `docs/ops/supabase-ambientes.md`, sección 34. Horas reales: 12 h (estimado 13 h). Lo que deja para los siguientes:

- **Antes del 2027-01-01, si un emisor con régimen reducido factura:** aplicar `03h` y desplegar la API y el worker en su ambiente. Sin eso no emite.
- **Antes del 2028-01-01, sin spec:** la ley no prevé el régimen reducido para 2028. Verificar la norma y cargar el ítem que corresponda; sin él, FE no emite para ese régimen.
- SP-15 (resuelto): `createPayment` guarda todo pago como `PENDING`, aunque reciba `COMPLETED`.
- SP-15 (resuelto): el conteo de billetes del cierre de caja es de soles. Con moneda USD no sirve.
- Sin spec, restaurante: la pestaña «Estadísticas» muestra los títulos sin valores. Ya pasaba antes de SP-13.
- Sin spec, desempeño: listar restaurantes abre una transacción de parámetros por cada uno. Con pocas sucursales no se nota.

Cierre de SP-12b (2026-12-30): PR #116 del monorepo y PR #13 de `project-restaurant` integrados con el CI en verde, y humo en Supabase dev con administrador, mozo, cajero y cocina. Cierra los pendientes que los cierres anteriores dirigen a SP-12b, salvo el de los empaques. Guía: `docs/ops/supabase-ambientes.md`, sección 33. Horas reales: pendiente de registrar (estimado 10 h). Lo que deja para los siguientes:

- **Antes del segundo tenant, sin spec:** el número de empleado es único en toda la base, no por tenant.
- Sin spec, empleados: `PATCH /employees/:id` acepta `status` con `rest.empleado.editar`, en vez de `rest.empleado.activar`.
- Sin spec, empleados: el campo que ahora dice «Sueldo anual» decía «Salario Mensual». Revisar los sueldos ya cargados antes de usarlos.
- Sin spec, empleados: «Departamento» solo ofrece los que ya usa otro empleado; en un restaurante nuevo la lista sale vacía.
- Sin spec, exportaciones: por el código, el Excel de empleados muestra las fechas un día antes si el servidor corre en hora de Lima. No se reprodujo.
- Sin spec, delivery: la pantalla queda en solo lectura. Sus filtros ofrecen estados que el backend no tiene (`preparing`, `ready`) y el buscador no filtra.
- Sin spec, caja: con la sucursal no operativa, el punto de venta pide los empaques y recibe `SUCURSAL_NO_OPERATIVA`. SP-12b no lo cambió.

Cierre de SP-12 (2026-12-30): PR #114 del monorepo y PR #12 de `project-restaurant` con el CI en verde, y humo en Supabase dev con dos sucursales. Horas reales: 10 h (estimado 10 h). Lo que deja para los siguientes:

- SP-12b: el cajero abre Inventario con `rest.inventario.ver`, pero las pestañas piden insumos y compras y reciben 403. Una pestaña sin permiso no debe mostrarse ni consultar.
- SP-12b: con la sucursal no operativa, el punto de venta pide los empaques y recibe `SUCURSAL_NO_OPERATIVA`. No impide cerrar la caja.
- Sin spec, delivery: con el propietario, la pantalla de Entregas falla con `orders(...).filter is not a function`. Ya pasaba antes de SP-12.
- Sin spec, inventario: la plantilla de importación pone `kg` de ejemplo, pero el importador exige `KILO`. Resuelto en SP-16b.

Cierre de SP-11 (2026-12-30): PR #112 y #113 del monorepo y PR #10 y #11 de `project-restaurant` (el #11 corrige las órdenes de compra) con el CI en verde, y humo en Supabase dev en `SOMBRA` y `PERMISOS`. Horas reales: 11 h (estimado 10 h). Lo que deja para los siguientes:

- **Antes del piloto, sin spec:** el pedido acepta el `unitPrice` que envía el navegador, también por la carta QR sin sesión.
- SP-12: enviar `X-Sucursal-Id`. SP-12b: ocultar botones por permiso y que el mozo no vea «cancelar». El cajero ve «Vista Mozo» en el menú, pero no puede entrar.
- Sin spec, compras: la pantalla muestra la fecha de la orden con un día menos.
- **SP-13 (resuelto), antes de tener dos sucursales o tenants vendiendo:** el primer pedido del día de la segunda responde 500. El número se calcula por sucursal y `orders_order_number_key` lo exige único en toda la base. Las semillas E2E lo esquivan con números al azar: quitar ese arreglo en SP-13.
- SP-15 (resuelto): cobrar una mesa no escribe en `payments.payments`. SP-11 retiró las rutas de `/payments`, que nadie usaba.
- SP-23: PIN de supervisor para anular. `POST /tables/sessions/:id/cancel` anula los pedidos de la mesa con `rest.atencion_mesa.anular`, sin pedir `rest.pedido.anular` ni devolver las cuotas del día.
- Sin spec, caja: por el código, el efectivo esperado de `GET /pos/reports/cash-drawer/:sessionId` suma columnas que llegan como texto. No se reprodujo.

Cierre de SP-10 (2026-12-30): PR #9 de `project-restaurant` con el CI en verde, y humo en Supabase dev en `SOMBRA` y `PERMISOS`. Horas reales: 9,5 h (estimado 10 h). Lo que deja para los siguientes:

- **No desplegar a usuarios con varias sucursales antes de SP-12:** las rutas por id les responden 400 `SIN_SUCURSAL` hasta que el frontend envíe `X-Sucursal-Id`.
- SP-11: `POST /orders` guarda al usuario que atiende como cliente (`customerId`), así que las estadísticas del cliente no se actualizan. Además, `updateCustomerStats` suma `totalSpent`, que llega como texto: por el código, concatenaría.
- SP-11: `exigirCajaDeLaSucursal` busca la caja y después compara su sucursal; debe filtrar en el `WHERE` al migrar `PosService`.
- SP-11: revisar el `sortBy` libre de `GET /customers`.
- SP-11: en mesas, un id que no es UUID responde 500 en vez de 400.
- SP-12b: ocultar los botones de crear, editar y borrar maestros, que ya no tienen ruta. La pantalla de empleados pide `GET /roles`, retirada en SP-07.
- Sin spec, empleados: `PATCH /employees/:id` responde 200 pero no guarda sueldo, tipo de empleo ni contactos de emergencia (el sueldo sí se guarda por `/compensation`).
- Sin spec, delivery: la pantalla no usa bien el backend ya corregido. `PATCH /deliveries/:id/status` ignora `notes` y no valida el orden de los estados, `/statistics` ignora las fechas y `/location` no guarda nada.
- Sin spec: `POST /customers/guest` y `PUT /customers/:personaId/addresses/:id` responden 500 con el cuerpo vacío, y ESLint no está instalado en el backend.

Cierre de SP-08 (2026-12-30): PR #107 del monorepo y PR #7 de `project-restaurant` integrados con el CI en verde. En Supabase dev, el cajero y el propietario ingresan a SazónPOS con su cuenta de la plataforma y comparten la sesión con `plataforma-admin`. Guía: `docs/ops/supabase-ambientes.md`, sección 28. Horas reales: 10 h (estimado 10 h). Lo que deja para los siguientes:

- SP-10 o SP-11: `GET /inventory/purchase-orders` responde 500. El controlador lee `req.user.restaurantId`, que ya no existe desde SP-07.
- SP-12: una pestaña de `plataforma-admin` inactiva 30 minutos cierra también la caja, porque la sesión es común y la actividad se guarda por origen.
- SP-12: «Pedidos → Historial» del menú lleva a una ruta que no existe y termina en el inicio público.
- SP-27: SazónPOS y `plataforma-admin` necesitan subdominios de un mismo dominio. En `*.vercel.app` no se comparte la cookie y quien tiene TOTP no puede entrar.
- SP-27 o SP-29: con el bloque `plataforma` de `environment.prod.ts` vacío, el frontend compila pero no arranca, ni siquiera la carta QR. Se completa antes de desplegar.

### Fase 3 · Numeración, parámetros y eventos

| SP | Slug | Cubre | Repo | h | Depende de |
|---|---|---|---|---|---|
| 13 ✅ | cc03-cc05-correlativos-parametros | CC-03 y CC-05 (C-02): series PEDIDO (diaria, zona de la sucursal) y ORDEN_COMPRA, `UNIQUE (restaurant_id, order_number)`, `CorrelativoService`; definiciones `rest.*` en CFG y `ParametrosService`, sin lectura dual; IGV según el régimen del emisor. RF-004, 038, 082, 095 | R y P | 13 | 06, 09 |
| 14 ✅ | cc07-eventos-auditoria | CC-07 (C-08): triggers a `sync.outbox` (pedido, pago, inventario) sin datos personales, esquemas en el registro de eventos (spec 72), auditoría desde el código de anulaciones, mesas liberadas, reembolsos, movimientos de stock y cierres de caja, en una sola transacción; «Fijar» deja la cantidad exacta. RF-134, 040, 088 | R y P | 9,5 | 06, 09, 11, 13 |

### Fase 4 · Caja y facturación electrónica

| SP | Slug | Cubre | Repo | h | Depende de |
|---|---|---|---|---|---|
| 15 ✅ | caja-multipago-arqueo | Varios medios en una misma venta de caja o de mesa, pagos en `payments.payments` con su medio exacto, y arqueo por medio con nota obligatoria si hay diferencia. RF-054, 055, 056, 058. Hallazgo P1 de caja | R | 13 | 06, 09, 11, 12b, 13, 14 |
| 16 ✅ | cc04-codigos-sunat | CC-04 mínimo, sin vistas de compatibilidad: unidad (catálogo 03) y afectación de IGV (07) en productos y líneas vendidas, IGV por línea, exoneración de la Amazonía por sucursal, leyendas 2001 y 2002 en TR-FE y pasaporte del cliente (06). RF-015 | R y P | 12 | 13, 15 |
| 16b ✅ | unidades-de-insumos | Una sola lista de 14 unidades para insumos y recetas, y descuento de stock y porciones con conversión a la unidad del insumo. RF-086 | R | 7 | 16 |
| 17 ✅ | cc09-fe-emision-caja | CC-09 (R2-13), back: al cobrar arma la solicitud y llama a `POST /v1/fe/comprobantes` con el token del usuario y `Idempotency-Key` = id de la venta; guarda comprobante, número y estado; boleta o factura; la venta se cobra aunque SUNAT no responda y el comprobante queda pendiente (reintentos del spec 56). RF-005, 067, 068, 070 | R | 10 | 13, 15, 16 |
| 18 ✅ | cc09-fe-caja-ui | En el cobro de caja y mesa: boleta o factura, búsqueda de RUC y DNI (TR-IDN), correo opcional, impresión del ticket y panel de comprobantes por emitir. Parámetro por sucursal. RF-067, 068, 070, 072 | R y P | 12 | 17 |
| 18b ✅ | cc09-fe-comprobantes-ui | Pantalla Comprobantes: filtros, estado en SUNAT, reimpresión, reenvío por correo, emisión posterior desde el detalle del pedido y enlace al monitor (spec 58). RF-067, 068, 070, 071, 072 | R | 10 | 18 |
| 19 ✅ | cc09-nota-credito-reembolso | Back: reembolso total o por platos enlazado a su venta, con arqueo, nota de crédito por la API de FE, reintento y auditoría. Un pedido cobrado ya no se anula. RF-066, 069 | R y P | 12 | 17, 14, 18b |
| 19b ✅ | cc09-reembolso-ui | Pantallas del reembolso: elegir platos y medios, segundo factor, reembolsos en proceso, impresión y correo de la nota. RF-066, 069 | R | 12 | 19 |
| 20 ✅ | fe-habilitacion-emisor-piloto | R2-14: certificado digital y usuario SOL secundario del piloto, casos del restaurante en la beta de SUNAT (boleta, factura, nota de crédito), y el pase del emisor preparado: se ejecuta en SP-30 o SP-31. Empieza en la ola 1, por el trámite del certificado | P | 10 | 17, 19 |

### Fase 5 · Estaciones e impresión

| SP | Slug | Cubre | Repo | h | Depende de |
|---|---|---|---|---|---|
| 132 ✅ | edge-enrolamiento | TR-RF-134: `edge.agente`, código de activación, `apps/edge`, UI en admin-cliente | P | 9-10 | 07, 17a, 17c, 21 |
| 133 | edge-impresion-cajon | TR-RF-135: destinos lógicos, trabajo de impresión ESC/POS, cajón, reporte y reintento | P | 8-9 | 132 |
| 21 ✅ | estaciones-y-kds | Estación de producción por producto o categoría y pantalla de producción filtrada por estación. RF-022, 046 | R y P | 18 | 11 |
| 22 | impresion-edge | Destinos CAJA, COCINA y BARRA; comanda al confirmar el pedido, precuenta y comprobante con apertura de cajón, alerta y reimpresión; sin agente, impresión por el navegador. RF-045, 049, 136 | R | 9 | 133, 21, 18 |

### Fase 6 · Brechas de producto

| SP | Slug | Cubre | Repo | h | Depende de |
|---|---|---|---|---|---|
| 23 | supervisor-pin-anulaciones | PIN de supervisor por sucursal y anulación de ítem o pedido con motivo y autorización. RF-011, 039, 040 | R | 9 | 11, 14 |
| 24 | descuentos-cortesias | Descuentos y cortesías con límite por parámetro, autorización de supervisor sobre el límite y auditoría. RF-063 | R | 6 | 23, 13 |
| 25 | transferir-mesa | Transferir la sesión completa o ítems entre mesas, con auditoría. RF-032 | R | 6 | 11 |
| 26 | reportes-ventas | Ventas por periodo, canal y medio de pago; por producto y categoría; exportación a Excel. RF-104, 105 | R | 8 | 15 |

### Fase 7 · Salida a producción

| SP | Slug | Cubre | Repo | h | Depende de |
|---|---|---|---|---|---|
| 27 | despliegue-staging | Backend del restaurante en Railway y frontend en Vercel junto a la plataforma de staging, dominios con sesión compartida, Socket.IO, migraciones en el pipeline | R y P | 8 | 12, 12b |
| 28 | e2e-y-pruebas-dominio | Q-01, R2-15: Playwright de ingreso, apertura de caja, pedido en mesa, cocina, cobro con varios medios y boleta, nota de crédito y cierre; pruebas de dominio de caja y de recetas y stock. Hallazgo P1 de calidad | R | 10 | 19, 22, 27 |
| 29 | produccion-infra | P-01, Q-04: proyecto Supabase de producción con respaldos, api, worker, Redis y antivirus, dominio de correo, Sentry y Grafana, runbook de despliegue y reversión, simulacro de restauración. Incluye los pendientes de staging de la plataforma | P | 10 | spec 21 |
| 30 | alta-piloto-uat | Q-02, Q-03, P-03: alta del tenant piloto, emisor, series, carga de carta e insumos, usuarios invitados, agente enrolado; UAT con el piloto en modo sombra y corte a modo permisos | R y P | 8 | 20, 28, 29 |
| 31 | pase-produccion | P-02, P-04: pase, lista de verificación de despliegue del control de cambios y hipercuidado | R y P | 10 | 30 |

Total: 34 specs propios (unas 302 h) más 132 y 133 (17 a 19 h). El plan original asignaba a todo esto unas 104 h (F-01, C-01 a C-08, Q-01 a Q-04, P-01 a P-04 y R2-13 a R2-15); la diferencia viene de las brechas de producto, la base compartida, el corte de CC-02 en tres y TR-EDGE.

## Olas en paralelo

Dos repos dan dos frentes naturales. Los specs 10 y 11 tocan los 25 controladores: mientras corren, nadie más edita controladores en el repo del restaurante.

| Ola | Frente R (repo restaurant) | Frente P (monorepo) |
|---|---|---|
| 1 | SP-01 → SP-02 | SP-03, SP-04; trámite del certificado (SP-20) |
| 2 | SP-05 → SP-06 | 132 edge-enrolamiento |
| 3 | SP-07 → SP-09 → SP-10 → SP-11; SP-08 en el frontend | 133 edge-impresion-cajon |
| 4 | SP-12 → SP-12b; SP-13 → SP-14 | parte P de SP-13 y SP-14 |
| 5 | SP-15 → SP-16 → SP-17 → SP-19 → SP-19b; SP-16b tras el 16; SP-18 → SP-18b tras el 17 | SP-20 (beta de SUNAT) |
| 6 | SP-21 → SP-22; SP-23 → SP-24; SP-25; SP-26 | SP-29 |
| 7 | SP-27 → SP-28 | — |
| 8 | SP-30 → SP-31 | — |

El bloque transversal (olas 6 a 13 de `roadmap-specs.md`) sigue solo en lo que quepa como tercer frente; si la revisión de diffs se atrasa, es el que se pausa.

## Fuera del mínimo

Must del MVP según el SRS que **no** entran y conviene confirmar con el piloto:

| RF | Qué falta | Por qué queda fuera |
|---|---|---|
| 018 | Grupos de modificadores (parcial) | Variantes y opciones ya cubren el uso actual |
| 020 | Importación de carta desde Excel (parcial) | Ya importa; faltan validaciones del SRS |
| 029 | Plano del salón (parcial) | Las mesas funcionan sin plano |
| 035 | Estados de la reserva (parcial) | Reservas operan con los estados actuales |
| 115, 118 | Carta digital publicada (parcial) | La carta QR ya funciona; lo que falta depende de TR-CMS |

Diferido para después del piloto:

- CC-04 completo (maestros a catálogos con vistas) y CC-06 (personas por tenant, R2-12).
- TR-PAG: Yape y Plin verificados, tarjeta con pasarela, pago en línea (RF-059, 060, 121).
- División de cuenta, propinas, combos, listas de precio, unir mesas, pedidos sin conexión, reapertura de caja.
- Kardex valorizado y costo promedio, toma de inventario, sugerencia de compra, reportes de mozos, márgenes y mermas, panel del dueño, consolidado.
- Sitio público (TR-CMS), cuenta del cliente (TR-POR), asistentes de IA.
- TR-EDGE 134 a 138 (latido, offline, actualización remota).
- RLS en las tablas operativas del restaurante (el control de cambios lo deja para después de CC-02). Hasta entonces el aislamiento es de aplicación: sucursal validada por el guard.

Cierre de SP-16 (2027-01-01): PR #19 de `project-restaurant` y #125 de este repo con el CI en verde, humo en Supabase dev con administrador y cajero, y boleta con leyenda 2002 aceptada por la beta de SUNAT.

Pendientes que dejó SP-16:

- Editar un pedido aceptaba `items` y `taxAmount` del cliente sin la regla de IGV. Resuelto en SP-17: `PUT /orders/:id` (no `PATCH`) los rechaza.
- ICBPER: TR-FE no lo soporta. Necesita un spec de plataforma propio, sin número todavía. Hace falta si un local entrega bolsas de plástico.
- Antes del primer cliente de la Amazonía: un contador confirma que la empresa cumple los requisitos de la Ley 27037 y si la comida se declara como bien (leyenda 2001) o como servicio (2002).

Cierre de SP-16b (2027-01-01): humo en Supabase dev con administrador, a 1280 y 600 px. Solo cambia `project-restaurant`; aquí, documentos.

Pendientes que dejó SP-16b, todos sin spec:

- La importación de Excel no actualiza insumos existentes: el `upsert` usa `(restaurant_id, sku)`, que no tiene índice único, y cae siempre a crear fila por fila. Un nombre repetido se informa como «SKU duplicado».
- Equivalencias por insumo: cuántos kilos trae una caja o un paquete. Hoy esas unidades solo se convierten a sí mismas.
- Vistos en el humo, anteriores a este spec:
  - La orden de compra solo ofrece los primeros 20 insumos (`GET /inventory` sin `limit`); dev tiene 1774.
  - En la receta, el campo del insumo muestra `[object Object]` al elegirlo. Se guarda bien y al reabrir se ve el nombre.
  - El interruptor «Activo» del producto responde 200 y no guarda nada. «Disponible» sí funciona.
  - La fecha de la orden de compra se guarda un día antes de la elegida.
  - El detalle de la compra lee `unitCost` y el backend devuelve `unitPrice`.

Cierre de SP-17 (2027-01-01): una venta cobrada en caja, mesa o web emite su boleta o factura por TR-FE. Humo en Supabase dev con cajero y emisor `SIMULADO`, y boleta con precios que incluyen IGV aceptada por la beta de SUNAT. Guía: `docs/ops/supabase-ambientes.md`, sección 40. PR #22 de `project-restaurant` y #128. Horas reales: 14 h (estimado 14 h).

Lo que deja para los siguientes:

- SP-18: enviar siempre `comprobante` al cobrar, con boleta por defecto; bloquear un RUC no activo o no habido antes de cobrar; avisar en la caja de los comprobantes `POR_EMITIR`, que solo un usuario reintenta.
- ~~SP-19: se puede anular una venta que ya tiene comprobante y no sale ninguna nota.~~ Resuelto en SP-19.
- SP-27: `PLATAFORMA_API_URL` es obligatoria en el backend. Medir la emisión: en dev tardó entre 8 y 9 s, con límite de 10 s.
- SP-30: cada cajero necesita `PLAT_CAJA` además de `REST_CAJERO`. Hoy solo se asigna a todo el tenant, porque `plat.fe.emitir` tiene ese alcance mínimo. Antes del piloto, bajarlo a sucursal y comprobar que la API valide la sucursal al emitir.
- SP-30: desplegar con las mesas cerradas. En un local exonerado, el táper de una mesa abierta antes saldría gravado.
- Contador: formato del carné de extranjería (se acepta de 6 a 12 letras o números) y fecha de un comprobante que se emite otro día.

Cierre de SP-18 (2027-01-01): la caja y la mesa cobran con boleta o factura, imprimen el ticket y resuelven lo que quedó por emitir. Humo en Supabase dev con emisor `SIMULADO` y proveedor de identidad de prueba, como propietario y como cajero. Guía: `docs/ops/supabase-ambientes.md`, sección 41. PR #23 de `project-restaurant` y #129. Horas reales: 11 h (estimado 12 h).

Lo que deja para los siguientes:

- ~~SP-18b: el resultado del comprobante mostraría «Enviada a SUNAT» en uno `ANULADO`.~~ Resuelto en SP-18b: dice «Anulada».
- SP-27: medir otra vez el cobro con emisión. En dev tardó de 11,6 a 13,7 s en caja y de 21,9 a 23,5 s en mesa; el primer ticket, de 8,8 a 10,7 s. Probar ahí la consulta real de RUC y DNI.
- SP-30: encender `rest.comprobante.emitir_al_cobrar` en la sucursal solo cuando su emisor esté verificado.

Cierre de SP-18b (2027-01-01): la pantalla Comprobantes busca, reimprime y reenvía, y un pedido ya cobrado emite su comprobante desde el detalle. Humo en Supabase dev como cajero y como propietario, con el correo recibido. Guía: `docs/ops/supabase-ambientes.md`, sección 42. PR #24 de `project-restaurant` y #130. Horas reales: 10 h (estimado 10 h).

Lo que deja para los siguientes:

- ~~SP-19: imprimir y descargar un comprobante de otro día, que en dev no había.~~ Comprobado en el humo de SP-19.
- SP-27: el correo y la consulta de estado tardaron de 9 a 10 s en dev, cerca del límite de 10 s. Medirlos otra vez en staging.
- SP-27: desplegar el backend con `NODE_ENV=production`. Con `development`, TypeORM escribe en el log los parámetros de cada consulta, con datos personales.
- Sin spec: `eslint` no está instalado en el repo del restaurante, así que `npm run lint` no corre.
- Sin spec: `PATCH /tables/:id/status` con un estado desconocido responde 500, no 400.

Cierre de SP-19 (2027-01-02): una venta se reembolsa completa o por platos, y si tenía boleta o factura emite su nota de crédito antes de mover el dinero. Humo en Supabase dev como cajero y como encargado, con emisor `SIMULADO`. Guía: `docs/ops/supabase-ambientes.md`, sección 43. PR #25 de `project-restaurant` y #131. Horas reales: 12 h (estimado 12 h).

Lo que deja para los siguientes:

- ~~SP-19b: omitir `lineas` al devolver todo, consultar el reembolso antes de pedir otra nota y avisar en la caja de los que quedaron `EN_PROCESO`.~~ Resuelto en SP-19b.
- SP-27: medir el reembolso con nota. En dev tardó de 13 a 18 s.
- SP-27, SP-29 y SP-30: crear las series `BC01` y `FC01`, y dar `PLAT_SUPERVISOR_CAJA` con segundo factor a cada encargado.

Cierre de SP-19b (2027-01-02): la caja reembolsa desde el pedido o el comprobante, completo o por platos, y termina los que quedaron a medias. Humo en Supabase dev como cajero, encargado y propietario, con emisor `SIMULADO` y el correo recibido. Guía: `docs/ops/supabase-ambientes.md`, sección 44. PR #26 de `project-restaurant` y #132. Horas reales: 12 h (estimado 12 h).

Lo que deja para los siguientes:

- Sin spec, cierre de caja: si se devuelve por Yape en una caja que no cobró por Yape, el esperado sale negativo y el cajero debe declarar ese negativo para cerrar. La pantalla no lo explica.

Cierre de SP-20 (2027-01-02): PR #133. Con producción permitida solo emite un emisor en `PRODUCCION`, una empresa con comprobantes no puede pasar, los catálogos 01, 10 y 51 de 2027 están en dev y la beta de SUNAT aceptó los seis casos del restaurante. Guía: `docs/ops/supabase-ambientes.md`, sección 45. Horas reales: 10 h (estimado 10 h).

Lo que SP-20 deja para los siguientes:

- SP-30, antes del pase: revisar el certificado del piloto con `fe:certificado:revisar` y crear el usuario secundario SOL. Los dos criterios siguen sin marcar en el spec.
- SP-27 y SP-29: importar los catálogos 01, 10 y 51 con la RS 000048-2026 (`docs/ops/supabase-ambientes.md`, sección 17).
- SP-30: el pase del emisor sigue la sección 45 de la misma guía. En producción no se emite antes del pase, así que los comprobantes del UAT se prueban en staging.
- SP-30, contador: régimen de IGV del piloto (general o reducido de restaurantes), si debe usar OSE en lugar del SEE-Del Contribuyente y si SazónPOS debe inscribirse como PSE. Pendientes de respuesta.

Cierre de SP-21 (2027-01-02): PR #27 de `project-restaurant` y #134. Cada plato confirmado llega en vivo a la pantalla de su estación, cocina lo marca ahí y el mozo recibe el aviso con el último. Guía: `docs/ops/supabase-ambientes.md`, sección 46. Horas reales: 15 h (estimado 18 h).

Lo que SP-21 deja para los siguientes:

- SP-22: la salida de cada estación (pantalla, impresora o ambas). La comanda sale de `orders.platos_de_cocina`, que ya trae la estación de cada plato. Una estación solo con impresora debe dejar sus platos en `LISTO`, o el pedido nunca lo estará.
- SP-27: medir REST-RNF-001 (2 s del envío a la pantalla de cocina), con la API y la base en la misma región.
- SP-27 y SP-29: aplicar el manifiesto REST 1.8.0 antes que el backend y el frontend (`docs/ops/supabase-ambientes.md`, sección 46).
- SP-27: dejar `/cocina` abierta durante varias horas. En dev, con `ng serve`, dos pestañas se recargaron solas una vez y no se repitió. Tras una recarga hay que tocar la pantalla para que vuelva a sonar.
- SP-30: cada mozo necesita su ficha de empleado en la sucursal, o su nombre no sale en la comanda.
- SP-30: cargar las estaciones del piloto y asignarlas por categoría. La pestaña «Estaciones» de la carta lista los productos que faltan. El equipo de cocina usa una cuenta con solo `REST_COCINA`.

Cierre de 132 (2027-01-02): un equipo Windows se enrola con un código de un solo uso, mantiene su canal con la nube y se ve en «Agentes locales». Guías: `docs/ops/agente-local.md` y `docs/ops/supabase-ambientes.md`, sección 47. Horas reales: 10 h (estimado 9-10 h).

Lo que 132 deja para los siguientes:

- SP-27: probar el canal detrás del proxy real. Los rewrites de Vercel no dejan pasar WebSocket, así que el agente usa la URL directa de la API.
- SP-27 y SP-29: aplicar la migración, el manifiesto PLAT 1.56.0 y los eventos antes que la API (sección 47).
- 133b, antes de vender a más locales: instalador con ventana y firma de código, para que el cliente lo instale sin PowerShell. Hasta entonces se instala por asistencia remota.
- SP-30: instalar el agente en el equipo del piloto. El paquete no lleva firma de código: comprobar su SHA-256 y permitirlo en SmartScreen.

Dos puntos legales que el mínimo no cubre con software:

- Libro de Reclamaciones (RF-117, 126; Must en R2): el piloto usa el libro físico hasta entonces.
- Consentimientos de datos personales (RF-080; Must en R2): la carta QR registra invitados. Revisar qué datos pide antes de producción.

## Riesgos

| Riesgo | Mitigación |
|---|---|
| Un permiso mal mapeado bloquea la caja | Modo sombra durante staging y UAT; vuelta a sombra sin desplegar |
| La base real difiere de las entidades (correcciones manuales) | SP-01 genera el baseline desde la base real y SP-05 lo ensaya sobre una copia |
| El rol de base del restaurante ve más de lo debido en esquemas de plataforma | SP-04 lo limita y lo prueba en CI; sin acceso por la Data API (regla 8) |
| TR-EDGE se atrasa | SP-22 deja la impresión por navegador como respaldo; no bloquea el pase |
| Habilitación en SUNAT | SP-20 arranca en la ola 1 |
| Angular 19 y NestJS 11 frente a 21 y 12 de la plataforma | No se comparten librerías: el restaurante copia lo mínimo (`*siPermiso`, interceptor). Subir versiones es un spec posterior |

## Por verificar al redactar

- Que `seq.siguiente` cubre el reinicio diario en hora local (existen `seq.zona_de` y `seq.periodo_de`); el control de cambios lo pedía como mejora.
- Colisión de nombres de esquema o de extensiones entre las dos bases.
- Cómo se comparte la sesión entre `pos.` y `admin.` (U-06) con Supabase Auth.
- Formato del ticket de 80 mm de TR-FE (spec 53) para la térmica por TR-EDGE.

## Reglas de esta hoja

- El código del restaurante no sigue la constitución hexagonal ni la estructura de libs Angular; sí aplican seguridad, secretos, aislamiento por sucursal, migraciones reversibles y código limpio en lo nuevo. Lo que se construye en el monorepo (SP-03, SP-04, 132, 133) sigue `CLAUDE.md` completo.
- Cada RFC del control de cambios conserva su script de reversión y su interruptor.
- Los SQL y el código del zip son base probada sobre una réplica, no se copian a ciegas: el modelo real de plataforma cambió desde octubre.
- El estado de cada spec se actualiza aquí y en el checklist de contexto.
