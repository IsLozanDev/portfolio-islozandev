import type { Routes } from '@angular/router';
import { permisoGuard } from '@vitrina/shared/auth';
import { cambiosSinGuardarGuard } from '@vitrina/shared/ui';
import { PERMISOS_ARCO_UI } from './models/permisos-arco';

/**
 * Solicitudes ARCO (spec 67); `admin-cliente` las monta bajo `arco` detrás de `aal2Guard`: los dos permisos son
 * sensibles. `nueva` y `cumplimiento` (spec 67b) van antes de `:id` para que no las capture.
 */
export const ARCO_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    canMatch: [permisoGuard(PERMISOS_ARCO_UI.atender)],
    loadComponent: () => import('./pages/arco-bandeja/arco-bandeja.page').then((modulo) => modulo.ArcoBandejaPage),
  },
  {
    path: 'nueva',
    canMatch: [permisoGuard(PERMISOS_ARCO_UI.registrar)],
    canDeactivate: [cambiosSinGuardarGuard],
    loadComponent: () => import('./pages/arco-registro/arco-registro.page').then((modulo) => modulo.ArcoRegistroPage),
  },
  {
    path: 'cumplimiento',
    canMatch: [permisoGuard(PERMISOS_ARCO_UI.atender)],
    loadComponent: () => import('./pages/arco-cumplimiento/arco-cumplimiento.page').then((modulo) => modulo.ArcoCumplimientoPage),
  },
  {
    path: ':id',
    canMatch: [permisoGuard(PERMISOS_ARCO_UI.atender)],
    loadComponent: () => import('./pages/arco-detalle/arco-detalle.page').then((modulo) => modulo.ArcoDetallePage),
  },
];
