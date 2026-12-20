import type { ParametroPort } from '@vitrina/plataforma/parametros';
import { PARAMETRO_PAIS_GEOCODIFICACION, type PaisGeocodificacion } from '../../application/ports/pais-geocodificacion.js';

/** `plat.cms.geocodificacion_pais` por la única vía de CFG (TR-RNF-119). No editable por el tenant. */
export class PaisGeocodificacionParametros implements PaisGeocodificacion {
  constructor(private readonly parametros: ParametroPort) {}

  async actual(): Promise<string> {
    const { valor } = await this.parametros.valor<string>(PARAMETRO_PAIS_GEOCODIFICACION);
    return valor;
  }
}
