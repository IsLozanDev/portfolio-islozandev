import { inject, Injectable } from '@angular/core';
import { map, switchMap, take, takeWhile, timer, type Observable } from 'rxjs';
import type { DetalleMonitor } from '../models/comprobante-monitor';
import type { EstadoComprobante } from '../models/estado-comprobante';
import { MonitorCliente } from './monitor.cliente';

export const INTERVALO_SEGUIMIENTO_REENVIO_MS = 5000;
/** Un minuto: después la página ofrece «Actualizar». */
export const MAXIMO_CONSULTAS_REENVIO = 12;
const ULTIMA_CONSULTA = MAXIMO_CONSULTAS_REENVIO - 1;

export interface EstadoSeguimientoReenvio {
  detalle: DetalleMonitor;
  /** Número de la consulta, desde 1. */
  consulta: number;
  /** La última consulta y el estado no cambió. */
  agotado: boolean;
}

/** El reenvío es asíncrono (202): se consulta el detalle hasta que el estado cambie. */
@Injectable({ providedIn: 'root' })
export class SeguimientoReenvioService {
  private readonly cliente = inject(MonitorCliente);

  /** Termina cuando el estado deja `estadoInicial` o tras 12 consultas. Quien se suscribe lo corta al destruirse. */
  seguir(comprobanteId: string, estadoInicial: EstadoComprobante): Observable<EstadoSeguimientoReenvio> {
    return timer(INTERVALO_SEGUIMIENTO_REENVIO_MS, INTERVALO_SEGUIMIENTO_REENVIO_MS).pipe(
      take(MAXIMO_CONSULTAS_REENVIO),
      switchMap((consulta) =>
        this.cliente.observarDetalle(comprobanteId).pipe(
          map((detalle) => ({ detalle, consulta: consulta + 1, agotado: consulta === ULTIMA_CONSULTA && detalle.estado === estadoInicial })),
        ),
      ),
      takeWhile(({ detalle }) => detalle.estado === estadoInicial, true),
    );
  }
}
