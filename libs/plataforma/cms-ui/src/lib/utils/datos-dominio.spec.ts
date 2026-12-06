import { dominioPropioDePrueba } from '../../testing/sitio-de-prueba';
import { datosDominio } from './datos-dominio';

describe('datosDominio', () => {
  it('pendiente de DNS: verificando desde, última verificación (aún no) y plazo hasta +72 h, en hora de Lima', () => {
    expect(datosDominio(dominioPropioDePrueba())).toEqual([
      { etiqueta: 'Verificando desde', valor: '05/12/26, 10:00' },
      { etiqueta: 'Última verificación', valor: 'Aún no' },
      { etiqueta: 'Plazo hasta', valor: '08/12/26, 10:00' },
    ]);
  });

  it('en error el plazo se muestra como vencido', () => {
    const conError = dominioPropioDePrueba({ estado: 'ERROR', ultimaVerificacionEn: '2026-12-08T15:05:00.000Z' });
    expect(datosDominio(conError)).toEqual([
      { etiqueta: 'Verificando desde', valor: '05/12/26, 10:00' },
      { etiqueta: 'Última verificación', valor: '08/12/26, 10:05' },
      { etiqueta: 'Plazo vencido', valor: '08/12/26, 10:00' },
    ]);
  });

  it('activo: solo la última verificación', () => {
    const activo = dominioPropioDePrueba({ estado: 'ACTIVO', ultimaVerificacionEn: '2026-12-06T16:50:00.000Z' });
    expect(datosDominio(activo)).toEqual([{ etiqueta: 'Última verificación', valor: '06/12/26, 11:50' }]);
  });
});
