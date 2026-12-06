import type { TenantContext } from '@vitrina/plataforma/kernel';
import { AutorizadorSitioArc } from '../src/infrastructure/arc/autorizador-sitio.arc.js';
import { PERMISOS_CMS } from '../src/domain/permisos-cms.js';
import type { Sitio } from '../src/domain/sitio.js';

const TENANT = '83000000-0000-7000-8000-000000000001';
const ANA = '83000000-0000-7000-8000-000000000901';
const ACTIVO = '83000000-0000-7000-8000-0000000000a1';
const INACTIVO = '83000000-0000-7000-8000-0000000000a2';
const AJENO = '83000000-0000-7000-8000-0000000000a3';

describe('AutorizadorSitioArc (CMS_SITIO en ARC, spec 83)', () => {
  let actorId: string | undefined;
  let permisos: string[];
  const sitios = new Map([
    [ACTIVO, { activo: true } as Sitio],
    [INACTIVO, { activo: false } as Sitio],
  ]);
  const contexto = { current: () => ({ tenantId: TENANT, actorId }), run: (_alcance: unknown, trabajo: () => unknown) => trabajo() } as TenantContext;
  const autorizador = new AutorizadorSitioArc(
    { run: (trabajo) => trabajo() },
    contexto,
    { porId: async (sitioId) => sitios.get(sitioId) ?? null },
    { tiene: async (permiso) => permisos.includes(permiso) },
  );

  beforeEach(() => {
    actorId = ANA;
    permisos = [PERMISOS_CMS.consultar, PERMISOS_CMS.configurar];
  });

  it('es el autorizador de la entidad CMS_SITIO', () => {
    expect(autorizador.entidadTipo).toBe('CMS_SITIO');
  });

  it('con usuario, leer exige plat.sitio.consultar y editar plat.sitio.configurar', async () => {
    expect([await autorizador.puedeLeer(ACTIVO), await autorizador.puedeEditar(ACTIVO)]).toEqual([true, true]);
    permisos = [PERMISOS_CMS.consultar];
    expect([await autorizador.puedeLeer(ACTIVO), await autorizador.puedeEditar(ACTIVO)]).toEqual([true, false]);
    permisos = [PERMISOS_CMS.configurar];
    expect([await autorizador.puedeLeer(ACTIVO), await autorizador.puedeEditar(ACTIVO)]).toEqual([false, true]);
  });

  it('un sitio que no es del tenant no se lee ni se edita, aun con los dos permisos', async () => {
    expect([await autorizador.puedeLeer(AJENO), await autorizador.puedeEditar(AJENO)]).toEqual([false, false]);
  });

  it('sin usuario (ruta pública) solo lee un sitio activo y nunca edita', async () => {
    actorId = undefined;
    permisos = [];
    expect(await autorizador.puedeLeer(ACTIVO)).toBe(true);
    expect(await autorizador.puedeLeer(INACTIVO)).toBe(false);
    expect(await autorizador.puedeLeer(AJENO)).toBe(false);
    expect(await autorizador.puedeEditar(ACTIVO)).toBe(false);
  });
});
