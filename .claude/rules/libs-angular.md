---
paths:
  - "apps/plataforma-admin/**"
  - "apps/plataforma-consola/**"
  - "libs/plataforma/*-ui/**"
  - "libs/plataforma/admin-cliente/**"
  - "libs/plataforma/cms-render/**"
  - "libs/plataforma/consola-*/**"
  - "libs/shared/**"
---

# Estructura de libs Angular (desde el spec 13)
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
