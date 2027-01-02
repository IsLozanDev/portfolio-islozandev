import type { FinConexion } from '../src/conexion/abrir-canal.js';
import { ESPERA_MAXIMA_MS, esperaReconexion } from '../src/conexion/espera-reconexion.js';
import { CONEXION_ESTABLE_MS, ESPERA_LARGA_MS, mantenerConexion } from '../src/conexion/mantener-conexion.js';

const AHORA = Date.parse('2027-01-02T13:00:00.000Z');
const DOS_HORAS_MS = 7_200_000;
const sinRed: FinConexion = { tipo: 'SIN_CONEXION', motivo: 'websocket error' };
const revocado: FinConexion = { tipo: 'RECHAZADO', rechazo: { codigo: 'AGENTE_REVOCADO' } };
const suspendido: FinConexion = { tipo: 'RECHAZADO', rechazo: { codigo: 'AGENTE_SUSPENDIDO' } };
const protocolo: FinConexion = { tipo: 'RECHAZADO', rechazo: { codigo: 'PROTOCOLO_NO_SOPORTADO' } };
const tokenInvalido: FinConexion = { tipo: 'RECHAZADO', rechazo: { codigo: 'TOKEN_INVALIDO', hora_servidor: new Date(AHORA + DOS_HORAS_MS).toISOString() } };
const cortadoTras = (duracionMs: number): FinConexion => ({ tipo: 'CORTADO', motivo: 'transport close', duracionMs });

/** Recorre los finales dados y termina con una revocación. */
async function recorrer(...finales: FinConexion[]) {
  const esperas: number[] = [];
  const horas: number[] = [];
  const avisos: string[] = [];
  const pendientes = [...finales, revocado];
  await mantenerConexion({
    intentar: async (ahoraMs) => {
      horas.push(ahoraMs);
      return pendientes.shift() ?? revocado;
    },
    esperar: async (milisegundos) => void esperas.push(milisegundos),
    ahora: () => AHORA,
    registro: { info: () => undefined, aviso: (evento) => void avisos.push(evento) },
    cierre: new AbortController().signal,
  });
  return { esperas, horas, avisos, sinUsar: pendientes.length };
}

describe('Espera entre intentos', () => {
  it('empieza en 1 s, crece y nunca pasa de 60 s', () => {
    for (let intento = 1; intento < 200; intento += 1) {
      expect(esperaReconexion(intento, () => 0)).toBe(1_000);
      expect(esperaReconexion(intento, () => 0.999999)).toBeLessThanOrEqual(ESPERA_MAXIMA_MS);
    }
    expect(esperaReconexion(1, () => 1)).toBe(2_000);
    expect(esperaReconexion(3, () => 1)).toBe(8_000);
    expect(esperaReconexion(50, () => 1)).toBe(ESPERA_MAXIMA_MS);
  });
});

describe('Mantener la conexión', () => {
  it('sin red sigue intentando sin límite', async () => {
    const { esperas, sinUsar } = await recorrer(...Array<FinConexion>(500).fill(sinRed));
    expect(sinUsar).toBe(0);
    expect(esperas).toHaveLength(500);
    expect(Math.max(...esperas)).toBeLessThanOrEqual(ESPERA_MAXIMA_MS);
  });

  it('revocado deja de intentar y lo anota', async () => {
    const { horas, esperas, avisos } = await recorrer();
    expect(horas).toHaveLength(1);
    expect(esperas).toEqual([]);
    expect(avisos).toEqual(['agente.revocado']);
  });

  it('suspendido o con otro protocolo reintenta cada 5 minutos', async () => {
    expect((await recorrer(suspendido, suspendido, protocolo)).esperas).toEqual([ESPERA_LARGA_MS, ESPERA_LARGA_MS, ESPERA_LARGA_MS]);
  });

  it('con el reloj atrasado reintenta en el acto a la hora de la nube', async () => {
    const { horas, esperas } = await recorrer(tokenInvalido);
    expect(horas).toEqual([AHORA, AHORA + DOS_HORAS_MS]);
    expect(esperas).toEqual([]);
  });

  it('si corregir el reloj no basta, espera antes de volver a intentar', async () => {
    const { horas, esperas } = await recorrer(tokenInvalido, tokenInvalido, tokenInvalido);
    expect(horas).toHaveLength(4);
    expect(esperas).toHaveLength(1);
  });

  it('una conexión estable reinicia la espera; una corta cuenta como fallo', async () => {
    const fallos = Array<FinConexion>(10).fill(cortadoTras(500));
    const { esperas } = await recorrer(...fallos, cortadoTras(CONEXION_ESTABLE_MS));
    expect(esperas.at(-1)).toBeLessThanOrEqual(2_000);
    const muchas = await Promise.all(Array.from({ length: 20 }, () => recorrer(...fallos)));
    expect(Math.max(...muchas.flatMap((recorrido) => recorrido.esperas))).toBeGreaterThan(10_000);
  });
});
