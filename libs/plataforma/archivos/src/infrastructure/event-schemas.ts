import { declararEventoPlataforma, registrarDeclaraciones, type DeclaracionEvento } from '@vitrina/plataforma/kernel';
import type { InMemoryEventSchemaValidator } from '@vitrina/plataforma/kernel-infra';
import { CODIGOS_CATEGORIA } from '../domain/categoria.js';
import { EVENTOS_ARC, VERSION_ESQUEMA_ARC } from '../domain/eventos-arc.js';

// Ajv en modo estricto: sin `format` ni uniones de tipos en `type` (mismo criterio que cfg, org, seg, idn y per).
const uuid = { type: 'string', pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' };
const hashSha256 = { type: 'string', pattern: '^[0-9a-f]{64}$' };
const entidadTipo = { type: 'string', pattern: '^[A-Z][A-Z0-9_]{1,39}$' };
const entidadId = { type: 'string', minLength: 1, maxLength: 80 };
/** Largo máximo de los textos cortos de los eventos; el antivirus recorta la firma a este largo. */
export const LARGO_MAXIMO_TEXTO_CORTO = 100;
const textoCorto = { type: 'string', minLength: 1, maxLength: LARGO_MAXIMO_TEXTO_CORTO };
const enteroPositivo = { type: 'integer', minimum: 1 };

const objeto = (properties: Record<string, object>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

/** La versión 1 tal como quedó publicada en `esquemas-registrados.json` (spec 72): sin `CMS_IMAGEN`. No se edita. */
const VERSION_ESQUEMA_ARC_INICIAL = 1;
const CATEGORIAS_VERSION_INICIAL = [
  'IMAGEN',
  'DOCUMENTO',
  'CPE_XML',
  'EVIDENCIA',
  'ADJUNTO_SOPORTE',
  'LOGO',
  'CPE_PDF',
  'CMS_LOGO',
  'CMS_FAVICON',
  'DOCUMENTO_IDENTIDAD',
  'COMPILADO_ARCO',
];

/** Los cuatro eventos de archivos en una versión. `additionalProperties: false` impide que entre el nombre original. */
function declaracionesEn(version: number, categorias: readonly string[]): DeclaracionEvento[] {
  const referencia = {
    archivo_id: uuid,
    categoria: { type: 'string', enum: [...categorias] },
    entidad_tipo: entidadTipo,
    entidad_id: entidadId,
  };
  const versionAnalizada = { ...referencia, version: enteroPositivo, hash_sha256: hashSha256, bytes: enteroPositivo, mime_real: textoCorto };
  return [
    declararEventoPlataforma(EVENTOS_ARC.disponible, version, objeto(versionAnalizada)),
    declararEventoPlataforma(EVENTOS_ARC.enCuarentena, version, objeto({ ...referencia, version: enteroPositivo, firma: textoCorto })),
    declararEventoPlataforma(EVENTOS_ARC.versionCreada, version, objeto(versionAnalizada)),
    declararEventoPlataforma(EVENTOS_ARC.versionVigenteCambiada, version, objeto({ ...referencia, version_anterior: enteroPositivo, version_vigente: enteroPositivo })),
  ];
}

/** La versión inicial se conserva para validar los eventos ya publicados con ella; ARC publica en `VERSION_ESQUEMA_ARC`. */
export const DECLARACIONES_ARC: readonly DeclaracionEvento[] = [
  ...declaracionesEn(VERSION_ESQUEMA_ARC_INICIAL, CATEGORIAS_VERSION_INICIAL),
  ...declaracionesEn(VERSION_ESQUEMA_ARC, CODIGOS_CATEGORIA),
];

export function registrarEsquemasArc(validador: Pick<InMemoryEventSchemaValidator, 'register'>): void {
  registrarDeclaraciones(validador, DECLARACIONES_ARC);
}
