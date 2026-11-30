import { abrirSobreSol, type CredencialesSol } from './sobre-sol.js';

const OPERACION_SEND_BILL = 'sendBill';
const EXTENSION_ZIP = '.zip';

export interface DatosSendBill extends CredencialesSol {
  /** `RUC-TIPO-SERIE-NUMERO`, sin extensión. */
  nombreArchivo: string;
  zipBase64: string;
}

/** Sobre SOAP 1.1 de `sendBill` con WS-Security `UsernameToken` (PasswordText). El serializador escapa la clave. */
export function armarSobreSendBill({ usuario, clave, nombreArchivo, zipBase64 }: DatosSendBill): string {
  const { sobre, operacion } = abrirSobreSol({ usuario, clave }, OPERACION_SEND_BILL);
  sobre.agregar(operacion, 'fileName', `${nombreArchivo}${EXTENSION_ZIP}`);
  sobre.agregar(operacion, 'contentFile', zipBase64);
  return sobre.serializar();
}
