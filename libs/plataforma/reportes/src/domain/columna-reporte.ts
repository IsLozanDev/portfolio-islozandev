import { leerIdentificador, leerTexto, leerUnoDe, LONGITUD_MAXIMA_ETIQUETA, type Detalles } from './lectura-json.js';

export const TIPOS_COLUMNA = ['TEXTO', 'NUMERO', 'MONEDA', 'FECHA', 'FECHA_HORA', 'BOOLEANO'] as const;
export type TipoColumna = (typeof TIPOS_COLUMNA)[number];

export const TOTALES_COLUMNA = ['SUMA'] as const;
export type TotalColumna = (typeof TOTALES_COLUMNA)[number];

const TIPOS_CON_TOTAL: readonly TipoColumna[] = ['NUMERO', 'MONEDA'];

export interface ColumnaReporte {
  nombre: string;
  etiqueta: string;
  tipo: TipoColumna;
  total?: TotalColumna;
}

/** Las columnas que llevan total: se calcula sobre todo el filtro, no sobre la página. */
export function columnasConTotal(definicion: { columnas: readonly ColumnaReporte[] }): ColumnaReporte[] {
  return definicion.columnas.filter((columna) => columna.total !== undefined);
}

/** Con las claves siempre en el mismo orden: la huella de la definición depende de él. */
export function leerColumna(entrada: Record<string, unknown>, ruta: string, detalles: Detalles): ColumnaReporte {
  const columna: ColumnaReporte = {
    nombre: leerIdentificador(entrada.nombre, `${ruta}.nombre`, detalles),
    etiqueta: leerTexto(entrada.etiqueta, `${ruta}.etiqueta`, LONGITUD_MAXIMA_ETIQUETA, detalles),
    tipo: leerUnoDe(entrada.tipo, TIPOS_COLUMNA, `${ruta}.tipo`, detalles),
  };
  if (entrada.total === undefined) return columna;
  const total = leerUnoDe(entrada.total, TOTALES_COLUMNA, `${ruta}.total`, detalles);
  if (!TIPOS_CON_TOTAL.includes(columna.tipo)) detalles.push(`${ruta}.total: solo las columnas ${TIPOS_CON_TOTAL.join(' y ')} llevan total`);
  return { ...columna, total };
}
