import type { EstadoIncidente, OrigenIncidente } from './estados-incidente';

/** Fila de `GET /v1/aud/incidentes` (spec 63). */
export interface IncidenteListadoDto {
  id: string;
  codigo: string;
  estado: EstadoIncidente;
  origen: OrigenIncidente;
  fecha_conocimiento: string | null;
  vence_en: string | null;
  horas_restantes: number | null;
  tenants_afectados: number;
  creado_en: string;
}

export interface TenantAfectadoDto {
  id: string;
  razon_social: string | null;
  ruc: string | null;
}

export interface AlertaIncidenteDto {
  umbral_horas: number;
  emitida_en: string;
}

/** `GET /v1/aud/incidentes/:id` y la respuesta de cada acción; `tenants` solo viene en el GET (spec 66). */
export interface IncidenteDetalleDto extends IncidenteListadoDto {
  descripcion: string;
  tenants_afectados_ids: string[];
  tenants?: TenantAfectadoDto[];
  categorias_datos: string[];
  titulares_estimados: number | null;
  medidas: string | null;
  notificado_anpd_en: string | null;
  justificacion_tardia: string | null;
  motivo_descarte: string | null;
  alertas: AlertaIncidenteDto[];
  version: number;
}

export interface ListadoIncidentesDto {
  items: IncidenteListadoDto[];
  total: number;
}

export interface IncidenteListado {
  id: string;
  codigo: string;
  estado: EstadoIncidente;
  origen: OrigenIncidente;
  fechaConocimiento: Date | null;
  venceEn: Date | null;
  tenantsAfectados: number;
  creadoEn: Date;
}

/** Razón social y RUC nulos si el tenant ya no existe. */
export interface TenantAfectado {
  id: string;
  razonSocial: string | null;
  ruc: string | null;
}

export interface AlertaIncidente {
  umbralHoras: number;
  emitidaEn: Date;
}

export interface IncidenteDetalle extends IncidenteListado {
  descripcion: string;
  tenants: TenantAfectado[];
  categoriasDatos: string[];
  titularesEstimados: number | null;
  medidas: string | null;
  notificadoAnpdEn: Date | null;
  justificacionTardia: string | null;
  motivoDescarte: string | null;
  alertas: AlertaIncidente[];
  version: number;
}

export interface PaginaIncidentes {
  items: IncidenteListado[];
  total: number;
}

export interface FiltroIncidentes {
  estado: EstadoIncidente | null;
  pagina: number;
  tamano: number;
}

/** Lo que se puede cambiar de un incidente sin tocar la evidencia: categorías, titulares y medidas. */
export interface DatosMedidasIncidente {
  categoriasDatos: string[];
  titularesEstimados: number | null;
  medidas: string | null;
}

export interface DatosRegistroIncidente extends DatosMedidasIncidente {
  fechaConocimiento: Date;
  descripcion: string;
  tenantsAfectados: string[];
}

export interface DatosConfirmacionIncidente extends DatosMedidasIncidente {
  fechaConocimiento: Date;
  descripcion: string;
}

export interface DatosNotificacionAnpd {
  notificadoEn: Date;
  justificacion: string | null;
}

export interface InformeIncidente {
  archivo: Blob;
  nombre: string;
}

const fechaOpcional = (texto: string | null): Date | null => (texto === null ? null : new Date(texto));

export function aIncidenteListado(dto: IncidenteListadoDto): IncidenteListado {
  return {
    id: dto.id,
    codigo: dto.codigo,
    estado: dto.estado,
    origen: dto.origen,
    fechaConocimiento: fechaOpcional(dto.fecha_conocimiento),
    venceEn: fechaOpcional(dto.vence_en),
    tenantsAfectados: dto.tenants_afectados,
    creadoEn: new Date(dto.creado_en),
  };
}

/** Sin `tenants` (respuesta de una acción) quedan solo los ids, con razón social y RUC nulos. */
export function aIncidenteDetalle(dto: IncidenteDetalleDto): IncidenteDetalle {
  return {
    ...aIncidenteListado(dto),
    descripcion: dto.descripcion,
    tenants: dto.tenants?.map(aTenantAfectado) ?? dto.tenants_afectados_ids.map((id) => ({ id, razonSocial: null, ruc: null })),
    categoriasDatos: dto.categorias_datos,
    titularesEstimados: dto.titulares_estimados,
    medidas: dto.medidas,
    notificadoAnpdEn: fechaOpcional(dto.notificado_anpd_en),
    justificacionTardia: dto.justificacion_tardia,
    motivoDescarte: dto.motivo_descarte,
    alertas: dto.alertas.map((alerta) => ({ umbralHoras: alerta.umbral_horas, emitidaEn: new Date(alerta.emitida_en) })),
    version: dto.version,
  };
}

function aTenantAfectado(dto: TenantAfectadoDto): TenantAfectado {
  return { id: dto.id, razonSocial: dto.razon_social, ruc: dto.ruc };
}

export function cuerpoMedidas(datos: DatosMedidasIncidente): Record<string, unknown> {
  return { categorias_datos: datos.categoriasDatos, titulares_estimados: datos.titularesEstimados, medidas: datos.medidas };
}

export function cuerpoRegistro(datos: DatosRegistroIncidente): Record<string, unknown> {
  return {
    fecha_conocimiento: datos.fechaConocimiento.toISOString(),
    descripcion: datos.descripcion,
    tenants_afectados: datos.tenantsAfectados,
    ...cuerpoMedidas(datos),
  };
}

export function cuerpoConfirmacion(datos: DatosConfirmacionIncidente): Record<string, unknown> {
  return { fecha_conocimiento: datos.fechaConocimiento.toISOString(), descripcion: datos.descripcion, ...cuerpoMedidas(datos) };
}

export function cuerpoNotificacion(datos: DatosNotificacionAnpd): Record<string, unknown> {
  return { notificado_en: datos.notificadoEn.toISOString(), justificacion: datos.justificacion };
}
