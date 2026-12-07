import { ArchivoCpeNoDisponibleError } from '../../domain/errores.js';
import { PERMISOS_FE } from '../../domain/permisos-fe.js';
import type { ArchivosCpe } from '../ports/archivos-cpe.js';
import type { UrlFirmada } from '../ports/archivos-representacion.js';
import type { ComprobanteMonitorDetalle } from '../ports/lectura-monitor.js';
import type { DependenciasMonitor } from './alcance-monitor.js';
import { detalleEnAlcance } from './consultar-comprobante-monitor.js';

export const ARCHIVOS_CPE = ['XML', 'CDR'] as const;
export type ArchivoCpe = (typeof ARCHIVOS_CPE)[number];

export interface DependenciasUrlArchivoCpe extends DependenciasMonitor {
  archivos: Pick<ArchivosCpe, 'urlDescarga'>;
}

function archivoIdDe(detalle: ComprobanteMonitorDetalle, archivo: ArchivoCpe): string | null {
  return archivo === 'XML' ? detalle.xmlArchivoId : detalle.cdrArchivoId;
}

/** URL firmada de 900 s del XML firmado o del CDR (spec 57); sin archivo, ARCHIVO_CPE_NO_DISPONIBLE (404). */
export class ObtenerUrlArchivoCpe {
  constructor(private readonly dependencias: DependenciasUrlArchivoCpe) {}

  async ejecutar(comprobanteId: string, archivo: ArchivoCpe): Promise<UrlFirmada> {
    const { unidadDeTrabajo, archivos } = this.dependencias;
    const archivoId = await unidadDeTrabajo.run(async () =>
      archivoIdDe(await detalleEnAlcance(this.dependencias, comprobanteId, PERMISOS_FE.monitorear), archivo),
    );
    if (!archivoId) throw new ArchivoCpeNoDisponibleError(archivo);
    return archivos.urlDescarga(archivoId);
  }
}
