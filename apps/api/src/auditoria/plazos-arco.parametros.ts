import type { ParametroPlazoArco, PlazosArco } from '@vitrina/plataforma/auditoria';
import type { ParametroPort } from '@vitrina/plataforma/parametros';

/** Spec 64: los plazos ARCO en el tenant, sin sucursal ni empresa (son parámetros TENANT no editables). */
export class PlazosArcoParametros implements PlazosArco {
  constructor(private readonly parametros: Pick<ParametroPort, 'valor'>) {}

  async diasHabiles(parametro: ParametroPlazoArco): Promise<number> {
    const { valor } = await this.parametros.valor<number>(parametro, {});
    return valor;
  }
}
