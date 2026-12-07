import { CODIGOS_AVISO, variablesIncidenteRegistrado, type CargaIncidenteRegistrado } from '../../domain/avisos-plataforma.js';
import type { EnvioAvisos, EventoDeAviso } from './envio-avisos.js';

/**
 * `aud.incidente.registrado` (spec 63) → un correo a `NOT_CORREO_OPERACION` y otro a los propietarios de cada tenant
 * afectado, todos en la transacción del evento.
 */
export class AvisarIncidenteRegistrado {
  constructor(private readonly envio: EnvioAvisos) {}

  async ejecutar(evento: EventoDeAviso<CargaIncidenteRegistrado>): Promise<void> {
    const variables = variablesIncidenteRegistrado(evento.payload, this.envio.zonaHoraria);
    await this.envio.aOperacion(evento, CODIGOS_AVISO.incidenteRegistrado, variables);
    for (const tenantAfectado of evento.payload.tenants_afectados) {
      await this.envio.aPropietariosDelTenant(evento, tenantAfectado, CODIGOS_AVISO.incidenteRegistrado, () => variables);
    }
  }
}
