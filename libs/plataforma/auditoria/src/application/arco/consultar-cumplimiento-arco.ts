import { cumplimientoAnual, type CumplimientoMensualArco } from '../../domain/arco/cumplimiento-arco.js';
import { fechaEnPeru } from '../../domain/arco/numero-arco.js';
import type { DependenciasArco } from './dependencias-arco.js';

/**
 * TR-RNF-116: por mes de recepción del año, cuántas solicitudes se respondieron en plazo, fuera de plazo o siguen en
 * curso, y el porcentaje en plazo. Una abierta con el vencimiento pasado ya cuenta como fuera de plazo.
 */
export class ConsultarCumplimientoArco {
  constructor(private readonly dependencias: Pick<DependenciasArco, 'unidadDeTrabajo' | 'reloj' | 'repositorio'>) {}

  async ejecutar(anio: number): Promise<CumplimientoMensualArco[]> {
    const { unidadDeTrabajo, reloj, repositorio } = this.dependencias;
    const hoy = fechaEnPeru(reloj.now());
    return cumplimientoAnual(await unidadDeTrabajo.run(() => repositorio.cumplimientoPorMes(anio, hoy)));
  }
}
