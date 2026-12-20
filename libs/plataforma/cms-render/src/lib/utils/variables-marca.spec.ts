import { MARCA_RENDER_POR_DEFECTO } from '../models/marca-sitio';
import { variablesMarca } from './variables-marca';

describe('variablesMarca', () => {
  it('pasa colores y tipografía a variables CSS', () => {
    const variables = variablesMarca({ ...MARCA_RENDER_POR_DEFECTO, tipografia: 'Lora' });
    expect(variables['--sitio-color-primario']).toBe('#047857');
    expect(variables['--sitio-color-secundario']).toBe('#065f46');
    expect(variables['--sitio-tipografia']).toBe("'Lora', sans-serif");
  });

  it('el texto sobre el primario y el secundario es el de mayor contraste', () => {
    expect(variablesMarca(MARCA_RENDER_POR_DEFECTO)['--sitio-texto-sobre-secundario']).toBe('#ffffff');
    expect(variablesMarca(MARCA_RENDER_POR_DEFECTO)['--sitio-texto-sobre-primario']).toBe('#ffffff');
    expect(variablesMarca({ ...MARCA_RENDER_POR_DEFECTO, colorPrimario: '#f5d90a' })['--sitio-texto-sobre-primario']).toBe('#000000');
  });
});
