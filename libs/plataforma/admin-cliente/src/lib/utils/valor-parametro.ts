import { ERRORES_VALOR_PARAMETRO, RESTRICCIONES_PARAMETRO, VALORES_LEGIBLES } from '../models/mensajes-parametros';
import { ALCANCES_EN_ORDEN, type AlcanceParametro, type TipoParametro } from '../models/parametro';

const LOCALE_PERU = 'es-PE';
const FORMATO_NUMERO = new Intl.NumberFormat(LOCALE_PERU, { maximumFractionDigits: 20 });
const TIPO_ENTERO = 'integer';
const SANGRIA_JSON = 2;
const POSICION_DEL_ERROR_JSON = /position (\d+)/;

/** El subconjunto de JSON Schema del spec 09. Con otra palabra clave no se intenta traducir. */
const PALABRAS_CLAVE_CONOCIDAS = new Set(['minimum', 'maximum', 'enum', 'pattern', 'minLength', 'maxLength', 'type', 'properties', 'required', 'items']);

type Esquema = Record<string, unknown>;

export type ValorLeido = { valido: true; valor: unknown } | { valido: false; error: string };

/** El valor como lo lee una persona: «Sí», «1,5», el texto tal cual o el JSON compacto. */
export function valorLegible(tipo: TipoParametro, valor: unknown): string {
  if (tipo === 'BOOLEANO') return valor === true ? VALORES_LEGIBLES.si : VALORES_LEGIBLES.no;
  if (tipo === 'NUMERO' && typeof valor === 'number') return FORMATO_NUMERO.format(valor);
  if (tipo === 'TEXTO' && typeof valor === 'string') return valor;
  return JSON.stringify(valor);
}

/** El esquema como texto de ayuda, p. ej. «Número entero entre 1 y 90». No valida nada. */
export function restriccionesLegibles(tipo: TipoParametro, esquema: object | null): string {
  const reglas = (esquema ?? {}) as Esquema;
  const claves = Object.keys(reglas);
  if (claves.length === 0) return RESTRICCIONES_PARAMETRO.ninguna;
  if (claves.some((clave) => !PALABRAS_CLAVE_CONOCIDAS.has(clave))) return RESTRICCIONES_PARAMETRO.desconocida;

  const partes = [rangoLegible(tipo, reglas), opcionesLegibles(reglas), longitudLegible(reglas), formatoLegible(reglas), camposLegibles(reglas), listaLegible(reglas)];
  const presentes = partes.filter((parte): parte is string => parte !== null);
  return presentes.length > 0 ? presentes.join(RESTRICCIONES_PARAMETRO.separador) : RESTRICCIONES_PARAMETRO.ninguna;
}

/** Convierte lo escrito al tipo del parámetro. Solo revisa el tipo y la sintaxis: el esquema lo valida el servidor. */
export function leerValor(tipo: TipoParametro, entrada: unknown): ValorLeido {
  if (tipo === 'BOOLEANO') return typeof entrada === 'boolean' ? leido(entrada) : conError(ERRORES_VALOR_PARAMETRO.booleano);
  const texto = typeof entrada === 'string' ? entrada : '';
  if (tipo === 'NUMERO') return leerNumero(texto);
  if (tipo === 'JSON') return leerJson(texto);
  return leido(texto);
}

/** El valor como entra al formulario: booleano para el interruptor, JSON con sangría y el resto como texto. */
export function valorEditable(tipo: TipoParametro, valor: unknown): string | boolean {
  if (tipo === 'BOOLEANO') return valor === true;
  if (tipo === 'JSON') return JSON.stringify(valor, null, SANGRIA_JSON);
  return String(valor);
}

/** Los niveles en que se puede fijar un valor: del tenant hasta el alcance máximo (TR-RN-014). */
export function nivelesPermitidos(alcanceMaximo: AlcanceParametro): AlcanceParametro[] {
  return ALCANCES_EN_ORDEN.slice(0, ALCANCES_EN_ORDEN.indexOf(alcanceMaximo) + 1);
}

function leido(valor: unknown): ValorLeido {
  return { valido: true, valor };
}

function conError(error: string): ValorLeido {
  return { valido: false, error };
}

function leerNumero(texto: string): ValorLeido {
  const limpio = texto.trim();
  const numero = Number(limpio);
  return limpio !== '' && Number.isFinite(numero) ? leido(numero) : conError(ERRORES_VALOR_PARAMETRO.numero);
}

function leerJson(texto: string): ValorLeido {
  try {
    const valor: unknown = JSON.parse(texto);
    return valor !== null && typeof valor === 'object' ? leido(valor) : conError(ERRORES_VALOR_PARAMETRO.jsonNoEsObjeto);
  } catch (error) {
    return conError(ERRORES_VALOR_PARAMETRO.jsonInvalido(posicionDelError(error)));
  }
}

function posicionDelError(error: unknown): string {
  const posicion = error instanceof Error ? POSICION_DEL_ERROR_JSON.exec(error.message)?.[1] : undefined;
  return posicion === undefined ? ERRORES_VALOR_PARAMETRO.jsonSinPosicion : ERRORES_VALOR_PARAMETRO.jsonPosicion(posicion);
}

function numeroDe(valor: unknown): number | null {
  return typeof valor === 'number' ? valor : null;
}

function rangoLegible(tipo: TipoParametro, reglas: Esquema): string | null {
  const esEntero = reglas['type'] === TIPO_ENTERO;
  const base = esEntero ? RESTRICCIONES_PARAMETRO.numeroEntero : RESTRICCIONES_PARAMETRO.numero;
  const minimo = numeroDe(reglas['minimum']);
  const maximo = numeroDe(reglas['maximum']);
  if (minimo !== null && maximo !== null) return RESTRICCIONES_PARAMETRO.entre(base, minimo, maximo);
  if (minimo !== null) return RESTRICCIONES_PARAMETRO.desde(base, minimo);
  if (maximo !== null) return RESTRICCIONES_PARAMETRO.hasta(base, maximo);
  return esEntero && tipo === 'NUMERO' ? base : null;
}

function opcionesLegibles(reglas: Esquema): string | null {
  const opciones = reglas['enum'];
  if (!Array.isArray(opciones)) return null;
  const textos = opciones.map((opcion) => (typeof opcion === 'string' ? opcion : JSON.stringify(opcion)));
  return RESTRICCIONES_PARAMETRO.unoDe(textos.join(RESTRICCIONES_PARAMETRO.separadorOpciones));
}

function longitudLegible(reglas: Esquema): string | null {
  const minimo = numeroDe(reglas['minLength']);
  const maximo = numeroDe(reglas['maxLength']);
  if (minimo !== null && maximo !== null) return RESTRICCIONES_PARAMETRO.longitudEntre(minimo, maximo);
  if (minimo !== null) return RESTRICCIONES_PARAMETRO.longitudDesde(minimo);
  if (maximo !== null) return RESTRICCIONES_PARAMETRO.longitudHasta(maximo);
  return null;
}

function formatoLegible(reglas: Esquema): string | null {
  const patron = reglas['pattern'];
  return typeof patron === 'string' ? RESTRICCIONES_PARAMETRO.formato(patron) : null;
}

/** Los campos de un objeto: los de `properties` o, si no hay, los de `required`. */
function camposLegibles(reglas: Esquema): string | null {
  const nombres = nombresDeCampos(reglas);
  return nombres.length > 0 ? RESTRICCIONES_PARAMETRO.campos(nombres.join(RESTRICCIONES_PARAMETRO.separadorOpciones)) : null;
}

function nombresDeCampos(reglas: Esquema): string[] {
  const propiedades = reglas['properties'];
  if (propiedades !== null && typeof propiedades === 'object') return Object.keys(propiedades);
  const obligatorios = reglas['required'];
  return Array.isArray(obligatorios) ? obligatorios.map(String) : [];
}

function listaLegible(reglas: Esquema): string | null {
  return reglas['items'] === undefined ? null : RESTRICCIONES_PARAMETRO.lista;
}
