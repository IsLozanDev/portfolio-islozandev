import { declararEventoPlataforma, registrarDeclaraciones, type DeclaracionEvento } from '@vitrina/plataforma/kernel';
import type { InMemoryEventSchemaValidator } from '@vitrina/plataforma/kernel-infra';
import { EVENTOS_SEG } from '../domain/eventos.js';

// Ajv en modo estricto: sin `format` ni uniones de tipos en `type` (mismo criterio que org).
const texto = { type: 'string' };
const nulo = { type: 'null' };
const uuid = { type: 'string', pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' };
const uuidNulo = { anyOf: [uuid, nulo] };
const fecha = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' };
const textos = { type: 'array', items: texto };
const uuids = { type: 'array', items: uuid };
const ticket = { type: 'string', pattern: '^SOP-\\d{6}$' };
const modoSoporte = { enum: ['LECTURA', 'ESCRITURA'] };
const horasSoporte = { type: 'integer', minimum: 1, maximum: 4 };

const objeto = (properties: Record<string, object>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

/** Esquemas de los eventos de seg, todos en schema_version 1. */
export const DECLARACIONES_SEG: readonly DeclaracionEvento[] = [
  declararEventoPlataforma(EVENTOS_SEG.rolCreado, 1, objeto({ producto_codigo: texto, codigo: texto, nombre: texto, copiado_de: uuidNulo, permisos: textos })),
  declararEventoPlataforma(EVENTOS_SEG.rolPermisosCambiados, 1, objeto({ agregados: textos, quitados: textos })),
  declararEventoPlataforma(EVENTOS_SEG.rolInactivado, 1, objeto({ afectados: { type: 'integer', minimum: 0 } })),
  declararEventoPlataforma(EVENTOS_SEG.perfilCreado, 1, objeto({ codigo: texto, nombre: texto, copiado_de: uuidNulo, roles: uuids })),
  declararEventoPlataforma(EVENTOS_SEG.perfilRolesCambiados, 1, objeto({ agregados: uuids, quitados: uuids })),
  declararEventoPlataforma(EVENTOS_SEG.asignacionOtorgada, 1, objeto({
    membresia_id: uuid,
    rol_id: uuidNulo,
    perfil_id: uuidNulo,
    alcance: { enum: ['TENANT', 'EMPRESA', 'SUCURSAL', 'UNIDAD'] },
    empresa_id: uuidNulo,
    sucursal_id: uuidNulo,
    unidad_id: uuidNulo,
    vigente_desde: fecha,
    vigente_hasta: { anyOf: [fecha, nulo] },
    otorgado_por: uuidNulo,
  })),
  declararEventoPlataforma(EVENTOS_SEG.asignacionRevocada, 1, objeto({ membresia_id: uuid, motivo: texto, por: uuidNulo })),
  declararEventoPlataforma(EVENTOS_SEG.membresiaInvitada, 1, objeto({ usuario_id: uuid, invitado_por: uuid, reinvitacion: { type: 'boolean' }, expira_en: texto })),
  declararEventoPlataforma(EVENTOS_SEG.membresiaAceptada, 1, objeto({ usuario_id: uuid })),
  declararEventoPlataforma(EVENTOS_SEG.membresiaSuspendida, 1, objeto({ usuario_id: uuid, motivo: texto, por: uuid })),
  declararEventoPlataforma(EVENTOS_SEG.membresiaReactivada, 1, objeto({ usuario_id: uuid, motivo: texto, por: uuid })),
  declararEventoPlataforma(EVENTOS_SEG.membresiaFinalizada, 1, objeto({ usuario_id: uuid, motivo: texto, por: uuidNulo, asignaciones_revocadas: uuids })),
  declararEventoPlataforma(EVENTOS_SEG.membresiaSoporteAbierta, 1, objeto({ usuario_id: uuid, hasta: texto })),
  declararEventoPlataforma(EVENTOS_SEG.soporteSolicitado, 1, objeto({
    acceso_id: uuid,
    tenant_id: uuid,
    agente_id: uuid,
    ticket: ticket,
    modo: modoSoporte,
    horas_solicitadas: horasSoporte,
  })),
  declararEventoPlataforma(EVENTOS_SEG.soporteAprobado, 1, objeto({
    acceso_id: uuid,
    tenant_id: uuid,
    agente_id: uuid,
    aprobado_por: uuid,
    desde: texto,
    hasta: texto,
    modo: modoSoporte,
  })),
  declararEventoPlataforma(EVENTOS_SEG.soporteRechazado, 1, objeto({ acceso_id: uuid, tenant_id: uuid, cerrado_por: uuidNulo, causa: { enum: ['RECHAZO', 'TICKET_CERRADO'] } })),
  declararEventoPlataforma(EVENTOS_SEG.soporteRevocado, 1, objeto({ acceso_id: uuid, tenant_id: uuid, cerrado_por: uuidNulo, causa: { enum: ['ADMINISTRADOR', 'TICKET_CERRADO'] } })),
  declararEventoPlataforma(EVENTOS_SEG.soporteExpirado, 1, objeto({ acceso_id: uuid, tenant_id: uuid, estado_anterior: { enum: ['PENDIENTE', 'APROBADO'] } })),
];

export function registrarEsquemasSeg(validator: Pick<InMemoryEventSchemaValidator, 'register'>): void {
  registrarDeclaraciones(validator, DECLARACIONES_SEG);
}
