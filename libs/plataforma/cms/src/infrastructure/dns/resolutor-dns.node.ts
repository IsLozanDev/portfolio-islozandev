import { Resolver } from 'node:dns/promises';
import type { ResolutorDns } from '../../application/ports/resolutor-dns.js';

/** Los códigos con los que node:dns dice que el nombre no tiene registros de ese tipo: no son fallos. */
const SIN_REGISTROS = new Set(['ENOTFOUND', 'ENODATA']);
const ESPERA_MS = 5_000;
const INTENTOS = 2;

/** DNS público por node:dns. Cualquier otro error (red, tiempo agotado) sube: ese dominio se reintenta en la siguiente corrida. */
export class ResolutorDnsNode implements ResolutorDns {
  private readonly resolver = new Resolver({ timeout: ESPERA_MS, tries: INTENTOS });

  cname(nombre: string): Promise<string[]> {
    return this.sinRegistrosVacio(() => this.resolver.resolveCname(nombre));
  }

  async txt(nombre: string): Promise<string[]> {
    const registros = await this.sinRegistrosVacio(() => this.resolver.resolveTxt(nombre));
    return registros.map((fragmentos) => fragmentos.join(''));
  }

  private async sinRegistrosVacio<T>(consulta: () => Promise<T[]>): Promise<T[]> {
    try {
      return await consulta();
    } catch (error) {
      if (SIN_REGISTROS.has((error as NodeJS.ErrnoException).code ?? '')) return [];
      throw error;
    }
  }
}
