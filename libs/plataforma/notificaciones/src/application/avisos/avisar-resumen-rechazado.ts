import { CODIGOS_AVISO, variablesResumenRechazado, type CargaResumenRechazado } from '../../domain/avisos-plataforma.js';
import type { EnvioAvisos, EventoDeAviso } from './envio-avisos.js';

/** `fe.resumen.rechazado` (spec 55, TR-CA-147) → un correo a cada propietario del tenant. */
export class AvisarResumenRechazado {
  constructor(private readonly envio: EnvioAvisos) {}

  ejecutar(evento: EventoDeAviso<CargaResumenRechazado>): Promise<void> {
    return this.envio.aPropietarios(evento, CODIGOS_AVISO.feResumenRechazado, (tenant) => variablesResumenRechazado(evento.payload, tenant));
  }
}
