import { paginaResumenDePrueba, publicadaDePrueba } from '../../testing/pagina-de-prueba';
import { filtrarPaginas, FILTRO_PAGINAS_VACIO } from './filtro-paginas';

const PAGINAS = [
  publicadaDePrueba({ id: 'a', titulo: 'Inicio', slug: 'inicio' }),
  paginaResumenDePrueba({ id: 'b', titulo: 'Reservas', slug: 'reservas' }),
  publicadaDePrueba({ id: 'c', titulo: 'Nuestra carta', slug: 'carta' }),
];
const ids = (filtradas: { id: string }[]) => filtradas.map((pagina) => pagina.id);

describe('filtrarPaginas', () => {
  it('sin filtro devuelve todas', () => {
    expect(ids(filtrarPaginas(PAGINAS, FILTRO_PAGINAS_VACIO))).toEqual(['a', 'b', 'c']);
  });

  it('busca en título sin distinguir mayúsculas y en slug', () => {
    expect(ids(filtrarPaginas(PAGINAS, { texto: 'NUESTRA', estado: null }))).toEqual(['c']);
    expect(ids(filtrarPaginas(PAGINAS, { texto: 'reser', estado: null }))).toEqual(['b']);
  });

  it('filtra por estado', () => {
    expect(ids(filtrarPaginas(PAGINAS, { texto: '', estado: 'PUBLICADA' }))).toEqual(['a', 'c']);
  });
});
