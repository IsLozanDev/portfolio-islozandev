import { LOGO_ID, dominioPropioDePrueba, sitioDePrueba, subdominioDePrueba } from '../../testing/sitio-de-prueba';
import type { EstadoDominio } from '../models/estado-dominio';
import { resumenDirecciones, resumenMarca, seccionInicial } from './resumenes-sitio';

const conPropio = (estado: EstadoDominio) => sitioDePrueba({ dominios: [subdominioDePrueba(), dominioPropioDePrueba({ estado })] });

describe('resúmenes del detalle del sitio', () => {
  it('Direcciones: el subdominio y, si hay, el dominio propio con su estado', () => {
    expect(resumenDirecciones(sitioDePrueba())).toBe('donlucho.sazonpos.pe');
    expect(resumenDirecciones(conPropio('PENDIENTE_DNS'))).toBe('donlucho.sazonpos.pe · www.polleriadonlucho.pe pendiente de DNS');
    expect(resumenDirecciones(conPropio('ACTIVO'))).toBe('donlucho.sazonpos.pe · www.polleriadonlucho.pe activo');
  });

  it('Marca: tipografía, primario y si tiene logo', () => {
    const marca = sitioDePrueba().marca;
    expect(resumenMarca({ ...marca, colorPrimario: '#0f766e', logoArchivoId: LOGO_ID })).toBe('Roboto · primario #0f766e · con logo');
    expect(resumenMarca(marca)).toBe('Roboto · primario #047857 · sin logo');
  });

  it.each<[EstadoDominio, string]>([
    ['PENDIENTE_DNS', 'direcciones'],
    ['ERROR', 'direcciones'],
    ['VERIFICADO', 'marca'],
    ['ACTIVO', 'marca'],
  ])('con el dominio propio en %s se expande %s', (estado, seccion) => {
    expect(seccionInicial(conPropio(estado))).toBe(seccion);
  });

  it('sin dominio propio se expande Marca', () => {
    expect(seccionInicial(sitioDePrueba())).toBe('marca');
  });
});
