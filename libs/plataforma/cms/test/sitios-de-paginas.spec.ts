import { ListarSitiosDePaginas } from '../src/application/listar-sitios-de-paginas.js';
import type { Dominio } from '../src/domain/dominio.js';
import { MARCO_VACIO } from '../src/domain/marco.js';
import type { Sitio } from '../src/domain/sitio.js';

const ACTIVO = '84000000-0000-7000-8000-0000000000a1';
const CON_PROPIO = '84000000-0000-7000-8000-0000000000a2';
const INACTIVO = '84000000-0000-7000-8000-0000000000a3';
const marca = { colorPrimario: '#047857', colorSecundario: '#065f46', tipografia: 'Inter', logoArchivoId: null, faviconArchivoId: null };

const sitio = (id: string, activo: boolean) => ({ id, productoCodigo: 'PSI', activo, marca, marco: MARCO_VACIO }) as unknown as Sitio;
const dominio = (host: string, tipo: string, estado: string) => ({ host, tipo, estado }) as Dominio;

describe('ListarSitiosDePaginas (GET /sitios-de-paginas, spec 84)', () => {
  const dominiosPorSitio = new Map([
    [ACTIVO, [dominio('consultorio.psicoagenda.pe', 'SUBDOMINIO', 'ACTIVO'), dominio('www.consultorio.pe', 'PROPIO', 'PENDIENTE_DNS')]],
    [CON_PROPIO, [dominio('otro.psicoagenda.pe', 'SUBDOMINIO', 'ACTIVO'), dominio('www.otro.pe', 'PROPIO', 'ACTIVO')]],
  ]);
  const listar = new ListarSitiosDePaginas({
    unidadDeTrabajo: { run: (trabajo) => trabajo() },
    sitios: { listar: async () => [sitio(ACTIVO, true), sitio(CON_PROPIO, true), sitio(INACTIVO, false)] } as never,
    dominios: { vigentesDelSitio: async (sitioId: string) => dominiosPorSitio.get(sitioId) ?? [] } as never,
    nombresProductos: { nombreDe: async () => 'PsicoAgenda' },
    archivosMarca: { motivoInvalido: async () => null, urlFirmada: async () => null } as never,
    paginas: { listarDelSitio: async () => [] } as never,
  });

  it('lista solo los sitios activos; el host es el propio activo y, sin él, el subdominio', async () => {
    const sitios = await listar.ejecutar();

    expect(sitios.map(({ id, host, productoNombre }) => ({ id, host, productoNombre }))).toEqual([
      { id: ACTIVO, host: 'consultorio.psicoagenda.pe', productoNombre: 'PsicoAgenda' },
      { id: CON_PROPIO, host: 'www.otro.pe', productoNombre: 'PsicoAgenda' },
    ]);
    expect(sitios[0]?.marca).toMatchObject({ colorPrimario: '#047857', logoUrl: null, urlsExpiranEn: null });
    expect(sitios[0]?.marco).toEqual({ navegacion: [], legales: {} });
  });
});
