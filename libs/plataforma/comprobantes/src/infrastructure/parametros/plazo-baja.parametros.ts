import type { ParametroPort } from '@vitrina/plataforma/parametros';
import type { PlazoBaja } from '../../application/ports/plazo-baja.js';
import { PARAMETRO_PLAZO_BAJA_DIAS } from '../../domain/permisos-fe.js';

export class PlazoBajaParametros implements PlazoBaja {
  constructor(private readonly parametros: Pick<ParametroPort, 'valor'>) {}

  async dias(empresaId: string): Promise<number> {
    const { valor } = await this.parametros.valor<number>(PARAMETRO_PLAZO_BAJA_DIAS, { empresaId });
    return valor;
  }
}
