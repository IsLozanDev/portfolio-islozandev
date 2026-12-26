import { MILISEGUNDOS_POR_HORA, MILISEGUNDOS_POR_MINUTO, PLAZO_NOTIFICACION_HORAS } from '../models/plazo-incidente';
import { plazoDeIncidente, textoPlazo, tonoPlazo } from './plazo';

const CONOCIDO = new Date('2026-10-10T14:00:00Z');
const VENCE = new Date(CONOCIDO.getTime() + PLAZO_NOTIFICACION_HORAS * MILISEGUNDOS_POR_HORA);
const transcurridas = (horas: number, minutos = 0) => new Date(CONOCIDO.getTime() + horas * MILISEGUNDOS_POR_HORA + minutos * MILISEGUNDOS_POR_MINUTO);

describe('plazo del incidente (spec 66)', () => {
  it('TR-CA-224: a las 40 h de conocido dice «Quedan 8 h» en tono error', () => {
    expect(textoPlazo(VENCE, transcurridas(40))).toBe('Quedan 8 h');
    expect(tonoPlazo(VENCE, transcurridas(40))).toBe('error');
  });

  it('a las 30 h quedan 18 h en advertencia; recién registrado, 48 h en info', () => {
    expect([textoPlazo(VENCE, transcurridas(30)), tonoPlazo(VENCE, transcurridas(30))]).toEqual(['Quedan 18 h', 'advertencia']);
    expect([textoPlazo(VENCE, CONOCIDO), tonoPlazo(VENCE, CONOCIDO)]).toEqual(['Quedan 48 h', 'info']);
  });

  it('cambia de tono justo al cruzar 24 h y 8 h', () => {
    expect(tonoPlazo(VENCE, transcurridas(23, 59))).toBe('info');
    expect(tonoPlazo(VENCE, transcurridas(24))).toBe('advertencia');
    expect(tonoPlazo(VENCE, transcurridas(39, 59))).toBe('advertencia');
    expect(tonoPlazo(VENCE, transcurridas(40))).toBe('error');
  });

  it('redondea las horas restantes hacia arriba: a las 41 h quedan 7 h, con 7 h 30 min quedan 8 h', () => {
    expect(textoPlazo(VENCE, transcurridas(41))).toBe('Quedan 7 h');
    expect(textoPlazo(VENCE, transcurridas(40, 30))).toBe('Quedan 8 h');
  });

  it('vencido dice «Vencido hace N h», al menos 1, en tono error', () => {
    expect(textoPlazo(VENCE, transcurridas(48, 10))).toBe('Vencido hace 1 h');
    expect(textoPlazo(VENCE, transcurridas(51, 20))).toBe('Vencido hace 3 h');
    expect(tonoPlazo(VENCE, transcurridas(51))).toBe('error');
  });

  it('según el estado: BORRADOR sin plazo, notificados en o fuera de plazo, DESCARTADO y CERRADO sin chip', () => {
    const ahora = transcurridas(10);
    expect(plazoDeIncidente('BORRADOR', null, ahora)).toEqual({ texto: 'Sin plazo', tono: 'neutro', ayuda: 'El plazo de 48 h corre desde que se confirma' });
    expect(plazoDeIncidente('ABIERTO', VENCE, ahora)).toEqual({ texto: 'Quedan 38 h', tono: 'info' });
    expect(plazoDeIncidente('NOTIFICADO', VENCE, ahora)).toEqual({ texto: 'En plazo', tono: 'exito' });
    expect(plazoDeIncidente('NOTIFICADO_FUERA_DE_PLAZO', VENCE, ahora)).toEqual({ texto: 'Fuera de plazo', tono: 'advertencia' });
    expect(plazoDeIncidente('DESCARTADO', null, ahora)).toBeNull();
    expect(plazoDeIncidente('CERRADO', VENCE, ahora)).toBeNull();
  });
});
