import type { Element } from '@xmldom/xmldom';
import { ConstructorXml } from '../../sunat/ubl/constructor-xml.js';

const NAMESPACE_SOAP = 'http://schemas.xmlsoap.org/soap/envelope/';
const NAMESPACE_SERVICIO = 'http://service.sunat.gob.pe';
const NAMESPACE_WSSE = 'http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd';
const TIPO_PASSWORD_TEXT = 'http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-username-token-profile-1.0#PasswordText';

export interface CredencialesSol {
  /** RUC + usuario secundario SOL (`usuarioWsSecurity`). */
  usuario: string;
  /** Clave SOL: solo vive en el cuerpo de la petición. */
  clave: string;
}

export interface SobreSol {
  sobre: ConstructorXml;
  /** El elemento de la operación (`ser:<operacion>`) dentro de `soapenv:Body`. */
  operacion: Element;
}

/**
 * Sobre SOAP 1.1 de un servicio de SUNAT con WS-Security `UsernameToken` (PasswordText), con el elemento de la
 * operación listo para sus parámetros. El serializador escapa la clave.
 */
export function abrirSobreSol({ usuario, clave }: CredencialesSol, operacion: string): SobreSol {
  const sobre = new ConstructorXml(NAMESPACE_SOAP, 'soapenv:Envelope', {
    soapenv: NAMESPACE_SOAP,
    ser: NAMESPACE_SERVICIO,
    wsse: NAMESPACE_WSSE,
  });
  const cabecera = sobre.agregar(sobre.raiz, 'soapenv:Header');
  const token = sobre.agregar(sobre.agregar(cabecera, 'wsse:Security'), 'wsse:UsernameToken');
  sobre.agregar(token, 'wsse:Username', usuario);
  sobre.agregar(token, 'wsse:Password', clave, { Type: TIPO_PASSWORD_TEXT });
  return { sobre, operacion: sobre.agregar(sobre.agregar(sobre.raiz, 'soapenv:Body'), `ser:${operacion}`) };
}
