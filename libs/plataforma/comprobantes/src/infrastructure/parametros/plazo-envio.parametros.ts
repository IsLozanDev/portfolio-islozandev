import type { ParametroPort } from '@vitrina/plataforma/parametros';
import type { PlazoEnvio } from '../../application/ports/plazo-envio.js';
import { PARAMETRO_PLAZO_ENVIO_DIAS } from '../../domain/permisos-fe.js';

/** ParametroPort toma el tenant del contexto: se llama dentro del `TenantContext.run` del comprobante. */
export class PlazoEnvioParametros implements PlazoEnvio {
  constructor(private readonly parametros: Pick<ParametroPort, 'valor'>) {}

  async dias(empresaId: string): Promise<number> {
    const { valor } = await this.parametros.valor<number>(PARAMETRO_PLAZO_ENVIO_DIAS, { empresaId });
    return valor;
  }
}
