import { paginaResumenDePrueba, publicadaDePrueba } from '../../testing/pagina-de-prueba';
import { accionesDe, slugEditable, tieneCambiosSinPublicar } from './acciones-pagina';

describe('accionesDe (reglas de Pagina del spec 84)', () => {
  it('borrador nunca publicado: publicar y eliminar', () => {
    expect(accionesDe(paginaResumenDePrueba())).toEqual({
      publicar: true,
      despublicar: false,
      marcarPortada: false,
      eliminar: true,
      descartarBorrador: false,
    });
  });

  it('la portada nunca publicada no se elimina', () => {
    expect(accionesDe(paginaResumenDePrueba({ es_portada: true })).eliminar).toBe(false);
  });

  it('publicada sin borrador: despublicar y marcar como portada, no eliminar', () => {
    expect(accionesDe(publicadaDePrueba())).toEqual({
      publicar: false,
      despublicar: true,
      marcarPortada: true,
      eliminar: false,
      descartarBorrador: false,
    });
  });

  it('publicada con borrador: además publicar y descartar el borrador', () => {
    const acciones = accionesDe(publicadaDePrueba({ tiene_borrador: true }));
    expect(acciones.publicar).toBe(true);
    expect(acciones.descartarBorrador).toBe(true);
  });

  it('la portada publicada no ofrece despublicar, marcar como portada ni eliminar', () => {
    const acciones = accionesDe(publicadaDePrueba({ es_portada: true }));
    expect(acciones).toMatchObject({ despublicar: false, marcarPortada: false, eliminar: false });
  });

  it('despublicada: publicar de nuevo; no despublicar, marcar como portada ni eliminar', () => {
    expect(accionesDe(publicadaDePrueba({ estado: 'DESPUBLICADA' }))).toEqual({
      publicar: true,
      despublicar: false,
      marcarPortada: false,
      eliminar: false,
      descartarBorrador: false,
    });
  });
});

describe('slugEditable y tieneCambiosSinPublicar', () => {
  it('el slug solo se edita si nunca se publicó', () => {
    expect(slugEditable(paginaResumenDePrueba())).toBe(true);
    expect(slugEditable(publicadaDePrueba())).toBe(false);
    expect(slugEditable(publicadaDePrueba({ estado: 'DESPUBLICADA' }))).toBe(false);
  });

  it('«Cambios sin publicar» solo en una publicada con borrador', () => {
    expect(tieneCambiosSinPublicar(publicadaDePrueba({ tiene_borrador: true }))).toBe(true);
    expect(tieneCambiosSinPublicar(publicadaDePrueba())).toBe(false);
    expect(tieneCambiosSinPublicar(paginaResumenDePrueba())).toBe(false);
  });
});
