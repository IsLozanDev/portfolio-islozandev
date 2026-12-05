import { ComunicacionBaja } from '../../domain/baja/comunicacion-baja.js';
import { SolicitudBaja, type EstadoSolicitudBaja, type ViaBaja } from '../../domain/baja/solicitud-baja.js';
import type { EnvioAsincrono, EnvioAsincronoProps, EstadoEnvioAsincrono } from '../../domain/envio-asincrono.js';
import type { AccionResumen } from '../../domain/resumen/item-resumen.js';
import { ResumenDiario } from '../../domain/resumen/resumen-diario.js';
import type { FilaEnvioAsincrono, FilaResumenItem, FilaSolicitudBaja } from './entidades-resumen-baja.js';

/** Los CHECK de 02j garantizan el estado; `integer` llega como número. */
function propsDesdeFila(fila: FilaEnvioAsincrono): EnvioAsincronoProps {
  return { ...fila, estado: fila.estado as EstadoEnvioAsincrono, correlativo: Number(fila.correlativo), version: Number(fila.version) };
}

export function filaDesdeEnvioAsincrono(documento: EnvioAsincrono): FilaEnvioAsincrono {
  return { ...documento.datos };
}

/** Lo que cambia en el ciclo de envío: la identidad, las fechas y el correlativo no. */
export function cambiosDeEnvioAsincrono(documento: EnvioAsincrono): Partial<FilaEnvioAsincrono> {
  const { estado, ticket, xmlArchivoId, cdrArchivoId, codigoRespuesta, descripcionRespuesta, enviadoEn, respondidoEn, version } = documento.datos;
  return { estado, ticket, xmlArchivoId, cdrArchivoId, codigoRespuesta, descripcionRespuesta, enviadoEn, respondidoEn, version };
}

export function resumenDesdeFilas(fila: FilaEnvioAsincrono, items: FilaResumenItem[]): ResumenDiario {
  return ResumenDiario.reconstituir({
    ...propsDesdeFila(fila),
    items: items.map(({ comprobanteId, accion }) => ({ comprobanteId, accion: accion as AccionResumen })),
  });
}

export function filasDeItems(resumen: ResumenDiario): FilaResumenItem[] {
  const { id, tenantId } = resumen.datos;
  return resumen.items.map(({ comprobanteId, accion }) => ({ resumenId: id, comprobanteId, tenantId, accion }));
}

export function comunicacionDesdeFila(fila: FilaEnvioAsincrono): ComunicacionBaja {
  return ComunicacionBaja.reconstituir(propsDesdeFila(fila));
}

export function solicitudDesdeFila(fila: FilaSolicitudBaja): SolicitudBaja {
  return SolicitudBaja.reconstituir({ ...fila, via: fila.via as ViaBaja, estado: fila.estado as EstadoSolicitudBaja, version: Number(fila.version) });
}
