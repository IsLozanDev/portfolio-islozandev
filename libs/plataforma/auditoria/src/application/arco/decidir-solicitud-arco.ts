import type { DecisionArco } from '../../domain/arco/decision-arco.js';
import { ConfirmacionRequeridaError } from '../../domain/arco/errores-arco.js';
import { mensajeDeImprocedencia } from '../../domain/arco/respuesta-arco.js';
import type { SolicitudArco } from '../../domain/arco/solicitud-arco.js';
import { atenderSolicitudArco, avisarAlTitular, type DependenciasAtencionConCorreo, type SolicitudEnVersion } from './atender-solicitud-arco.js';
import { ACCIONES_ARCO } from './auditoria-arco.js';

export interface DecisionPedida extends SolicitudEnVersion {
  decision: DecisionArco;
  fundamento: string;
  /** TR-RNF-021: sin confirmación explícita no se decide. */
  confirmado: boolean;
}

/**
 * TR-RF-089: el responsable decide con fundamento. IMPROCEDENTE cierra la solicitud y le escribe el fundamento al
 * titular; una decisión favorable deja el ACCESO listo para responder y manda los demás derechos a EN_EJECUCION, con
 * `arco.rectificacion_aprobada` o `arco.oposicion_aprobada` en el outbox.
 */
export class DecidirSolicitudArco {
  constructor(private readonly dependencias: DependenciasAtencionConCorreo) {}

  async ejecutar({ decision, fundamento, confirmado, ...pedido }: DecisionPedida): Promise<SolicitudArco> {
    if (!confirmado) throw new ConfirmacionRequeridaError();
    const actorId = this.dependencias.contexto.current().actorId ?? null;
    return atenderSolicitudArco(this.dependencias, pedido, ACCIONES_ARCO.decidir, async (solicitud, ahora) => {
      const tomada = solicitud.decidir(decision, fundamento, actorId, ahora);
      if (solicitud.datos.estado !== 'IMPROCEDENTE') return;
      await avisarAlTitular(this.dependencias, solicitud, mensajeDeImprocedencia(solicitud, tomada.fundamento));
    });
  }
}
