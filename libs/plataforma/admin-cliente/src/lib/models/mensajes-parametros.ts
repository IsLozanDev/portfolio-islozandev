import type { AlcanceParametro, OrigenValor, TipoParametro } from './parametro';

/** Textos de parámetros en admin (TR-RF-031 y TR-RF-033, spec 61), en español de Perú. */
export const ETIQUETAS_TIPO_PARAMETRO: Readonly<Record<TipoParametro, string>> = {
  TEXTO: 'Texto',
  NUMERO: 'Número',
  BOOLEANO: 'Sí / No',
  JSON: 'JSON',
};

export const ETIQUETAS_NIVEL_PARAMETRO: Readonly<Record<AlcanceParametro, string>> = {
  TENANT: 'Tenant',
  EMPRESA: 'Empresa',
  SUCURSAL: 'Sucursal',
};

export const ETIQUETAS_ORIGEN_PARAMETRO: Readonly<Record<OrigenValor, string>> = {
  ...ETIQUETAS_NIVEL_PARAMETRO,
  DEFECTO: 'Por defecto',
};

export const VALORES_LEGIBLES = {
  si: 'Sí',
  no: 'No',
} as const;

/** Lo que dice el esquema de una definición, como texto de ayuda. La validación real es la del servidor. */
export const RESTRICCIONES_PARAMETRO = {
  ninguna: 'Sin restricciones',
  desconocida: 'Ver restricciones en la API',
  numero: 'Número',
  numeroEntero: 'Número entero',
  entre: (base: string, minimo: number, maximo: number) => `${base} entre ${minimo} y ${maximo}`,
  desde: (base: string, minimo: number) => `${base} mayor o igual a ${minimo}`,
  hasta: (base: string, maximo: number) => `${base} menor o igual a ${maximo}`,
  unoDe: (opciones: string) => `Uno de: ${opciones}`,
  longitudEntre: (minimo: number, maximo: number) => `Entre ${minimo} y ${maximo} caracteres`,
  longitudDesde: (minimo: number) => `Al menos ${minimo} caracteres`,
  longitudHasta: (maximo: number) => `Como máximo ${maximo} caracteres`,
  formato: (patron: string) => `Formato: ${patron}`,
  campos: (nombres: string) => `Campos: ${nombres}`,
  lista: 'Lista de elementos',
  separador: '. ',
  separadorOpciones: ', ',
} as const;

export const ERRORES_VALOR_PARAMETRO = {
  numero: 'Se esperaba un número',
  booleano: 'Se esperaba Sí o No',
  jsonInvalido: (detalle: string) => `El JSON no es válido: ${detalle}`,
  jsonSinPosicion: 'revisa la sintaxis',
  jsonPosicion: (posicion: string) => `posición ${posicion}`,
  jsonNoEsObjeto: 'Se esperaba un objeto o una lista JSON',
} as const;
