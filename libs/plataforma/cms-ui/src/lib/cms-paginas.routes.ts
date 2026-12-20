import type { Routes } from '@angular/router';
import { permisoGuard } from '@vitrina/shared/auth';
import { cambiosSinGuardarGuard } from '@vitrina/shared/ui';
import { PERMISOS_CMS_UI } from './models/permisos-cms';
import { PARAMETRO_PAGINA_ID } from './models/rutas-pagina';

/** Rutas de las páginas del sitio; `admin-cliente` las monta bajo `paginas` (spec 84b). Sin `plat.sitio.consultar`. */
export const CMS_PAGINAS_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    canMatch: [permisoGuard(PERMISOS_CMS_UI.consultarPaginas)],
    loadComponent: () => import('./pages/paginas-lista/paginas-lista.page').then((modulo) => modulo.PaginasListaPage),
  },
  {
    path: `:${PARAMETRO_PAGINA_ID}`,
    canMatch: [permisoGuard(PERMISOS_CMS_UI.consultarPaginas)],
    canDeactivate: [cambiosSinGuardarGuard],
    loadComponent: () => import('./pages/pagina-editor/pagina-editor.page').then((modulo) => modulo.PaginaEditorPage),
  },
];
