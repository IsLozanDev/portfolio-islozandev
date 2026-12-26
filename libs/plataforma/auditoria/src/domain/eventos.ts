import type { DomainEvent } from '@vitrina/plataforma/kernel';
import type { ModoVerificacion, MotivoRotura, Verificacion } from './verificacion.js';

export const EVENTOS_AUD = {
  integridadRota: 'aud.integridad.rota',
  incidenteRegistrado: 'aud.incidente.registrado',
  incidentePorVencer: 'aud.incidente.por_vencer',
  arcoSolicitado: 'arco.solicitado',
  arcoPorVencer: 'aud.arco.por_vencer',
  arcoRespondida: 'arco.respondida',
  arcoRectificacionAprobada: 'arco.rectificacion_aprobada',
  arcoOposicionAprobada: 'arco.oposicion_aprobada',
  personaCancelacionAprobada: 'persona.cancelacion_aprobada',
} as const;

const TIPO_AGREGADO_VERIFICACION = 'verificacion_integridad';
const VERSION_ESQUEMA = 1;
/** Una verificación no cambia: es la única versión de su agregado. */
const VERSION_AGREGADO = 1;

/** Los números son bigint como texto. Sin datos personales: OBS y NOT lo consumirán. */
export interface IntegridadRota {
  numero_roto: string;
  motivo: MotivoRotura;
  modo: ModoVerificacion;
  desde_numero: string;
}

export function eventoIntegridadRota(verificacion: Verificacion & { numeroRoto: string; motivo: MotivoRotura }): DomainEvent<IntegridadRota> {
  return {
    eventType: EVENTOS_AUD.integridadRota,
    aggregateType: TIPO_AGREGADO_VERIFICACION,
    aggregateId: verificacion.id,
    aggregateVersion: VERSION_AGREGADO,
    schemaVersion: VERSION_ESQUEMA,
    payload: { numero_roto: verificacion.numeroRoto, motivo: verificacion.motivo, modo: verificacion.modo, desde_numero: verificacion.desdeNumero },
    occurredAt: verificacion.terminadaEn,
  };
}

/**
 * Al pasar a ABIERTO (spec 63). Solo ids, código, estado y el plazo: sin descripción, medidas ni datos personales
 * (TR-RNF-026). NOT avisa a la operación y a los propietarios de cada tenant afectado.
 */
export interface IncidenteRegistrado {
  incidente_id: string;
  codigo: string;
  estado: string;
  tenants_afectados: string[];
  /** ISO 8601 UTC. */
  vence_en: string;
}

/** Una vez por umbral de 24, 40 y 48 h desde la fecha de conocimiento (spec 63, TR-CA-224). Solo a la operación. */
export interface IncidentePorVencer {
  incidente_id: string;
  codigo: string;
  estado: string;
  umbral_horas: number;
  /** ISO 8601 UTC. */
  vence_en: string;
}

/**
 * Al registrar una solicitud ARCO (spec 64). Solo ids, número, derecho y vencimiento: sin titular, documento, correo
 * ni descripción (TR-RNF-026). La constancia al titular la manda el consumidor de aud; el 65 suma los productos.
 */
export interface ArcoSolicitado {
  solicitud_id: string;
  numero: string;
  derecho: string;
  /** Fecha de calendario `YYYY-MM-DD`. */
  vence_en: string;
}

/** Una vez por umbral de 50 % y 80 % del plazo (spec 64, TR-CA-220). NOT avisa a los propietarios del tenant. */
export interface ArcoPorVencer {
  solicitud_id: string;
  numero: string;
  umbral: number;
  dias_restantes: number;
  /** Fecha de calendario `YYYY-MM-DD`. */
  vence_en: string;
}

/**
 * Al responder al titular o declarar improcedente la solicitud (spec 65). Sin fundamento ni datos de los aportes
 * (TR-RNF-026).
 */
export interface ArcoRespondida {
  solicitud_id: string;
  numero: string;
  derecho: string;
  decision: string;
  /** Si la respuesta salió hasta el último día del plazo, con la prórroga si la hubo. */
  en_plazo: boolean;
}

/**
 * `arco.rectificacion_aprobada` y `arco.oposicion_aprobada` (spec 65): el responsable aprobó el pedido y cada sistema
 * aplica el cambio. Solo ids: qué se rectifica o a qué se opone el titular se lee en la solicitud. La misma forma lleva
 * `persona.cancelacion_aprobada` (spec 68), para que cada producto anonimice sus datos del titular.
 */
export interface ArcoEjecucionAprobada {
  solicitud_id: string;
  numero: string;
  /** La persona de PER enlazada al registrar, o null. */
  persona_titular_id: string | null;
}
