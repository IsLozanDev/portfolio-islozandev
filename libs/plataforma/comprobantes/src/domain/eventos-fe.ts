import type { DomainEvent } from '@vitrina/plataforma/kernel';
import type { AmbienteEmisor } from './estado-emisor.js';

export const AGREGADO_EMISOR = 'emisor_fe';
export const VERSION_ESQUEMA_FE = 1;

/** Eventos de facturación electrónica en el outbox, en schema_version 1. */
export const EVENTOS_FE = {
  emisorConfigurado: 'fe.emisor.configurado',
  certificadoPorVencer: 'fe.certificado.por_vencer',
  emisorVerificado: 'fe.emisor.verificado',
  produccionHabilitada: 'fe.emisor.produccion_habilitada',
  /** Interno: lo consume el worker para encolar la prueba en `fe-pruebas`. */
  pruebaSolicitada: 'fe.prueba.solicitada',
  /** Con el nombre del SRS (spec 51). Lo consume el envío al PSE (spec 52). */
  comprobanteEmitido: 'cpe.emitido',
  /** ACEPTADO o ACEPTADO_CON_OBSERVACIONES, con las observaciones (spec 52). */
  comprobanteAceptado: 'cpe.aceptado',
  comprobanteRechazado: 'cpe.rechazado',
  /** Con el nombre del SRS (spec 54): la nota, además de su `cpe.emitido`. */
  notaEmitida: 'cpe.nota_emitida',
  /** Spec 56: el comprobante sigue pendiente a 24 h del plazo de envío. Lo consume NOT (correo a los propietarios). */
  envioPorVencer: 'cpe.envio_por_vencer',
  /** Spec 55: la baja aceptada por SUNAT (comunicación RA o ítem ANULAR del resumen). */
  comprobanteAnulado: 'cpe.anulado',
  resumenAceptado: 'fe.resumen.aceptado',
  /** Lo consume NOT (correo a los propietarios, TR-CA-147). */
  resumenRechazado: 'fe.resumen.rechazado',
  /** Lo consume NOT (correo a los propietarios). */
  bajaRechazada: 'fe.baja.rechazada',
  /** Interno: lo consume el worker para encolar el envío de la comunicación de baja. */
  bajaSolicitada: 'fe.baja.solicitada',
} as const;

export const AGREGADO_COMPROBANTE = 'comprobante_fe';

/** Sin datos del adquirente (TR-RNF-026). `total` como texto decimal. */
export interface ComprobanteEmitidoEvento {
  comprobante_id: string;
  tipo: string;
  serie: string;
  numero: number;
  total: string;
  moneda: string;
  estado: string;
  origen_producto: string | null;
  origen_id: string | null;
}

/** Sin datos del adquirente. Los ids de archivo son nulos si la subida a ARC falló o SUNAT no devolvió CDR. */
export interface ComprobanteAceptadoEvento extends ComprobanteEmitidoEvento {
  codigo_respuesta: string | null;
  observaciones: string[];
  xml_archivo_id: string | null;
  cdr_archivo_id: string | null;
}

export interface ComprobanteRechazadoEvento extends ComprobanteEmitidoEvento {
  codigo_respuesta: string | null;
  descripcion_respuesta: string | null;
  xml_archivo_id: string | null;
}

function eventoDeComprobante<Carga extends { comprobante_id: string }>(tipo: string, version: number, carga: Carga, ocurridoEn: Date): DomainEvent<Carga> {
  return {
    eventType: tipo,
    aggregateType: AGREGADO_COMPROBANTE,
    aggregateId: carga.comprobante_id,
    aggregateVersion: version,
    schemaVersion: VERSION_ESQUEMA_FE,
    payload: carga,
    occurredAt: ocurridoEn,
  };
}

/** Sin datos del adquirente (TR-RNF-026). `tipo` es 07 u 08; `tipo_nota`, el código del cat. 09 o 10. */
export interface NotaEmitidaEvento {
  comprobante_id: string;
  tipo: string;
  serie: string;
  numero: number;
  total: string;
  moneda: string;
  tipo_nota: string;
  comprobante_origen_id: string;
  serie_origen: string;
  numero_origen: number;
  origen_producto: string | null;
  origen_id: string | null;
}

export function comprobanteEmitido(version: number, carga: ComprobanteEmitidoEvento, ocurridoEn: Date): DomainEvent<ComprobanteEmitidoEvento> {
  return eventoDeComprobante(EVENTOS_FE.comprobanteEmitido, version, carga, ocurridoEn);
}

export function comprobanteAceptado(version: number, carga: ComprobanteAceptadoEvento, ocurridoEn: Date): DomainEvent<ComprobanteAceptadoEvento> {
  return eventoDeComprobante(EVENTOS_FE.comprobanteAceptado, version, carga, ocurridoEn);
}

export function comprobanteRechazado(version: number, carga: ComprobanteRechazadoEvento, ocurridoEn: Date): DomainEvent<ComprobanteRechazadoEvento> {
  return eventoDeComprobante(EVENTOS_FE.comprobanteRechazado, version, carga, ocurridoEn);
}

export function notaEmitida(version: number, carga: NotaEmitidaEvento, ocurridoEn: Date): DomainEvent<NotaEmitidaEvento> {
  return eventoDeComprobante(EVENTOS_FE.notaEmitida, version, carga, ocurridoEn);
}

export const AGREGADO_REINTENTO_ENVIO = 'reintento_envio_fe';

/**
 * Sin datos del adquirente (TR-RNF-026). `fecha_emision` es `YYYY-MM-DD`; `vence_envio_en`, ISO en UTC. `intentos`
 * son los fallos del calendario y `ultimo_resultado`, el del último intento.
 */
export interface EnvioPorVencerEvento {
  comprobante_id: string;
  tipo: string;
  serie: string;
  numero: number;
  fecha_emision: string;
  vence_envio_en: string;
  intentos: number;
  ultimo_resultado: string;
}

/** `version` es la del reintento, no la del comprobante. */
export function envioPorVencer(version: number, carga: EnvioPorVencerEvento, ocurridoEn: Date): DomainEvent<EnvioPorVencerEvento> {
  return {
    eventType: EVENTOS_FE.envioPorVencer,
    aggregateType: AGREGADO_REINTENTO_ENVIO,
    aggregateId: carga.comprobante_id,
    aggregateVersion: version,
    schemaVersion: VERSION_ESQUEMA_FE,
    payload: carga,
    occurredAt: ocurridoEn,
  };
}

/** Sin usuario ni clave del proveedor ni nada del certificado. */
export interface EmisorConfigurado {
  emisor_id: string;
  empresa_id: string;
  proveedor: string;
  ambiente: AmbienteEmisor;
}

/** Carga de `fe.emisor.verificado` y `fe.emisor.produccion_habilitada`: sin token, usuario ni URL. */
export interface CambioEstadoEmisor {
  emisor_id: string;
  empresa_id: string;
  proveedor: string;
}

export interface PruebaSolicitada {
  emisor_id: string;
  numero_prueba: number;
}

/** `dias_restantes` es negativo si el certificado ya venció cuando corrió la tarea. */
export interface CertificadoPorVencer {
  emisor_id: string;
  empresa_id: string;
  ruc: string;
  vence_en: string;
  dias_restantes: number;
}

function evento<Carga>(tipo: string, emisorId: string, version: number, carga: Carga, ocurridoEn: Date): DomainEvent<Carga> {
  return {
    eventType: tipo,
    aggregateType: AGREGADO_EMISOR,
    aggregateId: emisorId,
    aggregateVersion: version,
    schemaVersion: VERSION_ESQUEMA_FE,
    payload: carga,
    occurredAt: ocurridoEn,
  };
}

export function emisorConfigurado(version: number, carga: EmisorConfigurado, ocurridoEn: Date): DomainEvent<EmisorConfigurado> {
  return evento(EVENTOS_FE.emisorConfigurado, carga.emisor_id, version, carga, ocurridoEn);
}

export function certificadoPorVencer(version: number, carga: CertificadoPorVencer, ocurridoEn: Date): DomainEvent<CertificadoPorVencer> {
  return evento(EVENTOS_FE.certificadoPorVencer, carga.emisor_id, version, carga, ocurridoEn);
}

export function emisorVerificado(version: number, carga: CambioEstadoEmisor, ocurridoEn: Date): DomainEvent<CambioEstadoEmisor> {
  return evento(EVENTOS_FE.emisorVerificado, carga.emisor_id, version, carga, ocurridoEn);
}

export function produccionHabilitada(version: number, carga: CambioEstadoEmisor, ocurridoEn: Date): DomainEvent<CambioEstadoEmisor> {
  return evento(EVENTOS_FE.produccionHabilitada, carga.emisor_id, version, carga, ocurridoEn);
}

export function pruebaSolicitada(version: number, carga: PruebaSolicitada, ocurridoEn: Date): DomainEvent<PruebaSolicitada> {
  return evento(EVENTOS_FE.pruebaSolicitada, carga.emisor_id, version, carga, ocurridoEn);
}

export function comprobanteAnulado(version: number, carga: ComprobanteEmitidoEvento, ocurridoEn: Date): DomainEvent<ComprobanteEmitidoEvento> {
  return eventoDeComprobante(EVENTOS_FE.comprobanteAnulado, version, carga, ocurridoEn);
}

export const AGREGADO_RESUMEN = 'resumen_diario_fe';
export const AGREGADO_SOLICITUD_BAJA = 'solicitud_baja_fe';

/** Carga de `fe.resumen.aceptado` y `fe.resumen.rechazado`: cuántos comprobantes, sin cuáles ni del adquirente. */
export interface ResumenRespondidoEvento {
  resumen_id: string;
  emisor_id: string;
  empresa_id: string;
  /** «RC-20261209-1». */
  identificador: string;
  /** `YYYY-MM-DD`: la de los comprobantes. */
  fecha_emision: string;
  comprobantes: number;
  codigo_respuesta: string | null;
  descripcion_respuesta: string | null;
  cdr_archivo_id: string | null;
}

/** Sin datos del adquirente (TR-RNF-026). `identificador` es el RA o el RC que llevó la baja. */
export interface BajaRechazadaEvento {
  solicitud_id: string;
  comprobante_id: string;
  tipo: string;
  serie: string;
  numero: number;
  via: string;
  identificador: string;
  codigo_respuesta: string | null;
  descripcion_respuesta: string | null;
}

export interface BajaSolicitadaEvento {
  solicitud_id: string;
  comprobante_id: string;
  via: string;
  /** Solo en la vía BAJA: la comunicación que el worker envía. */
  comunicacion_baja_id: string | null;
}

function eventoDeResumen(tipo: string, version: number, carga: ResumenRespondidoEvento, ocurridoEn: Date): DomainEvent<ResumenRespondidoEvento> {
  return {
    eventType: tipo,
    aggregateType: AGREGADO_RESUMEN,
    aggregateId: carga.resumen_id,
    aggregateVersion: version,
    schemaVersion: VERSION_ESQUEMA_FE,
    payload: carga,
    occurredAt: ocurridoEn,
  };
}

export function resumenAceptado(version: number, carga: ResumenRespondidoEvento, ocurridoEn: Date): DomainEvent<ResumenRespondidoEvento> {
  return eventoDeResumen(EVENTOS_FE.resumenAceptado, version, carga, ocurridoEn);
}

export function resumenRechazado(version: number, carga: ResumenRespondidoEvento, ocurridoEn: Date): DomainEvent<ResumenRespondidoEvento> {
  return eventoDeResumen(EVENTOS_FE.resumenRechazado, version, carga, ocurridoEn);
}

function eventoDeSolicitud<Carga extends { solicitud_id: string }>(tipo: string, version: number, carga: Carga, ocurridoEn: Date): DomainEvent<Carga> {
  return {
    eventType: tipo,
    aggregateType: AGREGADO_SOLICITUD_BAJA,
    aggregateId: carga.solicitud_id,
    aggregateVersion: version,
    schemaVersion: VERSION_ESQUEMA_FE,
    payload: carga,
    occurredAt: ocurridoEn,
  };
}

export function bajaRechazada(version: number, carga: BajaRechazadaEvento, ocurridoEn: Date): DomainEvent<BajaRechazadaEvento> {
  return eventoDeSolicitud(EVENTOS_FE.bajaRechazada, version, carga, ocurridoEn);
}

export function bajaSolicitada(version: number, carga: BajaSolicitadaEvento, ocurridoEn: Date): DomainEvent<BajaSolicitadaEvento> {
  return eventoDeSolicitud(EVENTOS_FE.bajaSolicitada, version, carga, ocurridoEn);
}
