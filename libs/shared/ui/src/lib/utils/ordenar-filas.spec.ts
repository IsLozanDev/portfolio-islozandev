import { ordenarFilas, type DireccionOrden } from './ordenar-filas';

const ordenar = (valores: unknown[], direccion: DireccionOrden = 'asc') => ordenarFilas(valores, (valor) => valor, direccion);

describe('ordenarFilas', () => {
  it('ordena el texto alfabéticamente en español, sin distinguir mayúsculas ni tildes, y los números dentro del texto por su valor', () => {
    expect(ordenar(['Ñandú', 'zorro', 'Árbol', 'nube', 'Item 10', 'Item 9'])).toEqual(['Árbol', 'Item 9', 'Item 10', 'nube', 'Ñandú', 'zorro']);
  });

  it('descendente invierte el orden', () => {
    expect(ordenar(['b', 'a', 'c'], 'desc')).toEqual(['c', 'b', 'a']);
  });

  it('las celdas sin dato van al final en los dos sentidos', () => {
    expect(ordenar(['b', '—', null, 'a', '', undefined])).toEqual(['a', 'b', '—', null, '', undefined]);
    expect(ordenar(['b', '—', 'a'], 'desc')).toEqual(['b', 'a', '—']);
  });

  it('números, booleanos y fechas nativas por su valor', () => {
    expect(ordenar([10, 9, 100])).toEqual([9, 10, 100]);
    expect(ordenar([true, false])).toEqual([false, true]);
    const [antes, despues] = [new Date('2026-01-02'), new Date('2026-12-01')];
    expect(ordenar([despues, antes])).toEqual([antes, despues]);
  });

  it('montos con moneda en los dos formatos de la app', () => {
    expect(ordenar(['S/ 1 416,00', 'S/ 99,50', 'S/ 12 000,00'])).toEqual(['S/ 99,50', 'S/ 1 416,00', 'S/ 12 000,00']);
    expect(ordenar(['US$ 1,234.50', 'US$ 980.00', 'US$ 12,000.00'])).toEqual(['US$ 980.00', 'US$ 1,234.50', 'US$ 12,000.00']);
    expect(ordenar(['1,234', '999', '40,5'])).toEqual(['40,5', '999', '1,234']);
    expect(ordenar(['18 %', '4 %', '10.5 %'])).toEqual(['4 %', '10.5 %', '18 %']);
  });

  it('códigos con ceros a la izquierda por su valor', () => {
    expect(ordenar(['0010', '0002', '0001'])).toEqual(['0001', '0002', '0010']);
  });

  it('fechas día/mes/año con hora de 24 o de 12 horas, y fechas ISO', () => {
    expect(ordenar(['08/12/26', '25/01/27', '30/11/2026'])).toEqual(['30/11/2026', '08/12/26', '25/01/27']);
    expect(ordenar(['8/12/26, 2:05 p. m.', '8/12/26, 11:30 a. m.', '8/12/26, 12:10 a. m.'])).toEqual(['8/12/26, 12:10 a. m.', '8/12/26, 11:30 a. m.', '8/12/26, 2:05 p. m.']);
    expect(ordenar(['08/12/26 14:05', '08/12/26 09:00'])).toEqual(['08/12/26 09:00', '08/12/26 14:05']);
    expect(ordenar(['2026-12-08T10:00:00Z', '2026-02-10'])).toEqual(['2026-02-10', '2026-12-08T10:00:00Z']);
  });

  it('el orden es estable entre filas iguales', () => {
    const filas = [
      { id: 1, nombre: 'a' },
      { id: 2, nombre: 'a' },
      { id: 3, nombre: 'a' },
    ];
    expect(ordenarFilas(filas, (fila) => fila.nombre, 'desc').map((fila) => fila.id)).toEqual([1, 2, 3]);
  });

  it('no cambia el arreglo original', () => {
    const valores = ['b', 'a'];
    ordenar(valores);
    expect(valores).toEqual(['b', 'a']);
  });
});
