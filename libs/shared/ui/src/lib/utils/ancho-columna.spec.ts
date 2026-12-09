import { ANCHO_MINIMO_COLUMNA, anchosDeColumnasVigentes, estiloDeAnchoColumna, limitarAnchoColumna } from './ancho-columna';

describe('ancho de columna', () => {
  it('nunca baja del mínimo de 64 px', () => {
    expect(limitarAnchoColumna(10)).toBe(ANCHO_MINIMO_COLUMNA);
    expect(limitarAnchoColumna(-40)).toBe(ANCHO_MINIMO_COLUMNA);
    expect(limitarAnchoColumna(64)).toBe(64);
  });

  it('redondea hacia arriba y no tiene máximo', () => {
    expect(limitarAnchoColumna(312.2)).toBe(313);
    expect(limitarAnchoColumna(4000)).toBe(4000);
  });

  it('descarta los anchos de columnas que ya no están', () => {
    const anchos = new Map([
      ['nombre', 320],
      ['codigo', 96],
    ]);

    expect([...anchosDeColumnasVigentes(anchos, ['nombre', 'estado'])]).toEqual([['nombre', 320]]);
  });

  it('fija ancho, mínimo y máximo iguales', () => {
    expect(estiloDeAnchoColumna(240)).toEqual({ width: '240px', 'min-width': '240px', 'max-width': '240px' });
  });
});
