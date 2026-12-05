import { elementosPorNombre, interpretarXml, textoDelPrimero } from './documento-xml.js';
import { armarSobreConArchivo, type DatosSendBill } from './sobre-send-bill.js';

const OPERACION_SEND_SUMMARY = 'sendSummary';

/**
 * Spec 55: sobre SOAP 1.1 de `sendSummary` del billService, con los mismos parámetros que `sendBill` (`fileName` y
 * `contentFile`): el ZIP lleva el RC o el RA firmado.
 */
export function armarSobreSendSummary(datos: DatosSendBill): string {
  return armarSobreConArchivo(OPERACION_SEND_SUMMARY, datos);
}

/** `sendSummaryResponse/ticket`; null si la respuesta no lo trae. */
export function leerTicket(sobre: string): string | null {
  const documento = interpretarXml(sobre);
  const [respuesta] = documento ? elementosPorNombre(documento, 'sendSummaryResponse') : [];
  return respuesta ? textoDelPrimero(respuesta, 'ticket') || null : null;
}
