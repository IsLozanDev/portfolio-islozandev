import { SuscribirEvento, type EventoEntregado } from '@vitrina/plataforma/eventos';
import type { EntregarComprobante } from '../application/entregar-comprobante.js';
import { EVENTOS_FE, type ComprobanteAceptadoEvento } from '../domain/eventos-fe.js';

export const CONSUMIDOR_ENTREGAS_FE = 'fe-entregas';

/** Entrega al adquirente cada comprobante aceptado (spec 59). Idempotente por `event_id`; EventosModule.registrarWorker lo descubre. */
export class EntregasFeConsumidor {
  constructor(private readonly entregar: EntregarComprobante) {}

  @SuscribirEvento(EVENTOS_FE.comprobanteAceptado, { consumidor: CONSUMIDOR_ENTREGAS_FE })
  comprobanteAceptado(evento: EventoEntregado): Promise<void> {
    const { comprobante_id: comprobanteId } = evento.payload as ComprobanteAceptadoEvento;
    return this.entregar.automatica({ eventId: evento.eventId, comprobanteId });
  }
}
