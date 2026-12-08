import type { Comprobante, ComprobanteProps, Origen } from '../comprobante/comprobante.js';
import { calcularLinea, type EntradaLinea, type LineaCalculada } from '../comprobante/linea-comprobante.js';
import { esNota, exigirSerieDeNota, type EstadoComprobante, type Moneda, type TipoNotaComprobante } from '../comprobante/tipo-comprobante.js';
import type { Decimal } from '../comprobante/dinero.js';
import { tipoCambioDeNota } from '../comprobante/tipo-cambio.js';
import { calcularTotales, type Totales } from '../comprobante/totales.js';
import {
  DatosComprobanteInvalidosError,
  MonedaDistintaError,
  NotaSobreNotaError,
  NotaTotalConNotasPreviasError,
  OrigenNoAceptadoError,
} from '../errores.js';
import { exigirMotivo, type ReferenciaNota } from './referencia-nota.js';
import { calcularSaldo, exigirDentroDelSaldo, tieneNotasDeCreditoVivas, type NotaDelOrigen } from './saldo.js';
import { formaDeNota, type FormaNota } from './tipo-nota.js';

const ESTADOS_ACEPTADOS: readonly EstadoComprobante[] = ['ACEPTADO', 'ACEPTADO_CON_OBSERVACIONES'];

/** Lo que el caso de uso ya resolvió (serie, catálogos) antes de pedir el número. */
export interface DatosNota {
  id: string;
  tenantId: string;
  emisorId: string;
  tipo: TipoNotaComprobante;
  serie: string;
  /** `YYYY-MM-DD` en Lima. */
  fechaEmision: string;
  tipoNota: string;
  motivo: string;
  /** null si el llamador no las envió: las NC totales copian las del origen. */
  lineas: EntradaLinea[] | null;
  /** La que envió el llamador, si la envió: debe ser la del origen. */
  moneda: Moneda | null;
  /** Spec 119: el que envió el llamador; sin él, el del origen. */
  tipoCambio: Decimal | null;
  origen: Origen | null;
  claveIdempotencia: string;
  huellaSolicitud: string;
  creadoPor: string | null;
  creadoEn: Date;
}

/** Validada y calculada, sin número: el número se pide al final de la transacción, como en la emisión. */
export interface NotaPreparada {
  datos: DatosNota;
  /** Lo que la nota copia de su origen: empresa, sucursal, adquirente, moneda, IGV y modo de envío. */
  origen: Readonly<ComprobanteProps>;
  referencia: ReferenciaNota;
  tipoCambio: Decimal | null;
  lineas: LineaCalculada[];
  totales: Totales;
}

/** TR-CA-145 y no hay notas sobre notas. */
export function exigirOrigenDeNota(origen: Comprobante): void {
  if (esNota(origen.datos.tipo)) throw new NotaSobreNotaError();
  if (!ESTADOS_ACEPTADOS.includes(origen.datos.estado)) throw new OrigenNoAceptadoError();
}

function exigirLineas(lineas: EntradaLinea[] | null): EntradaLinea[] {
  if (lineas === null || lineas.length === 0) throw new DatosComprobanteInvalidosError('lineas: la nota exige al menos una línea');
  return lineas;
}

/** Las NC totales copian las líneas del origen, ya calculadas; las demás se calculan con el IGV del origen (TR-RN-021). */
function lineasDeLaNota(forma: FormaNota, datos: DatosNota, origen: Readonly<ComprobanteProps>): LineaCalculada[] {
  if (forma !== 'TOTAL') return exigirLineas(datos.lineas).map((linea, indice) => calcularLinea(linea, indice + 1, origen.tasaIgv));
  if (datos.lineas !== null) {
    throw new DatosComprobanteInvalidosError(`lineas: la nota de crédito tipo ${datos.tipoNota} copia las líneas del origen y no las recibe`);
  }
  return origen.lineas.map((linea) => ({ ...linea }));
}

/** Lo que cada forma exige del monto y del saldo del origen. */
function exigirMontoDeLaForma(forma: FormaNota, totales: Totales, origen: Readonly<ComprobanteProps>, notasPrevias: readonly NotaDelOrigen[]): void {
  const saldo = calcularSaldo(origen.totales.total, notasPrevias);
  switch (forma) {
    case 'TOTAL':
      if (tieneNotasDeCreditoVivas(notasPrevias)) throw new NotaTotalConNotasPreviasError();
      exigirDentroDelSaldo(totales.total, saldo, origen.moneda);
      return;
    case 'CORRECCION':
      if (!totales.total.esCero()) throw new DatosComprobanteInvalidosError('lineas: la nota de corrección (tipo 03) va con monto 0');
      return;
    case 'PARCIAL':
      exigirDentroDelSaldo(totales.total, saldo, origen.moneda);
      return;
    case 'DEBITO':
      if (totales.total.esCero()) throw new DatosComprobanteInvalidosError('lineas: la nota de débito exige un monto mayor que 0');
  }
}

/**
 * TR-RF-055 y 056: todo lo que puede rechazar la nota, antes de consumir un número. `notasPrevias` son las del origen,
 * leídas con su fila bloqueada: dos notas concurrentes no pasan juntas del saldo (TR-CA-143).
 */
export function prepararNota(datos: DatosNota, comprobanteOrigen: Comprobante, notasPrevias: readonly NotaDelOrigen[]): NotaPreparada {
  exigirOrigenDeNota(comprobanteOrigen);
  const origen = comprobanteOrigen.datos;
  const forma = formaDeNota(datos.tipo, datos.tipoNota);
  const motivo = exigirMotivo(datos.motivo);
  if (datos.moneda !== null && datos.moneda !== origen.moneda) throw new MonedaDistintaError();
  const tipoCambio = tipoCambioDeNota(origen.moneda, datos.tipoCambio, origen.tipoCambio);
  exigirSerieDeNota(datos.serie, origen.serie);
  const lineas = lineasDeLaNota(forma, datos, origen);
  const totales = calcularTotales(lineas);
  exigirMontoDeLaForma(forma, totales, origen, notasPrevias);
  const referencia: ReferenciaNota = {
    comprobanteOrigenId: origen.id,
    tipoOrigen: origen.tipo,
    serieOrigen: origen.serie,
    numeroOrigen: origen.numero,
    tipoNota: datos.tipoNota,
    motivo,
  };
  return { datos, origen, referencia, tipoCambio, lineas, totales };
}
