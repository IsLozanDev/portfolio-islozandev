import type { Clock } from '@vitrina/plataforma/kernel';
import { APORTE_SIN_DATOS, type ResultadoAporte } from '../../domain/arco/aporte-arco.js';
import { mesesAntes } from '../../domain/arco/fechas-arco.js';
import { fechaEnPeru } from '../../domain/arco/numero-arco.js';
import type { AportanteArco, TitularAporte } from '../ports/aportes-arco.port.js';
import type { EventoAuditoriaCompleto, FiltroResuelto, LecturaAuditoria } from '../ports/lectura-auditoria.port.js';

const CODIGO_APORTANTE_AUD = 'AUD';
/** Riesgo del spec 65: el compilado se acota a los accesos de los últimos 12 meses y a este tope, del más reciente al más antiguo. */
const MESES_DE_ACCESOS_APORTADOS = 12;
export const MAXIMO_ACCESOS_APORTADOS = 5_000;

/** Qué se vio del titular, cuándo y para qué. Sin quién accedió: el titular no tiene derecho a los datos del empleado. */
interface AccesoAportado {
  /** ISO 8601 UTC. */
  fecha: string;
  recurso_tipo: string;
  recurso_id: string;
  finalidad: string | null;
}

/** Aportante `AUD` (spec 65): los accesos sensibles registrados sobre el titular en aud.evento_auditoria (spec 20a). */
export class AportanteAccesosSensibles implements AportanteArco {
  readonly codigo = CODIGO_APORTANTE_AUD;

  constructor(
    private readonly lectura: Pick<LecturaAuditoria, 'recorrer'>,
    private readonly reloj: Clock,
  ) {}

  async aportar({ personaTitularId }: TitularAporte): Promise<ResultadoAporte> {
    if (!personaTitularId) return APORTE_SIN_DATOS;
    const hasta = fechaEnPeru(this.reloj.now());
    const filtro: FiltroResuelto = { desde: mesesAntes(hasta, MESES_DE_ACCESOS_APORTADOS), hasta, tipo: 'ACCESO_SENSIBLE', personaTitularId };
    const accesos: AccesoAportado[] = [];
    let registrados = 0;
    await this.lectura.recorrer(filtro, async (eventos) => {
      registrados += eventos.length;
      accesos.push(...eventos.slice(0, MAXIMO_ACCESOS_APORTADOS - accesos.length).map(accesoAportado));
    });
    if (accesos.length === 0) return APORTE_SIN_DATOS;
    return { estado: 'APORTADO', datos: { desde: filtro.desde, hasta, accesos, truncado: registrados > accesos.length } };
  }
}

function accesoAportado(evento: EventoAuditoriaCompleto): AccesoAportado {
  return { fecha: evento.ocurridoEn.toISOString(), recurso_tipo: evento.entidadTipo, recurso_id: evento.entidadId, finalidad: evento.finalidad };
}
