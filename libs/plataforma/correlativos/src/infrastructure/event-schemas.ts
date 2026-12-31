import { declararEventoPlataforma, registrarDeclaraciones, type DeclaracionEvento } from '@vitrina/plataforma/kernel';
import type { InMemoryEventSchemaValidator } from '@vitrina/plataforma/kernel-infra';
import { EVENTOS_SEQ, VERSION_ESQUEMA_SEQ } from '../domain/eventos.js';
import { DIGITOS_MAXIMOS, DIGITOS_MINIMOS, REINICIOS, TIPOS_ADMINISTRABLES, TIPOS_DOCUMENTO, type TipoDocumento } from '../domain/tipos.js';

// Ajv en modo estricto: sin `format` ni uniones de tipos en `type` (mismo criterio que org, seg y cfg).
const nulo = { type: 'null' };
const uuid = { type: 'string', pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' };
const uuidNulo = { anyOf: [uuid, nulo] };
const serie = { type: 'string', pattern: '^[A-Z0-9]{1,10}$' };

const objeto = (properties: Record<string, object>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

const serieCreada = (tipos: readonly TipoDocumento[]) =>
  objeto({
    serie_id: uuid,
    empresa_id: uuid,
    sucursal_id: uuidNulo,
    unidad_id: uuidNulo,
    tipo: { enum: [...tipos] },
    serie,
    digitos: { type: 'integer', minimum: DIGITOS_MINIMOS, maximum: DIGITOS_MAXIMOS },
    reinicio: { enum: [...REINICIOS] },
    ultimo_numero: { type: 'integer', minimum: 0 },
    por: uuid,
  });
const serieEstadoCambiado = (tipos: readonly TipoDocumento[]) =>
  objeto({
    serie_id: uuid,
    tipo: { enum: [...tipos] },
    serie,
    activa: { type: 'boolean' },
    por: uuid,
  });

/** Esquemas de los eventos de seq. */
export const DECLARACIONES_SEQ: readonly DeclaracionEvento[] = [
  // La 1 tal como quedó publicada en `esquemas-registrados.json`: sin los tipos internos. No se edita.
  declararEventoPlataforma(EVENTOS_SEQ.serieCreada, 1, serieCreada(TIPOS_ADMINISTRABLES)),
  declararEventoPlataforma(EVENTOS_SEQ.serieCreada, VERSION_ESQUEMA_SEQ, serieCreada(TIPOS_DOCUMENTO)),
  declararEventoPlataforma(EVENTOS_SEQ.serieEstadoCambiado, 1, serieEstadoCambiado(TIPOS_ADMINISTRABLES)),
  declararEventoPlataforma(EVENTOS_SEQ.serieEstadoCambiado, VERSION_ESQUEMA_SEQ, serieEstadoCambiado(TIPOS_DOCUMENTO)),
];

export function registrarEsquemasSeq(validador: Pick<InMemoryEventSchemaValidator, 'register'>): void {
  registrarDeclaraciones(validador, DECLARACIONES_SEQ);
}
