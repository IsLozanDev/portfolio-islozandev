import { CANCELACION_SIN_DATOS, type EjecutorCancelacion, type ResultadoIntentoCancelacion, type TitularCancelacion } from '@vitrina/plataforma/auditoria';
import type { ConteoComprobantesPort } from '@vitrina/plataforma/comprobantes';

const CODIGO_EJECUTOR_FE = 'FE';

/**
 * Spec 68: TR-FE no anonimiza (TR-RN-022 y la obligación tributaria de conservar comprobantes). Informa cuántos
 * comprobantes del titular conserva por persona o por su documento.
 */
export class EjecutorCancelacionComprobantes implements EjecutorCancelacion {
  readonly codigo = CODIGO_EJECUTOR_FE;

  constructor(private readonly conteo: ConteoComprobantesPort) {}

  async ejecutar({ personaTitularId, tipoDocumento, numeroDocumento }: TitularCancelacion): Promise<ResultadoIntentoCancelacion> {
    const comprobantes = await this.conteo.contarComprobantesDeAdquirente({ personaId: personaTitularId, tipoDocumento, numero: numeroDocumento });
    if (comprobantes === 0) return CANCELACION_SIN_DATOS;
    return { resultado: 'BLOQUEADO_LEGAL', detalle: { comprobantes } };
  }
}
