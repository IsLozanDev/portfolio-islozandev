import { elementosPorNombre, interpretarXml, textoDelPrimero } from './documento-xml.js';
import { abrirSobreSol, type CredencialesSol } from './sobre-sol.js';

const OPERACION_GET_STATUS = 'getStatus';

/** `statusCode` de `getStatus` (manual del programador de SUNAT). */
export const ESTADOS_TICKET_SUNAT = {
  /** Procesó correctamente: el CDR dice si se aceptó. */
  procesado: '0',
  enProceso: '98',
  /** Procesó con errores: el CDR trae el rechazo. */
  conErrores: '99',
} as const;

/** Spec 55: sobre SOAP 1.1 de `getStatus` del billService con el ticket de `sendSummary`. */
export function armarSobreGetStatus(credenciales: CredencialesSol, ticket: string): string {
  const { sobre, operacion } = abrirSobreSol(credenciales, OPERACION_GET_STATUS);
  sobre.agregar(operacion, 'ticket', ticket);
  return sobre.serializar();
}

export interface EstadoTicketLeido {
  /** `status/statusCode`. */
  codigo: string;
  /** `status/content`: el ZIP del CDR, si SUNAT lo devolvió. */
  cdr: Uint8Array | null;
}

/** `getStatusResponse/status`; null si la respuesta no lo trae o no tiene código. */
export function leerEstadoTicket(sobre: string): EstadoTicketLeido | null {
  const documento = interpretarXml(sobre);
  const [respuesta] = documento ? elementosPorNombre(documento, 'getStatusResponse') : [];
  const codigo = respuesta ? textoDelPrimero(respuesta, 'statusCode') : null;
  if (!respuesta || !codigo) return null;
  const base64 = textoDelPrimero(respuesta, 'content');
  return { codigo, cdr: base64 ? Uint8Array.from(Buffer.from(base64, 'base64')) : null };
}
