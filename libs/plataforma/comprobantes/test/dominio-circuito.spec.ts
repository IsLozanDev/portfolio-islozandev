import {
  cuentaComoFalloTecnico,
  estadoSiguiente,
  MINIMO_ENVIOS_CIRCUITO,
  SIN_CONTADORES,
  type SituacionCircuito,
} from '../src/domain/envio/circuito.js';
import { RESULTADOS_PSE } from '../src/domain/respuesta-pse.js';

const AHORA = new Date('2026-11-28T15:00:00Z');
const CERRADO: SituacionCircuito = { estado: 'CERRADO', abiertoEn: null };
const minutosAntes = (minutos: number) => new Date(AHORA.getTime() - minutos * 60_000);

describe('estadoSiguiente del circuito de envío (spec 56b)', () => {
  it('con menos de 10 envíos no abre, aunque todos fallen', () => {
    expect(estadoSiguiente({ envios: MINIMO_ENVIOS_CIRCUITO - 1, fallos: MINIMO_ENVIOS_CIRCUITO - 1 }, CERRADO, AHORA)).toBe('CERRADO');
  });

  it('con 10 envíos y la mitad con fallo técnico abre', () => {
    expect(estadoSiguiente({ envios: 10, fallos: 5 }, CERRADO, AHORA)).toBe('ABIERTO');
  });

  it('con menos de la mitad de fallos sigue cerrado', () => {
    expect(estadoSiguiente({ envios: 10, fallos: 4 }, CERRADO, AHORA)).toBe('CERRADO');
  });

  it('abierto sigue abierto antes de los 5 min y pasa a SEMIABIERTO a los 5 min', () => {
    expect(estadoSiguiente(SIN_CONTADORES, { estado: 'ABIERTO', abiertoEn: minutosAntes(4) }, AHORA)).toBe('ABIERTO');
    expect(estadoSiguiente(SIN_CONTADORES, { estado: 'ABIERTO', abiertoEn: minutosAntes(5) }, AHORA)).toBe('SEMIABIERTO');
  });

  it('en SEMIABIERTO la prueba buena cierra, la mala reabre y sin prueba espera', () => {
    const semiabierto: SituacionCircuito = { estado: 'SEMIABIERTO', abiertoEn: minutosAntes(6) };
    expect(estadoSiguiente(SIN_CONTADORES, semiabierto, AHORA, 'EXITO')).toBe('CERRADO');
    expect(estadoSiguiente(SIN_CONTADORES, semiabierto, AHORA, 'FALLO')).toBe('ABIERTO');
    expect(estadoSiguiente(SIN_CONTADORES, semiabierto, AHORA)).toBe('SEMIABIERTO');
  });

  it('los rechazos, las credenciales inválidas y las aceptaciones no cuentan como fallo', () => {
    const fallos = RESULTADOS_PSE.filter(cuentaComoFalloTecnico);
    expect(fallos).toEqual(['ERROR_TECNICO']);
  });
});
