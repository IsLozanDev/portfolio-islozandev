import type { EsquemaBloque } from '../models/pagina';
import { TIPO_SUCURSALES } from '../../testing/pagina-de-prueba';
import { contenidoDesdeFormulario, crearFormularioEsquema } from './formulario-esquema';

const ESQUEMA_COMPLETO: EsquemaBloque = {
  type: 'object',
  properties: {
    titulo: { type: 'string', title: 'Título', minLength: 3, maxLength: 10 },
    cantidad: { type: 'integer', title: 'Cantidad', minimum: 1, maximum: 5 },
    radio: { type: 'number', minimum: 0.5 },
    orden: { type: 'string', title: 'Orden', enum: ['nombre', 'distrito'] },
    filtros: { type: 'array', title: 'Filtros' },
  },
  required: ['titulo', 'cantidad'],
};

describe('crearFormularioEsquema', () => {
  it('arma los campos del esquema de Sucursales con su etiqueta y tipo', () => {
    const { campos, grupo } = crearFormularioEsquema(TIPO_SUCURSALES.esquema, {});
    expect(campos.map((campo) => [campo.nombre, campo.etiqueta, campo.tipo, campo.requerido])).toEqual([
      ['titulo', 'Título', 'texto', false],
      ['mostrar_telefono', 'Mostrar teléfono', 'booleano', true],
      ['mostrar_mapa', 'Mostrar mapa', 'booleano', true],
    ]);
    expect(grupo.valid).toBe(true);
    expect(grupo.value).toEqual({ titulo: '', mostrar_telefono: false, mostrar_mapa: false });
  });

  it('parte del contenido existente', () => {
    const { grupo } = crearFormularioEsquema(TIPO_SUCURSALES.esquema, { titulo: 'Locales', mostrar_mapa: true });
    expect(grupo.value).toEqual({ titulo: 'Locales', mostrar_telefono: false, mostrar_mapa: true });
  });

  it('aplica required, minLength, maxLength, minimum, maximum y entero', () => {
    const { grupo } = crearFormularioEsquema(ESQUEMA_COMPLETO, {});
    const { titulo, cantidad, radio } = grupo.controls;
    expect(titulo.hasError('required')).toBe(true);
    titulo.setValue('ab');
    expect(titulo.hasError('minlength')).toBe(true);
    titulo.setValue('a'.repeat(11));
    expect(titulo.hasError('maxlength')).toBe(true);
    cantidad.setValue(6);
    expect(cantidad.hasError('max')).toBe(true);
    cantidad.setValue(2.5);
    expect(cantidad.hasError('entero')).toBe(true);
    radio.setValue(0.1);
    expect(radio.hasError('min')).toBe(true);
  });

  it('enum es un campo de opciones; un array no se edita y no tiene control', () => {
    const { campos, grupo } = crearFormularioEsquema(ESQUEMA_COMPLETO, {});
    expect(campos.find((campo) => campo.nombre === 'orden')).toMatchObject({ tipo: 'opciones', opciones: ['nombre', 'distrito'] });
    expect(campos.find((campo) => campo.nombre === 'filtros')?.tipo).toBe('no_editable');
    expect(grupo.contains('filtros')).toBe(false);
  });
});

describe('contenidoDesdeFormulario', () => {
  it('omite opcionales vacíos y conserva los campos que no se editan', () => {
    const original = { titulo: 'Antes', cantidad: 2, filtros: ['miraflores'] };
    const formulario = crearFormularioEsquema(ESQUEMA_COMPLETO, original);
    formulario.grupo.controls['titulo'].setValue('Después');
    expect(contenidoDesdeFormulario(formulario, original)).toEqual({ titulo: 'Después', cantidad: 2, filtros: ['miraflores'] });
  });
});
