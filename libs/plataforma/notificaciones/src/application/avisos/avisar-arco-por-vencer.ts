import { CODIGOS_AVISO, variablesArcoPorVencer, type CargaArcoPorVencer } from '../../domain/avisos-plataforma.js';
import type { EnvioAvisos, EventoDeAviso } from './envio-avisos.js';

/** `aud.arco.por_vencer` (spec 64, TR-CA-220: al 50 % y 80 % del plazo) → un correo a cada propietario del tenant. */
export class AvisarArcoPorVencer {
  constructor(private readonly envio: EnvioAvisos) {}

  ejecutar(evento: EventoDeAviso<CargaArcoPorVencer>): Promise<void> {
    return this.envio.aPropietarios(evento, CODIGOS_AVISO.arcoPorVencer, () => variablesArcoPorVencer(evento.payload));
  }
}
