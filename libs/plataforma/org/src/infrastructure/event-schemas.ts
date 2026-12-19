import { declararEventoPlataforma, registrarDeclaraciones, type DeclaracionEvento } from '@vitrina/plataforma/kernel';
import type { InMemoryEventSchemaValidator } from '@vitrina/plataforma/kernel-infra';

// Ajv en modo estricto: sin `format` (no carga ajv-formats) ni uniones de tipos en `type`.
const texto = { type: 'string' };
const nulo = { type: 'null' };
const textoNulo = { anyOf: [texto, nulo] };
const uuid = { type: 'string', pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' };
const uuidNulo = { anyOf: [uuid, nulo] };
const enteroNulo = { anyOf: [{ type: 'integer', minimum: 1 }, nulo] };
const estadoTenant = { enum: ['PRUEBA', 'ACTIVO', 'SUSPENDIDO', 'BAJA'] };
const productoCodigo = { enum: ['REST', 'PSI', 'COL', 'LIB', 'GYM', 'CLI', 'DOC', 'ECO', 'LEX'] };
const fecha = { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' };

const objeto = (properties: Record<string, object>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

const cambioEstado = objeto({ estado_anterior: estadoTenant, motivo: texto, fecha_efectiva: texto });
const empresa = objeto({
  ruc: { type: 'string', pattern: '^\\d{11}$' },
  razon_social: texto,
  nombre_comercial: textoNulo,
  logo_archivo_id: uuidNulo,
});
const sucursal = objeto({
  empresa_id: uuid,
  codigo: texto,
  nombre: texto,
  es_principal: { type: 'boolean' },
  codigo_establecimiento_sunat: textoNulo,
});
const unidad = objeto({ empresa_id: uuid, sucursal_id: uuidNulo, tipo: texto, codigo: texto });

/** Esquemas de los eventos de org, todos en schema_version 1. */
export const DECLARACIONES_ORG: readonly DeclaracionEvento[] = [
  declararEventoPlataforma('tenant.creado', 1, objeto({ codigo: texto, nombre: texto, estado: estadoTenant })),
  declararEventoPlataforma('tenant.suspendido', 1, cambioEstado),
  declararEventoPlataforma('tenant.reactivado', 1, cambioEstado),
  declararEventoPlataforma('tenant.dado_de_baja', 1, cambioEstado),
  declararEventoPlataforma('suscripcion.cambiada', 1, objeto({
    producto_codigo: productoCodigo,
    plan: { enum: ['BASICO', 'PRO', 'EMPRESA'] },
    estado: { enum: ['PRUEBA', 'ACTIVA', 'VENCIDA', 'CANCELADA'] },
    limite_sucursales: enteroNulo,
    limite_usuarios: enteroNulo,
    vigente_hasta: textoNulo,
    nueva: { type: 'boolean' },
  })),
  declararEventoPlataforma('suscripcion.por_vencer', 1, objeto({ producto_codigo: productoCodigo, vigente_hasta: fecha, dias_antes: { enum: [7, 3, 1] } })),
  declararEventoPlataforma('suscripcion.vencida', 1, objeto({
    producto_codigo: productoCodigo,
    vigente_hasta: fecha,
    estado_anterior: { enum: ['PRUEBA', 'ACTIVA'] },
  })),
  declararEventoPlataforma('empresa.creada', 1, empresa),
  declararEventoPlataforma('empresa.actualizada', 1, empresa),
  declararEventoPlataforma('sucursal.creada', 1, sucursal),
  declararEventoPlataforma('sucursal.actualizada', 1, sucursal),
  declararEventoPlataforma('sucursal.inactivada', 1, sucursal),
  declararEventoPlataforma('unidad.creada', 1, unidad),
  declararEventoPlataforma('unidad.actualizada', 1, unidad),
  declararEventoPlataforma('unidad.inactivada', 1, unidad),
];

export function registrarEsquemasOrg(validator: Pick<InMemoryEventSchemaValidator, 'register'>): void {
  registrarDeclaraciones(validator, DECLARACIONES_ORG);
}
