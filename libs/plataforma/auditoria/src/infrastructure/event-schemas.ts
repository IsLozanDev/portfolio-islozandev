import { declararEventoPlataforma, registrarDeclaraciones, type DeclaracionEvento } from '@vitrina/plataforma/kernel';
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
export const DECLARACIONES_AUD: readonly DeclaracionEvento[] = [
  declararEventoPlataforma(EVENTOS_AUD.integridadRota, 1, {
    type: 'object',
    properties: { numero_roto: numeroDeCadena, motivo: { enum: [...MOTIVOS_ROTURA] }, modo: { enum: [...MODOS_VERIFICACION] }, desde_numero: numeroDeCadena },
    required: ['numero_roto', 'motivo', 'modo', 'desde_numero'],
    additionalProperties: false,
  }),
  declararEventoPlataforma(EVENTOS_AUD.incidenteRegistrado, 1, {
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
  }),
  declararEventoPlataforma(EVENTOS_AUD.incidentePorVencer, 1, {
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
  }),
  // Spec 64: sin documento, nombre, correo ni descripción del titular (TR-RNF-026).
  declararEventoPlataforma(EVENTOS_AUD.arcoSolicitado, 1, {
    type: 'object',
    properties: { solicitud_id: uuid, numero: numeroArco, derecho: { enum: [...DERECHOS_ARCO] }, vence_en: fecha },
    required: ['solicitud_id', 'numero', 'derecho', 'vence_en'],
    additionalProperties: false,
  }),
  declararEventoPlataforma(EVENTOS_AUD.arcoPorVencer, 1, {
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
  }),
  // Spec 65: sin fundamento ni datos de los aportes (TR-RNF-026).
  declararEventoPlataforma(EVENTOS_AUD.arcoRespondida, 1, {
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
  }),
  declararEventoPlataforma(EVENTOS_AUD.arcoRectificacionAprobada, 1, arcoEjecucionAprobada),
  declararEventoPlataforma(EVENTOS_AUD.arcoOposicionAprobada, 1, arcoEjecucionAprobada),
  declararEventoPlataforma(EVENTOS_AUD.personaCancelacionAprobada, 1, arcoEjecucionAprobada),
];

export function registrarEsquemasAud(validator: Pick<InMemoryEventSchemaValidator, 'register'>): void {
  registrarDeclaraciones(validator, DECLARACIONES_AUD);
}
