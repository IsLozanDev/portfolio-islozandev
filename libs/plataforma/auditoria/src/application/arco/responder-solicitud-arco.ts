import { exigirAportesRespondibles } from '../../domain/arco/aporte-arco.js';
import {
  armarCompiladoArco,
  cabeComoAdjunto,
  MIME_COMPILADO_ARCO,
  nombreCompiladoArco,
  serializarCompiladoArco,
} from '../../domain/arco/compilado-arco.js';
import type { DecisionArco } from '../../domain/arco/decision-arco.js';
import { mensajeDeCancelacion, mensajeDeRespuesta, type EntregaCompilado, type MensajeTitularArco } from '../../domain/arco/respuesta-arco.js';
import type { DecisionTomada, SolicitudArco } from '../../domain/arco/solicitud-arco.js';
import type { AlmacenCompiladoArco } from '../ports/almacen-compilado-arco.port.js';
import type { RepositorioAportesArco } from '../ports/aportes-arco.port.js';
import type { RepositorioCancelacionArco } from '../ports/cancelacion-arco.port.js';
import type { AdjuntoCorreoTitular } from '../ports/correo-titular-arco.port.js';
import { atenderSolicitudArco, avisarAlTitular, type DependenciasAtencionConCorreo, type SolicitudEnVersion } from './atender-solicitud-arco.js';
import { ACCIONES_ARCO } from './auditoria-arco.js';

export interface DependenciasRespuesta extends DependenciasAtencionConCorreo {
  aportes: Pick<RepositorioAportesArco, 'deSolicitud'>;
  almacen: AlmacenCompiladoArco;
  cancelaciones: Pick<RepositorioCancelacionArco, 'deSolicitud'>;
}

/** El compilado ya guardado en ARC y si cabe como adjunto del correo. */
interface CompiladoGuardado {
  archivoId: string;
  adjunto: AdjuntoCorreoTitular | null;
}

/**
 * TR-RF-089 (TR-CA-219): responde al titular y deja la solicitud RESPONDIDA con `arco.respondida`. En un ACCESO arma el
 * compilado JSON con los aportes, lo guarda en ARC y lo adjunta al correo. El archivo nace DISPONIBLE, así que el correo
 * sale en la misma transacción. Sin correo del titular queda `compilado_archivo_id` para que el responsable lo descargue.
 * Una CANCELACION le cuenta al titular qué hizo cada sistema (spec 68).
 */
export class ResponderSolicitudArco {
  constructor(private readonly dependencias: DependenciasRespuesta) {}

  ejecutar(pedido: SolicitudEnVersion): Promise<SolicitudArco> {
    return atenderSolicitudArco(this.dependencias, pedido, ACCIONES_ARCO.responder, async (solicitud, ahora) => {
      const decision = solicitud.exigirRespondible();
      const compilado = solicitud.datos.derecho === 'ACCESO' ? await this.guardarCompilado(solicitud, decision.decision, ahora) : null;
      solicitud.responder(compilado?.archivoId ?? null, ahora);
      const adjuntos = compilado?.adjunto ? [compilado.adjunto] : [];
      await avisarAlTitular(this.dependencias, solicitud, await this.mensajeDe(solicitud, decision, compilado), adjuntos);
    });
  }

  private async mensajeDe(solicitud: SolicitudArco, decision: DecisionTomada, compilado: CompiladoGuardado | null): Promise<MensajeTitularArco> {
    if (solicitud.datos.derecho !== 'CANCELACION') return mensajeDeRespuesta(solicitud, decision, entregaDe(compilado));
    return mensajeDeCancelacion(solicitud, decision, await this.dependencias.cancelaciones.deSolicitud(solicitud.id));
  }

  private async guardarCompilado(solicitud: SolicitudArco, decision: DecisionArco, ahora: Date): Promise<CompiladoGuardado> {
    const { aportes, almacen } = this.dependencias;
    const recolectados = await aportes.deSolicitud(solicitud.id);
    exigirAportesRespondibles(recolectados, decision);
    const { numero, derecho } = solicitud.datos;
    const nombre = nombreCompiladoArco(numero);
    const contenido = serializarCompiladoArco(armarCompiladoArco({ numero, derecho, decision }, recolectados, ahora));
    const archivoId = await almacen.guardar({ solicitudId: solicitud.id, nombre, contenido });
    const adjunto = cabeComoAdjunto(contenido.byteLength) ? { archivoId, nombre, mime: MIME_COMPILADO_ARCO } : null;
    return { archivoId, adjunto };
  }
}

function entregaDe(compilado: CompiladoGuardado | null): EntregaCompilado {
  if (!compilado) return 'SIN_COMPILADO';
  return compilado.adjunto ? 'ADJUNTO' : 'POR_EL_RESPONSABLE';
}
