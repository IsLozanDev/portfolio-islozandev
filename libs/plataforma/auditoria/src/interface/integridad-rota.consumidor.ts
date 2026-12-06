import { SuscribirEvento, type EventoEntregado } from '@vitrina/plataforma/eventos';
import type { CrearBorradorPorIntegridad } from '../application/incidentes/crear-borrador-por-integridad.js';
import { EVENTOS_AUD, type IntegridadRota } from '../domain/eventos.js';

/** Su propio consumidor: `sync.evento_procesado` es por consumidor y no debe mezclarse con el de auditoría. */
export const CONSUMIDOR_INCIDENTES = 'aud-incidentes';

/** `aud.integridad.rota` → incidente BORRADOR en el tenant operador (spec 63). El correo de NOT del spec 44 sigue igual. */
export class IntegridadRotaConsumidor {
  constructor(private readonly crearBorrador: Pick<CrearBorradorPorIntegridad, 'ejecutar'>) {}

  @SuscribirEvento(EVENTOS_AUD.integridadRota, { consumidor: CONSUMIDOR_INCIDENTES })
  integridadRota(evento: EventoEntregado): Promise<void> {
    return this.crearBorrador.ejecutar({ eventId: evento.eventId, tenantId: evento.tenantId, payload: evento.payload as IntegridadRota });
  }
}
