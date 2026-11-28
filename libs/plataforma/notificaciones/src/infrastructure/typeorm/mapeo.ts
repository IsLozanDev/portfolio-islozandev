import type { AdjuntoMensaje } from '../../domain/adjunto.js';
import type { CanalNotificacion } from '../../domain/canal.js';
import type { EstadoMensaje } from '../../domain/estado-mensaje.js';
import type { FinalidadNotificacion } from '../../domain/finalidad-notificacion.js';
import type { IntentoEntrega } from '../../domain/intento-entrega.js';
import { Mensaje, type DatosMensaje } from '../../domain/mensaje.js';
import type { Plantilla } from '../../domain/plantilla.js';
import type { FilaIntentoEntrega, FilaMensaje, FilaMensajeAdjunto, FilaPlantilla } from './entidades.js';

// Los CHECK de la tabla garantizan que canal, estado y finalidad son de la lista.

type FilaMensajeNueva = Omit<FilaMensaje, 'creadoEn'>;
type CambiosMensaje = Pick<FilaMensaje, 'estado' | 'idExterno' | 'motivoFallo' | 'enviadoEn' | 'entregadoEn' | 'modificadoEn'>;

export function plantillaDesdeFila(fila: FilaPlantilla): Plantilla {
  return {
    id: fila.id,
    tenantId: fila.tenantId,
    codigo: fila.codigo,
    nombre: fila.nombre,
    canal: fila.canal as CanalNotificacion,
    idioma: fila.idioma,
    version: fila.version,
    asunto: fila.asunto,
    cuerpo: fila.cuerpo,
    variables: fila.variables,
    plantillaBaseId: fila.plantillaBaseId,
    activa: fila.activa,
    personalizable: fila.personalizable,
    creadoPor: fila.creadoPor,
    creadoEn: fila.creadoEn,
  };
}

export function filaDesdePlantilla(plantilla: Plantilla): FilaPlantilla {
  return { ...plantilla, variables: plantilla.variables.map((variable) => ({ ...variable })) };
}

export function mensajeDesdeFila(fila: FilaMensaje, adjuntos: readonly FilaMensajeAdjunto[]): Mensaje {
  return Mensaje.reconstituir({
    id: fila.id,
    tenantId: fila.tenantId,
    plantillaId: fila.plantillaId,
    canal: fila.canal as CanalNotificacion,
    destino: fila.destino,
    destinoHash: fila.destinoHash,
    personaId: fila.personaId,
    finalidad: fila.finalidad as FinalidadNotificacion,
    asunto: fila.asunto,
    cuerpo: fila.cuerpo,
    claveIdempotencia: fila.claveIdempotencia,
    estado: fila.estado as EstadoMensaje,
    idExterno: fila.idExterno,
    motivoFallo: fila.motivoFallo,
    programadoPara: fila.programadoPara,
    enviadoEn: fila.enviadoEn,
    entregadoEn: fila.entregadoEn,
    version: fila.version,
    creadoPor: fila.creadoPor,
    modificadoEn: fila.modificadoEn,
    adjuntos: adjuntos.map(adjuntoDesdeFila),
  });
}

/** Los adjuntos van en su propia tabla (filasDeAdjuntos). */
export function filaDesdeMensaje(mensaje: Mensaje): FilaMensajeNueva {
  const datos = mensaje.instantanea();
  return {
    id: datos.id,
    tenantId: datos.tenantId,
    plantillaId: datos.plantillaId,
    canal: datos.canal,
    destino: datos.destino,
    destinoHash: datos.destinoHash,
    personaId: datos.personaId,
    finalidad: datos.finalidad,
    asunto: datos.asunto,
    cuerpo: datos.cuerpo,
    claveIdempotencia: datos.claveIdempotencia,
    estado: datos.estado,
    idExterno: datos.idExterno,
    motivoFallo: datos.motivoFallo,
    programadoPara: datos.programadoPara,
    enviadoEn: datos.enviadoEn,
    entregadoEn: datos.entregadoEn,
    version: datos.version,
    creadoPor: datos.creadoPor,
    modificadoEn: datos.modificadoEn,
  };
}

function adjuntoDesdeFila(fila: FilaMensajeAdjunto): AdjuntoMensaje {
  return { orden: fila.orden, archivoId: fila.archivoId, nombre: fila.nombre, mime: fila.mime };
}

export function filasDeAdjuntos(mensaje: Mensaje): FilaMensajeAdjunto[] {
  const { id, tenantId, adjuntos } = mensaje.instantanea();
  return adjuntos.map((adjunto) => ({ ...adjunto, mensajeId: id, tenantId }));
}

export function cambiosDeMensaje(mensaje: Mensaje): CambiosMensaje {
  const { estado, idExterno, motivoFallo, enviadoEn, entregadoEn, modificadoEn }: DatosMensaje = mensaje.instantanea();
  return { estado, idExterno, motivoFallo, enviadoEn, entregadoEn, modificadoEn };
}

export function filaDesdeIntento(intento: IntentoEntrega): FilaIntentoEntrega {
  return { ...intento, respuestaProveedor: { ...intento.respuestaProveedor } };
}
