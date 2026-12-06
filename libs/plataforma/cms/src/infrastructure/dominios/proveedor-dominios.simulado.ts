import { createHash } from 'node:crypto';
import type { RegistroDns } from '../../domain/dominio.js';
import type { EstadoTls, ProveedorDominios, SolicitudDominio } from '../../application/ports/proveedor-dominios.js';

const PREFIJO_CNAME = 'cname';
const PREFIJO_TXT = '_vitrina';
const LARGO_TOKEN = 32;

/**
 * Sin app web ni proyecto de hosting todavía (decisión del spec 83): registros deterministas y TLS emitido en cuanto
 * el DNS verifica, porque el worker solo pregunta por el TLS de un dominio `VERIFICADO`. El adaptador real llega con el 85.
 */
export class ProveedorDominiosSimulado implements ProveedorDominios {
  async registrar({ dominioId, host, dominioBase }: SolicitudDominio): Promise<RegistroDns[]> {
    return [
      { tipo: 'CNAME', nombre: host, valor: `${PREFIJO_CNAME}.${dominioBase}` },
      { tipo: 'TXT', nombre: `${PREFIJO_TXT}.${host}`, valor: tokenDeVerificacion(dominioId) },
    ];
  }

  async estado(): Promise<EstadoTls> {
    return { tlsEmitido: true };
  }

  async retirar(): Promise<void> {
    return undefined;
  }
}

/** Derivado del id del dominio: el mismo dominio siempre pide el mismo TXT. */
export function tokenDeVerificacion(dominioId: string): string {
  return `vitrina-verificacion=${createHash('sha256').update(dominioId).digest('hex').slice(0, LARGO_TOKEN)}`;
}
