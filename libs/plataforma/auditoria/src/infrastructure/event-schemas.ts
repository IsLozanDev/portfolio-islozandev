import type { InMemoryEventSchemaValidator } from '@vitrina/plataforma/kernel-infra';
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
};

export function registrarEsquemasAud(validator: Pick<InMemoryEventSchemaValidator, 'register'>): void {
  for (const [eventType, schema] of Object.entries(ESQUEMAS_AUD)) validator.register(eventType, 1, schema);
}
