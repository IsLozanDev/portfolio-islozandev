import { SuscribirEvento, type EventoEntregado } from '@vitrina/plataforma/eventos';
import type { EnviarConstanciaArco } from '../application/arco/enviar-constancia-arco.js';
import { EVENTOS_AUD, type ArcoSolicitado } from '../domain/eventos.js';

/** Su propio consumidor: `sync.evento_procesado` es por consumidor y no debe mezclarse con el de auditoría. */
export const CONSUMIDOR_CONSTANCIA_ARCO = 'aud-arco-constancia';

/** `arco.solicitado` → constancia por correo al titular (spec 64). El 65 suma los consumidores de productos. */
export class ArcoSolicitadoConsumidor {
  constructor(private readonly enviarConstancia: Pick<EnviarConstanciaArco, 'ejecutar'>) {}

  @SuscribirEvento(EVENTOS_AUD.arcoSolicitado, { consumidor: CONSUMIDOR_CONSTANCIA_ARCO })
  arcoSolicitado(evento: EventoEntregado): Promise<void> {
    return this.enviarConstancia.ejecutar({ eventId: evento.eventId, solicitudId: (evento.payload as ArcoSolicitado).solicitud_id });
  }
}
