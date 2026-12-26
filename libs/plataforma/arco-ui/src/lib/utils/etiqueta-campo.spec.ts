import { etiquetaDeCampo } from './etiqueta-campo';

describe('etiquetaDeCampo (spec 67)', () => {
  it('pasa la clave a una etiqueta con mayúscula inicial y tildes', () => {
    expect(['version_texto', 'otorgado_en', 'numeroDocumento', 'recurso_id', 'pais', 'nombres'].map(etiquetaDeCampo)).toEqual([
      'Versión texto',
      'Otorgado en',
      'Número documento',
      'Recurso id',
      'País',
      'Nombres',
    ]);
  });
});
