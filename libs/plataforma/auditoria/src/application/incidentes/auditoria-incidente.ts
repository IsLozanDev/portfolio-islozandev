import type { Incidente } from '../../domain/incidente/incidente.js';
import type { AuditoriaPort } from '../ports/auditoria.port.js';

export const ACCIONES_INCIDENTE = {
  registrar: 'aud.incidente.registrar',
  crearBorrador: 'aud.incidente.crear_borrador',
  confirmar: 'aud.incidente.confirmar',
  descartar: 'aud.incidente.descartar',
  medidas: 'aud.incidente.registrar_medidas',
  notificarAnpd: 'aud.incidente.notificar_anpd',
  cerrar: 'aud.incidente.cerrar',
  descargarInforme: 'aud.incidente.descargar_informe',
} as const;
export type AccionIncidente = (typeof ACCIONES_INCIDENTE)[keyof typeof ACCIONES_INCIDENTE];

const ENTIDAD_INCIDENTE = 'incidente';
/** Texto libre que puede traer datos personales: la auditoría guarda que cambió, no qué dice (TR-RNF-026). */
const TEXTOS_LIBRES = ['descripcion', 'medidas', 'justificacion_tardia', 'motivo_descarte'] as const;

export type FotoIncidente = Record<string, unknown>;

/** Lo que la auditoría guarda del incidente antes y después de cada cambio. */
export function fotoIncidente(incidente: Incidente): FotoIncidente {
  const datos = incidente.datos;
  return {
    codigo: datos.codigo,
    estado: datos.estado,
    origen: datos.origen,
    fecha_conocimiento: datos.fechaConocimiento?.toISOString() ?? null,
    vence_en: incidente.venceEn?.toISOString() ?? null,
    tenants_afectados: [...datos.tenantsAfectados],
    categorias_datos: [...datos.categoriasDatos],
    titulares_estimados: datos.titularesEstimados,
    notificado_anpd_en: datos.notificadoAnpdEn?.toISOString() ?? null,
    descripcion: datos.descripcion,
    medidas: datos.medidas,
    justificacion_tardia: datos.justificacionTardia,
    motivo_descarte: datos.motivoDescarte,
  };
}

/** En la transacción del caso de uso: si la auditoría falla, el cambio no se confirma (TR-RNF-013). */
export function auditarIncidente(auditoria: AuditoriaPort, accion: AccionIncidente, incidente: Incidente, antes?: FotoIncidente): Promise<void> {
  return auditoria.registrar({
    accion,
    entidadTipo: ENTIDAD_INCIDENTE,
    entidadId: incidente.id,
    antes,
    despues: fotoIncidente(incidente),
    enmascarar: TEXTOS_LIBRES,
  });
}
