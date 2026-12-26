import type { ValoresVariables } from './renderizador-plantilla.js';

/**
 * Plantillas base de los avisos de plataforma (db/01s_not_avisos_plataforma.sql; las de FE, 02g y 02k; las de incidentes,
 * 02o; las de ARCO, 02q, 02s y 02x). ARCO_CONSTANCIA, ARCO_RESPUESTA, ARCO_IMPROCEDENTE, ARCO_PRORROGA y
 * ARCO_CANCELACION_EJECUTADA las manda aud al titular; NOT solo las declara.
 */
export const CODIGOS_AVISO = {
  suscripcionPorVencer: 'SUSCRIPCION_POR_VENCER',
  tenantSuspendido: 'TENANT_SUSPENDIDO',
  soporteSolicitado: 'SOPORTE_SOLICITADO',
  integridadRota: 'INTEGRIDAD_ROTA',
  cpeEnvioPorVencer: 'CPE_ENVIO_POR_VENCER',
  feResumenRechazado: 'FE_RESUMEN_RECHAZADO',
  feBajaRechazada: 'FE_BAJA_RECHAZADA',
  incidenteRegistrado: 'INCIDENTE_REGISTRADO',
  incidentePorVencer: 'INCIDENTE_POR_VENCER',
  arcoConstancia: 'ARCO_CONSTANCIA',
  arcoPorVencer: 'ARCO_POR_VENCER',
  arcoRespuesta: 'ARCO_RESPUESTA',
  arcoImprocedente: 'ARCO_IMPROCEDENTE',
  arcoProrroga: 'ARCO_PRORROGA',
  arcoCancelacionEjecutada: 'ARCO_CANCELACION_EJECUTADA',
} as const;

export type CodigoAviso = (typeof CODIGOS_AVISO)[keyof typeof CODIGOS_AVISO];

/** Eventos de ORG, SEG, AUD (specs 44, 63 y 64) y FE (specs 56 y 55) que NOT convierte en correo. */
export const EVENTOS_AVISADOS = {
  suscripcionPorVencer: 'suscripcion.por_vencer',
  tenantSuspendido: 'tenant.suspendido',
  soporteSolicitado: 'soporte.solicitado',
  integridadRota: 'aud.integridad.rota',
  cpeEnvioPorVencer: 'cpe.envio_por_vencer',
  feResumenRechazado: 'fe.resumen.rechazado',
  feBajaRechazada: 'fe.baja.rechazada',
  incidenteRegistrado: 'aud.incidente.registrado',
  incidentePorVencer: 'aud.incidente.por_vencer',
  arcoPorVencer: 'aud.arco.por_vencer',
} as const;

/** Carga de `suscripcion.por_vencer` (org). `vigente_hasta` es una fecha de calendario `YYYY-MM-DD`. */
export interface CargaSuscripcionPorVencer {
  producto_codigo: string;
  vigente_hasta: string;
  dias_antes: number;
}

/** Carga de `tenant.suspendido` (org). `fecha_efectiva` en ISO 8601 UTC. */
export interface CargaTenantSuspendido {
  estado_anterior: string;
  motivo: string;
  fecha_efectiva: string;
}

/** Carga de `soporte.solicitado` (seguridad). */
export interface CargaSoporteSolicitado {
  ticket: string;
  modo: string;
  horas_solicitadas: number;
}

/** Carga de `aud.integridad.rota` (auditoría): sin datos personales. */
export interface CargaIntegridadRota {
  numero_roto: string;
  motivo: string;
  modo: string;
}

/**
 * Carga de `cpe.envio_por_vencer` (fe, spec 56): sin datos del adquirente. `tipo` es el código SUNAT del cat. 01,
 * `fecha_emision` una fecha de calendario y `vence_envio_en` ISO 8601 UTC. NOT no importa de fe: la carga trae todo.
 */
export interface CargaEnvioPorVencer {
  comprobante_id: string;
  tipo: string;
  serie: string;
  numero: number;
  fecha_emision: string;
  vence_envio_en: string;
  intentos: number;
  ultimo_resultado: string;
}

/** Carga de `fe.resumen.rechazado` (fe, spec 55): cuántos comprobantes, no cuáles ni del adquirente. */
export interface CargaResumenRechazado {
  resumen_id: string;
  identificador: string;
  fecha_emision: string;
  comprobantes: number;
  codigo_respuesta: string | null;
  descripcion_respuesta: string | null;
}

/** Carga de `fe.baja.rechazada` (fe, spec 55): el comprobante, el RA o RC que llevaba la baja y la respuesta de SUNAT. */
export interface CargaBajaRechazada {
  solicitud_id: string;
  tipo: string;
  serie: string;
  numero: number;
  identificador: string;
  codigo_respuesta: string | null;
  descripcion_respuesta: string | null;
}

/** Carga de `aud.incidente.registrado` (spec 63): ids, código y plazo; sin descripción ni datos personales. */
export interface CargaIncidenteRegistrado {
  incidente_id: string;
  codigo: string;
  estado: string;
  tenants_afectados: string[];
  /** ISO 8601 UTC. */
  vence_en: string;
}

/** Carga de `aud.incidente.por_vencer` (spec 63): un umbral de 24, 40 o 48 h desde la fecha de conocimiento. */
export interface CargaIncidentePorVencer {
  incidente_id: string;
  codigo: string;
  estado: string;
  umbral_horas: number;
  /** ISO 8601 UTC. */
  vence_en: string;
}

/** Carga de `aud.arco.por_vencer` (spec 64): sin titular ni descripción. `vence_en` es una fecha de calendario. */
export interface CargaArcoPorVencer {
  solicitud_id: string;
  numero: string;
  umbral: number;
  dias_restantes: number;
  vence_en: string;
}

/** El texto de cada umbral de alerta (TR-CA-224: a las 40 h quedan 8). */
export const AVISOS_PLAZO_INCIDENTE: Readonly<Record<number, string>> = {
  24: 'Quedan 24 horas para notificar a la ANPD',
  40: 'Quedan 8 horas para notificar a la ANPD',
  48: 'Venció el plazo para notificar a la ANPD',
};
const AVISO_PLAZO_DESCONOCIDO = 'Revisa el plazo para notificar a la ANPD';

/** SUNAT puede no traer código o descripción: el correo no queda con un hueco. */
const SIN_DETALLE_SUNAT = 'sin detalle';

/** Cat. 01 de SUNAT, como lo muestra el correo de CPE_EMITIDO. */
const NOMBRE_TIPO_CPE: Readonly<Record<string, string>> = {
  '01': 'Factura electrónica',
  '03': 'Boleta de venta electrónica',
  '07': 'Nota de crédito electrónica',
  '08': 'Nota de débito electrónica',
};
/** Ocho dígitos del correlativo, como `F001-00000100`. */
const DIGITOS_NUMERO_CPE = 8;

const FECHA_DE_CALENDARIO = /^(\d{4})-(\d{2})-(\d{2})$/;
/** en-GB formatea como dd/mm/aaaa. */
const LOCALE_DIA_MES_ANIO = 'en-GB';

/** `YYYY-MM-DD` → `dd/mm/aaaa`. Una fecha de calendario no tiene zona: no se convierte. */
export function fechaDeCalendarioDiaMesAnio(fecha: string): string {
  const partes = FECHA_DE_CALENDARIO.exec(fecha);
  if (!partes) return fecha;
  const [, anio, mes, dia] = partes;
  return `${dia}/${mes}/${anio}`;
}

/** Un instante ISO 8601 → `dd/mm/aaaa` en la zona dada (America/Lima en los avisos). */
export function instanteDiaMesAnio(instante: string, zonaHoraria: string): string {
  const fecha = new Date(instante);
  if (Number.isNaN(fecha.getTime())) return instante;
  return new Intl.DateTimeFormat(LOCALE_DIA_MES_ANIO, { timeZone: zonaHoraria, year: 'numeric', month: '2-digit', day: '2-digit' }).format(fecha);
}

/** Un instante ISO 8601 → `dd/mm/aaaa HH:mm` en la zona dada. */
export function instanteDiaMesAnioHora(instante: string, zonaHoraria: string): string {
  const fecha = new Date(instante);
  if (Number.isNaN(fecha.getTime())) return instante;
  const hora = new Intl.DateTimeFormat(LOCALE_DIA_MES_ANIO, { timeZone: zonaHoraria, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(fecha);
  return `${instanteDiaMesAnio(instante, zonaHoraria)} ${hora}`;
}

export function variablesEnvioPorVencer(carga: CargaEnvioPorVencer, tenant: string, zonaHoraria: string): ValoresVariables {
  return {
    tenant,
    tipo: NOMBRE_TIPO_CPE[carga.tipo] ?? carga.tipo,
    serie_numero: serieNumero(carga.serie, carga.numero),
    fecha_emision: fechaDeCalendarioDiaMesAnio(carga.fecha_emision),
    vence_envio_en: instanteDiaMesAnioHora(carga.vence_envio_en, zonaHoraria),
    intentos: carga.intentos,
  };
}

function serieNumero(serie: string, numero: number): string {
  return `${serie}-${String(numero).padStart(DIGITOS_NUMERO_CPE, '0')}`;
}

export function variablesResumenRechazado(carga: CargaResumenRechazado, tenant: string): ValoresVariables {
  return {
    tenant,
    identificador: carga.identificador,
    fecha_emision: fechaDeCalendarioDiaMesAnio(carga.fecha_emision),
    comprobantes: carga.comprobantes,
    codigo: carga.codigo_respuesta ?? SIN_DETALLE_SUNAT,
    descripcion: carga.descripcion_respuesta ?? SIN_DETALLE_SUNAT,
  };
}

export function variablesBajaRechazada(carga: CargaBajaRechazada, tenant: string): ValoresVariables {
  return {
    tenant,
    tipo: NOMBRE_TIPO_CPE[carga.tipo] ?? carga.tipo,
    serie_numero: serieNumero(carga.serie, carga.numero),
    identificador: carga.identificador,
    codigo: carga.codigo_respuesta ?? SIN_DETALLE_SUNAT,
    descripcion: carga.descripcion_respuesta ?? SIN_DETALLE_SUNAT,
  };
}

export function variablesSuscripcionPorVencer(carga: CargaSuscripcionPorVencer, tenant: string): ValoresVariables {
  return { tenant, producto: carga.producto_codigo, vigente_hasta: fechaDeCalendarioDiaMesAnio(carga.vigente_hasta), dias: carga.dias_antes };
}

export function variablesTenantSuspendido(carga: CargaTenantSuspendido, tenant: string, zonaHoraria: string): ValoresVariables {
  return { tenant, motivo: carga.motivo, fecha_efectiva: instanteDiaMesAnio(carga.fecha_efectiva, zonaHoraria) };
}

export function variablesSoporteSolicitado(carga: CargaSoporteSolicitado, tenant: string): ValoresVariables {
  return { tenant, ticket: carga.ticket, modo: carga.modo, horas: carga.horas_solicitadas };
}

export function variablesIntegridadRota(carga: CargaIntegridadRota, tenantId: string): ValoresVariables {
  return { tenant_id: tenantId, numero_roto: carga.numero_roto, motivo: carga.motivo, modo: carga.modo };
}

export function variablesIncidenteRegistrado(carga: CargaIncidenteRegistrado, zonaHoraria: string): ValoresVariables {
  return { codigo: carga.codigo, tenants_afectados: carga.tenants_afectados.length, vence_en: instanteDiaMesAnioHora(carga.vence_en, zonaHoraria) };
}

export function variablesIncidentePorVencer(carga: CargaIncidentePorVencer, zonaHoraria: string): ValoresVariables {
  return {
    codigo: carga.codigo,
    aviso: AVISOS_PLAZO_INCIDENTE[carga.umbral_horas] ?? AVISO_PLAZO_DESCONOCIDO,
    vence_en: instanteDiaMesAnioHora(carga.vence_en, zonaHoraria),
  };
}

/** «Solicitud ARCO {numero} por vencer en {dias} días hábiles» (TR-CA-220). */
export function variablesArcoPorVencer(carga: CargaArcoPorVencer): ValoresVariables {
  return { numero: carga.numero, dias: carga.dias_restantes, vence_en: fechaDeCalendarioDiaMesAnio(carga.vence_en) };
}
