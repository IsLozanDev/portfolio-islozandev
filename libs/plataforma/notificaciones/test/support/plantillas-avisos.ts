import { readFile } from 'node:fs/promises';
import type { Plantilla, VariableDeclarada } from '../../src/domain/plantilla.js';

const RUTA_SEMILLA = new URL('../../../../../db/01s_not_avisos_plataforma.sql', import.meta.url);
const RUTA_NOMBRES = new URL('../../../../../db/02b_not_plantilla_personalizable.sql', import.meta.url);
const RUTA_SEMILLA_FE = new URL('../../../../../db/02g_not_aviso_envio_por_vencer.sql', import.meta.url);
const RUTA_SEMILLA_RESUMEN_BAJA = new URL('../../../../../db/02k_not_aviso_resumen_baja.sql', import.meta.url);
/** Cada rama del CASE que siembra el nombre: código y nombre. */
const NOMBRE = /WHEN '([A-Z_]+)'\s+THEN '([^']+)'/g;
const NO_PERSONALIZABLE = 'INTEGRIDAD_ROTA';
/** Cada fila del INSERT: id, NULL, código, canal, idioma, versión, asunto, cuerpo y variables (sin comillas simples dentro). */
const FILA = /'(44000000-[0-9a-f-]+)', NULL, '([A-Z_]+)', 'CORREO', 'es', 1,\s*'([^']*)',\s*'([^']*)',\s*'([^']*)'/g;
/** Las de 02g y 02k ya traen el nombre en el INSERT: id, NULL, código, nombre, canal, idioma, versión, asunto, cuerpo y variables. */
const FILA_CON_NOMBRE = /'(5[56]000000-[0-9a-f-]+)', NULL, '([A-Z_]+)', '([^']+)', 'CORREO', 'es', 1,\s*'([^']*)',\s*'([^']*)',\s*'([^']*)'/g;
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
 * db/02k_not_aviso_resumen_baja.sql (spec 55).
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
  const semillasFe = (await readFile(RUTA_SEMILLA_FE, 'utf8')) + (await readFile(RUTA_SEMILLA_RESUMEN_BAJA, 'utf8'));
  const deFe: FilaSemilla[] = [...semillasFe.matchAll(FILA_CON_NOMBRE)].map(
    ([, id, codigo, nombre, asunto, cuerpo, variables]) => ({ id, codigo, nombre, asunto, cuerpo, variables }),
  );
  return [...deAvisos, ...deFe].map(({ id, codigo, nombre, asunto, cuerpo, variables }) => ({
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
    personalizable: codigo !== NO_PERSONALIZABLE,
    creadoPor: null,
    creadoEn: CREADA,
  }));
}
