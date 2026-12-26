import { seccionesExpandidasDe } from './secciones-incidente';

const abiertas = (estado: Parameters<typeof seccionesExpandidasDe>[0]) =>
  Object.entries(seccionesExpandidasDe(estado))
    .filter(([, expandida]) => expandida)
    .map(([seccion]) => seccion);

describe('seccionesExpandidasDe', () => {
  it('abre solo la sección del paso pendiente', () => {
    expect(abiertas('BORRADOR')).toEqual(['datos']);
    expect(abiertas('ABIERTO')).toEqual(['medidas']);
    expect(abiertas('NOTIFICADO')).toEqual(['notificacion']);
    expect(abiertas('NOTIFICADO_FUERA_DE_PLAZO')).toEqual(['notificacion']);
  });
});
