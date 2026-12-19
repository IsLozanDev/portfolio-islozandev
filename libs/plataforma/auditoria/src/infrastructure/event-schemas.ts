import type { InMemoryEventSchemaValidator } from '@vitrina/plataforma/kernel-infra';
import { DECISIONES_ARCO } from '../domain/arco/decision-arco.js';
import { DERECHOS_ARCO, UMBRALES_ALERTA_ARCO } from '../domain/arco/derechos-arco.js';
import { EVENTOS_AUD } from '../domain/eventos.js';
import { ESTADOS_INCIDENTE, UMBRALES_ALERTA_HORAS } from '../domain/incidente/estados-incidente.js';
import { MODOS_VERIFICACION, MOTIVOS_ROTURA } from '../domain/verificacion.js';

// Ajv en modo estricto: sin `format` ni uniones de tipos en `type` (mismo criterio que org y seg).
const numeroDeCadena = { type: 'string', pattern: '^\\d{1,19}$' };
const uuid = { type: 'string', pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' };
const codigoIncidente = { type: 'string', pattern: '^INC-\\d{4}-\\d{4}$' };
/** ISO 8601 de `toISOString()`. */
const instante = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z$' };
const estadoIncidente = { enum: [...ESTADOS_INCIDENTE] };
const numeroArco = { type: 'string', pattern: '^ARCO-\\d{4}-\\d{5}$' };
/** Fecha de calendario `YYYY-MM-DD`. */
const fecha = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' };
const uuidONulo = { anyOf: [uuid, { type: 'null' }] };
/** Spec 65: solo ids, para que cada sistema aplique la rectificación o la oposición aprobada. */
const arcoEjecucionAprobada = {
  type: 'object',
  properties: { solicitud_id: uuid, numero: numeroArco, persona_titular_id: uuidONulo },
  required: ['solicitud_id', 'numero', 'persona_titular_id'],
  additionalProperties: false,
};

/** Esquemas de los eventos de aud, todos en schema_version 1. */
export const ESQUEMAS_AUD: Readonly<Record<string, object>> = {
  [EVENTOS_AUD.integridadRota]: {
    type: 'object',
    properties: { numero_roto: numeroDeCadena, motivo: { enum: [...MOTIVOS_ROTURA] }, modo: { enum: [...MODOS_VERIFICACION] }, desde_numero: numeroDeCadena },
    required: ['numero_roto', 'motivo', 'modo', 'desde_numero'],
    additionalProperties: false,
  },
  [EVENTOS_AUD.incidenteRegistrado]: {
    type: 'object',
    properties: {
      incidente_id: uuid,
      codigo: codigoIncidente,
      estado: estadoIncidente,
      tenants_afectados: { type: 'array', items: uuid, minItems: 1, uniqueItems: true },
      vence_en: instante,
    },
    required: ['incidente_id', 'codigo', 'estado', 'tenants_afectados', 'vence_en'],
    additionalProperties: false,
  },
  [EVENTOS_AUD.incidentePorVencer]: {
    type: 'object',
    properties: {
      incidente_id: uuid,
      codigo: codigoIncidente,
      estado: estadoIncidente,
      umbral_horas: { enum: [...UMBRALES_ALERTA_HORAS] },
      vence_en: instante,
    },
    required: ['incidente_id', 'codigo', 'estado', 'umbral_horas', 'vence_en'],
    additionalProperties: false,
  },
  // Spec 64: sin documento, nombre, correo ni descripción del titular (TR-RNF-026).
  [EVENTOS_AUD.arcoSolicitado]: {
    type: 'object',
    properties: { solicitud_id: uuid, numero: numeroArco, derecho: { enum: [...DERECHOS_ARCO] }, vence_en: fecha },
    required: ['solicitud_id', 'numero', 'derecho', 'vence_en'],
    additionalProperties: false,
  },
  [EVENTOS_AUD.arcoPorVencer]: {
    type: 'object',
    properties: {
      solicitud_id: uuid,
      numero: numeroArco,
      umbral: { enum: [...UMBRALES_ALERTA_ARCO] },
      dias_restantes: { type: 'integer', minimum: 0 },
      vence_en: fecha,
    },
    required: ['solicitud_id', 'numero', 'umbral', 'dias_restantes', 'vence_en'],
    additionalProperties: false,
  },
  // Spec 65: sin fundamento ni datos de los aportes (TR-RNF-026).
  [EVENTOS_AUD.arcoRespondida]: {
    type: 'object',
    properties: {
      solicitud_id: uuid,
      numero: numeroArco,
      derecho: { enum: [...DERECHOS_ARCO] },
      decision: { enum: [...DECISIONES_ARCO] },
      en_plazo: { type: 'boolean' },
    },
    required: ['solicitud_id', 'numero', 'derecho', 'decision', 'en_plazo'],
    additionalProperties: false,
  },
  [EVENTOS_AUD.arcoRectificacionAprobada]: arcoEjecucionAprobada,
  [EVENTOS_AUD.arcoOposicionAprobada]: arcoEjecucionAprobada,
};

export function registrarEsquemasAud(validator: Pick<InMemoryEventSchemaValidator, 'register'>): void {
  for (const [eventType, schema] of Object.entries(ESQUEMAS_AUD)) validator.register(eventType, 1, schema);
}
