import type { TenantContext } from '@vitrina/plataforma/kernel';
import { AutorizadorPaginaArc } from '../src/infrastructure/arc/autorizador-pagina.arc.js';
import type { Pagina } from '../src/domain/pagina.js';
import { PERMISOS_CMS } from '../src/domain/permisos-cms.js';

const TENANT = '84000000-0000-7000-8000-000000000001';
const ANA = '84000000-0000-7000-8000-000000000901';
const PROPIA = '84000000-0000-7000-8000-0000000000b1';
const AJENA = '84000000-0000-7000-8000-0000000000b2';

describe('AutorizadorPaginaArc (CMS_PAGINA en ARC, spec 84)', () => {
  let actorId: string | undefined;
  let permisos: string[];
  const paginas = new Map([[PROPIA, {} as Pagina]]);
  const contexto = { current: () => ({ tenantId: TENANT, actorId }), run: (_alcance: unknown, trabajo: () => unknown) => trabajo() } as TenantContext;
  const autorizador = new AutorizadorPaginaArc(
    { run: (trabajo) => trabajo() },
    contexto,
    { porId: async (paginaId) => paginas.get(paginaId) ?? null },
    { tiene: async (permiso) => permisos.includes(permiso) },
  );
  const leerYEditar = async (paginaId: string) => [await autorizador.puedeLeer(paginaId), await autorizador.puedeEditar(paginaId)];

  beforeEach(() => {
    actorId = ANA;
    permisos = [PERMISOS_CMS.consultarPaginas, PERMISOS_CMS.editarPaginas];
  });

  it('es el autorizador de la entidad CMS_PAGINA', () => {
    expect(autorizador.entidadTipo).toBe('CMS_PAGINA');
  });

  it('leer exige plat.pagina.consultar y editar plat.pagina.editar', async () => {
    expect(await leerYEditar(PROPIA)).toEqual([true, true]);
    permisos = [PERMISOS_CMS.consultarPaginas];
    expect(await leerYEditar(PROPIA)).toEqual([true, false]);
    permisos = [PERMISOS_CMS.editarPaginas];
    expect(await leerYEditar(PROPIA)).toEqual([false, true]);
    permisos = [PERMISOS_CMS.consultar, PERMISOS_CMS.configurar];
    expect(await leerYEditar(PROPIA)).toEqual([false, false]);
  });

  it('una página que no es del tenant no se lee ni se edita, aun con los dos permisos', async () => {
    expect(await leerYEditar(AJENA)).toEqual([false, false]);
  });

  it('sin usuario no deja leer ni editar', async () => {
    actorId = undefined;
    expect(await leerYEditar(PROPIA)).toEqual([false, false]);
  });
});
