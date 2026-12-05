import { abrirSobreSol, type CredencialesSol } from './sobre-sol.js';

const OPERACION_SEND_BILL = 'sendBill';
const EXTENSION_ZIP = '.zip';

export interface DatosSendBill extends CredencialesSol {
  /** `RUC-TIPO-SERIE-NUMERO` (o `RUC-RC-…` en `sendSummary`), sin extensión. */
  nombreArchivo: string;
  zipBase64: string;
}

/** Sobre SOAP 1.1 de una operación que recibe `fileName` y `contentFile` (sendBill y sendSummary). */
export function armarSobreConArchivo(operacionSoap: string, { usuario, clave, nombreArchivo, zipBase64 }: DatosSendBill): string {
  const { sobre, operacion } = abrirSobreSol({ usuario, clave }, operacionSoap);
  sobre.agregar(operacion, 'fileName', `${nombreArchivo}${EXTENSION_ZIP}`);
  sobre.agregar(operacion, 'contentFile', zipBase64);
  return sobre.serializar();
}

/** Sobre SOAP 1.1 de `sendBill` con WS-Security `UsernameToken` (PasswordText). El serializador escapa la clave. */
export function armarSobreSendBill(datos: DatosSendBill): string {
  return armarSobreConArchivo(OPERACION_SEND_BILL, datos);
}
