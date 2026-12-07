import { CODIGOS_AVISO, variablesIncidentePorVencer, type CargaIncidentePorVencer } from '../../domain/avisos-plataforma.js';
import type { EnvioAvisos, EventoDeAviso } from './envio-avisos.js';

/** `aud.incidente.por_vencer` (spec 63, TR-CA-224) → solo a `NOT_CORREO_OPERACION`. */
export class AvisarIncidentePorVencer {
  constructor(private readonly envio: EnvioAvisos) {}

  ejecutar(evento: EventoDeAviso<CargaIncidentePorVencer>): Promise<void> {
    return this.envio.aOperacion(evento, CODIGOS_AVISO.incidentePorVencer, variablesIncidentePorVencer(evento.payload, this.envio.zonaHoraria));
  }
}
