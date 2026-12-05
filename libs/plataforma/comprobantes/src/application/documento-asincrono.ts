import type { SolicitudBaja } from '../domain/baja/solicitud-baja.js';
import type { EnvioAsincrono } from '../domain/envio-asincrono.js';
import type { ResumenDiario } from '../domain/resumen/resumen-diario.js';
import { ENTIDADES_ENVIO_ASINCRONO, type EntidadEnvioAsincrono } from './ports/archivos-cpe.js';
import type { TrabajoResumenFe } from './ports/cola-resumenes-fe.js';
import type { RepositorioBajas } from './ports/repositorio-bajas.js';
import type { RepositorioResumenes } from './ports/repositorio-resumenes.js';

/** Lo que comparten el envío y la consulta del ticket de un RC o RA. */
export interface RepositoriosDocumentoAsincrono {
  resumenes: Pick<RepositorioResumenes, 'porId' | 'actualizar'>;
  bajas: Pick<RepositorioBajas, 'comunicacionPorId' | 'actualizarComunicacion' | 'solicitudDeComunicacion' | 'solicitudesDelResumen' | 'actualizarSolicitud'>;
}

/** Las versiones antes de cambiar: el bloqueo optimista filtra por ellas. */
export interface VersionesLeidas {
  documento: number;
  solicitudes: ReadonlyMap<string, number>;
}

export function versionesLeidas(documento: EnvioAsincrono, solicitudes: readonly SolicitudBaja[]): VersionesLeidas {
  return { documento: documento.datos.version, solicitudes: new Map(solicitudes.map((solicitud) => [solicitud.id, solicitud.datos.version])) };
}

export function entidadArchivoDe({ clase }: TrabajoResumenFe): EntidadEnvioAsincrono {
  return clase === 'RESUMEN' ? ENTIDADES_ENVIO_ASINCRONO.resumen : ENTIDADES_ENVIO_ASINCRONO.baja;
}

export function releerDocumento({ resumenes, bajas }: RepositoriosDocumentoAsincrono, { clase, documentoId }: TrabajoResumenFe): Promise<EnvioAsincrono | null> {
  return clase === 'RESUMEN' ? resumenes.porId(documentoId) : bajas.comunicacionPorId(documentoId);
}

/** Las bajas que lleva el documento: las del resumen (ítems ANULAR) o la única de la comunicación. */
export async function solicitudesDelDocumento({ bajas }: RepositoriosDocumentoAsincrono, { clase, documentoId }: TrabajoResumenFe): Promise<SolicitudBaja[]> {
  if (clase === 'RESUMEN') return bajas.solicitudesDelResumen(documentoId);
  const solicitud = await bajas.solicitudDeComunicacion(documentoId);
  return solicitud ? [solicitud] : [];
}

/** El documento y sus solicitudes con bloqueo optimista. */
export async function guardarDocumento(
  { resumenes, bajas }: RepositoriosDocumentoAsincrono,
  trabajo: TrabajoResumenFe,
  documento: EnvioAsincrono,
  solicitudes: readonly SolicitudBaja[],
  versiones: VersionesLeidas,
): Promise<void> {
  if (trabajo.clase === 'RESUMEN') await resumenes.actualizar(documento as ResumenDiario, versiones.documento);
  else await bajas.actualizarComunicacion(documento, versiones.documento);
  for (const solicitud of solicitudes) await bajas.actualizarSolicitud(solicitud, versiones.solicitudes.get(solicitud.id) ?? solicitud.datos.version);
}
