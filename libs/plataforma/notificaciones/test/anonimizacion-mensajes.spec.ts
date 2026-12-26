import type { UnitOfWork } from '@vitrina/plataforma/kernel';
import { AnonimizarMensajesDePersona, MAXIMO_LOTES_ANONIMIZACION, TAMANO_LOTE_ANONIMIZACION } from '../src/application/anonimizar-mensajes-de-persona.js';
import type { AnonimizadorMensajes, CriterioMensajesDePersona } from '../src/application/ports/repositorios.js';
import { ServicioAnonimizacionMensajes } from '../src/application/servicio-anonimizacion-mensajes.js';

const PERSONA = '68000000-0000-4000-8000-0000000000a1';
const HASTA = new Date('2026-12-26T15:00:00Z');

const directa: UnitOfWork = { run: (trabajo) => trabajo() } as UnitOfWork;

/** Anonimiza de a lotes un total fijo de mensajes y anota cada criterio recibido. */
class AnonimizadorFijo implements AnonimizadorMensajes {
  readonly criterios: CriterioMensajesDePersona[] = [];
  constructor(private restantes: number) {}

  async anonimizarLote(criterio: CriterioMensajesDePersona, tamano: number): Promise<number> {
    this.criterios.push(criterio);
    const lote = Math.min(tamano, this.restantes);
    this.restantes -= lote;
    return lote;
  }
}

const crear = (anonimizador: AnonimizadorMensajes) => new AnonimizarMensajesDePersona({ unidadDeTrabajo: directa, anonimizador });

describe('AnonimizarMensajesDePersona (spec 68)', () => {
  it('sigue por lotes hasta uno incompleto y suma los anonimizados', async () => {
    const anonimizador = new AnonimizadorFijo(TAMANO_LOTE_ANONIMIZACION + 3);

    const resultado = await crear(anonimizador).ejecutar({ personaId: PERSONA, destinoHash: null, hasta: HASTA });

    expect(resultado).toEqual({ mensajes: TAMANO_LOTE_ANONIMIZACION + 3, pendientes: false });
    expect(anonimizador.criterios).toHaveLength(2);
  });

  it('con más mensajes que el tope de lotes devuelve los hechos y pendientes, sin lanzar', async () => {
    const tope = TAMANO_LOTE_ANONIMIZACION * MAXIMO_LOTES_ANONIMIZACION;
    const anonimizador = new AnonimizadorFijo(tope + 1);

    expect(await crear(anonimizador).ejecutar({ personaId: PERSONA, destinoHash: null, hasta: HASTA })).toEqual({ mensajes: tope, pendientes: true });
  });

  it('sin persona ni correo no consulta nada', async () => {
    const anonimizador = new AnonimizadorFijo(5);

    expect(await crear(anonimizador).ejecutar({ personaId: null, destinoHash: null, hasta: HASTA })).toEqual({ mensajes: 0, pendientes: false });
    expect(anonimizador.criterios).toEqual([]);
  });
});

describe('ServicioAnonimizacionMensajes (ANONIMIZACION_MENSAJES_PORT)', () => {
  const hashDe = (correo: string) => `sha256:${correo}`;

  it('busca por el hash del correo normalizado, como se guardó al enviar', async () => {
    const anonimizador = new AnonimizadorFijo(1);

    await new ServicioAnonimizacionMensajes(crear(anonimizador), hashDe).anonimizar({ personaId: PERSONA, correo: ' Juana@Ejemplo.PE ', hasta: HASTA });

    expect(anonimizador.criterios).toEqual([{ personaId: PERSONA, destinoHash: 'sha256:juana@ejemplo.pe', hasta: HASTA }]);
  });

  it('un correo inválido de la solicitud no se busca: queda solo la persona', async () => {
    const anonimizador = new AnonimizadorFijo(0);
    const servicio = new ServicioAnonimizacionMensajes(crear(anonimizador), hashDe);

    expect(await servicio.anonimizar({ personaId: null, correo: 'no-es-correo', hasta: HASTA })).toEqual({ mensajes: 0, pendientes: false });
    expect(anonimizador.criterios).toEqual([]);
  });
});
