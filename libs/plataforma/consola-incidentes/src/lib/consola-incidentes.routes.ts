import type { Routes } from '@angular/router';

/**
 * Incidentes de seguridad de datos (spec 66); la app las monta bajo `consola/incidentes`, detrás de `aal2Guard` y
 * `permisoGuard('plat.incidente.gestionar')`.
 */
export const CONSOLA_INCIDENTES_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./pages/incidentes-lista/incidentes-lista.page').then((modulo) => modulo.IncidentesListaPage),
  },
  {
    path: ':id',
    loadComponent: () => import('./pages/incidente-detalle/incidente-detalle.page').then((modulo) => modulo.IncidenteDetallePage),
  },
];
