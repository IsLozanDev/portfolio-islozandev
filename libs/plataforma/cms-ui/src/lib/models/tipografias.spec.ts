import { TIPOGRAFIAS_SITIO } from './tipografias';

describe('TIPOGRAFIAS_SITIO', () => {
  it('son las seis del back, en el mismo orden (la misma lista está en marca.spec.ts de cms)', () => {
    expect(TIPOGRAFIAS_SITIO).toEqual(['Roboto', 'Inter', 'Lato', 'Montserrat', 'Poppins', 'Merriweather']);
  });
});
