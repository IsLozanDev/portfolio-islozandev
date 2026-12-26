import {
  CANCELACION_CON_ERROR,
  cancelacionCompleta,
  ejecucionIntentada,
  esFinal,
  type EjecucionCancelacion,
  type ResultadoIntentoCancelacion,
} from '../../domain/arco/cancelacion-arco.js';
import { CancelacionNoConfirmadaError } from '../../domain/arco/errores-arco.js';
import type { SolicitudArco } from '../../domain/arco/solicitud-arco.js';
import type { Registrar } from '../incidentes/dependencias-incidentes.js';
import type { PuntoDeRetorno } from '../ports/aportes-arco.port.js';
import type { EjecutorCancelacion, RepositorioCancelacionArco, TitularCancelacion } from '../ports/cancelacion-arco.port.js';
import { atenderSolicitudArco, type SolicitudEnVersion } from './atender-solicitud-arco.js';
import { ACCIONES_ARCO } from './auditoria-arco.js';
import type { DependenciasArco } from './dependencias-arco.js';

export const EVENTO_LOG_EJECUTOR_FALLIDO = 'aud.arco.ejecutor_cancelacion_fallido';

/** TR-RNF-021: la cancelación es irreversible y el responsable la confirma de forma explícita. */
export interface PedidoCancelacionArco extends SolicitudEnVersion {
  confirmado: boolean;
}

export interface DependenciasCancelacionArco extends DependenciasArco {
  ejecutores: readonly EjecutorCancelacion[];
  cancelaciones: RepositorioCancelacionArco;
  puntoDeRetorno: PuntoDeRetorno;
  avisar: Registrar;
}

/**
 * TR-RF-090, TR-RN-028 y TR-RN-030: ejecuta una cancelación procedente en una transacción. Cada ejecutor corre en su
 * punto de retorno y deja su resultado en aud.cancelacion_arco; los que ya dieron un resultado final no se repiten.
 * Si ninguno queda en ERROR, la solicitud queda ejecutada. La auditoría lleva solo ejecutores, resultados y conteos.
 */
export class EjecutarCancelacionArco {
  constructor(private readonly dependencias: DependenciasCancelacionArco) {}

  async ejecutar({ confirmado, ...pedido }: PedidoCancelacionArco): Promise<SolicitudArco> {
    if (!confirmado) throw new CancelacionNoConfirmadaError();
    return atenderSolicitudArco(this.dependencias, pedido, ACCIONES_ARCO.ejecutarCancelacion, async (solicitud, ahora) => {
      const previas = await this.dependencias.cancelaciones.deSolicitud(solicitud.id);
      solicitud.intentarCancelacion(previas.length === 0, ahora);
      const ejecuciones = await this.correrEjecutores(solicitud, previas, ahora);
      if (cancelacionCompleta(ejecuciones)) solicitud.completarCancelacion(ahora);
      return { cancelacion: ejecuciones.map(({ ejecutor, resultado, detalle, intentos }) => ({ ejecutor, resultado, detalle, intentos })) };
    });
  }

  private async correrEjecutores(solicitud: SolicitudArco, previas: readonly EjecucionCancelacion[], ahora: Date): Promise<EjecucionCancelacion[]> {
    const titular = titularDe(solicitud, ahora);
    const ejecuciones: EjecucionCancelacion[] = [];
    for (const ejecutor of this.dependencias.ejecutores) {
      const previa = previas.find((ejecucion) => ejecucion.ejecutor === ejecutor.codigo);
      ejecuciones.push(previa && esFinal(previa) ? previa : await this.correr(ejecutor, solicitud.id, titular, previa, ahora));
    }
    return ejecuciones;
  }

  private async correr(
    ejecutor: EjecutorCancelacion,
    solicitudId: string,
    titular: TitularCancelacion,
    previa: EjecucionCancelacion | undefined,
    ahora: Date,
  ): Promise<EjecucionCancelacion> {
    const intento = await this.ejecutarSinDetener(ejecutor, solicitudId, titular);
    const ejecucion = ejecucionIntentada({ solicitudId, ejecutor: ejecutor.codigo }, previa, intento, ahora);
    await this.dependencias.cancelaciones.guardar(ejecucion);
    return ejecucion;
  }

  /** Un ejecutor que falla no tumba la transacción: queda en ERROR y el log lleva solo ids (TR-RNF-026). */
  private async ejecutarSinDetener(ejecutor: EjecutorCancelacion, solicitudId: string, titular: TitularCancelacion): Promise<ResultadoIntentoCancelacion> {
    const { puntoDeRetorno, avisar } = this.dependencias;
    try {
      return await puntoDeRetorno.intentar(() => ejecutor.ejecutar(titular));
    } catch (error) {
      avisar(EVENTO_LOG_EJECUTOR_FALLIDO, { solicitud_id: solicitudId, ejecutor: ejecutor.codigo, error: error instanceof Error ? error.name : typeof error });
      return CANCELACION_CON_ERROR;
    }
  }
}

function titularDe(solicitud: SolicitudArco, hasta: Date): TitularCancelacion {
  const { personaTitularId, titular } = solicitud.datos;
  return { personaTitularId, tipoDocumento: titular.tipoDocumento, numeroDocumento: titular.numeroDocumento, correo: titular.correo, hasta };
}
