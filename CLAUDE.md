# CLAUDE.md — Plataforma transversal (monorepo vitrina)

Componentes transversales (TR-*) que consumen todos los productos. Primer consumidor: SazónPOS. Un desarrollador, sprints de 2 semanas. Los specs se escriben en español.

## Fuentes de verdad (docs/)
- `docs/SRS_TR_Componentes_Transversales.xlsx`: RF, RNF, reglas TR-RN, criterios GWT. Los specs referencian por ID, no copian texto.
- `docs/Plataforma_Plan_Implementacion_Supabase_Auth.docx` y `docs/Plataforma_Plan_Mermaid_Estructura_Codigo/`: plan, releases, sprints, estructura back/front, diagramas PL-01..PL-10, código base de ejemplo (`codigo/`).
- Si el SRS y el plan chocan, manda el plan (releases R0..R3). El SRS marca como "MVP" cosas que el plan reparte en R1/R2/R3.

## Stack
- Monorepo Nx + pnpm, Node 24 LTS, TypeScript 5.9 (ESM).
- Backend: NestJS 12, hexagonal, PostgreSQL 16 (Supabase), Redis 7, BullMQ.
- Frontend: **Angular 21** (standalone, signals, zoneless), Angular Material. Los docs dicen 22: decisión vigente es 21.
- CSS: **Tailwind CSS 4** (4.x estable, última publicada 4.3.3) como motor principal. Se integra según la guía oficial para Angular: `tailwindcss`, `@tailwindcss/postcss` y `postcss`, con `.postcssrc.json` y `@import "tailwindcss";` en los estilos globales; configuración por CSS (`@theme`), sin `tailwind.config.js`. Angular Material aporta los componentes; Tailwind, el layout, el espaciado y los tokens de diseño. Se verifica en el spec de fundaciones del frontend (spec 13 o 15, el primero que cree una app Angular) que compila con Angular 21.
- Auth: Supabase Auth autentica; TR-SEG autoriza (ADR-29). JWT ES256 verificado por JWKS. El token solo lleva `tenant_id` y `tipo_usuario` (ADR-32).
- Supabase: un proyecto por ambiente. Acceso por MCP; credenciales las entrega el usuario cuando se pidan. Nunca en el repo.

## Alcance actual
R0 y R1 (sprints 0 a 12). R2 y R3 solo se especifican cuando toque.

## Reglas de arquitectura (constitución)
1. Cada componente TR es una lib en `libs/plataforma/<nombre>` con `domain · application · infrastructure · interface · test`. Solo expone `index.ts`.
2. El dominio no importa NestJS, TypeORM ni Supabase. Supabase solo en `infrastructure/supabase` y en `supabase/`.
3. Aislamiento por tenant con doble barrera: contexto de aplicación y RLS (`SET LOCAL app.tenant_id`). Ninguna consulta cruza tenants.
4. Cada caso de uso abre una transacción y escribe sus eventos en el outbox dentro de la misma transacción. Consumidores idempotentes por `event_id`.
5. Permisos con formato `producto.recurso.accion`, guard `@Permiso`; los sensibles exigen aal2. Todo endpoint con OpenAPI, bajo `/v1`.
6. Migraciones reversibles (script inverso por migración) y probadas en CI contra PostgreSQL 16. Las del esquema Supabase van en `supabase/migrations`; las de plataforma en `db/`.
7. `enforce-module-boundaries`: `scope:plataforma` no importa de productos; `scope:shared` no importa fuera de shared.
8. Los esquemas de plataforma no se exponen por la Data API de Supabase. Los frontends solo hablan con la API NestJS. Dos excepciones: (a) TR-ARC, spec 33: el navegador sube y baja archivos directo a Supabase Storage con una URL firmada que emite la API, válida para un solo objeto y de vigencia corta; el bucket es privado y sin políticas para `anon` ni `authenticated`. (b) Mapas, spec 84g: el navegador pide el estilo, las teselas y las fuentes del mapa directo al proveedor de teselas configurado en `CONFIG_MAPA` (hoy OpenFreeMap); son recursos públicos de solo lectura y no llevan datos del tenant.
9. Secretos solo por entorno. La secret key de Supabase solo en `apps/api`, `apps/worker` y scripts de migración.
10. Integraciones externas detrás de puertos y adaptadores.
11. Persistencia con ORM, desde el spec 10 en adelante (los specs 01 a 09 ya implementados conservan su SQL; migrarlos es un spec aparte, sin fecha). Los repositorios usan TypeORM: entidades en `infrastructure/typeorm`, `manager.getRepository` y `QueryBuilder` sobre el `EntityManager` de la transacción activa. Por defecto no se escribe SQL embebido en `SELECT`/`INSERT`/`UPDATE`/`DELETE`. Se permite SQL crudo solo cuando el ORM no lo expresa bien (funciones de base de datos, `set_config`, `FOR UPDATE` con lógica propia, agregaciones complejas, rendimiento medido), encapsulado en un método del adaptador y con la razón en el spec. Las entidades ORM son distintas del agregado de dominio y se mapean en el adaptador. Bloqueo optimista con la columna `version`. Las migraciones y funciones de base de datos siguen en SQL.

## Código limpio (desde el spec 10; aplica a todo código nuevo)
- Nombres que dicen qué son: `permisoEfectivo`, no `pe`; `tenantId`, no `t`; `contexto`, no `ctx`. Sin abreviaturas ni variables de una letra (salvo índices de bucle triviales y parámetros de lambdas de una línea). Nombres en español, como el dominio.
- Funciones pequeñas con una sola responsabilidad; nombre con verbo. Sin números ni cadenas mágicas: constantes con nombre. Sin comentarios que repiten el código.
- Clases y archivos con un solo motivo de cambio. Early return en vez de `if` anidados. Sin código muerto ni duplicado.
- Cada spec lista en sus criterios de aceptación que el código nuevo sigue esta sección.
- Antes de cerrar un spec, `/spec-impl` pasa el agente `code-simplifier:code-simplifier` sobre los archivos modificados y se revisa su diff como cualquier otro. Para renombrar y buscar referencias se prefiere la herramienta LSP de TypeScript si está disponible.

## Estructura de libs Angular (desde el spec 13)
- Dentro de `src/lib/` se agrupa por tipo de artefacto, una carpeta por tipo. Solo se crean las carpetas que la lib usa:

  | Carpeta | Contiene | Sufijo del archivo |
  |---|---|---|
  | `config/` | Tokens de configuración, valores por defecto y `provide<Lib>()` | `config.ts`, `provide-<lib>.ts` |
  | `models/` | Interfaces, tipos, DTO de la API, sus mapeos y errores propios | `<nombre>.ts` |
  | `services/` | Clases `@Injectable` (estado con signals, clientes externos) | `.service.ts`, `.cliente.ts` |
  | `guards/` | Un guard por archivo | `.guard.ts` |
  | `interceptors/` | Un interceptor por archivo | `.interceptor.ts` |
  | `directives/` | Una directiva por archivo | `.directive.ts` |
  | `pipes/` | Un pipe por archivo | `.pipe.ts` |
  | `components/` | Componentes reutilizables, carpeta por componente | `<nombre>/<nombre>.component.ts` |
  | `pages/` | Componentes de ruta (libs `type:feature`), carpeta por página | `<nombre>/<nombre>.page.ts` |
  | `utils/` | Funciones puras sin estado ni DI | `<nombre>.ts` |

- Un artefacto Angular por archivo: no se juntan varios guards o servicios en un archivo.
- Componentes y páginas en archivos separados, nunca `template` ni `styles` inline: `<nombre>.component.ts` + `.component.html` + `.component.css` (en páginas, `.page.ts` + `.page.html` + `.page.css`), con `templateUrl` y `styleUrl`. El `.css` solo se crea si el componente tiene estilos propios (sin archivos vacíos); lo general va con utilidades de Tailwind en el `.html`. Estilos de componente en CSS, no Sass: Sass solo en el `styles.scss` global del tema de Material. Los generadores de `nx.json` ya vienen así.
- Rutas lazy de una lib feature en `src/lib/<lib>.routes.ts`.
- La prueba va junto a su archivo (`sesion.service.ts` + `sesion.service.spec.ts`), como espera `@angular/build:unit-test`. Dobles y arneses de prueba compartidos en `src/testing/`, excluido del build en `tsconfig.lib.json`.
- `src/index.ts` es la única API pública; exporta por ruta explícita, sin `export *`.
- Referencia: `libs/shared/auth`.

## Diseño UI (desde los specs 15b, 15c y 15d; aplica a toda pantalla nueva)
- Referencia visual: canvas «Vitrina · Diseño UI» (https://claude.ai/artifact/UGvcmiWUiBsMuWerqMiWxh), con las pantallas tipo (lista, detalle, formulario, confirmación, móvil), el shell y las versiones oscuras. Una pantalla nueva parte de la pantalla tipo más parecida. Si no encaja en ninguna, se diseña primero en el canvas y después se escribe el spec.
- Colores solo por tokens: `--color-*` de `libs/shared/ui/src/estilos/tema.css` y el tema M3 esmeralda de `material.scss`. Nada de hex sueltos en componentes. Los tokens usan `light-dark()`, así que una pantalla que solo usa tokens ya funciona en tema oscuro; `dark:` de Tailwind solo para casos que el token no cubre.
- Reutilizar `shared/ui` antes de crear algo: `vit-tabla` (compacta, filas de 40 px, líneas verticales y hover; `ColumnaTabla.movil` para la vista de celular), `vit-chip-estado` con `TonoEstado` (cada feature define su mapa de tonos), `vit-filtros`, `vit-estado-vacio`, `vit-cargando`, `vit-acciones-formulario`, `AvisosService` para confirmaciones y la clase `vit-destructivo` para acciones que borran o revocan.
- Todo diálogo con formulario usa el panel lateral de `shared/ui` (`PanelLateralService`, desde la derecha); las confirmaciones siguen con `AvisosService`.
- Una página con tres o más secciones o tarjetas las envuelve en `vit-grupo-plegable` y `vit-seccion-plegable`, con un resumen útil en cada una. Se expande lo que el usuario necesita primero (el paso pendiente, el formulario principal) y se contrae lo completo o secundario. Si una sección contraída tiene un error, se expande sola. Excepción: las pantallas que comparan lado a lado.
- Densidad media: campos de formulario de 40 px (densidad −4 de Material) y botones de fila de 32 px. No se sobreescriben alturas por componente.
- Tipografía Roboto e íconos Material Symbols Outlined. El shell (menú colapsable, buscador, tema) es de `shared/shell` y las pantallas de `/auth` usan `vit-marco-auth`: las features no los tocan.
- Cada spec con UI declara qué pantalla tipo usa, en qué cambia y que se verifica en tema claro y oscuro y a 600 px de ancho.

## Verificación del frontend (MCP Playwright)
- Todo spec que toque una app Angular se verifica en el navegador real con el MCP `playwright`, además de las pruebas unitarias.
- `/spec-impl` lo usa al final de la implementación, con la app levantada (`nx serve`): recorre los criterios GWT de UI del spec, revisa la consola sin errores y toma capturas de las pantallas nuevas o modificadas.
- Si el MCP no está disponible o la app no levanta, se dice así de claro en el cierre del spec; no se da por verificada la UI.

## RNF transversales que todo spec hereda
RNF-001/002/003 (desempeño), 008 (idempotencia), 010 (aislamiento), 011 (cifrado y secretos), 012 (OWASP ASVS 2), 013 y 112 (auditoría inmutable), 024 y 119 (límites de módulos), 025 (cobertura dominio >= 70 %), 026 (logs estructurados sin datos personales), 101 (permisos con caché), 106 (outbox).

## Definición de terminado (DoD)
Estructura hexagonal; pruebas de dominio e integración en CI; criterios GWT aprobados; migración reversible; `@Permiso` y OpenAPI; eventos por outbox; `nx affected` verde; probada en staging; horas reales registradas.

Verificación local al cerrar un spec: solo los proyectos que tocó, con `npx nx run-many -t lint test -p <proyectos>`, y las migraciones pendientes del spec aplicadas en Supabase dev (`pnpm db:up:remoto` para `db/`, `pnpm db:up:supabase:remoto` para `supabase/migrations`). No se corre `nx affected -t lint test build` en local: lo corre el CI del PR y ahí se cumple «`nx affected` verde».

## Flujo de especificación (SDD)
- `/spec` y `/spec-impl` (skills en `.agents/skills`). Cada spec es `specs/NN-slug.md`, estado `Draft` hasta que el usuario lo apruebe.
- Lista y orden de specs: `docs/roadmap-specs.md`. Léelo antes de proponer o numerar un spec.
- Un spec = un componente TR, o un slice de un componente grande. Objetivo en una frase, tres áreas como máximo, cabe en 10 h.
- Orden de construcción según PL-10: kernel, ORG, SEG, luego CFG, SEQ, CAT, AUD, EVT, OBS. No se implementa un spec si su dependencia no está implementada.
- El código de `docs/.../codigo/` es base probada, no se copia a ciegas: cada spec declara qué se conserva y qué cambia.
- Un spec trae: RF, TR-RN, RNF propios, criterios GWT, tablas, eventos, permisos e historias del backlog que cubre.
- Los commits y los PR son el último paso de un spec, para esperar el CI una sola vez. Antes van las pruebas locales, la puesta en dev y la prueba de humo (con autorización del usuario), los arreglos que salgan de ella, la evidencia, las horas reales y el estado del spec. Un solo PR por repo. Los planes de los specs nuevos siguen este orden.
- Nunca commit sin pedido explícito del usuario.
