import { resumenDeItem, tituloDeItem } from './resumen-item';

describe('resumen-item (84e)', () => {
  it('el título es la etiqueta y la posición desde 1', () => {
    expect(tituloDeItem('Capa', 1)).toBe('Capa 2');
  });

  it.each([
    ['capa', { titulo: ' El pollo ', texto: 'Dorado' }, 'El pollo'],
    ['testimonio', { autor: 'Ana', cita: 'Rico' }, 'Ana'],
    ['servicio', { nombre: 'Delivery', precio: 'S/ 5' }, 'Delivery'],
  ] as const)('%s resume con su texto principal', (tipo, valor, esperado) => {
    expect(resumenDeItem(tipo, valor)).toBe(esperado);
  });

  it('sin texto principal el resumen queda vacío', () => {
    expect(resumenDeItem('servicio', {})).toBe('');
  });
});
