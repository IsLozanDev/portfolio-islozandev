import type { Clock } from '@vitrina/plataforma/kernel';
import { fechaCalendarioDe } from '@vitrina/plataforma/org';
import { diasRestantes } from '../domain/aviso-certificado.js';
import { exigirTamanoCertificado } from './cargar-certificado.js';
import type { LectorCertificado } from './ports/lector-certificado.js';

export interface RevisarCertificadoComando {
  pfx: Uint8Array;
  /** Nunca vuelve en el resultado ni en el error. */
  clave: string;
  ruc: string;
}

export interface CertificadoRevisado {
  ruc: string;
  venceEn: Date;
  diasRestantes: number;
  huellaSha256: string;
}

/** SP-20: las mismas reglas que `CargarCertificado`, sin emisor, base ni bóveda. */
export class RevisarCertificado {
  constructor(
    private readonly lector: LectorCertificado,
    private readonly reloj: Clock,
  ) {}

  ejecutar({ pfx, clave, ruc }: RevisarCertificadoComando): CertificadoRevisado {
    exigirTamanoCertificado(pfx);
    const certificado = this.lector.leer(pfx, clave);
    const ahora = this.reloj.now();
    certificado.validarPara(ruc, ahora);
    return {
      ruc: certificado.ruc,
      venceEn: certificado.venceEn,
      diasRestantes: diasRestantes(certificado.venceEn, fechaCalendarioDe(ahora)),
      huellaSha256: certificado.huellaSha256,
    };
  }
}
