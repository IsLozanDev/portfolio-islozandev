import { CODIGOS_AVISO, variablesBajaRechazada, type CargaBajaRechazada } from '../../domain/avisos-plataforma.js';
import type { EnvioAvisos, EventoDeAviso } from './envio-avisos.js';

/** `fe.baja.rechazada` (spec 55) → un correo a cada propietario del tenant: el comprobante sigue aceptado. */
export class AvisarBajaRechazada {
  constructor(private readonly envio: EnvioAvisos) {}

  ejecutar(evento: EventoDeAviso<CargaBajaRechazada>): Promise<void> {
    return this.envio.aPropietarios(evento, CODIGOS_AVISO.feBajaRechazada, (tenant) => variablesBajaRechazada(evento.payload, tenant));
  }
}
