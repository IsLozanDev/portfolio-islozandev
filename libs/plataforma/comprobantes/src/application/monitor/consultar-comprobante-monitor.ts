import { monto } from '../../domain/comprobante/dinero.js';
import { esNota, tipoDesdeCodigo } from '../../domain/comprobante/tipo-comprobante.js';
import { ComprobanteNoEncontradoError } from '../../domain/errores.js';
import { calcularSaldo } from '../../domain/nota/saldo.js';
import { PERMISOS_FE } from '../../domain/permisos-fe.js';
import type { ComprobanteMonitorDetalle } from '../ports/lectura-monitor.js';
import type { RepositorioComprobantes } from '../ports/repositorio-comprobantes.js';
import { alcanceDelActor, type DependenciasMonitor } from './alcance-monitor.js';

export interface DependenciasConsultaMonitor extends DependenciasMonitor {
  comprobantes: Pick<RepositorioComprobantes, 'notasDe'>;
}

export interface DetalleMonitorConSaldo extends ComprobanteMonitorDetalle {
  /** Spec 58b: de una factura o boleta, total − notas de crédito + notas de débito (sin las rechazadas). null en una nota. */
  saldo: string | null;
}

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

/** `GET /v1/fe/monitor/comprobantes/{id}` (TR-RF-063), con el saldo como `ConsultarComprobante` (spec 54). */
export class ConsultarComprobanteMonitor {
  constructor(private readonly dependencias: DependenciasConsultaMonitor) {}

  ejecutar(comprobanteId: string): Promise<DetalleMonitorConSaldo> {
    return this.dependencias.unidadDeTrabajo.run(async () => {
      const detalle = await detalleEnAlcance(this.dependencias, comprobanteId, PERMISOS_FE.monitorear);
      return { ...detalle, saldo: await this.saldoDe(detalle) };
    });
  }

  private async saldoDe(detalle: ComprobanteMonitorDetalle): Promise<string | null> {
    if (esNota(tipoDesdeCodigo(detalle.tipo))) return null;
    return calcularSaldo(monto(detalle.total, 'total'), await this.dependencias.comprobantes.notasDe(detalle.id)).aTexto();
  }
}
