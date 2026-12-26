import type { TitularCancelacion } from '@vitrina/plataforma/auditoria';
import type { AdquirenteBuscado } from '@vitrina/plataforma/comprobantes';
import type { AnonimizarMensajesComando, MensajesAnonimizados } from '@vitrina/plataforma/notificaciones';
import type { ResultadoAnonimizacion } from '@vitrina/plataforma/personas';
import { EjecutorCancelacionComprobantes } from '../src/auditoria/ejecutor-comprobantes.comprobantes.js';
import { EjecutorCancelacionNotificaciones } from '../src/auditoria/ejecutor-notificaciones.notificaciones.js';
import { EjecutorCancelacionPersonas } from '../src/auditoria/ejecutor-personas.personas.js';

const JUANA = '0193f3a0-0000-7000-8000-000000000777';
const HASTA = new Date('2026-12-26T15:00:00Z');
const titular = (cambios: Partial<TitularCancelacion> = {}): TitularCancelacion => ({
  personaTitularId: JUANA,
  tipoDocumento: 'DNI',
  numeroDocumento: '45678912',
  correo: 'juana@correo.pe',
  hasta: HASTA,
  ...cambios,
});
const SIN_ANONIMIZAR: ResultadoAnonimizacion = { anonimizada: false, personas: 0, contactos: 0, direcciones: 0, consentimientosRevocados: 0 };

describe('ejecutores de per, not y fe para la cancelación ARCO (spec 68)', () => {
  it('PER anonimiza la persona enlazada y responde solo los conteos', async () => {
    const pedidas: string[] = [];
    const ejecutor = new EjecutorCancelacionPersonas({
      anonimizar: async (personaId) => (pedidas.push(personaId), { anonimizada: true, personas: 2, contactos: 3, direcciones: 1, consentimientosRevocados: 4 }),
    });

    expect(ejecutor.codigo).toBe('PER');
    expect(await ejecutor.ejecutar(titular())).toEqual({
      resultado: 'ANONIMIZADO',
      detalle: { personas: 2, contactos: 3, direcciones: 1, consentimientos_revocados: 4 },
    });
    expect(pedidas).toEqual([JUANA]);
  });

  it('PER sin persona enlazada o con una jurídica responde SIN_DATOS', async () => {
    const pedidas: string[] = [];
    const ejecutor = new EjecutorCancelacionPersonas({ anonimizar: async (personaId) => (pedidas.push(personaId), SIN_ANONIMIZAR) });

    expect(await ejecutor.ejecutar(titular({ personaTitularId: null }))).toEqual({ resultado: 'SIN_DATOS', detalle: null });
    expect(await ejecutor.ejecutar(titular())).toEqual({ resultado: 'SIN_DATOS', detalle: null });
    expect(pedidas).toEqual([JUANA]);
  });

  it('NOT anonimiza por persona y correo hasta el inicio de la ejecución; sin mensajes, SIN_DATOS; pasado el tope, ERROR', async () => {
    const comandos: AnonimizarMensajesComando[] = [];
    let respuesta: MensajesAnonimizados = { mensajes: 2, pendientes: false };
    const ejecutor = new EjecutorCancelacionNotificaciones({ anonimizar: async (comando) => (comandos.push(comando), respuesta) });

    expect(ejecutor.codigo).toBe('NOT');
    expect(await ejecutor.ejecutar(titular())).toEqual({ resultado: 'ANONIMIZADO', detalle: { mensajes: 2 } });
    expect(comandos).toEqual([{ personaId: JUANA, correo: 'juana@correo.pe', hasta: HASTA }]);
    respuesta = { mensajes: 0, pendientes: false };
    expect(await ejecutor.ejecutar(titular())).toEqual({ resultado: 'SIN_DATOS', detalle: null });
    respuesta = { mensajes: 10_000, pendientes: true };
    expect(await ejecutor.ejecutar(titular())).toEqual({ resultado: 'ERROR' });
  });

  it('FE no toca nada: informa BLOQUEADO_LEGAL con los comprobantes que conserva, o SIN_DATOS', async () => {
    const buscados: AdquirenteBuscado[] = [];
    let comprobantes = 3;
    const ejecutor = new EjecutorCancelacionComprobantes({ contarComprobantesDeAdquirente: async (adquirente) => (buscados.push(adquirente), comprobantes) });

    expect(ejecutor.codigo).toBe('FE');
    expect(await ejecutor.ejecutar(titular())).toEqual({ resultado: 'BLOQUEADO_LEGAL', detalle: { comprobantes: 3 } });
    expect(buscados).toEqual([{ personaId: JUANA, tipoDocumento: 'DNI', numero: '45678912' }]);
    comprobantes = 0;
    expect(await ejecutor.ejecutar(titular())).toEqual({ resultado: 'SIN_DATOS', detalle: null });
  });
});
