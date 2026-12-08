import type { SolicitudArco } from '../../domain/arco/solicitud-arco.js';
import type { AuditoriaPort } from '../ports/auditoria.port.js';

export const ACCIONES_ARCO = {
  registrar: 'aud.arco.registrar',
  alertar: 'aud.arco.alertar',
} as const;
export type AccionArco = (typeof ACCIONES_ARCO)[keyof typeof ACCIONES_ARCO];

const ENTIDAD_SOLICITUD_ARCO = 'solicitud_arco';
/** Datos del titular y texto libre: la auditoría guarda que existen, no qué dicen (TR-RNF-026). */
const DATOS_DEL_TITULAR = ['descripcion', 'titular_numero_documento', 'titular_nombre', 'titular_correo'] as const;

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
  };
}

/** En la transacción del caso de uso: si la auditoría falla, el cambio no se confirma (TR-RNF-013). */
export function auditarSolicitudArco(auditoria: AuditoriaPort, accion: AccionArco, solicitud: SolicitudArco): Promise<void> {
  return auditoria.registrar({
    accion,
    entidadTipo: ENTIDAD_SOLICITUD_ARCO,
    entidadId: solicitud.id,
    despues: fotoSolicitud(solicitud),
    enmascarar: DATOS_DEL_TITULAR,
  });
}
