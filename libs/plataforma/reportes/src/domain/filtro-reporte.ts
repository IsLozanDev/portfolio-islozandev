import { FiltroInvalidoError } from './errores.js';
import { esObjeto, leerBooleano, leerIdentificador, leerTexto, leerUnoDe, LONGITUD_MAXIMA_ETIQUETA, type Detalles } from './lectura-json.js';

export const TIPOS_FILTRO = ['FECHA', 'TEXTO', 'NUMERO', 'BOOLEANO', 'LISTA'] as const;
export type TipoFiltro = (typeof TIPOS_FILTRO)[number];

export const LONGITUD_MAXIMA_TEXTO_FILTRO = 200;
const LONGITUD_MAXIMA_OPCION = 100;
const FECHA_ISO = /^\d{4}-\d{2}-\d{2}$/;
export const LONGITUD_FECHA_ISO = 10;
const MILISEGUNDOS_POR_DIA = 86_400_000;

/** Se filtra por la columna de la vista con el mismo nombre. LISTA compara por igualdad contra `opciones`. */
export interface FiltroReporte {
  nombre: string;
  etiqueta: string;
  tipo: TipoFiltro;
  obligatorio: boolean;
  opciones?: string[];
}

export type ValorIgualdad = string | number | boolean;

/** Lo que el motor agrega a la consulta. Las fechas van como `desde <= columna < hastaExclusivo`. */
export type CondicionFiltro =
  | { tipo: 'RANGO_FECHA'; columna: string; desde: string; hastaExclusivo: string }
  | { tipo: 'IGUAL'; columna: string; valor: ValorIgualdad };

/** Con las claves siempre en el mismo orden: la huella de la definición depende de él. */
export function leerFiltro(entrada: Record<string, unknown>, ruta: string, detalles: Detalles): FiltroReporte {
  const filtro: FiltroReporte = {
    nombre: leerIdentificador(entrada.nombre, `${ruta}.nombre`, detalles),
    etiqueta: leerTexto(entrada.etiqueta, `${ruta}.etiqueta`, LONGITUD_MAXIMA_ETIQUETA, detalles),
    tipo: leerUnoDe(entrada.tipo, TIPOS_FILTRO, `${ruta}.tipo`, detalles),
    obligatorio: leerBooleano(entrada.obligatorio, `${ruta}.obligatorio`, detalles),
  };
  if (filtro.tipo !== 'LISTA') {
    if (entrada.opciones !== undefined) detalles.push(`${ruta}.opciones: solo un filtro LISTA lleva opciones`);
    return filtro;
  }
  return { ...filtro, opciones: leerOpciones(entrada.opciones, `${ruta}.opciones`, detalles) };
}

function leerOpciones(valor: unknown, ruta: string, detalles: Detalles): string[] {
  const opciones = Array.isArray(valor) ? valor : [];
  const validas = opciones.length > 0 && opciones.every((opcion) => typeof opcion === 'string' && opcion.length > 0 && opcion.length <= LONGITUD_MAXIMA_OPCION);
  if (validas && new Set(opciones).size === opciones.length) return opciones as string[];
  detalles.push(`${ruta}: un filtro LISTA lleva al menos una opción, sin repetir, de 1 a ${LONGITUD_MAXIMA_OPCION} caracteres`);
  return [];
}

/**
 * Valores del cuerpo de la ejecución → condiciones tipadas. FiltroInvalidoError con el nombre del filtro si falta un
 * obligatorio, si el filtro no está declarado o si el valor no es de su tipo.
 */
export function interpretarFiltros(definicion: { filtros: readonly FiltroReporte[] }, valores: Readonly<Record<string, unknown>>): CondicionFiltro[] {
  const declarados = new Map(definicion.filtros.map((filtro) => [filtro.nombre, filtro]));
  const noDeclarado = Object.keys(valores).find((nombre) => !declarados.has(nombre));
  if (noDeclarado !== undefined) throw new FiltroInvalidoError(noDeclarado, 'no está declarado en el reporte');

  const condiciones: CondicionFiltro[] = [];
  for (const filtro of definicion.filtros) {
    const valor = valores[filtro.nombre];
    if (valor === undefined || valor === null) {
      if (filtro.obligatorio) throw new FiltroInvalidoError(filtro.nombre, 'es obligatorio');
      continue;
    }
    condiciones.push(condicionDe(filtro, valor));
  }
  return condiciones;
}

function condicionDe(filtro: FiltroReporte, valor: unknown): CondicionFiltro {
  const columna = filtro.nombre;
  switch (filtro.tipo) {
    case 'FECHA':
      return { tipo: 'RANGO_FECHA', columna, ...rangoDe(filtro.nombre, valor) };
    case 'TEXTO':
      if (typeof valor === 'string' && valor.length > 0 && valor.length <= LONGITUD_MAXIMA_TEXTO_FILTRO) return { tipo: 'IGUAL', columna, valor };
      throw new FiltroInvalidoError(filtro.nombre, `debe ser un texto de 1 a ${LONGITUD_MAXIMA_TEXTO_FILTRO} caracteres`);
    case 'NUMERO':
      if (typeof valor === 'number' && Number.isFinite(valor)) return { tipo: 'IGUAL', columna, valor };
      throw new FiltroInvalidoError(filtro.nombre, 'debe ser un número');
    case 'BOOLEANO':
      if (typeof valor === 'boolean') return { tipo: 'IGUAL', columna, valor };
      throw new FiltroInvalidoError(filtro.nombre, 'debe ser true o false');
    case 'LISTA':
      if (typeof valor === 'string' && filtro.opciones?.includes(valor)) return { tipo: 'IGUAL', columna, valor };
      throw new FiltroInvalidoError(filtro.nombre, `debe ser uno de ${filtro.opciones?.join(', ')}`);
  }
}

/** `{ desde, hasta }` en AAAA-MM-DD, los dos incluidos y en orden. */
function rangoDe(nombre: string, valor: unknown): { desde: string; hastaExclusivo: string } {
  const motivo = 'debe ser { desde, hasta } con fechas AAAA-MM-DD en orden';
  if (!esObjeto(valor)) throw new FiltroInvalidoError(nombre, motivo);
  const desde = fechaValida(valor.desde);
  const hasta = fechaValida(valor.hasta);
  if (desde === null || hasta === null || desde > hasta) throw new FiltroInvalidoError(nombre, motivo);
  return { desde: aTexto(desde), hastaExclusivo: aTexto(new Date(hasta.getTime() + MILISEGUNDOS_POR_DIA)) };
}

/** null si no es una fecha AAAA-MM-DD que exista (2026-02-30 no). */
function fechaValida(valor: unknown): Date | null {
  if (typeof valor !== 'string' || !FECHA_ISO.test(valor)) return null;
  const fecha = new Date(`${valor}T00:00:00Z`);
  return !Number.isNaN(fecha.getTime()) && aTexto(fecha) === valor ? fecha : null;
}

function aTexto(fecha: Date): string {
  return fecha.toISOString().slice(0, LONGITUD_FECHA_ISO);
}
