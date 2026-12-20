import { declararEventoPlataforma, registrarDeclaraciones, type DeclaracionEvento } from '@vitrina/plataforma/kernel';
import type { InMemoryEventSchemaValidator } from '@vitrina/plataforma/kernel-infra';
import { TIPOS_DOMINIO } from '../domain/dominio.js';
import { EVENTOS_CMS, VERSION_ESQUEMA_CMS } from '../domain/eventos-cms.js';

// Ajv en modo estricto: sin `format` ni uniones de tipos en `type` (mismo criterio que arc, cfg y org).
const uuid = { type: 'string', pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' };
const productoCodigo = { type: 'string', minLength: 1, maxLength: 10 };
const host = { type: 'string', minLength: 1, maxLength: 253 };
const subdominio = { type: 'string', minLength: 3, maxLength: 40 };
const slug = { type: 'string', minLength: 1, maxLength: 80 };
const uuidONulo = { anyOf: [uuid, { type: 'null' }] };
const slugONulo = { anyOf: [slug, { type: 'null' }] };

const objeto = (properties: Record<string, object>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

const dominioCambiado = objeto({
  dominio_id: uuid,
  sitio_id: uuid,
  producto_codigo: productoCodigo,
  host,
  tipo: { type: 'string', enum: [...TIPOS_DOMINIO] },
});

/** Esquemas de los eventos del CMS: solo ids, producto, host y slug, sin datos personales. */
export const DECLARACIONES_CMS: readonly DeclaracionEvento[] = [
  declararEventoPlataforma(EVENTOS_CMS.sitioCreado, VERSION_ESQUEMA_CMS, objeto({ sitio_id: uuid, producto_codigo: productoCodigo, subdominio, host })),
  declararEventoPlataforma(EVENTOS_CMS.marcaActualizada, VERSION_ESQUEMA_CMS, objeto({ sitio_id: uuid, producto_codigo: productoCodigo })),
  declararEventoPlataforma(EVENTOS_CMS.marcoActualizado, VERSION_ESQUEMA_CMS, objeto({ sitio_id: uuid, producto_codigo: productoCodigo })),
  declararEventoPlataforma(EVENTOS_CMS.dominioRegistrado, VERSION_ESQUEMA_CMS, dominioCambiado),
  declararEventoPlataforma(EVENTOS_CMS.dominioActivado, VERSION_ESQUEMA_CMS, dominioCambiado),
  declararEventoPlataforma(EVENTOS_CMS.dominioFallido, VERSION_ESQUEMA_CMS, dominioCambiado),
  declararEventoPlataforma(EVENTOS_CMS.dominioRetirado, VERSION_ESQUEMA_CMS, dominioCambiado),
  declararEventoPlataforma(
    EVENTOS_CMS.paginaPublicada,
    VERSION_ESQUEMA_CMS,
    objeto({ pagina_id: uuid, sitio_id: uuid, producto_codigo: productoCodigo, slug, version: { type: 'integer', minimum: 1 }, es_portada: { type: 'boolean' } }),
  ),
  declararEventoPlataforma(EVENTOS_CMS.paginaDespublicada, VERSION_ESQUEMA_CMS, objeto({ pagina_id: uuid, sitio_id: uuid, producto_codigo: productoCodigo, slug })),
  declararEventoPlataforma(
    EVENTOS_CMS.portadaCambiada,
    VERSION_ESQUEMA_CMS,
    objeto({ sitio_id: uuid, producto_codigo: productoCodigo, pagina_id: uuid, slug, pagina_anterior_id: uuidONulo, slug_anterior: slugONulo }),
  ),
];

export function registrarEsquemasCms(validador: Pick<InMemoryEventSchemaValidator, 'register'>): void {
  registrarDeclaraciones(validador, DECLARACIONES_CMS);
}
