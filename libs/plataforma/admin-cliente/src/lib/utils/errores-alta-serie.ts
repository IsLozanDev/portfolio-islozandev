import type { ErrorAdmin } from '../models/error-admin';
import { ERRORES_SERIE, ETIQUETAS_TIPO_SERIE, MENSAJES_ALTA_SERIE } from '../models/mensajes-series';
import type { NuevaSerie } from '../models/serie';
import { CODIGO_SERIE_DUPLICADA } from '../services/alta-series.service';

export type CampoAltaSerie = 'serie' | 'digitos' | 'ultimoNumero' | 'sucursalId' | 'unidadId';

export interface ErrorDeCampo {
  campo: CampoAltaSerie;
  mensaje: string;
}

const CODIGO_SERIE_INVALIDA = 'SERIE_INVALIDA';
const CODIGO_AMBITO_INVALIDO = 'AMBITO_INVALIDO';
/** Los textos de `Serie.crear` y `CrearSerie` (spec 10) dicen a qué campo se refieren. */
const PREFIJO_ULTIMO_NUMERO = 'El último número';
const MENSAJES_DE_DIGITOS: readonly string[] = [ERRORES_SERIE.digitosFueraDeRango, MENSAJES_ALTA_SERIE.ayudaDigitosComprobante];
const MARCA_UNIDAD = 'unidad';

/** El 400 o 409 del alta bajo su campo; null si no es de un campo (403, 401, red…). */
export function errorDeCampo(error: ErrorAdmin, nueva: NuevaSerie): ErrorDeCampo | null {
  if (error.codigo === CODIGO_SERIE_DUPLICADA) {
    return { campo: 'serie', mensaje: MENSAJES_ALTA_SERIE.duplicada(nueva.serie, ETIQUETAS_TIPO_SERIE[nueva.tipo].toLowerCase()) };
  }
  if (error.codigo === CODIGO_SERIE_INVALIDA) return { campo: campoDeSerieInvalida(error.message), mensaje: error.message };
  if (error.codigo === CODIGO_AMBITO_INVALIDO) {
    const campo = error.message.toLowerCase().includes(MARCA_UNIDAD) ? 'unidadId' : 'sucursalId';
    return { campo, mensaje: error.message };
  }
  return null;
}

function campoDeSerieInvalida(mensaje: string): CampoAltaSerie {
  if (mensaje.startsWith(PREFIJO_ULTIMO_NUMERO)) return 'ultimoNumero';
  if (MENSAJES_DE_DIGITOS.includes(mensaje)) return 'digitos';
  return 'serie';
}
