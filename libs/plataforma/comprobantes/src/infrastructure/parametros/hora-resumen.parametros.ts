import type { ParametroPort } from '@vitrina/plataforma/parametros';
import type { HoraResumen } from '../../application/ports/hora-resumen.js';
import { PARAMETRO_RESUMEN_HORA } from '../../domain/permisos-fe.js';

/** ParametroPort toma el tenant del contexto: se llama dentro del `TenantContext.run` del emisor. */
export class HoraResumenParametros implements HoraResumen {
  constructor(private readonly parametros: Pick<ParametroPort, 'valor'>) {}

  async de(empresaId: string): Promise<string> {
    const { valor } = await this.parametros.valor<string>(PARAMETRO_RESUMEN_HORA, { empresaId });
    return valor;
  }
}
