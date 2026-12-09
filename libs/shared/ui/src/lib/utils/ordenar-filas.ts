export type DireccionOrden = 'asc' | 'desc';

/** Lo que se compara de una celda: el valor de la fila o el de `ColumnaTabla.valorOrden`. */
export type ValorOrden = string | number | boolean | Date | null | undefined;

/** Las celdas sin dato se pintan vacías o con raya: siempre van al final, en los dos sentidos. */
const TEXTOS_SIN_DATO = new Set(['', '—', '-']);
const COMPARADOR_TEXTO = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });
const ANIO_BASE_DOS_CIFRAS = 2000;
const HORAS_MEDIO_DIA = 12;

/** Como se pintan en Perú: `8/12/26`, `08/12/2026`, `08/12/26 14:05`, `8/12/26, 2:05 p. m.` (día primero). */
const FECHA_DIA_MES_ANIO = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(?:([ap])\.?\s?m\.?)?)?$/i;
const FECHA_ISO = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
/** Montos y cantidades con moneda o porcentaje: `S/ 1 416,00`, `US$ 1,234.50`, `40,5`, `12 %`. */
const PREFIJO_MONEDA = /^(?:S\/|US\$|USD|PEN|\$|€)\s*/;
const SUFIJO_PORCENTAJE = /\s*%$/;
/** `\s` incluye el espacio duro y el angosto que pone Intl como separador de miles. */
const NUMERO_CON_SEPARADORES = /^-?\d[\d\s.,]*$/;
const MILES_CON_COMA = /^-?\d{1,3}(?:,\d{3})+$/;
const ESPACIOS = /\s/g;

type ClaveOrden = { tipo: 'vacio' } | { tipo: 'numero'; numero: number; texto: string } | { tipo: 'texto'; texto: string };

/** Copia ordenada de las filas; el orden es estable y las celdas sin dato quedan al final. */
export function ordenarFilas<Fila>(filas: readonly Fila[], valorDe: (fila: Fila) => unknown, direccion: DireccionOrden): Fila[] {
  const sentido = direccion === 'asc' ? 1 : -1;
  return filas
    .map((fila) => ({ fila, clave: claveDeOrden(valorDe(fila)) }))
    .sort((primera, segunda) => compararClaves(primera.clave, segunda.clave, sentido))
    .map(({ fila }) => fila);
}

function compararClaves(primera: ClaveOrden, segunda: ClaveOrden, sentido: number): number {
  if (primera.tipo === 'vacio' || segunda.tipo === 'vacio') return Number(primera.tipo === 'vacio') - Number(segunda.tipo === 'vacio');
  if (primera.tipo === 'numero' && segunda.tipo === 'numero') return (primera.numero - segunda.numero) * sentido;
  return COMPARADOR_TEXTO.compare(primera.texto, segunda.texto) * sentido;
}

function claveDeOrden(valor: unknown): ClaveOrden {
  if (valor === null || valor === undefined) return { tipo: 'vacio' };
  if (typeof valor === 'number') return Number.isNaN(valor) ? { tipo: 'vacio' } : { tipo: 'numero', numero: valor, texto: String(valor) };
  if (typeof valor === 'boolean') return { tipo: 'numero', numero: Number(valor), texto: String(valor) };
  if (valor instanceof Date) return { tipo: 'numero', numero: valor.getTime(), texto: valor.toISOString() };
  return claveDeTexto(String(valor).trim());
}

function claveDeTexto(texto: string): ClaveOrden {
  if (TEXTOS_SIN_DATO.has(texto)) return { tipo: 'vacio' };
  const numero = instanteDeFecha(texto) ?? numeroDeTexto(texto);
  return numero === null ? { tipo: 'texto', texto } : { tipo: 'numero', numero, texto };
}

function instanteDeFecha(texto: string): number | null {
  if (FECHA_ISO.test(texto)) return Date.parse(texto);
  const partes = FECHA_DIA_MES_ANIO.exec(texto);
  if (!partes) return null;
  const [, dia, mes, anio, hora = '0', minuto = '0', segundo = '0', meridiano] = partes;
  const anioCompleto = anio.length === 2 ? ANIO_BASE_DOS_CIFRAS + Number(anio) : Number(anio);
  return Date.UTC(anioCompleto, Number(mes) - 1, Number(dia), horaDelDia(Number(hora), meridiano), Number(minuto), Number(segundo));
}

/** `p. m.` suma 12 salvo a las 12; `a. m.` convierte las 12 en 0. */
function horaDelDia(hora: number, meridiano: string | undefined): number {
  if (!meridiano) return hora;
  const esTarde = meridiano.toLowerCase() === 'p';
  return (hora % HORAS_MEDIO_DIA) + (esTarde ? HORAS_MEDIO_DIA : 0);
}

/**
 * Con coma y punto, el último es el decimal. Solo con coma: `1,234` y `1,234,567` son miles (Intl es-PE),
 * `40,5` o `1416,00` es decimal (formato de comprobantes). Los espacios son separador de miles.
 */
function numeroDeTexto(texto: string): number | null {
  const sinAdornos = texto.replace(PREFIJO_MONEDA, '').replace(SUFIJO_PORCENTAJE, '');
  if (!NUMERO_CON_SEPARADORES.test(sinAdornos)) return null;
  const compacto = sinAdornos.replace(ESPACIOS, '');
  const ultimaComa = compacto.lastIndexOf(',');
  const ultimoPunto = compacto.lastIndexOf('.');
  let normalizado: string;
  if (ultimaComa >= 0 && ultimoPunto >= 0) {
    const separadorMiles = ultimaComa > ultimoPunto ? '.' : ',';
    normalizado = compacto.replaceAll(separadorMiles, '').replace(',', '.');
  } else if (ultimaComa >= 0) {
    normalizado = MILES_CON_COMA.test(compacto) ? compacto.replaceAll(',', '') : compacto.replace(',', '.');
  } else {
    normalizado = compacto;
  }
  const numero = Number(normalizado);
  return Number.isFinite(numero) && normalizado !== '' ? numero : null;
}
