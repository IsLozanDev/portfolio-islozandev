import { ComprobanteNoEncontradoError } from '../../domain/errores.js';
import { PERMISOS_FE } from '../../domain/permisos-fe.js';
import type { ComprobanteMonitorDetalle } from '../ports/lectura-monitor.js';
import { alcanceDelActor, type DependenciasMonitor } from './alcance-monitor.js';

/**
 * Detalle del monitor con la respuesta de SUNAT, los intentos y el calendario, dentro de la transacción activa. Un
 * comprobante de otra sucursal fuera del alcance responde como inexistente (404), sin revelar que existe.
 */
export async function detalleEnAlcance(dependencias: DependenciasMonitor, comprobanteId: string, permiso: string): Promise<ComprobanteMonitorDetalle> {
  const alcance = await alcanceDelActor(dependencias, permiso);
  const detalle = await dependencias.lectura.detalle(comprobanteId, alcance);
  if (!detalle) throw new ComprobanteNoEncontradoError();
  return detalle;
}

/** `GET /v1/fe/monitor/comprobantes/{id}` (TR-RF-063). */
export class ConsultarComprobanteMonitor {
  constructor(private readonly dependencias: DependenciasMonitor) {}

  ejecutar(comprobanteId: string): Promise<ComprobanteMonitorDetalle> {
    return this.dependencias.unidadDeTrabajo.run(() => detalleEnAlcance(this.dependencias, comprobanteId, PERMISOS_FE.monitorear));
  }
}
