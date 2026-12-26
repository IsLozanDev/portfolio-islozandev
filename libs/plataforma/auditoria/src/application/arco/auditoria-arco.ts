import type { AtencionArco, SolicitudArco } from '../../domain/arco/solicitud-arco.js';
import type { AuditoriaPort } from '../ports/auditoria.port.js';

export const ACCIONES_ARCO = {
  registrar: 'aud.arco.registrar',
  alertar: 'aud.arco.alertar',
  iniciarAtencion: 'aud.arco.iniciar_atencion',
  decidir: 'aud.arco.decidir',
  ejecutar: 'aud.arco.ejecutar',
  ejecutarCancelacion: 'aud.arco.ejecutar_cancelacion',
  prorrogar: 'aud.arco.prorrogar',
  responder: 'aud.arco.responder',
} as const;
export type AccionArco = (typeof ACCIONES_ARCO)[keyof typeof ACCIONES_ARCO];

const ENTIDAD_SOLICITUD_ARCO = 'solicitud_arco';
/** Datos del titular y texto libre: la auditoría guarda que existen, no qué dicen (TR-RNF-026). */
const DATOS_DEL_TITULAR = ['descripcion', 'titular_numero_documento', 'titular_nombre', 'titular_correo', 'fundamento', 'prorroga_justificacion'] as const;

/** Lo que la auditoría guarda de la solicitud. */
function fotoSolicitud(solicitud: SolicitudArco): Record<string, unknown> {
  const datos = solicitud.datos;
  return {
    numero: datos.numero,
    derecho: datos.derecho,
    canal: datos.canal,
    estado: datos.estado,
    recibida_en: datos.recibidaEn,
    plazo_dias_habiles: datos.plazo.diasHabiles,
    vence_en: datos.plazo.venceEn,
    alerta_50_en: datos.plazo.alerta50En,
    alerta_80_en: datos.plazo.alerta80En,
    alertas: datos.alertas.map((alerta) => alerta.umbral),
    persona_titular_id: datos.personaTitularId,
    documento_archivo_id: datos.documentoArchivoId,
    titular_tipo_documento: datos.titular.tipoDocumento,
    descripcion: datos.descripcion,
    titular_numero_documento: datos.titular.numeroDocumento,
    titular_nombre: datos.titular.nombre,
    titular_correo: datos.titular.correo,
    ...fotoAtencion(datos.atencion),
  };
}

/** Lo que el responsable dejó al atenderla (spec 65). El fundamento y la justificación van enmascarados. */
function fotoAtencion(atencion: AtencionArco): Record<string, unknown> {
  return {
    atencion_iniciada_en: atencion.iniciadaEn?.toISOString() ?? null,
    decision: atencion.decision?.decision ?? null,
    fundamento: atencion.decision?.fundamento ?? null,
    decidida_por: atencion.decision?.decididaPor ?? null,
    ejecutada_en: atencion.ejecutadaEn?.toISOString() ?? null,
    prorrogada: atencion.prorroga !== null,
    prorroga_justificacion: atencion.prorroga?.justificacion ?? null,
    vence_original_en: atencion.prorroga?.venceOriginalEn ?? null,
    respondida_en: atencion.respondidaEn,
    compilado_archivo_id: atencion.compiladoArchivoId,
  };
}

/**
 * En la transacción del caso de uso: si la auditoría falla, el cambio no se confirma (TR-RNF-013). `detalle` suma lo
 * propio del paso (los estados de los aportes al iniciar la atención), nunca datos del titular.
 */
export function auditarSolicitudArco(
  auditoria: AuditoriaPort,
  accion: AccionArco,
  solicitud: SolicitudArco,
  detalle: Record<string, unknown> = {},
): Promise<void> {
  return auditoria.registrar({
    accion,
    entidadTipo: ENTIDAD_SOLICITUD_ARCO,
    entidadId: solicitud.id,
    despues: { ...fotoSolicitud(solicitud), ...detalle },
    enmascarar: DATOS_DEL_TITULAR,
  });
}
