import { SuscribirEvento, type EventoEntregado } from '@vitrina/plataforma/eventos';
import type { ColaResumenesFe } from '../application/ports/cola-resumenes-fe.js';
import { EVENTOS_FE, type BajaSolicitadaEvento } from '../domain/eventos-fe.js';

export const CONSUMIDOR_RESUMENES_FE = 'fe-resumenes-encolado';

/**
 * Spec 55: una baja por comunicación (serie F) se envía al instante por la cola `fe-resumenes`; la de una boleta
 * espera el resumen. EventosModule.registrarWorker lo descubre.
 */
export class ResumenesFeConsumidor {
  constructor(private readonly cola: Pick<ColaResumenesFe, 'encolarEnvio'>) {}

  @SuscribirEvento(EVENTOS_FE.bajaSolicitada, { consumidor: CONSUMIDOR_RESUMENES_FE })
  async bajaSolicitada(evento: EventoEntregado): Promise<void> {
    const { comunicacion_baja_id: comunicacionBajaId } = evento.payload as BajaSolicitadaEvento;
    if (comunicacionBajaId === null) return;
    await this.cola.encolarEnvio({ tenantId: evento.tenantId, clase: 'BAJA', documentoId: comunicacionBajaId });
  }
}
