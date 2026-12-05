import type { ParametroPort } from '@vitrina/plataforma/parametros';
import { PARAMETRO_DOMINIOS_BASE, type DominiosBase } from '../../application/ports/dominios-base.js';

/** `plat.cms.dominios_base` por la única vía de CFG (TR-RNF-119). Global y no editable por el tenant. */
export class DominiosBaseParametros implements DominiosBase {
  constructor(private readonly parametros: ParametroPort) {}

  async todos(): Promise<Readonly<Record<string, string>>> {
    const { valor } = await this.parametros.valor<Record<string, string>>(PARAMETRO_DOMINIOS_BASE);
    return valor;
  }
}
