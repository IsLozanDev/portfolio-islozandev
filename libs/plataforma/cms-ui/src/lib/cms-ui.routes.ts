import type { Routes } from '@angular/router';
import { permisoGuard } from '@vitrina/shared/auth';
import { cambiosSinGuardarGuard } from '@vitrina/shared/ui';
import { PERMISOS_CMS_UI } from './models/permisos-cms';
import { PARAMETRO_SITIO_ID } from './models/rutas-sitio';

/** Rutas del sitio web; `admin-cliente` las monta bajo `sitio` (spec 83b). */
export const CMS_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    canMatch: [permisoGuard(PERMISOS_CMS_UI.consultar)],
    loadComponent: () => import('./pages/sitios-lista/sitios-lista.page').then((modulo) => modulo.SitiosListaPage),
  },
  {
    path: `:${PARAMETRO_SITIO_ID}`,
    canMatch: [permisoGuard(PERMISOS_CMS_UI.consultar)],
    canDeactivate: [cambiosSinGuardarGuard],
    loadComponent: () => import('./pages/sitio-detalle/sitio-detalle.page').then((modulo) => modulo.SitioDetallePage),
  },
];
