# SPEC 80 — Reportes: definiciones desde el manifiesto y motor de ejecución síncrono con alcance y totales

> **Status:** Implementado
> **Depends on:** SPEC 06, SPEC 20a, SPEC 20b, SPEC 51
> **Date:** 2026-12-05
> **Objective:** Crear `libs/plataforma/reportes` (TR-REP) con el registro idempotente de las definiciones de reporte que declara el manifiesto de cada producto sobre vistas con `security_invoker`, y la ejecución síncrona paginada por `/v1/rep` con el alcance del actor y totales por columna, hasta 10 000 filas (TR-RF-096 y la parte síncrona de TR-RF-097).

## Por qué existe este spec

Fila 80 de `docs/roadmap-specs.md` (R3-04: TR-RF-096 y 097 síncrono). Contexto: `docs/spec-context/tr-rep/rep-definiciones-ejecucion-exportacion.md`, parte a, y `docs/spec-context/tr-rep/README.md`. Es el primer spec de TR-REP: deja el modelo y el motor que usan la exportación (81), la UI (82), la programación (106) y los tableros (107).

Lo que hay en el código hoy (revisado al redactar):

- No existe `libs/plataforma/reportes`, ni el esquema `rep`, ni `comp:rep` en `eslint.config.mjs`. PL-10 no dibuja TR-REP.
- `seguridad/src/domain/manifiesto.ts` acepta la clave raíz `reportes` y solo valida `codigo` (1 a 80 caracteres). No la persiste.
- `plat.manifiesto.json` está en `1.35.0`, con `"reportes": []`.
- `apps/api/src/cli/manifiesto.cli.ts` aplica el manifiesto con `AplicarManifiesto` (seg) y después pasa `raiz.parametros` a `parametros` (`entradaParametros`). Es el patrón para `reportes`.
- `@vitrina/plataforma/seguridad` exporta `ALCANCE_ACTOR` (`cubre`, `alcanzaTenant`) y `ResolverPermisos`.
- `auditoria/src/application/alcance-auditoria.ts` (20b): quien alcanza el tenant ve todo; el resto queda forzado a su sucursal activa, y pedir otra da `SucursalFueraDeAlcanceError`.
- Exportaciones XLSX de 18b y 20b: tope de 10 000 filas con 422 `EXPORTACION_DEMASIADO_GRANDE`.
- `fe.comprobante` tiene `tenant_id`, `sucursal_id`, `fecha_emision`, tipo, serie, número, moneda, estado y totales, con RLS por tenant.
- Ninguna migración usa `security_invoker` todavía.
- Última letra de migración: `02i`. Este spec toma la siguiente libre al implementar (tentativa `02l`, después de las del 55).

## Alcance

**Entra:**

- **Lib `libs/plataforma/reportes`** con el generador `modulo-hexagonal`: `scope:plataforma`, `type:backend`, `comp:rep`. En `eslint.config.mjs`, `comp('rep', 'kernel', 'seg', 'aud', 'evt')`, con su caso en `tools/boundaries-test`.
- **Definición de reporte en el manifiesto** (clave `reportes`), por entrada:
  - `codigo` (`producto.nombre`, p. ej. `plat.comprobantes_emitidos`), `nombre` y `descripcion`;
  - `vista`: `esquema.vista`, con el esquema `rep_<producto>`;
  - `alcance`: `SUCURSAL` o `TENANT`;
  - `permiso`: un permiso declarado en el mismo manifiesto;
  - `datos_personales`: booleano;
  - `formatos[]`: `XLSX`, `CSV` o `PDF` (se guardan; los usa el 81);
  - `filtros[]`: `{ nombre, etiqueta, tipo, obligatorio, opciones? }`, con `tipo` en `FECHA` (rango `desde` y `hasta`), `TEXTO`, `NUMERO`, `BOOLEANO` y `LISTA` (igualdad contra `opciones`);
  - `columnas[]`: `{ nombre, etiqueta, tipo, total? }`, con `tipo` en `TEXTO`, `NUMERO`, `MONEDA`, `FECHA`, `FECHA_HORA` y `BOOLEANO`, y `total: 'SUMA'` opcional en `NUMERO` y `MONEDA`;
  - `orden[]`: `{ columna, direccion }`, obligatorio, para que la paginación sea estable.
- **Registro (TR-RF-096):** `RegistrarDefinicionesReporte`, llamado por `manifiesto.cli.ts` después de `AplicarManifiesto`. Valida cada definición:
  - forma, códigos únicos y permiso declarado en el manifiesto;
  - la vista existe y tiene `security_invoker = true`;
  - la vista expone `tenant_id`; si no, se rechaza por no garantizar aislamiento (TR-CA-236);
  - con alcance `SUCURSAL`, la vista expone `sucursal_id`;
  - cada columna, filtro y columna de orden existe en la vista.

  Si una definición falla, no se registra ninguna y el CLI sale con error. Es idempotente: aplicar dos veces el mismo manifiesto da 0 cambios (TR-RNF-120). Una definición que ya no está en el manifiesto de su producto queda `activo = false`; no se borra.
- **Motor de ejecución (TR-RF-097 síncrono):** `MotorReportes` con `contar`, `pagina` y `totales` sobre la vista.
  - Solo usa identificadores de la definición validada, y los valores de los filtros van como parámetros.
  - Siempre agrega `tenant_id = :tenant` del contexto, además de la RLS (TR-RNF-010).
  - Con más de 10 000 filas responde 422 `REPORTE_DEMASIADO_GRANDE` («Acote los filtros»). El segundo plano es del 81.
  - Los totales se calculan sobre todo el filtro, no sobre la página.
- **Alcance del actor:**
  - reporte `SUCURSAL`: si el actor alcanza el tenant con el permiso del reporte (`AlcanceActor.alcanzaTenant`), ve todas las sucursales y puede filtrar por `sucursal_id`; si no, queda forzado a su sucursal activa (`X-Sucursal-Id`), y pedir otra da 403 `SUCURSAL_FUERA_DE_ALCANCE`;
  - reporte `TENANT`: solo lo ejecuta quien alcanza el tenant con el permiso del reporte; si no, 403.
- **API `/v1/rep`**, con `@Permiso('plat.reporte.ejecutar')` y OpenAPI:
  - `GET /v1/rep/reportes`: los reportes activos cuyo permiso tiene el actor;
  - `GET /v1/rep/reportes/{codigo}`: nombre, filtros, columnas, alcance, formatos y `datos_personales`;
  - `POST /v1/rep/reportes/{codigo}/ejecutar`: cuerpo `{ filtros, pagina, tamano }` (`tamano` de 1 a 100, por defecto 50). Responde `{ columnas, filas, total_filas, totales, pagina, tamano }`.
  - Un reporte inexistente, inactivo o sin el permiso del reporte responde 404, para no revelar que existe.
  - Un filtro obligatorio ausente, un filtro no declarado o un valor del tipo equivocado responden 422 `FILTRO_INVALIDO`, con el nombre del filtro.
- **Auditoría:** ejecutar un reporte con `datos_personales` registra `rep.reporte.ejecutar` con `AuditoriaPort`, con el código, los filtros y el número de filas. Los demás no se auditan.
- **Reporte PLAT de referencia:** `plat.comprobantes_emitidos` sobre la vista `rep_plat.comprobantes_emitidos`:
  - columnas: fecha de emisión, tipo, serie, número, moneda, estado, total gravado, IGV y total (los tres últimos con `SUMA`);
  - filtros: `fecha_emision` (obligatorio), `moneda` (obligatorio, para no sumar monedas distintas), `tipo` y `estado`;
  - alcance `SUCURSAL`, sin datos personales (no trae al adquirente), permiso `plat.reporte.comprobantes_emitidos`.
- **Manifiesto PLAT:** permisos `plat.reporte.ejecutar` (alcance mínimo `SUCURSAL`) y `plat.reporte.comprobantes_emitidos` (alcance mínimo `SUCURSAL`), los dos en `PLAT_PROPIETARIO`, y la definición del reporte.
- **Migración** con inverso y prueba SQL: `db/02l_rep.sql` (letra tentativa).

**No entra (specs futuros):**

- Exportación XLSX, CSV y PDF, segundo plano sobre 10 000 filas, `rep.ejecucion`, archivo con vencimiento a 72 h, permiso de exportación con datos personales y eventos `rep.ejecucion.*` (spec 81; TR-CA-238 y 239).
- UI de reportes y la opción de menú (spec 82).
- Programación de envíos (spec 106) y tableros (specs 107 y 108).
- Reportes de productos: cada producto crea sus vistas y los declara en su manifiesto.
- SQL parametrizado dentro del manifiesto.
- Escritor XLSX común para 18b, 20b y REP (spec 81).
- Operadores de filtro distintos de igualdad y rango de fechas (contiene, mayor que, varios valores).
- Nombre de la sucursal en el reporte de referencia.

## Base de código reutilizada

| Pieza | Qué se hace |
| --- | --- |
| `manifiesto.cli.ts`, `entradaParametros` (06, 09) | Mismo patrón: el CLI pasa `raiz.reportes` y los códigos de `raiz.permisos` al caso de uso de REP. `seguridad` no cambia. |
| `ALCANCE_ACTOR.alcanzaTenant` (20b) | Decide si el actor ve todo el tenant o solo su sucursal activa. |
| `alcance-auditoria.ts` (20b) | Patrón de sucursal forzada y de `SUCURSAL_FUERA_DE_ALCANCE`. |
| `ResolverPermisos` (06) | Permisos efectivos del actor para filtrar la lista y validar el permiso del reporte. |
| `AuditoriaPort` (20a) | Auditoría de los reportes con datos personales. |
| Tope de 10 000 filas de 18b y 20b | Misma frontera, con error propio de REP. |

## Modelo de datos

### Migración `db/02l_rep.sql` (+ `db/rollback/…`, `db/tests/…`)

```sql
CREATE SCHEMA rep;
CREATE SCHEMA rep_plat;

CREATE TABLE rep.definicion (
  codigo             varchar(80) PRIMARY KEY,
  producto_codigo    varchar(10) NOT NULL,
  nombre             varchar(100) NOT NULL,
  descripcion        varchar(300),
  vista              varchar(130) NOT NULL,          -- esquema.vista
  alcance            varchar(8)  NOT NULL CHECK (alcance IN ('SUCURSAL','TENANT')),
  permiso            varchar(100) NOT NULL,
  datos_personales   boolean NOT NULL,
  formatos           text[] NOT NULL,
  filtros            jsonb NOT NULL,
  columnas           jsonb NOT NULL,
  orden              jsonb NOT NULL,
  huella             varchar(64) NOT NULL,           -- SHA-256 de la definición canónica
  version_manifiesto varchar(20) NOT NULL,
  activo             boolean NOT NULL DEFAULT true,
  actualizado_en     timestamptz NOT NULL
);

CREATE VIEW rep_plat.comprobantes_emitidos WITH (security_invoker = true) AS
SELECT tenant_id, sucursal_id, fecha_emision, tipo, serie, numero, moneda, estado,
       total_gravado, total_igv, total
FROM fe.comprobante;
```

- `rep.definicion` es global, sin `tenant_id`: la escribe solo el CLI del manifiesto y la API la lee.
- `REVOKE ALL … FROM PUBLIC` en `rep` y `rep_plat`, y sin acceso para `anon` ni `authenticated` (regla 8). `SELECT` sobre la vista para el rol con el que la API lee `fe.comprobante`.
- Los nombres exactos de las columnas de totales de `fe.comprobante` se toman de `01u_fe_comprobante.sql` al implementar.
- Inverso: quita la vista, la tabla y los dos esquemas.
- Prueba SQL:
  - la vista tiene `security_invoker = true`;
  - con dos `app.tenant_id`, cada tenant solo ve sus filas por la vista;
  - `anon` y `authenticated` no leen `rep.definicion` ni la vista.

### Dominio (`libs/plataforma/reportes/src/domain/`)

- `definicion-reporte.ts`: `DefinicionReporte.crear(entrada, permisosDeclarados)`, que valida la forma y calcula la huella; `ALCANCES_REPORTE`, `FORMATOS_REPORTE`.
- `filtro-reporte.ts`: `TIPOS_FILTRO` y `interpretarFiltros(definicion, valores)`, que devuelve condiciones tipadas o lanza `FiltroInvalidoError`.
- `columna-reporte.ts`: `TIPOS_COLUMNA` y `columnasConTotal(definicion)`.
- `estructura-vista.ts`: `EstructuraVista { columnas, securityInvoker }` y `exigirVistaValida(definicion, estructura)`.
- `alcance-ejecucion.ts`: `resolverAlcance(definicion, alcanzaTenant, sucursalActiva, sucursalPedida)`.
- `limites.ts`: `MAXIMO_FILAS_SINCRONO = 10_000`, `TAMANO_PAGINA_MAXIMO = 100` y `TAMANO_PAGINA_POR_DEFECTO = 50`.
- `errores.ts`:
  - `DefinicionReporteInvalidaError` (CLI);
  - `VistaSinAislamientoError` (CLI);
  - `ReporteNoEncontradoError` (404);
  - `FiltroInvalidoError` (422);
  - `ReporteDemasiadoGrandeError` (422);
  - `SucursalFueraDeAlcanceError` (403);
  - `AlcanceTenantRequeridoError` (403).
- `permisos-rep.ts`: `ejecutar: 'plat.reporte.ejecutar'`.

### Aplicación, infraestructura e interfaz

- `application/registrar-definiciones-reporte.ts`: valida todas, compara huellas, inserta, actualiza o desactiva en una transacción y devuelve `{ creados, actualizados, desactivados, sin_cambios }`.
- `application/listar-reportes.ts`, `application/consultar-reporte.ts` y `application/ejecutar-reporte.ts`.
- `application/ports/`:
  - `repositorio-definiciones.ts`;
  - `inspector-vistas.ts` (`estructuraDe(vista)`);
  - `motor-reportes.ts` (`contar`, `pagina`, `totales`);
  - `permisos-del-actor.ts` (`tiene(permiso)`), con adaptador sobre `ResolverPermisos`.
- `infrastructure/typeorm/`:
  - entidad y repositorio de `rep.definicion`;
  - `motor-reportes.typeorm.ts`, con `QueryBuilder` sobre el `EntityManager` de la transacción y los identificadores de la definición;
  - `inspector-vistas.sql.ts`, con SQL crudo sobre `information_schema.columns` y `pg_class.reloptions` (catálogo del sistema, que el ORM no expresa).
- `interface/reportes.controller.ts` y `reportes.dto.ts`: las tres rutas y OpenAPI.
- `apps/api`: `ReportesModule` y el llamado en `cli/manifiesto.cli.ts`.

Este spec no publica eventos en el outbox: el registro lo hace el CLI y la ejecución es de solo lectura.

## Plan de implementación

1. **Lib y límites.** Generar `libs/plataforma/reportes`, `comp:rep` en `eslint.config.mjs` y el caso en `tools/boundaries-test`.
2. **Migración** con inverso y prueba SQL.
3. **Dominio.** Definición, filtros, columnas, estructura de vista, alcance y errores. Pruebas:
   - TR-CA-236 (vista sin `tenant_id` → rechazo);
   - vista sin `security_invoker` → rechazo;
   - alcance `SUCURSAL` sin `sucursal_id` → rechazo;
   - columna o filtro que no existe en la vista → rechazo;
   - permiso no declarado → rechazo;
   - filtro obligatorio ausente, filtro no declarado y tipo equivocado → `FiltroInvalidoError`;
   - los cuatro casos de `resolverAlcance`.
4. **Registro.** `RegistrarDefinicionesReporte`, repositorio, inspector de vistas y el llamado en el CLI. Integración contra PGlite: primera aplicación crea, segunda da 0 cambios, cambiar una etiqueta actualiza, quitar la definición la desactiva, y una inválida no registra ninguna.
5. **Motor y ejecución.** `MotorReportes`, `EjecutarReporte` y auditoría. Integración contra PGlite con `rep_plat.comprobantes_emitidos`:
   - 1 200 filas de un mes: `total_filas` 1 200 y totales iguales a la suma (TR-CA-237, parte en pantalla);
   - frontera de 10 000 y 10 001 filas;
   - actor con alcance de sucursal solo ve su sucursal;
   - aislamiento entre dos tenants;
   - el valor de un filtro con comillas no altera la consulta.
6. **HTTP y manifiesto.** Controlador, DTO, OpenAPI, permisos y la definición del reporte en `plat.manifiesto.json`. Pruebas HTTP: 200, 403 sin `plat.reporte.ejecutar`, 404 sin el permiso del reporte, 403 por sucursal y 422.
7. **Cierre.** `code-simplifier` sobre los archivos tocados; `pnpm db:up:remoto`; aplicar el manifiesto en dev; `npx nx run-many -t lint test -p reportes api migrar boundaries-test`.

## Criterios de aceptación

- [ ] TR-CA-235 (adaptado a PLAT): el manifiesto declara `plat.comprobantes_emitidos` → aparece en `GET /v1/rep/reportes` para quien tiene `plat.reporte.comprobantes_emitidos`, y no para quien no lo tiene.
- [ ] TR-CA-236: una definición cuya vista no expone `tenant_id` se rechaza y no se registra ninguna del manifiesto.
- [ ] Una vista sin `security_invoker = true`, o con alcance `SUCURSAL` y sin `sucursal_id`, se rechaza.
- [ ] Aplicar dos veces el mismo manifiesto da 0 cambios en `rep.definicion` (TR-RNF-120).
- [ ] Una definición retirada del manifiesto queda inactiva y deja de aparecer y de ejecutarse (404).
- [ ] TR-CA-237 (parte en pantalla): 1 200 comprobantes de septiembre → `total_filas` 1 200, páginas de `tamano` filas y totales calculados sobre las 1 200.
- [ ] Con 10 000 filas el reporte se ejecuta; con 10 001 responde 422 `REPORTE_DEMASIADO_GRANDE`.
- [ ] Un actor con alcance de sucursal solo recibe filas de su sucursal activa; pedir otra sucursal responde 403 `SUCURSAL_FUERA_DE_ALCANCE`.
- [ ] Un actor que alcanza el tenant ve todas las sucursales y puede filtrar por una.
- [ ] Un reporte de alcance `TENANT` responde 403 a quien no alcanza el tenant.
- [ ] Dos tenants con datos no ven filas del otro, ni por el filtro del motor ni por la RLS de la vista.
- [ ] Un filtro obligatorio ausente, uno no declarado o un valor del tipo equivocado responden 422 `FILTRO_INVALIDO` con el nombre del filtro.
- [ ] Los valores de los filtros viajan como parámetros: un valor con comillas o `;` no cambia la consulta.
- [ ] Un reporte inexistente, inactivo o sin el permiso del reporte responde 404.
- [ ] Ejecutar un reporte con `datos_personales` deja un registro `rep.reporte.ejecutar` en auditoría; uno sin datos personales no.
- [ ] Las tres rutas exigen `plat.reporte.ejecutar` y tienen OpenAPI.
- [ ] `anon` y `authenticated` no leen el esquema `rep` ni `rep_plat` (prueba SQL).
- [ ] La ejecución de una página con 10 000 filas en el filtro tarda menos de 10 s en dev (TR-RNF-125).
- [ ] `comp:rep` solo importa `kernel`, `seg`, `aud` y `evt` (`tools/boundaries-test`).
- [ ] Migración reversible y probada en CI contra PostgreSQL 16.
- [ ] Cobertura de dominio de `reportes` ≥ 70 %.
- [ ] El código nuevo sigue la sección «Código limpio» de `CLAUDE.md`; persistencia con TypeORM, con SQL crudo solo en el inspector de vistas.
- [ ] `npx nx run-many -t lint test -p reportes api migrar boundaries-test` verde; `nx affected` verde en el CI del PR.

## Decisiones

- **Sí:** el manifiesto nombra una vista, no trae SQL. Decisión del usuario. No se valida SQL arbitrario y la RLS queda como segunda barrera. TR-CA-236 pasa de «consulta sin `:tenant_id`» a «vista sin columna `tenant_id`».
- **No:** SQL parametrizado en el manifiesto. Es la vía con más riesgo de fuga entre tenants.
- **Sí:** vistas con `security_invoker = true`, creadas por la migración de cada producto en `rep_<producto>`. Sin eso, la vista correría con los permisos de su dueño y saltaría la RLS.
- **Sí:** reporte de referencia `plat.comprobantes_emitidos`. Decisión del usuario. Tiene sucursal, fechas y montos para probar filtros, alcance y totales, y le sirve al encargado de facturación.
- **No:** usuarios por sucursal como reporte de referencia. No tiene montos; la marca `datos_personales` se prueba en dominio y con una definición de prueba.
- **Sí:** alcance declarado por reporte (`SUCURSAL` o `TENANT`). Decisión del usuario. No obliga a que toda vista tenga sucursal.
- **Sí:** la sucursal se resuelve como en el 20b: quien alcanza el tenant ve todo y el resto queda en su sucursal activa. Un mismo criterio en auditoría y reportes.
- **Sí:** los totales entran aquí, con `total: 'SUMA'` en la columna. Decisión del usuario. La pantalla del 82 los muestra sin esperar al 81.
- **Sí:** `moneda` es filtro obligatorio del reporte de referencia. Sumar soles y dólares daría un total falso.
- **Sí:** la validación de `reportes` vive en REP y el CLI se la pasa, como con `parametros`. `seguridad` no importa `comp:rep` (PL-10) y su validador no cambia.
- **Sí:** si una definición falla, no se registra ninguna. Un manifiesto a medias dejaría reportes viejos mezclados con nuevos.
- **Sí:** una definición retirada se desactiva, no se borra. Las ejecuciones del 81 la van a referenciar.
- **Sí:** paginación por `pagina` y `tamano` con el orden declarado. Con el tope de 10 000 filas el desplazamiento no pesa, y un keyset genérico sobre cualquier orden complica el motor.
- **Sí:** más de 10 000 filas responde 422 hasta el 81. El segundo plano necesita `rep.ejecucion`, ARC y NOT.
- **Sí:** 404 cuando falta el permiso del reporte. No revela qué reportes existen.
- **Sí:** solo se auditan las ejecuciones de reportes con datos personales. Auditar cada página de cada reporte llena la auditoría sin valor.
- **Sí:** `plat.reporte.definir` no entra al manifiesto. Es del sistema: lo ejerce el CLI, sin endpoint.
- **No:** eventos en este spec. No hay cambio de estado que publicar.

## Riesgos

| Riesgo | Mitigación |
| --- | --- |
| El rol de la API no puede leer la vista, o `security_invoker` no aplica la RLS como se espera | Prueba SQL con dos tenants y prueba de integración; se verifica en dev al aplicar la migración. |
| PGlite no soporta `security_invoker` o `pg_class.reloptions` | Si falla en local, esas pruebas corren solo en el CI contra PostgreSQL 16 y se dice en el cierre. |
| `COUNT` y `SUM` lentos sobre vistas grandes | El filtro de fecha es obligatorio en el reporte de referencia; se mide con 10 000 filas. Los índices son de la tabla base. |
| Identificadores de la definición usados en la consulta | Solo se aceptan nombres que pasaron la validación contra la vista, con patrón `^[a-z_][a-z0-9_]*$`, y se citan. |
| La letra de migración choca con el 55 | Se asigna al implementar, en el orden del roadmap. |

## Lo que **no** entra en este spec

- Exportación, segundo plano, `rep.ejecucion` y permiso de exportación con datos personales (spec 81).
- UI y menú (spec 82).
- Programación de envíos y tableros (specs 106 a 108).
- Reportes de productos y SQL en el manifiesto.
- Escritor XLSX común.

Cada uno, si llega, va en su propio spec.
