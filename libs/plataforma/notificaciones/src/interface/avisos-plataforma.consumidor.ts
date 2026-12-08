import { SuscribirEvento, type EventoEntregado } from '@vitrina/plataforma/eventos';
import type { AvisarArcoPorVencer } from '../application/avisos/avisar-arco-por-vencer.js';
import type { AvisarBajaRechazada } from '../application/avisos/avisar-baja-rechazada.js';
import type { AvisarEnvioPorVencer } from '../application/avisos/avisar-envio-por-vencer.js';
import type { AvisarIncidentePorVencer } from '../application/avisos/avisar-incidente-por-vencer.js';
import type { AvisarIncidenteRegistrado } from '../application/avisos/avisar-incidente-registrado.js';
import type { AvisarIntegridadRota } from '../application/avisos/avisar-integridad-rota.js';
import type { AvisarResumenRechazado } from '../application/avisos/avisar-resumen-rechazado.js';
import type { AvisarSoporteSolicitado } from '../application/avisos/avisar-soporte-solicitado.js';
import type { AvisarSuscripcionPorVencer } from '../application/avisos/avisar-suscripcion-por-vencer.js';
import type { AvisarTenantSuspendido } from '../application/avisos/avisar-tenant-suspendido.js';
import type { EventoDeAviso } from '../application/avisos/envio-avisos.js';
import {
  EVENTOS_AVISADOS,
  type CargaArcoPorVencer,
  type CargaBajaRechazada,
  type CargaEnvioPorVencer,
  type CargaIncidentePorVencer,
  type CargaIncidenteRegistrado,
  type CargaIntegridadRota,
  type CargaResumenRechazado,
  type CargaSoporteSolicitado,
  type CargaSuscripcionPorVencer,
  type CargaTenantSuspendido,
} from '../domain/avisos-plataforma.js';

export const CONSUMIDOR_AVISOS = 'not-avisos-plataforma';

export interface CasosDeUsoAvisos {
  suscripcionPorVencer: AvisarSuscripcionPorVencer;
  tenantSuspendido: AvisarTenantSuspendido;
  soporteSolicitado: AvisarSoporteSolicitado;
  integridadRota: AvisarIntegridadRota;
  envioPorVencer: AvisarEnvioPorVencer;
  resumenRechazado: AvisarResumenRechazado;
  bajaRechazada: AvisarBajaRechazada;
  incidenteRegistrado: AvisarIncidenteRegistrado;
  incidentePorVencer: AvisarIncidentePorVencer;
  arcoPorVencer: AvisarArcoPorVencer;
}

function eventoDeAviso<Carga>(evento: EventoEntregado): EventoDeAviso<Carga> {
  return { eventId: evento.eventId, tenantId: evento.tenantId, payload: evento.payload as Carga };
}

/**
 * Correos de los eventos de plataforma (spec 44), del envío a SUNAT por vencer (spec 56), del resumen o la baja
 * rechazados (spec 55), de los incidentes de seguridad de datos (spec 63) y de los plazos ARCO (spec 64). Idempotente por
 * `event_id`; EventosModule.registrarWorker lo descubre.
 */
export class AvisosPlataformaConsumidor {
  constructor(private readonly avisos: CasosDeUsoAvisos) {}

  @SuscribirEvento(EVENTOS_AVISADOS.suscripcionPorVencer, { consumidor: CONSUMIDOR_AVISOS })
  suscripcionPorVencer(evento: EventoEntregado): Promise<void> {
    return this.avisos.suscripcionPorVencer.ejecutar(eventoDeAviso<CargaSuscripcionPorVencer>(evento));
  }

  @SuscribirEvento(EVENTOS_AVISADOS.tenantSuspendido, { consumidor: CONSUMIDOR_AVISOS })
  tenantSuspendido(evento: EventoEntregado): Promise<void> {
    return this.avisos.tenantSuspendido.ejecutar(eventoDeAviso<CargaTenantSuspendido>(evento));
  }

  @SuscribirEvento(EVENTOS_AVISADOS.soporteSolicitado, { consumidor: CONSUMIDOR_AVISOS })
  soporteSolicitado(evento: EventoEntregado): Promise<void> {
    return this.avisos.soporteSolicitado.ejecutar(eventoDeAviso<CargaSoporteSolicitado>(evento));
  }

  @SuscribirEvento(EVENTOS_AVISADOS.integridadRota, { consumidor: CONSUMIDOR_AVISOS })
  integridadRota(evento: EventoEntregado): Promise<void> {
    return this.avisos.integridadRota.ejecutar(eventoDeAviso<CargaIntegridadRota>(evento));
  }

  @SuscribirEvento(EVENTOS_AVISADOS.cpeEnvioPorVencer, { consumidor: CONSUMIDOR_AVISOS })
  envioPorVencer(evento: EventoEntregado): Promise<void> {
    return this.avisos.envioPorVencer.ejecutar(eventoDeAviso<CargaEnvioPorVencer>(evento));
  }

  @SuscribirEvento(EVENTOS_AVISADOS.feResumenRechazado, { consumidor: CONSUMIDOR_AVISOS })
  resumenRechazado(evento: EventoEntregado): Promise<void> {
    return this.avisos.resumenRechazado.ejecutar(eventoDeAviso<CargaResumenRechazado>(evento));
  }

  @SuscribirEvento(EVENTOS_AVISADOS.feBajaRechazada, { consumidor: CONSUMIDOR_AVISOS })
  bajaRechazada(evento: EventoEntregado): Promise<void> {
    return this.avisos.bajaRechazada.ejecutar(eventoDeAviso<CargaBajaRechazada>(evento));
  }

  @SuscribirEvento(EVENTOS_AVISADOS.incidenteRegistrado, { consumidor: CONSUMIDOR_AVISOS })
  incidenteRegistrado(evento: EventoEntregado): Promise<void> {
    return this.avisos.incidenteRegistrado.ejecutar(eventoDeAviso<CargaIncidenteRegistrado>(evento));
  }

  @SuscribirEvento(EVENTOS_AVISADOS.incidentePorVencer, { consumidor: CONSUMIDOR_AVISOS })
  incidentePorVencer(evento: EventoEntregado): Promise<void> {
    return this.avisos.incidentePorVencer.ejecutar(eventoDeAviso<CargaIncidentePorVencer>(evento));
  }

  @SuscribirEvento(EVENTOS_AVISADOS.arcoPorVencer, { consumidor: CONSUMIDOR_AVISOS })
  arcoPorVencer(evento: EventoEntregado): Promise<void> {
    return this.avisos.arcoPorVencer.ejecutar(eventoDeAviso<CargaArcoPorVencer>(evento));
  }
}
