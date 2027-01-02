import type { Agente } from '../models/agente';
import { agenteEnroladoCon, formatearRestante, segundosRestantes, type CodigoAbierto } from './codigo-abierto';

const VENCE = new Date('2027-01-02T15:30:00.000Z');
const codigo: CodigoAbierto = { codigo: 'K7M2Q9XP', venceEn: VENCE, sucursalId: 's-1', agentesPrevios: new Set(['a-1']) };
const agente = (id: string) => ({ id }) as Agente;

describe('Código abierto', () => {
  it('lo usó el agente que no estaba al generarlo', () => {
    expect(agenteEnroladoCon(codigo, [agente('a-1')])).toBeNull();
    expect(agenteEnroladoCon(codigo, [agente('a-2'), agente('a-1')])?.id).toBe('a-2');
  });

  it('cuenta lo que queda y no baja de cero', () => {
    expect(formatearRestante(segundosRestantes(codigo, new Date('2027-01-02T15:00:55.000Z')))).toBe('29:05');
    expect(segundosRestantes(codigo, new Date('2027-01-02T15:31:00.000Z'))).toBe(0);
  });
});
