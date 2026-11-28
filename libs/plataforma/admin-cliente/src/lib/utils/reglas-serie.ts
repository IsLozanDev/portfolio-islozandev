import { ERRORES_SERIE } from '../models/mensajes-series';
import { DIGITOS_COMPROBANTE, DIGITOS_MAXIMOS, DIGITOS_MINIMOS, TIPOS_COMPROBANTE, type GrupoSerie, type NuevaSerie, type TipoSerie } from '../models/serie';

/** TR-RN-017, repetidas de `Serie.crear` del spec 10. El servidor sigue siendo la validación que vale. */
const FORMATO_GENERAL = /^[A-Z0-9]{1,10}$/;
const FORMATO_POR_TIPO: Partial<Record<TipoSerie, { patron: RegExp; mensaje: string }>> = {
  FACTURA: { patron: /^F[A-Z0-9]{3}$/, mensaje: ERRORES_SERIE.factura },
  BOLETA: { patron: /^B[A-Z0-9]{3}$/, mensaje: ERRORES_SERIE.boleta },
  NOTA_CREDITO: { patron: /^[FB][A-Z0-9]{3}$/, mensaje: ERRORES_SERIE.notas },
  NOTA_DEBITO: { patron: /^[FB][A-Z0-9]{3}$/, mensaje: ERRORES_SERIE.notas },
};
const BASE_DECIMAL = 10;
const RELLENO = '0';
/** Las notas empiezan en 0 aunque la principal se migre con otro último número. */
const ULTIMO_NUMERO_NOTAS = 0;

export function esComprobante(tipo: TipoSerie): boolean {
  return (TIPOS_COMPROBANTE as readonly TipoSerie[]).includes(tipo);
}

export function grupoDeTipo(tipo: TipoSerie): GrupoSerie {
  return esComprobante(tipo) ? 'COMPROBANTES' : 'OTROS';
}

/** Los comprobantes electrónicos usan 8 dígitos; los demás tipos, los que elija el usuario (null). */
export function digitosFijos(tipo: TipoSerie): number | null {
  return esComprobante(tipo) ? DIGITOS_COMPROBANTE : null;
}

export function errorDeCodigo(tipo: TipoSerie, codigo: string): string | null {
  if (!FORMATO_GENERAL.test(codigo)) return ERRORES_SERIE.formatoGeneral;
  const formato = FORMATO_POR_TIPO[tipo];
  if (formato && !formato.patron.test(codigo)) return formato.mensaje;
  return null;
}

export function errorDeDigitos(digitos: number): string | null {
  const enRango = Number.isInteger(digitos) && digitos >= DIGITOS_MINIMOS && digitos <= DIGITOS_MAXIMOS;
  return enRango ? null : ERRORES_SERIE.digitosFueraDeRango;
}

/** Con 10 dígitos el máximo es 9 999 999 999: cabe en un entero seguro de JavaScript. */
export function errorDeUltimoNumero(ultimoNumero: number, digitos: number): string | null {
  const maximoExclusivo = BASE_DECIMAL ** digitos;
  if (!Number.isSafeInteger(ultimoNumero) || ultimoNumero < 0 || ultimoNumero >= maximoExclusivo) {
    return ERRORES_SERIE.ultimoNumeroNoCabe(digitos);
  }
  return null;
}

/** `B002-00000001`. Vista previa del alta: una serie nueva no tiene periodo que reiniciar. */
export function siguienteFormateado(codigo: string, ultimoNumero: number, digitos: number): string {
  return `${codigo}-${String(ultimoNumero + 1).padStart(digitos, RELLENO)}`;
}

export function seriesDeNotas(nueva: NuevaSerie): NuevaSerie[] {
  const comun = { ...nueva, ultimoNumero: ULTIMO_NUMERO_NOTAS };
  return [
    { ...comun, tipo: 'NOTA_CREDITO' },
    { ...comun, tipo: 'NOTA_DEBITO' },
  ];
}
