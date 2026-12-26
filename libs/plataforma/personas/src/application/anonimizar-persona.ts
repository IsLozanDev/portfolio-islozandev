import { CANAL_REVOCACION_ARCO } from '../domain/consentimiento.js';
import { ConsentimientosDePersona } from '../domain/consentimientos-de-persona.js';
import { eventoConsentimientoRevocado } from '../domain/eventos-per.js';
import type { Persona } from '../domain/persona.js';
import { obtenerResuelta } from './alias-personas.js';
import { exigirUsuario } from './consentimientos/exigencias.js';
import type { DependenciasPersonas } from './dependencias-personas.js';
import type { ResultadoAnonimizacion } from './ports/persona.port.js';

export const ACCION_ANONIMIZAR = 'plat.persona.anonimizar';
const ENTIDAD_AUDITADA = 'persona';

/** Una persona jurídica: la Ley 29733 protege a las naturales y no hay nada que anonimizar. */
const SIN_ANONIMIZAR: ResultadoAnonimizacion = { anonimizada: false, personas: 0, contactos: 0, direcciones: 0, consentimientosRevocados: 0 };

type ConteoDeFicha = Omit<ResultadoAnonimizacion, 'anonimizada' | 'personas'>;

/**
 * Spec 68, TR-RF-090 y TR-RN-030: cancelación ARCO en PER. Anonimiza la persona (resuelta si es alias) y sus alias de
 * fusión, y revoca sus consentimientos vigentes con el canal ARCO. Las fichas ya anonimizadas no se tocan. Audita
 * solo conteos e ids, sin `antes`: los valores borrados no quedan en ningún lado (TR-RNF-026). Corre en la
 * transacción de quien llama si hay una activa.
 */
export class AnonimizarPersona {
  constructor(
    private readonly dependencias: Pick<
      DependenciasPersonas,
      'unidadDeTrabajo' | 'contexto' | 'reloj' | 'personas' | 'consentimientos' | 'publicador' | 'auditoria'
    >,
  ) {}

  ejecutar(personaId: string): Promise<ResultadoAnonimizacion> {
    const { unidadDeTrabajo, personas } = this.dependencias;

    return unidadDeTrabajo.run(async () => {
      const { persona } = await obtenerResuelta(personas, personaId);
      if (persona.tipoPersona !== 'NATURAL') return SIN_ANONIMIZAR;
      const alias = await this.aliasDe(persona);
      const pendientes = [persona, ...alias].filter((ficha) => ficha.anonimizadaEn === null);
      const resultado = await this.anonimizarFichas(pendientes);
      if (pendientes.length > 0) await this.auditar(persona.id, alias, resultado);
      return resultado;
    });
  }

  private async aliasDe(persona: Persona): Promise<Persona[]> {
    const { personas } = this.dependencias;
    const fichas: Persona[] = [];
    for (const aliasId of await personas.aliasDe(persona.id)) {
      const alias = await personas.obtener(aliasId);
      if (alias) fichas.push(alias);
    }
    return fichas;
  }

  private async anonimizarFichas(fichas: readonly Persona[]): Promise<ResultadoAnonimizacion> {
    const usuarioId = exigirUsuario(this.dependencias.contexto);
    const ahora = this.dependencias.reloj.now();
    const resultado: ResultadoAnonimizacion = { anonimizada: true, personas: fichas.length, contactos: 0, direcciones: 0, consentimientosRevocados: 0 };
    for (const ficha of fichas) {
      const conteo = await this.anonimizarFicha(ficha, usuarioId, ahora);
      resultado.contactos += conteo.contactos;
      resultado.direcciones += conteo.direcciones;
      resultado.consentimientosRevocados += conteo.consentimientosRevocados;
    }
    return resultado;
  }

  private async anonimizarFicha(ficha: Persona, usuarioId: string, ahora: Date): Promise<ConteoDeFicha> {
    const { personas, consentimientos, publicador } = this.dependencias;
    const conteo = ficha.anonimizar(ahora);
    await personas.guardar(ficha);
    const historial = new ConsentimientosDePersona(ficha.id, await consentimientos.decisionesDe(ficha.id));
    const revocados = historial.revocarVigentes(usuarioId, CANAL_REVOCACION_ARCO, ahora);
    if (revocados.length > 0) await consentimientos.guardar([], revocados);
    for (const revocado of revocados) await publicador.publish(eventoConsentimientoRevocado(revocado, ficha.version));
    return { ...conteo, consentimientosRevocados: revocados.length };
  }

  private auditar(personaId: string, alias: readonly Persona[], resultado: ResultadoAnonimizacion): Promise<void> {
    return this.dependencias.auditoria.registrar({
      accion: ACCION_ANONIMIZAR,
      entidadTipo: ENTIDAD_AUDITADA,
      entidadId: personaId,
      despues: {
        alias: alias.map((ficha) => ficha.id),
        personas: resultado.personas,
        contactos: resultado.contactos,
        direcciones: resultado.direcciones,
        consentimientos_revocados: resultado.consentimientosRevocados,
      },
    });
  }
}
