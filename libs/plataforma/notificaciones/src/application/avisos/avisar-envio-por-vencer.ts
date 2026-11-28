import { CODIGOS_AVISO, variablesEnvioPorVencer, type CargaEnvioPorVencer } from '../../domain/avisos-plataforma.js';
import type { EnvioAvisos, EventoDeAviso } from './envio-avisos.js';

/** `cpe.envio_por_vencer` (spec 56, TR-CA-154) → un correo a cada propietario del tenant. TR-SOP (R3) abrirá el ticket P2. */
export class AvisarEnvioPorVencer {
  constructor(private readonly envio: EnvioAvisos) {}

  ejecutar(evento: EventoDeAviso<CargaEnvioPorVencer>): Promise<void> {
    return this.envio.aPropietarios(evento, CODIGOS_AVISO.cpeEnvioPorVencer, (tenant) => variablesEnvioPorVencer(evento.payload, tenant, this.envio.zonaHoraria));
  }
}
