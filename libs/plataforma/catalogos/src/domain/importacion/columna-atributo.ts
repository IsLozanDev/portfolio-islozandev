/** Valor de un atributo importado: texto, o booleano JSON si la columna es booleana. */
export type ValorAtributo = string | boolean;

/**
 * Columna del archivo que se guarda en `atributos`. TEXTO: hasta 200 caracteres. LISTA: uno de `valores`,
 * tal cual. BOOLEANO: `true` o `false` sin importar mayúsculas (Excel los guarda como TRUE y FALSE), y se
 * guarda como booleano JSON.
 */
export type ColumnaAtributo =
  | { nombre: string; tipo: 'TEXTO' }
  | { nombre: string; tipo: 'LISTA'; valores: readonly string[] }
  | { nombre: string; tipo: 'BOOLEANO' };

const ATRIBUTO_MAXIMO = 200;
const VERDADERO = 'true';
const FALSO = 'false';

export function columnaTexto(nombre: string): ColumnaAtributo {
  return { nombre, tipo: 'TEXTO' };
}

export function columnaLista(nombre: string, valores: readonly string[]): ColumnaAtributo {
  return { nombre, tipo: 'LISTA', valores };
}

export function columnaBooleana(nombre: string): ColumnaAtributo {
  return { nombre, tipo: 'BOOLEANO' };
}

/** El mensaje de error del valor, o null si es válido. El vacío no se revisa: lo reporta la validación de obligatorias. */
export function errorDeAtributo(columna: ColumnaAtributo, valor: string): string | null {
  if (columna.tipo === 'TEXTO') return valor.length > ATRIBUTO_MAXIMO ? `El valor debe tener como máximo ${ATRIBUTO_MAXIMO} caracteres` : null;
  if (!valor) return null;
  if (columna.tipo === 'LISTA') return columna.valores.includes(valor) ? null : `El valor debe ser uno de: ${columna.valores.join(', ')}`;
  return [VERDADERO, FALSO].includes(valor.toLowerCase()) ? null : `El valor debe ser ${VERDADERO} o ${FALSO}`;
}

/** El valor ya validado, con el tipo de la columna. */
export function valorDeAtributo(columna: ColumnaAtributo, valor: string): ValorAtributo {
  return columna.tipo === 'BOOLEANO' ? valor.toLowerCase() === VERDADERO : valor;
}
