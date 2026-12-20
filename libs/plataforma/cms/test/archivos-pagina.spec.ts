import { ArchivoNoDisponibleError, ArchivoNoEncontradoError, type ArchivoPort, type EstadoArchivo } from '@vitrina/plataforma/archivos';
import { ArchivosPaginaArc } from '../src/infrastructure/arc/archivos-pagina.arc.js';

const PAGINA = 'pagina-1';
const archivo = (cambios: Partial<EstadoArchivo> = {}): EstadoArchivo => ({
  archivoId: 'archivo-1',
  estado: 'DISPONIBLE',
  categoria: 'CMS_IMAGEN',
  entidadTipo: 'CMS_PAGINA',
  entidadId: PAGINA,
  nombreOriginal: 'fachada.webp',
  ...cambios,
});

type UrlDescarga = ArchivoPort['urlDescarga'];

function arcCon(estado: () => Promise<EstadoArchivo>, urlDescarga: UrlDescarga = async () => ({ url: 'https://almacen.test/a', expiraEn: new Date() })) {
  return new ArchivosPaginaArc({ estado, urlDescarga });
}

describe('ArchivosPaginaArc', () => {
  it('acepta una CMS_IMAGEN DISPONIBLE de la página', async () => {
    expect(await arcCon(async () => archivo()).motivoInvalido('archivo-1', PAGINA)).toBeNull();
  });

  it.each([
    ['de otra categoría', archivo({ categoria: 'CMS_LOGO' }), 'CATEGORIA'],
    ['de otra página', archivo({ entidadId: 'pagina-2' }), 'OTRA_ENTIDAD'],
    ['de otra entidad', archivo({ entidadTipo: 'CMS_SITIO' }), 'OTRA_ENTIDAD'],
    ['sin terminar de subir', archivo({ estado: 'PENDIENTE_CARGA' }), 'NO_DISPONIBLE'],
  ])('rechaza un archivo %s', async (_caso, estado, motivo) => {
    expect(await arcCon(async () => estado).motivoInvalido('archivo-1', PAGINA)).toBe(motivo);
  });

  it('un archivo que ARC no ve (otro tenant o inexistente) es NO_ENCONTRADO', async () => {
    expect(await arcCon(() => Promise.reject(new ArchivoNoEncontradoError())).motivoInvalido('archivo-1', PAGINA)).toBe('NO_ENCONTRADO');
  });

  it('firma la URL en línea por 300 s y devuelve null si el archivo ya no se descarga', async () => {
    const pedidos: unknown[] = [];
    const firmada = await arcCon(
      async () => archivo(),
      async (pedido) => {
        pedidos.push(pedido);
        return { url: 'https://almacen.test/a', expiraEn: new Date() };
      },
    ).urlFirmada('archivo-1');

    expect(firmada?.url).toBe('https://almacen.test/a');
    expect(pedidos).toEqual([{ archivoId: 'archivo-1', disposicion: 'inline', vigenciaSegundos: 300 }]);
    expect(await arcCon(async () => archivo(), () => Promise.reject(new ArchivoNoDisponibleError('BLOQUEADO'))).urlFirmada('archivo-1')).toBeNull();
  });
});
