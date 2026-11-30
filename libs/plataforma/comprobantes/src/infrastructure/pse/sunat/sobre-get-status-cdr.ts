import type { ConsultaCdr } from '../../../application/ports/pse-ose.port.js';
import { elementosPorNombre, interpretarXml, textoDelPrimero } from './documento-xml.js';
import { abrirSobreSol, type CredencialesSol } from './sobre-sol.js';

const OPERACION_GET_STATUS_CDR = 'getStatusCdr';

/**
 * Sobre SOAP 1.1 de `getStatusCdr` del billConsultService (solo producción), con las mismas credenciales SOL que
 * `sendBill`. Parámetros del manual de SUNAT: `rucComprobante`, `tipoComprobante`, `serieComprobante` y
 * `numeroComprobante`.
 */
export function armarSobreGetStatusCdr(credenciales: CredencialesSol, { ruc, tipo, serie, numero }: ConsultaCdr): string {
  const { sobre, operacion } = abrirSobreSol(credenciales, OPERACION_GET_STATUS_CDR);
  sobre.agregar(operacion, 'rucComprobante', ruc);
  sobre.agregar(operacion, 'tipoComprobante', tipo);
  sobre.agregar(operacion, 'serieComprobante', serie);
  sobre.agregar(operacion, 'numeroComprobante', String(numero));
  return sobre.serializar();
}

export interface EstadoCdrLeido {
  /** `statusCdr/statusCode`. */
  codigo: string;
  descripcion: string | null;
  /** `statusCdr/content`: el ZIP del CDR, si SUNAT lo devolvió. */
  cdr: Uint8Array | null;
}

/** `getStatusCdrResponse/statusCdr`; null si la respuesta no lo trae o no tiene código. */
export function leerEstadoCdr(sobre: string): EstadoCdrLeido | null {
  const documento = interpretarXml(sobre);
  const [estado] = documento ? elementosPorNombre(documento, 'statusCdr') : [];
  const codigo = estado ? textoDelPrimero(estado, 'statusCode') : null;
  if (!estado || !codigo) return null;
  const base64 = textoDelPrimero(estado, 'content');
  return {
    codigo,
    descripcion: textoDelPrimero(estado, 'statusMessage'),
    cdr: base64 ? Uint8Array.from(Buffer.from(base64, 'base64')) : null,
  };
}
