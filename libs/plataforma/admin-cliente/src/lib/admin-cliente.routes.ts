import type { Routes } from '@angular/router';
import { aal2Guard, permisoGuard } from '@vitrina/shared/auth';
import { PERMISOS_PERSONAS } from '@vitrina/plataforma/personas-ui';
import { cambiosSinGuardarGuard } from '@vitrina/shared/ui';
import { PERMISOS_ADMIN } from './models/permisos-admin';
import { PERMISOS_CATALOGOS_ADMIN } from './models/permisos-catalogos-admin';
import { PERMISOS_AGENTES } from './models/permisos-agentes';
import { PERMISOS_PARAMETROS } from './models/permisos-parametros';
import { PERMISOS_PLANTILLAS } from './models/permisos-plantillas';
import { PERMISOS_SERIES } from './models/permisos-series';

/** En admin se gestionan los feriados de la empresa y de sus sucursales; los globales se ven en solo lectura (spec 19e). */
const ALCANCES_FERIADOS_ADMIN = ['TENANT', 'SUCURSAL'];
/** Los catálogos de admin se abren con cualquiera de los dos (OR): personalizar globales o gestionar propios. */
const PERMISOS_CATALOGO_TENANT = [PERMISOS_CATALOGOS_ADMIN.personalizar, PERMISOS_CATALOGOS_ADMIN.itemPropio];

/** Rutas de la administración del cliente; la app anfitriona las monta bajo `admin` (TR-RNF-122). */
export const ADMIN_CLIENTE_ROUTES: Routes = [
  {
    path: 'usuarios',
    canMatch: [permisoGuard(PERMISOS_ADMIN.usuarioInvitar)],
    loadComponent: () => import('./pages/usuarios-lista/usuarios-lista.page').then((modulo) => modulo.UsuariosListaPage),
  },
  {
    path: 'usuarios/invitar',
    canMatch: [permisoGuard(PERMISOS_ADMIN.usuarioInvitar)],
    loadComponent: () => import('./pages/usuarios-invitar/usuarios-invitar.page').then((modulo) => modulo.UsuariosInvitarPage),
  },
  {
    path: 'usuarios/:membresiaId',
    canMatch: [permisoGuard(PERMISOS_ADMIN.usuarioInvitar)],
    loadComponent: () => import('./pages/usuario-detalle/usuario-detalle.page').then((modulo) => modulo.UsuarioDetallePage),
  },
  {
    path: 'usuarios/:membresiaId/asignar',
    canMatch: [permisoGuard(PERMISOS_ADMIN.asignacionOtorgar)],
    loadComponent: () => import('./pages/asignacion-nueva/asignacion-nueva.page').then((modulo) => modulo.AsignacionNuevaPage),
  },
  {
    path: 'roles',
    canMatch: [permisoGuard(PERMISOS_ADMIN.rolGestionar)],
    loadComponent: () => import('./pages/roles-lista/roles-lista.page').then((modulo) => modulo.RolesListaPage),
  },
  {
    path: 'roles/nuevo',
    canMatch: [permisoGuard(PERMISOS_ADMIN.rolGestionar)],
    loadComponent: () => import('./pages/rol-nuevo/rol-nuevo.page').then((modulo) => modulo.RolNuevoPage),
  },
  {
    path: 'roles/:rolId',
    canMatch: [permisoGuard(PERMISOS_ADMIN.rolGestionar)],
    loadComponent: () => import('./pages/rol-detalle/rol-detalle.page').then((modulo) => modulo.RolDetallePage),
  },
  {
    path: 'roles/:rolId/copiar',
    canMatch: [permisoGuard(PERMISOS_ADMIN.rolGestionar)],
    loadComponent: () => import('./pages/rol-copia/rol-copia.page').then((modulo) => modulo.RolCopiaPage),
  },
  {
    path: 'perfiles',
    canMatch: [permisoGuard(PERMISOS_ADMIN.perfilGestionar)],
    loadComponent: () => import('./pages/perfiles-lista/perfiles-lista.page').then((modulo) => modulo.PerfilesListaPage),
  },
  {
    path: 'perfiles/nuevo',
    canMatch: [permisoGuard(PERMISOS_ADMIN.perfilGestionar)],
    loadComponent: () => import('./pages/perfil-nuevo/perfil-nuevo.page').then((modulo) => modulo.PerfilNuevoPage),
  },
  {
    path: 'perfiles/:perfilId',
    canMatch: [permisoGuard(PERMISOS_ADMIN.perfilGestionar)],
    loadComponent: () => import('./pages/perfil-detalle/perfil-detalle.page').then((modulo) => modulo.PerfilDetallePage),
  },
  {
    path: 'perfiles/:perfilId/copiar',
    canMatch: [permisoGuard(PERMISOS_ADMIN.perfilGestionar)],
    loadComponent: () => import('./pages/perfil-copia/perfil-copia.page').then((modulo) => modulo.PerfilCopiaPage),
  },
  {
    path: 'empresas',
    canMatch: [permisoGuard(PERMISOS_ADMIN.organizacionConsultar)],
    loadComponent: () => import('./pages/empresas-lista/empresas-lista.page').then((modulo) => modulo.EmpresasListaPage),
  },
  {
    path: 'empresas/nueva',
    canMatch: [permisoGuard(PERMISOS_ADMIN.empresaCrear)],
    loadComponent: () => import('./pages/empresa-formulario/empresa-formulario.page').then((modulo) => modulo.EmpresaFormularioPage),
  },
  {
    path: 'empresas/:empresaId/editar',
    canMatch: [permisoGuard(PERMISOS_ADMIN.empresaCrear)],
    loadComponent: () => import('./pages/empresa-formulario/empresa-formulario.page').then((modulo) => modulo.EmpresaFormularioPage),
  },
  {
    path: 'sucursales',
    canMatch: [permisoGuard(PERMISOS_ADMIN.organizacionConsultar)],
    loadComponent: () => import('./pages/sucursales-lista/sucursales-lista.page').then((modulo) => modulo.SucursalesListaPage),
  },
  {
    path: 'sucursales/nueva',
    canMatch: [permisoGuard(PERMISOS_ADMIN.sucursalGestionar)],
    loadComponent: () => import('./pages/sucursal-formulario/sucursal-formulario.page').then((modulo) => modulo.SucursalFormularioPage),
  },
  {
    path: 'sucursales/:sucursalId/editar',
    canMatch: [permisoGuard(PERMISOS_ADMIN.sucursalGestionar)],
    loadComponent: () => import('./pages/sucursal-formulario/sucursal-formulario.page').then((modulo) => modulo.SucursalFormularioPage),
  },
  {
    path: 'unidades',
    canMatch: [permisoGuard(PERMISOS_ADMIN.organizacionConsultar)],
    loadComponent: () => import('./pages/unidades-lista/unidades-lista.page').then((modulo) => modulo.UnidadesListaPage),
  },
  {
    path: 'unidades/nueva',
    canMatch: [permisoGuard(PERMISOS_ADMIN.unidadGestionar)],
    loadComponent: () => import('./pages/unidad-formulario/unidad-formulario.page').then((modulo) => modulo.UnidadFormularioPage),
  },
  {
    path: 'unidades/:unidadId/editar',
    canMatch: [permisoGuard(PERMISOS_ADMIN.unidadGestionar)],
    loadComponent: () => import('./pages/unidad-formulario/unidad-formulario.page').then((modulo) => modulo.UnidadFormularioPage),
  },
  {
    path: 'bitacora',
    canMatch: [permisoGuard(PERMISOS_ADMIN.seguridadBitacora)],
    loadComponent: () => import('./pages/bitacora-lista/bitacora-lista.page').then((modulo) => modulo.BitacoraListaPage),
  },
  {
    path: 'bitacora/:eventoId',
    canMatch: [permisoGuard(PERMISOS_ADMIN.seguridadBitacora)],
    loadComponent: () => import('./pages/bitacora-detalle/bitacora-detalle.page').then((modulo) => modulo.BitacoraDetallePage),
  },
  {
    path: 'soporte',
    canMatch: [permisoGuard(PERMISOS_ADMIN.soporteAutorizar)],
    loadComponent: () => import('./pages/soporte-lista/soporte-lista.page').then((modulo) => modulo.SoporteListaPage),
  },
  {
    path: 'soporte/:accesoId/aprobar',
    canMatch: [permisoGuard(PERMISOS_ADMIN.soporteAutorizar)],
    loadComponent: () => import('./pages/soporte-aprobar/soporte-aprobar.page').then((modulo) => modulo.SoporteAprobarPage),
  },
  {
    path: 'auditoria',
    canMatch: [permisoGuard(PERMISOS_ADMIN.auditoriaConsultar)],
    loadComponent: () => import('./pages/auditoria-lista/auditoria-lista.page').then((modulo) => modulo.AuditoriaListaPage),
  },
  {
    path: 'auditoria/:eventoId',
    canMatch: [permisoGuard(PERMISOS_ADMIN.auditoriaConsultar)],
    loadComponent: () => import('./pages/auditoria-detalle/auditoria-detalle.page').then((modulo) => modulo.AuditoriaDetallePage),
  },
  {
    path: 'catalogos',
    canMatch: [permisoGuard(PERMISOS_CATALOGO_TENANT)],
    loadComponent: () => import('./pages/catalogos-lista/catalogos-lista.page').then((modulo) => modulo.CatalogosListaPage),
  },
  {
    path: 'catalogos/:codigo/items/nuevo',
    canMatch: [permisoGuard(PERMISOS_CATALOGOS_ADMIN.itemPropio)],
    loadComponent: () => import('./pages/item-propio-formulario/item-propio-formulario.page').then((modulo) => modulo.ItemPropioFormularioPage),
  },
  {
    path: 'catalogos/:codigo/items/:id/editar',
    canMatch: [permisoGuard(PERMISOS_CATALOGOS_ADMIN.itemPropio)],
    loadComponent: () => import('./pages/item-propio-formulario/item-propio-formulario.page').then((modulo) => modulo.ItemPropioFormularioPage),
  },
  {
    path: 'catalogos/:codigo',
    canMatch: [permisoGuard(PERMISOS_CATALOGO_TENANT)],
    loadComponent: () => import('./pages/catalogo-detalle/catalogo-detalle.page').then((modulo) => modulo.CatalogoDetallePage),
  },
  {
    path: 'feriados',
    canMatch: [permisoGuard(PERMISOS_CATALOGOS_ADMIN.feriadoGestionar)],
    data: { alcances: ALCANCES_FERIADOS_ADMIN },
    loadChildren: () => import('@vitrina/plataforma/feriados').then((modulo) => modulo.FERIADOS_ROUTES),
  },
  {
    path: 'personas',
    canMatch: [permisoGuard(PERMISOS_PERSONAS.leer)],
    loadComponent: () => import('./pages/personas-lista/personas-lista.page').then((modulo) => modulo.PersonasListaPage),
  },
  // Antes de `personas/:personaId`, para que no la capture.
  {
    path: 'personas/duplicados',
    canMatch: [permisoGuard(PERMISOS_PERSONAS.leer)],
    loadComponent: () => import('./pages/duplicados-lista/duplicados-lista.page').then((modulo) => modulo.DuplicadosListaPage),
  },
  {
    path: 'personas/duplicados/:a/:b',
    canMatch: [permisoGuard(PERMISOS_PERSONAS.leer)],
    loadComponent: () => import('./pages/duplicados-comparacion/duplicados-comparacion.page').then((modulo) => modulo.DuplicadosComparacionPage),
  },
  {
    path: 'personas/:personaId',
    canMatch: [permisoGuard(PERMISOS_PERSONAS.leer)],
    loadComponent: () => import('./pages/persona-detalle/persona-detalle.page').then((modulo) => modulo.PersonaDetallePage),
  },
  {
    path: 'plantillas',
    canMatch: [permisoGuard(PERMISOS_PLANTILLAS.consultar)],
    loadComponent: () => import('./pages/plantillas-lista/plantillas-lista.page').then((modulo) => modulo.PlantillasListaPage),
  },
  {
    path: 'plantillas/:codigo/:canal',
    canMatch: [permisoGuard(PERMISOS_PLANTILLAS.consultar)],
    canDeactivate: [cambiosSinGuardarGuard],
    loadComponent: () => import('./pages/plantilla-editor/plantilla-editor.page').then((modulo) => modulo.PlantillaEditorPage),
  },
  {
    // Sin aal2: `plat.parametro.leer` y `plat.parametro.editar` no son sensibles (spec 61).
    path: 'parametros',
    canMatch: [permisoGuard(PERMISOS_PARAMETROS.leer)],
    loadComponent: () => import('./pages/parametros-lista/parametros-lista.page').then((modulo) => modulo.ParametrosListaPage),
  },
  {
    // `plat.serie.gestionar` es sensible y las cuatro rutas de /v1/seq exigen aal2, también la lista (spec 60).
    path: 'series',
    canMatch: [permisoGuard(PERMISOS_SERIES.gestionar)],
    canActivate: [aal2Guard],
    loadComponent: () => import('./pages/series-lista/series-lista.page').then((modulo) => modulo.SeriesListaPage),
  },
  {
    // Agentes locales de la sucursal activa (spec 132): `plat.edge.enrolar` es sensible, también para ver la lista.
    path: 'agentes',
    canMatch: [permisoGuard(PERMISOS_AGENTES.enrolar)],
    canActivate: [aal2Guard],
    loadComponent: () => import('./pages/agentes-lista/agentes-lista.page').then((modulo) => modulo.AgentesListaPage),
  },
  // Facturación electrónica (spec 62): cada ruta de la lib exige su permiso.
  {
    path: 'fe',
    loadChildren: () => import('@vitrina/plataforma/comprobantes-ui').then((modulo) => modulo.FE_ROUTES),
  },
  // Sitio web (spec 83b): cada ruta de la lib exige su permiso.
  {
    path: 'sitio',
    loadChildren: () => import('@vitrina/plataforma/cms-ui').then((modulo) => modulo.CMS_ROUTES),
  },
  // Páginas del sitio (spec 84b): con plat.pagina.consultar, sin pasar por «Sitio y dominio».
  {
    path: 'paginas',
    loadChildren: () => import('@vitrina/plataforma/cms-ui').then((modulo) => modulo.CMS_PAGINAS_ROUTES),
  },
  // Solicitudes ARCO (spec 67): plat.arco.atender y plat.arco.registrar son sensibles; cada ruta de la lib exige el suyo.
  {
    path: 'arco',
    canActivate: [aal2Guard],
    loadChildren: () => import('@vitrina/plataforma/arco-ui').then((modulo) => modulo.ARCO_ROUTES),
  },
  // Las asignaciones se gestionan en el detalle del miembro (D5 del spec 16a); la opción del menú sigue en el manifiesto.
  // Angular no admite canMatch junto a redirectTo: el permiso lo decide la ruta de destino.
  { path: 'asignaciones', redirectTo: 'usuarios' },
];
