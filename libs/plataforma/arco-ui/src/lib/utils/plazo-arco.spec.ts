import { aSolicitudArcoListada } from '../models/solicitud-arco';
import { filaDePrueba } from '../../testing/solicitudes-de-prueba';
import { plazoDeSolicitud, tonoPorConsumo } from './plazo-arco';

const plazo = (cambios: Parameters<typeof filaDePrueba>[0]) => plazoDeSolicitud(aSolicitudArcoListada(filaDePrueba(cambios)));

describe('chip de plazo ARCO (spec 67)', () => {
  it('recién registrada: «Quedan 20 días hábiles» en info', () => {
    expect(plazo({})).toEqual({ texto: 'Quedan 20 días hábiles', tono: 'info', prorrogada: false });
  });

  it('TR-CA-220: una rectificación con 2 de 10 días hábiles restantes sale en tono error', () => {
    expect(plazo({ derecho: 'RECTIFICACION', plazo_dias_habiles: 10, dias_habiles_restantes: 2 })).toEqual({
      texto: 'Quedan 2 días hábiles',
      tono: 'error',
      prorrogada: false,
    });
  });

  it('cambia a advertencia justo al 50 % consumido y a error al 80 %', () => {
    const tonos = [11, 10, 5, 4].map((restantes) => plazo({ dias_habiles_restantes: restantes })?.tono);
    expect(tonos).toEqual(['info', 'advertencia', 'advertencia', 'error']);
    expect([tonoPorConsumo(49.9), tonoPorConsumo(50), tonoPorConsumo(79.9), tonoPorConsumo(80)]).toEqual(['info', 'advertencia', 'advertencia', 'error']);
  });

  it('vencida dice «Vencida»; el último día, «Vence hoy»; con un día, en singular', () => {
    expect(plazo({ estado: 'EN_ATENCION', dias_habiles_restantes: 0, vencida: true })?.texto).toBe('Vencida');
    expect(plazo({ dias_habiles_restantes: 0 })).toMatchObject({ texto: 'Vence hoy', tono: 'error' });
    expect(plazo({ dias_habiles_restantes: 1 })?.texto).toBe('Queda 1 día hábil');
  });

  it('una prorrogada lleva la marca', () => {
    expect(plazo({ estado: 'EN_EJECUCION', prorrogada: true })?.prorrogada).toBe(true);
  });

  it('respondida: «En plazo» hasta el día del vencimiento y «Fuera de plazo» después; sin respuesta, sin chip', () => {
    const cerrada = { dias_habiles_restantes: null };
    expect(plazo({ ...cerrada, estado: 'RESPONDIDA', respondida_en: '2026-11-04' })).toEqual({ texto: 'En plazo', tono: 'exito', prorrogada: false });
    expect(plazo({ ...cerrada, estado: 'IMPROCEDENTE', respondida_en: '2026-11-05' })?.texto).toBe('Fuera de plazo');
    expect(plazo({ ...cerrada, estado: 'CERRADA' })).toBeNull();
  });
});
