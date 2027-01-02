import { generateKeyPairSync, sign } from 'node:crypto';
import forge from 'node-forge';

export const CLAVE_PFX = 'clave-del-pfx-123';
const BITS_RSA = 2048;

export interface DatosPfx {
  ruc: string;
  emitidoEn: Date;
  venceEn: Date;
  clave?: string;
}

/** Un .pfx autofirmado. Firma con node:crypto: la firma RSA de node-forge tarda varios segundos dentro de Jest. */
export function crearPfx({ ruc, emitidoEn, venceEn, clave = CLAVE_PFX }: DatosPfx): Uint8Array {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: BITS_RSA });
  const certificado = forge.pki.createCertificate();
  certificado.publicKey = forge.pki.publicKeyFromPem(publicKey.export({ type: 'spki', format: 'pem' }).toString());
  certificado.serialNumber = '01';
  certificado.validity.notBefore = emitidoEn;
  certificado.validity.notAfter = venceEn;
  certificado.setSubject([{ name: 'serialNumber', value: ruc }]);
  certificado.setIssuer([{ name: 'commonName', value: 'EC de prueba' }]);
  const firmante = {
    sign: () => sign('sha256', Buffer.from(forge.asn1.toDer(certificado.tbsCertificate).getBytes(), 'binary'), privateKey).toString('binary'),
  };
  certificado.sign(firmante as unknown as forge.pki.rsa.PrivateKey, forge.md.sha256.create());
  const llave = forge.pki.privateKeyFromPem(privateKey.export({ type: 'pkcs1', format: 'pem' }).toString());
  const contenedor = forge.pkcs12.toPkcs12Asn1(llave, [certificado], clave, { algorithm: 'aes256' });
  return Uint8Array.from(Buffer.from(forge.asn1.toDer(contenedor).getBytes(), 'binary'));
}
