import type { ColumnaTabla } from '@vitrina/shared/ui';
import { MENSAJES_DATOS_APORTE, SIN_DATO, textoRegistrosAnidados } from '../models/mensajes-arco';
import { etiquetaDeCampo } from './etiqueta-campo';
import { formatearDia, formatearFechaHora } from './formato-arco';

/** El aportante `AUD` marca así que recortó los accesos al tope del spec 65. */
const CLAVE_TRUNCADO = 'truncado';
const PATRON_INSTANTE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const PATRON_DIA = /^\d{4}-\d{2}-\d{2}$/;
const SEPARADOR_LISTA = ', ';
const SEPARADOR_CAMPOS = ' · ';

export type FilaAporte = Record<string, string>;

export interface CampoAporte {
  clave: string;
  etiqueta: string;
  valor: string;
}

export type BloqueAporte =
  | { tipo: 'tabla'; clave: string; etiqueta: string; columnas: ColumnaTabla<FilaAporte>[]; filas: FilaAporte[] }
  | { tipo: 'vacia'; clave: string; etiqueta: string }
  | { tipo: 'grupo'; clave: string; etiqueta: string; datos: Record<string, unknown> };

/** Lo que se pinta de un aporte: campos sueltos, y después tablas, listas vacías y objetos anidados, en su orden. */
export interface VistaAporte {
  campos: CampoAporte[];
  bloques: BloqueAporte[];
  truncado: boolean;
}

type Objeto = Record<string, unknown>;

function esObjeto(valor: unknown): valor is Objeto {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor);
}

function textoDeCadena(texto: string): string {
  if (PATRON_INSTANTE.test(texto)) {
    const instante = new Date(texto);
    return Number.isNaN(instante.getTime()) ? texto : formatearFechaHora(instante);
  }
  return PATRON_DIA.test(texto) ? formatearDia(texto) : texto;
}

/** Un valor cualquiera como texto legible: nunca JSON crudo. Las fechas ISO salen en hora de Perú. */
export function textoDeValor(valor: unknown): string {
  if (valor === null || valor === undefined || valor === '') return SIN_DATO;
  if (typeof valor === 'boolean') return valor ? MENSAJES_DATOS_APORTE.si : MENSAJES_DATOS_APORTE.no;
  if (typeof valor === 'string') return textoDeCadena(valor);
  if (Array.isArray(valor)) return textoDeLista(valor);
  if (esObjeto(valor)) return textoDeObjeto(valor);
  return String(valor);
}

function textoDeLista(lista: readonly unknown[]): string {
  if (lista.length === 0) return MENSAJES_DATOS_APORTE.sinRegistros;
  if (lista.some(esObjeto)) return textoRegistrosAnidados(lista.length);
  return lista.map(textoDeValor).join(SEPARADOR_LISTA);
}

function textoDeObjeto(objeto: Objeto): string {
  return Object.entries(objeto)
    .map(([clave, valor]) => `${etiquetaDeCampo(clave)}: ${textoDeValor(valor)}`)
    .join(SEPARADOR_CAMPOS);
}

/** Una columna por clave, en el orden en que aparecen; en celular, la primera es el título y el resto, detalle. */
function columnasDe(filas: readonly Objeto[]): ColumnaTabla<FilaAporte>[] {
  const claves = [...new Set(filas.flatMap((fila) => Object.keys(fila)))];
  return claves.map((clave, indice) => ({ clave, titulo: etiquetaDeCampo(clave), movil: indice === 0 ? 'titulo' : 'detalle' }));
}

function filaDe(objeto: Objeto, columnas: readonly ColumnaTabla<FilaAporte>[]): FilaAporte {
  return Object.fromEntries(columnas.map(({ clave }) => [clave, textoDeValor(objeto[clave])]));
}

function bloqueDeLista(clave: string, lista: readonly unknown[]): BloqueAporte | null {
  const etiqueta = etiquetaDeCampo(clave);
  if (lista.length === 0) return { tipo: 'vacia', clave, etiqueta };
  if (!lista.every(esObjeto)) return null;
  const columnas = columnasDe(lista);
  return { tipo: 'tabla', clave, etiqueta, columnas, filas: lista.map((objeto) => filaDe(objeto, columnas)) };
}

/** Renderizador genérico (spec 67): sirve igual para `PER`, `AUD` y los aportantes de productos que lleguen. */
export function vistaDeAporte(datos: Objeto): VistaAporte {
  const vista: VistaAporte = { campos: [], bloques: [], truncado: datos[CLAVE_TRUNCADO] === true };
  for (const [clave, valor] of Object.entries(datos)) {
    if (clave === CLAVE_TRUNCADO && typeof valor === 'boolean') continue;
    const bloque = bloqueDe(clave, valor);
    if (bloque) vista.bloques.push(bloque);
    else vista.campos.push({ clave, etiqueta: etiquetaDeCampo(clave), valor: textoDeValor(valor) });
  }
  return vista;
}

function bloqueDe(clave: string, valor: unknown): BloqueAporte | null {
  if (Array.isArray(valor)) return bloqueDeLista(clave, valor);
  if (esObjeto(valor)) return { tipo: 'grupo', clave, etiqueta: etiquetaDeCampo(clave), datos: valor };
  return null;
}
