import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { CONFIG_AUTH, MfaService, SesionService } from '@vitrina/shared/auth';
import { DobleSesion, RUTA_PROHIBIDO } from '../testing/doble-sesion';
import { API_URL } from '../testing/http-de-prueba';
import { ADMIN_CLIENTE_ROUTES } from './admin-cliente.routes';
import { PERMISOS_ADMIN } from './models/permisos-admin';
import { PERMISOS_CATALOGOS_ADMIN } from './models/permisos-catalogos-admin';
import { PERMISOS_PARAMETROS } from './models/permisos-parametros';
import { PERMISOS_PLANTILLAS } from './models/permisos-plantillas';
import { PERMISOS_AGENTES } from './models/permisos-agentes';
import { PERMISOS_SERIES } from './models/permisos-series';

@Component({ template: '' })
class Prohibido {}

/** `comprobantes-ui` es lazy: no se importa estático ni en la prueba (spec 62). */
const PERMISOS_FE = { consultar: 'plat.fe.consultar', configurar: 'plat.fe.configurar', monitorear: 'plat.fe.monitorear' };

/** `arco-ui` también es lazy (spec 67). */
const PERMISOS_ARCO = { atender: 'plat.arco.atender', registrar: 'plat.arco.registrar' };

const RUTA_MFA = '/auth/mfa';

/** La primera carga lazy transforma Material entero; con la máquina ocupada pasa los 5 s por defecto. */
const ESPERA_PRECARGA_MS = 30_000;

describe('ADMIN_CLIENTE_ROUTES', () => {
  let sesion: DobleSesion;
  let conMfa: boolean;

  beforeAll(
    () =>
      Promise.all([
        import('./pages/usuarios-lista/usuarios-lista.page'),
        import('./pages/roles-lista/roles-lista.page'),
        import('./pages/perfiles-lista/perfiles-lista.page'),
        import('./pages/empresas-lista/empresas-lista.page'),
        import('./pages/bitacora-lista/bitacora-lista.page'),
        import('./pages/auditoria-lista/auditoria-lista.page'),
        import('./pages/plantillas-lista/plantillas-lista.page'),
        import('./pages/series-lista/series-lista.page'),
        import('./pages/agentes-lista/agentes-lista.page'),
        import('./pages/parametros-lista/parametros-lista.page'),
      ]),
    ESPERA_PRECARGA_MS,
  );

  async function navegar(url: string): Promise<{ url: string; titulo: string }> {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'admin', children: ADMIN_CLIENTE_ROUTES },
          { path: '403', component: Prohibido },
          { path: RUTA_MFA.slice(1), component: Prohibido },
        ]),
        { provide: SesionService, useValue: sesion },
        { provide: MfaService, useValue: { tieneNivelMfa: async () => conMfa } },
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: CONFIG_AUTH, useValue: { apiUrl: API_URL, rutas: { prohibido: RUTA_PROHIBIDO, mfa: RUTA_MFA } } },
      ],
    });
    const harness = await RouterTestingHarness.create(url);
    return { url: TestBed.inject(Router).url, titulo: harness.routeNativeElement?.querySelector('h1')?.textContent?.trim() ?? '' };
  }

  beforeEach(() => {
    sesion = new DobleSesion();
    conMfa = true;
  });

  it('/admin/usuarios abre la lista con plat.usuario.invitar', async () => {
    sesion.conPermisos(PERMISOS_ADMIN.usuarioInvitar);

    expect(await navegar('/admin/usuarios')).toEqual({ url: '/admin/usuarios', titulo: 'Usuarios' });
  });

  it('/admin/bitacora abre la bitácora con plat.seguridad.bitacora y sin él va a /403 (spec 18)', async () => {
    sesion.conPermisos(PERMISOS_ADMIN.seguridadBitacora);
    expect((await navegar('/admin/bitacora?desde=2026-10-27&hasta=2026-11-02')).titulo).toBe('Bitácora de seguridad');

    TestBed.resetTestingModule();
    sesion = new DobleSesion().conPermisos(PERMISOS_ADMIN.usuarioInvitar);
    expect((await navegar('/admin/bitacora')).url).toBe(RUTA_PROHIBIDO);
  });

  it('/admin/auditoria abre la auditoría con plat.auditoria.consultar y sin él va a /403 (spec 20c)', async () => {
    sesion.conPermisos(PERMISOS_ADMIN.auditoriaConsultar);
    expect((await navegar('/admin/auditoria?desde=2026-10-01&hasta=2026-10-31')).titulo).toBe('Auditoría');

    TestBed.resetTestingModule();
    sesion = new DobleSesion().conPermisos(PERMISOS_ADMIN.seguridadBitacora);
    expect((await navegar('/admin/auditoria')).url).toBe(RUTA_PROHIBIDO);
  });

  it('/admin/soporte sin plat.soporte.autorizar va a /403 (spec 18)', async () => {
    sesion.conPermisos(PERMISOS_ADMIN.seguridadBitacora);
    expect((await navegar('/admin/soporte')).url).toBe(RUTA_PROHIBIDO);
  });

  it('/admin/plantillas abre con plat.plantilla_notificacion.consultar y sin él va a /403 (spec 47)', async () => {
    sesion.conPermisos(PERMISOS_PLANTILLAS.consultar);
    expect((await navegar('/admin/plantillas')).titulo).toBe('Plantillas de notificación');

    TestBed.resetTestingModule();
    sesion = new DobleSesion().conPermisos(PERMISOS_ADMIN.usuarioInvitar);
    expect((await navegar('/admin/plantillas')).url).toBe(RUTA_PROHIBIDO);
  });

  it('/admin/parametros abre con plat.parametro.leer sin pedir MFA, y sin el permiso va a /403 (spec 61)', async () => {
    conMfa = false;
    sesion.conPermisos(PERMISOS_PARAMETROS.leer);
    expect(await navegar('/admin/parametros')).toEqual({ url: '/admin/parametros', titulo: 'Parámetros' });

    TestBed.resetTestingModule();
    sesion = new DobleSesion().conPermisos(PERMISOS_ADMIN.usuarioInvitar);
    expect((await navegar('/admin/parametros')).url).toBe(RUTA_PROHIBIDO);
  });

  it('/admin/series abre con plat.serie.gestionar y aal2, y sin el permiso va a /403 (spec 60)', async () => {
    sesion.conPermisos(PERMISOS_SERIES.gestionar);
    expect(await navegar('/admin/series')).toEqual({ url: '/admin/series', titulo: 'Series' });

    TestBed.resetTestingModule();
    sesion = new DobleSesion().conPermisos(PERMISOS_ADMIN.usuarioInvitar);
    expect((await navegar('/admin/series')).url).toBe(RUTA_PROHIBIDO);
  });

  it('/admin/series con sesión aal1 lleva a MFA y vuelve a la lista (spec 60)', async () => {
    sesion.conPermisos(PERMISOS_SERIES.gestionar);
    conMfa = false;

    expect((await navegar('/admin/series')).url).toBe(`${RUTA_MFA}?returnUrl=%2Fadmin%2Fseries`);
  });

  it('/admin/agentes abre con plat.edge.enrolar y aal2; sin el permiso va a /403 y con aal1, a MFA (spec 132)', async () => {
    sesion.conPermisos(PERMISOS_AGENTES.enrolar);
    expect(await navegar('/admin/agentes')).toEqual({ url: '/admin/agentes', titulo: 'Agentes locales' });

    TestBed.resetTestingModule();
    sesion = new DobleSesion().conPermisos(PERMISOS_ADMIN.usuarioInvitar);
    expect((await navegar('/admin/agentes')).url).toBe(RUTA_PROHIBIDO);

    TestBed.resetTestingModule();
    sesion = new DobleSesion().conPermisos(PERMISOS_AGENTES.enrolar);
    conMfa = false;
    expect((await navegar('/admin/agentes')).url).toBe(`${RUTA_MFA}?returnUrl=%2Fadmin%2Fagentes`);
  });

  it('/admin/arco abre la bandeja con plat.arco.atender y aal2; sin aal2 pide MFA (spec 67)', async () => {
    sesion.conPermisos(PERMISOS_ARCO.atender);
    expect(await navegar('/admin/arco')).toEqual({ url: '/admin/arco', titulo: 'Solicitudes ARCO' });

    TestBed.resetTestingModule();
    conMfa = false;
    expect((await navegar('/admin/arco')).url).toBe(`${RUTA_MFA}?returnUrl=%2Fadmin%2Farco`);
  });

  it('/admin/arco sin plat.arco.atender va a /403; /admin/arco/nueva pide plat.arco.registrar (spec 67)', async () => {
    sesion.conPermisos(PERMISOS_ADMIN.usuarioInvitar);
    expect((await navegar('/admin/arco')).url).toBe(RUTA_PROHIBIDO);

    TestBed.resetTestingModule();
    sesion = new DobleSesion().conPermisos(PERMISOS_ARCO.atender);
    expect((await navegar('/admin/arco/nueva')).url).toBe(RUTA_PROHIBIDO);

    TestBed.resetTestingModule();
    sesion = new DobleSesion().conPermisos(PERMISOS_ARCO.registrar);
    expect((await navegar('/admin/arco/nueva')).url).toBe('/admin/arco/nueva');
  });

  it('/admin/usuarios sin el permiso va a /403', async () => {
    expect((await navegar('/admin/usuarios')).url).toBe(RUTA_PROHIBIDO);
  });

  it('/admin/asignaciones redirige a /admin/usuarios, que exige su propio permiso', async () => {
    sesion.conPermisos(PERMISOS_ADMIN.usuarioInvitar);

    expect((await navegar('/admin/asignaciones')).url).toBe('/admin/usuarios');
  });

  it('/admin/roles abre la lista con plat.rol.gestionar', async () => {
    sesion.conPermisos(PERMISOS_ADMIN.rolGestionar);

    expect(await navegar('/admin/roles')).toEqual({ url: '/admin/roles', titulo: 'Roles' });
  });

  it.each(['/admin/roles', '/admin/roles/nuevo', '/admin/roles/r-mozo', '/admin/roles/r-mozo/copiar'])('%s sin plat.rol.gestionar va a /403', async (ruta) => {
    sesion.conPermisos(PERMISOS_ADMIN.usuarioInvitar);

    expect((await navegar(ruta)).url).toBe(RUTA_PROHIBIDO);
  });

  it('/admin/perfiles abre la lista con plat.perfil.gestionar, sin plat.rol.gestionar', async () => {
    sesion.conPermisos(PERMISOS_ADMIN.perfilGestionar);

    expect(await navegar('/admin/perfiles')).toEqual({ url: '/admin/perfiles', titulo: 'Perfiles' });
  });

  it.each(['/admin/perfiles', '/admin/perfiles/nuevo', '/admin/perfiles/p-caja', '/admin/perfiles/p-caja/copiar'])(
    '%s sin plat.perfil.gestionar va a /403',
    async (ruta) => {
      sesion.conPermisos(PERMISOS_ADMIN.rolGestionar);

      expect((await navegar(ruta)).url).toBe(RUTA_PROHIBIDO);
    },
  );

  it('/admin/empresas abre la lista con plat.organizacion.consultar', async () => {
    sesion.conPermisos(PERMISOS_ADMIN.organizacionConsultar);

    expect(await navegar('/admin/empresas')).toEqual({ url: '/admin/empresas', titulo: 'Empresas' });
  });

  it.each(['/admin/empresas/nueva', '/admin/empresas/e-sabores/editar'])('%s sin plat.empresa.crear va a /403', async (ruta) => {
    sesion.conPermisos(PERMISOS_ADMIN.organizacionConsultar);

    expect((await navegar(ruta)).url).toBe(RUTA_PROHIBIDO);
  });

  it('/admin/feriados abre los feriados con plat.feriado.gestionar y sin él va a /403 (spec 19e)', async () => {
    sesion.conPermisos(PERMISOS_CATALOGOS_ADMIN.feriadoGestionar);
    expect(await navegar('/admin/feriados')).toEqual({ url: '/admin/feriados', titulo: 'Feriados' });

    TestBed.resetTestingModule();
    sesion = new DobleSesion().conPermisos(PERMISOS_CATALOGOS_ADMIN.leer);
    expect((await navegar('/admin/feriados')).url).toBe(RUTA_PROHIBIDO);
  });

  it('/admin/catalogos sin personalizar ni item_propio va a /403 (spec 19e)', async () => {
    sesion.conPermisos(PERMISOS_CATALOGOS_ADMIN.leer, PERMISOS_CATALOGOS_ADMIN.feriadoGestionar);
    expect((await navegar('/admin/catalogos')).url).toBe(RUTA_PROHIBIDO);
  });

  it('/admin/fe/emisores abre la lista con plat.fe.consultar y sin él va a /403 (spec 62)', async () => {
    sesion.conPermisos(PERMISOS_FE.consultar);
    expect(await navegar('/admin/fe/emisores')).toEqual({ url: '/admin/fe/emisores', titulo: 'Emisor electrónico' });

    TestBed.resetTestingModule();
    sesion = new DobleSesion().conPermisos(PERMISOS_FE.configurar);
    expect((await navegar('/admin/fe/emisores')).url).toBe(RUTA_PROHIBIDO);
  });

  it('/admin/fe/monitor abre con plat.fe.monitorear sin pedir MFA, y sin él va a /403 (spec 58)', async () => {
    conMfa = false;
    sesion.conPermisos(PERMISOS_FE.monitorear);
    const semana = '/admin/fe/monitor?fecha_desde=2026-12-01&fecha_hasta=2026-12-07';
    expect(await navegar(semana)).toEqual({ url: semana, titulo: 'Monitor de comprobantes' });

    TestBed.resetTestingModule();
    sesion = new DobleSesion().conPermisos(PERMISOS_FE.consultar);
    expect((await navegar('/admin/fe/monitor')).url).toBe(RUTA_PROHIBIDO);
  });

  it('/admin/fe/monitor/:comprobanteId abre el detalle con plat.fe.monitorear sin pedir MFA, y sin él va a /403 (spec 58)', async () => {
    conMfa = false;
    sesion.conPermisos(PERMISOS_FE.monitorear);
    expect((await navegar('/admin/fe/monitor/c-1')).url).toBe('/admin/fe/monitor/c-1');

    TestBed.resetTestingModule();
    sesion = new DobleSesion().conPermisos(PERMISOS_FE.consultar);
    expect((await navegar('/admin/fe/monitor/c-1')).url).toBe(RUTA_PROHIBIDO);
  });

  it('/admin/empresas sin plat.organizacion.consultar va a /403', async () => {
    sesion.conPermisos(PERMISOS_ADMIN.empresaCrear);

    expect((await navegar('/admin/empresas')).url).toBe(RUTA_PROHIBIDO);
  });

  it('/admin/sucursales sin plat.organizacion.consultar va a /403', async () => {
    sesion.conPermisos(PERMISOS_ADMIN.sucursalGestionar);

    expect((await navegar('/admin/sucursales')).url).toBe(RUTA_PROHIBIDO);
  });

  it.each(['/admin/sucursales/nueva?empresa=e-sabores', '/admin/sucursales/s-cayma/editar'])('%s sin plat.sucursal.gestionar va a /403', async (ruta) => {
    sesion.conPermisos(PERMISOS_ADMIN.organizacionConsultar);

    expect((await navegar(ruta)).url).toBe(RUTA_PROHIBIDO);
  });

  it('/admin/unidades sin plat.organizacion.consultar va a /403', async () => {
    sesion.conPermisos(PERMISOS_ADMIN.unidadGestionar);

    expect((await navegar('/admin/unidades')).url).toBe(RUTA_PROHIBIDO);
  });

  it.each(['/admin/unidades/nueva?empresa=e-sabores', '/admin/unidades/u-caja/editar'])('%s sin plat.unidad.gestionar va a /403', async (ruta) => {
    sesion.conPermisos(PERMISOS_ADMIN.organizacionConsultar);

    expect((await navegar(ruta)).url).toBe(RUTA_PROHIBIDO);
  });
});
