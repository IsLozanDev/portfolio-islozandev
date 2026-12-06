import type { Routes } from '@angular/router';
import { permisoGuard } from '@vitrina/shared/auth';
import { PERMISOS_CMS_UI } from './models/permisos-cms';

/** Rutas del sitio web; `admin-cliente` las monta bajo `sitio` (spec 83b). El detalle llega en el paso 6. */
export const CMS_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    canMatch: [permisoGuard(PERMISOS_CMS_UI.consultar)],
    loadComponent: () => import('./pages/sitios-lista/sitios-lista.page').then((modulo) => modulo.SitiosListaPage),
  },
];
