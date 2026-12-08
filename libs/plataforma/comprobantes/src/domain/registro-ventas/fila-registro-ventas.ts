import { Decimal, ESCALA_MONTO, monto } from '../comprobante/dinero.js';
import { MONEDA_NACIONAL, tipoCambioGuardado } from '../comprobante/tipo-cambio.js';
import { CODIGO_SUNAT_POR_TIPO, type CodigoTipoComprobante, type EstadoComprobante, type Moneda } from '../comprobante/tipo-comprobante.js';
import { ESTADO_ANULADO } from './estados-registro.js';

const CODIGO_NOTA_CREDITO = CODIGO_SUNAT_POR_TIPO.NOTA_CREDITO;

/** El comprobante que modifica una nota: tipo, serie, número y fecha (campos 29 a 32 del RVIE). */
export interface ReferenciaOrigenRegistro {
  tipo: CodigoTipoComprobante;
  serie: string;
  numero: number;
  /** `YYYY-MM-DD`. */
  fechaEmision: string;
}

/** Montos de fe.comprobante como texto decimal, sin signo. */
export interface TotalesGuardados {
  gravado: string;
  exonerado: string;
  inafecto: string;
  igv: string;
  total: string;
}

/** Un comprobante del periodo tal como lo lee el registro de ventas. */
export interface ComprobanteDelRegistro {
  id: string;
  tipo: CodigoTipoComprobante;
  serie: string;
  numero: number;
  /** `YYYY-MM-DD`. */
  fechaEmision: string;
  estado: EstadoComprobante;
  moneda: Moneda;
  /** Texto decimal con tres decimales; null en PEN y en los USD emitidos antes del spec 119. */
  tipoCambio: string | null;
  /** Código interno de TIPO_DOC_IDENTIDAD (`RUC`, `DNI`, `DOC_0`…). */
  adquirente: { tipoDocumento: string; numero: string; nombre: string };
  totales: TotalesGuardados;
  /** Solo en una nota. */
  origen: ReferenciaOrigenRegistro | null;
}

export interface MontosRegistro {
  gravado: Decimal;
  exonerado: Decimal;
  inafecto: Decimal;
  igv: Decimal;
  total: Decimal;
}

/** Una fila del registro: montos con signo (negativos en la NC) y en cero si el comprobante está anulado. */
export interface FilaRegistroVentas {
  tipo: CodigoTipoComprobante;
  serie: string;
  numero: number;
  fechaEmision: string;
  estado: EstadoComprobante;
  moneda: Moneda;
  tipoCambio: Decimal | null;
  /** `tipoDocumento` es el código SUNAT del cat. 06, el mismo que lleva el XML; vacío si CAT no lo tiene. */
  adquirente: { tipoDocumento: string; numero: string; nombre: string };
  montos: MontosRegistro;
  origen: ReferenciaOrigenRegistro | null;
}

export function montosEnCero(): MontosRegistro {
  const cero = Decimal.cero(ESCALA_MONTO);
  return { gravado: cero, exonerado: cero, inafecto: cero, igv: cero, total: cero };
}

function negativo(valor: Decimal): Decimal {
  return Decimal.cero(valor.escala).restar(valor);
}

/** Anexo 3, nota 3: el anulado va en 0.00. Anexo 3, campos 15 a 26: la nota de crédito, en negativo. */
function montosDelRegistro(comprobante: ComprobanteDelRegistro): MontosRegistro {
  if (comprobante.estado === ESTADO_ANULADO) return montosEnCero();
  const { totales } = comprobante;
  const conSigno = comprobante.tipo === CODIGO_NOTA_CREDITO ? negativo : (valor: Decimal) => valor;
  return {
    gravado: conSigno(monto(totales.gravado, 'total_gravado')),
    exonerado: conSigno(monto(totales.exonerado, 'total_exonerado')),
    inafecto: conSigno(monto(totales.inafecto, 'total_inafecto')),
    igv: conSigno(monto(totales.igv, 'igv')),
    total: conSigno(monto(totales.total, 'total')),
  };
}

/** `tipoDocumentoSunat` lo resuelve quien llama con TR-CAT: el comprobante guarda el código interno. */
export function filaDelRegistro(comprobante: ComprobanteDelRegistro, tipoDocumentoSunat: string): FilaRegistroVentas {
  const { tipo, serie, numero, fechaEmision, estado, moneda, tipoCambio, adquirente, origen } = comprobante;
  return {
    tipo,
    serie,
    numero,
    fechaEmision,
    estado,
    moneda,
    tipoCambio: tipoCambioGuardado(tipoCambio),
    adquirente: { tipoDocumento: tipoDocumentoSunat, numero: adquirente.numero, nombre: adquirente.nombre },
    montos: montosDelRegistro(comprobante),
    origen,
  };
}

/** Spec 119: un USD emitido antes de que la emisión exigiera el tipo de cambio. Va marcado en el XLSX. */
export function faltaTipoCambio(fila: FilaRegistroVentas): boolean {
  return fila.moneda !== MONEDA_NACIONAL && fila.tipoCambio === null;
}

export function esNotaDeCredito(fila: FilaRegistroVentas): boolean {
  return fila.tipo === CODIGO_NOTA_CREDITO;
}
