import type { AuditoriaPort } from '@vitrina/plataforma/auditoria';
import { verificarReenviable } from '../../domain/monitor/reenvio.js';
import { PERMISOS_FE } from '../../domain/permisos-fe.js';
import { ENTIDAD_COMPROBANTE } from '../emitir-comprobante-auditado.js';
import type { ColaEnviosFe } from '../ports/cola-envios-fe.js';
import type { DependenciasMonitor } from './alcance-monitor.js';
import { detalleEnAlcance } from './consultar-comprobante-monitor.js';

export const ACCION_REENVIAR_COMPROBANTE = 'fe.comprobante.reenviado';

export interface DependenciasReenvio extends DependenciasMonitor {
  auditoria: Pick<AuditoriaPort, 'registrar'>;
  cola: Pick<ColaEnviosFe, 'encolarReenvio'>;
}

export interface ReenvioSolicitado {
  comprobanteId: string;
  /** Intentos de fe.envio antes de este reenvío. */
  intentos: number;
}

/**
 * Reenvío manual del monitor (spec 57). Verifica el alcance y que sea reenviable, deja la auditoría en su transacción y,
 * confirmada, encola en `fe-envios`: el envío sigue por EnviarComprobante con el mismo serie-número, el circuito del
 * 56b y el calendario del 56. Si la cola falla, el reenvío no quedó hecho y se puede repetir.
 */
export class ReenviarComprobante {
  constructor(private readonly dependencias: DependenciasReenvio) {}

  async ejecutar(comprobanteId: string): Promise<ReenvioSolicitado> {
    const { unidadDeTrabajo, contexto, cola } = this.dependencias;
    const reenvio = await unidadDeTrabajo.run(() => this.verificarYAuditar(comprobanteId));
    await cola.encolarReenvio({ tenantId: contexto.current().tenantId, comprobanteId, intentos: reenvio.intentos });
    return reenvio;
  }

  private async verificarYAuditar(comprobanteId: string): Promise<ReenvioSolicitado> {
    const detalle = await detalleEnAlcance(this.dependencias, comprobanteId, PERMISOS_FE.reenviar);
    verificarReenviable(detalle);
    await this.dependencias.auditoria.registrar({
      accion: ACCION_REENVIAR_COMPROBANTE,
      entidadTipo: ENTIDAD_COMPROBANTE,
      entidadId: comprobanteId,
      despues: { intentos: detalle.intentos, vencido: detalle.vencido },
    });
    return { comprobanteId, intentos: detalle.intentos };
  }
}
