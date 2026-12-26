import { readFile } from 'node:fs/promises';
import type { Plantilla, VariableDeclarada } from '../../src/domain/plantilla.js';

const RUTA_SEMILLA = new URL('../../../../../db/01s_not_avisos_plataforma.sql', import.meta.url);
const RUTA_NOMBRES = new URL('../../../../../db/02b_not_plantilla_personalizable.sql', import.meta.url);
const RUTA_SEMILLA_FE = new URL('../../../../../db/02g_not_aviso_envio_por_vencer.sql', import.meta.url);
const RUTA_SEMILLA_RESUMEN_BAJA = new URL('../../../../../db/02k_not_aviso_resumen_baja.sql', import.meta.url);
const RUTA_SEMILLA_INCIDENTES = new URL('../../../../../db/02o_aud_incidentes.sql', import.meta.url);
const RUTA_SEMILLA_ARCO = new URL('../../../../../db/02q_aud_arco.sql', import.meta.url);
const RUTA_SEMILLA_ATENCION_ARCO = new URL('../../../../../db/02s_aud_arco_atencion.sql', import.meta.url);
const RUTA_SEMILLA_CANCELACION_ARCO = new URL('../../../../../db/02x_aud_arco_cancelacion.sql', import.meta.url);
/** Cada rama del CASE que siembra el nombre: código y nombre. */
const NOMBRE = /WHEN '([A-Z_]+)'\s+THEN '([^']+)'/g;
/** Van a la operación o con un texto de cumplimiento: el tenant no los personaliza. */
const NO_PERSONALIZABLES: ReadonlySet<string> = new Set([
  'INTEGRIDAD_ROTA',
  'INCIDENTE_REGISTRADO',
  'INCIDENTE_POR_VENCER',
  'ARCO_CONSTANCIA',
  'ARCO_POR_VENCER',
  'ARCO_RESPUESTA',
  'ARCO_IMPROCEDENTE',
  'ARCO_PRORROGA',
  'ARCO_CANCELACION_EJECUTADA',
]);
/** Cada fila del INSERT: id, NULL, código, canal, idioma, versión, asunto, cuerpo y variables (sin comillas simples dentro). */
const FILA = /'(44000000-[0-9a-f-]+)', NULL, '([A-Z_]+)', 'CORREO', 'es', 1,\s*'([^']*)',\s*'([^']*)',\s*'([^']*)'/g;
/** Las de 02g, 02k, 02o, 02q, 02s y 02x ya traen el nombre en el INSERT: id, NULL, código, nombre, canal, idioma, versión, asunto, cuerpo y variables. */
const FILA_CON_NOMBRE = /'((?:5[56]|6[3458])000000-[0-9a-f-]+)', NULL, '([A-Z_]+)', '([^']+)', 'CORREO', 'es', 1,\s*'([^']*)',\s*'([^']*)',\s*'([^']*)'/g;
const CREADA = new Date('2026-11-24T00:00:00.000Z');

interface FilaSemilla {
  id: string;
  codigo: string;
  nombre: string;
  asunto: string;
  cuerpo: string;
  variables: string;
}

/**
 * Las plantillas base de los avisos tal como las siembran db/01s_not_avisos_plataforma.sql (con los nombres de
 * 02b_not_plantilla_personalizable.sql), db/02g_not_aviso_envio_por_vencer.sql (spec 56) y
 * db/02k_not_aviso_resumen_baja.sql (spec 55), db/02o_aud_incidentes.sql (spec 63), db/02q_aud_arco.sql (spec 64) y
 * db/02s_aud_arco_atencion.sql (spec 65) y db/02x_aud_arco_cancelacion.sql (spec 68).
 */
export async function plantillasDeLaSemilla(): Promise<Plantilla[]> {
  const sql = await readFile(RUTA_SEMILLA, 'utf8');
  const nombres = new Map([...(await readFile(RUTA_NOMBRES, 'utf8')).matchAll(NOMBRE)].map(([, codigo, nombre]) => [codigo, nombre]));
  const deAvisos: FilaSemilla[] = [...sql.matchAll(FILA)].map(([, id, codigo, asunto, cuerpo, variables]) => ({
    id,
    codigo,
    nombre: nombres.get(codigo) ?? codigo,
    asunto,
    cuerpo,
    variables,
  }));
  const semillasConNombre = (await Promise.all([RUTA_SEMILLA_FE, RUTA_SEMILLA_RESUMEN_BAJA, RUTA_SEMILLA_INCIDENTES, RUTA_SEMILLA_ARCO, RUTA_SEMILLA_ATENCION_ARCO, RUTA_SEMILLA_CANCELACION_ARCO].map((ruta) => readFile(ruta, 'utf8')))).join('');
  const conNombre: FilaSemilla[] = [...semillasConNombre.matchAll(FILA_CON_NOMBRE)].map(
    ([, id, codigo, nombre, asunto, cuerpo, variables]) => ({ id, codigo, nombre, asunto, cuerpo, variables }),
  );
  return [...deAvisos, ...conNombre].map(({ id, codigo, nombre, asunto, cuerpo, variables }) => ({
    id,
    tenantId: null,
    codigo,
    nombre,
    canal: 'CORREO',
    idioma: 'es',
    version: 1,
    asunto,
    cuerpo,
    variables: JSON.parse(variables) as VariableDeclarada[],
    plantillaBaseId: null,
    activa: true,
    personalizable: !NO_PERSONALIZABLES.has(codigo),
    creadoPor: null,
    creadoEn: CREADA,
  }));
}
