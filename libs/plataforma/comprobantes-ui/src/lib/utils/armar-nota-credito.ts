import type { DetalleMonitor, LineaComprobante } from '../models/comprobante-monitor';
import {
  AFECTACION_GRAVADA,
  LARGO_MAXIMO_MOTIVO_NOTA,
  LARGO_MINIMO_MOTIVO_NOTA,
  TIPOS_NOTA_CREDITO,
  UNIDAD_LINEA_LIBRE,
  type CodigoTipoNotaCredito,
  type EdicionNotaCredito,
  type FormaNotaCredito,
  type LineaLibre,
  type LineaMarcada,
  type LineaNotaCredito,
  type SolicitudNotaCredito,
} from '../models/nota-credito';
import { aUnidades, deUnidades, ESCALA_MONTO, ESCALA_UNITARIO, multiplicarRedondeando } from './monto';

/** Como `LARGO_MAXIMO_DESCRIPCION` de la línea en el back. */
const LARGO_MAXIMO_DESCRIPCION = 500;
const CANTIDAD_UNO = '1';
const VALOR_CERO = '0';
const FORMAS_POR_ITEM: readonly FormaNotaCredito[] = ['DEVOLUCION', 'DESCUENTO', 'CORRECCION'];

type OrigenNota = Pick<DetalleMonitor, 'lineas' | 'tasaIgv'>;

export interface TotalesNotaCredito {
  /** Montos como texto decimal de la API: `44.00`. */
  valorVenta: string;
  igv: string;
  total: string;
}

export interface ValidezNotaCredito {
  motivo: boolean;
  /** Hay líneas marcadas (en las formas por ítem) y cada una, o la línea libre, está completa. */
  lineas: boolean;
  /** El total no supera el saldo. */
  saldo: boolean;
}

interface ImporteLinea {
  valorVenta: bigint;
  igv: bigint;
}

export function formaDeTipo(codigo: CodigoTipoNotaCredito): FormaNotaCredito {
  return TIPOS_NOTA_CREDITO.find((tipo) => tipo.codigo === codigo)?.forma ?? 'TOTAL';
}

export function esFormaPorItem(forma: FormaNotaCredito): boolean {
  return FORMAS_POR_ITEM.includes(forma);
}

/** El selector de devolución va de 1 a las unidades enteras de la línea del origen. */
export function cantidadMaxima(linea: LineaComprobante): number {
  return Math.floor(Number(linea.cantidad));
}

/** Las afectaciones distintas del origen, en el orden de sus líneas: con una sola, la línea libre la toma sin preguntar. */
export function afectacionesDelOrigen(lineas: readonly LineaComprobante[]): string[] {
  return [...new Set(lineas.map((linea) => linea.afectacionIgv))];
}

/** El importe que escribió el usuario (`40,5`) como lo pide la API (`40.50`); el texto tal cual si no es válido. */
function importeNormalizado(texto: string): string {
  const unidades = aUnidades(texto, ESCALA_MONTO);
  return unidades === null ? texto.trim() : deUnidades(unidades, ESCALA_MONTO);
}

function lineaDeItem(forma: FormaNotaCredito, marcada: LineaMarcada, origen: LineaComprobante): LineaNotaCredito {
  const delOrigen = { codigo: origen.codigo, descripcion: origen.descripcion, unidad: origen.unidad, afectacionIgv: origen.afectacionIgv };
  if (forma === 'DEVOLUCION') return { ...delOrigen, cantidad: String(marcada.cantidad), valorUnitario: origen.valorUnitario };
  if (forma === 'DESCUENTO') return { ...delOrigen, cantidad: CANTIDAD_UNO, valorUnitario: importeNormalizado(marcada.descuento) };
  return { ...delOrigen, descripcion: marcada.descripcion.trim(), cantidad: origen.cantidad, valorUnitario: VALOR_CERO };
}

function lineaLibre(libre: LineaLibre): LineaNotaCredito {
  return {
    codigo: null,
    descripcion: libre.descripcion.trim(),
    unidad: UNIDAD_LINEA_LIBRE,
    cantidad: CANTIDAD_UNO,
    valorUnitario: importeNormalizado(libre.monto),
    afectacionIgv: libre.afectacionIgv,
  };
}

/** Las marcadas en el orden del origen, con su línea: el cuerpo no cambia si se marcan en otro orden. */
function marcadasConOrigen(edicion: EdicionNotaCredito, lineas: readonly LineaComprobante[]): [LineaMarcada, LineaComprobante][] {
  return lineas.flatMap((origen) => {
    const marcada = edicion.marcadas.find((candidata) => candidata.orden === origen.orden);
    return marcada ? [[marcada, origen] as [LineaMarcada, LineaComprobante]] : [];
  });
}

/** null en la forma total: el back copia las líneas del origen y las rechaza si vienen. */
export function lineasDeLaNota(edicion: EdicionNotaCredito, lineas: readonly LineaComprobante[]): LineaNotaCredito[] | null {
  const forma = formaDeTipo(edicion.tipoNota);
  if (forma === 'TOTAL') return null;
  if (forma === 'LIBRE') return [lineaLibre(edicion.libre)];
  return marcadasConOrigen(edicion, lineas).map(([marcada, origen]) => lineaDeItem(forma, marcada, origen));
}

export function solicitudDe(edicion: EdicionNotaCredito, lineas: readonly LineaComprobante[]): SolicitudNotaCredito {
  return { tipoNota: edicion.tipoNota, motivo: edicion.motivo, serie: edicion.serie, lineas: lineasDeLaNota(edicion, lineas) };
}

/** TR-RN-021, como `calcularLinea` del back: valor de venta e IGV redondeados por línea, IGV solo en la afectación 10. */
function importeDe(linea: LineaNotaCredito, tasaIgv: bigint): ImporteLinea {
  const cantidad = aUnidades(linea.cantidad, ESCALA_UNITARIO) ?? 0n;
  const valorUnitario = aUnidades(linea.valorUnitario, ESCALA_UNITARIO) ?? 0n;
  const valorVenta = multiplicarRedondeando(cantidad, ESCALA_UNITARIO, valorUnitario, ESCALA_UNITARIO, ESCALA_MONTO);
  const igv = linea.afectacionIgv === AFECTACION_GRAVADA ? multiplicarRedondeando(valorVenta, ESCALA_MONTO, tasaIgv, ESCALA_UNITARIO, ESCALA_MONTO) : 0n;
  return { valorVenta, igv };
}

/** La forma total repite los importes ya calculados del origen. */
function importeDelOrigen(linea: LineaComprobante): ImporteLinea {
  return { valorVenta: aUnidades(linea.valorVenta, ESCALA_MONTO) ?? 0n, igv: aUnidades(linea.igv, ESCALA_MONTO) ?? 0n };
}

function importesDe(edicion: EdicionNotaCredito, origen: OrigenNota): ImporteLinea[] {
  const lineas = lineasDeLaNota(edicion, origen.lineas);
  if (lineas === null) return origen.lineas.map(importeDelOrigen);
  const tasaIgv = aUnidades(origen.tasaIgv, ESCALA_UNITARIO) ?? 0n;
  return lineas.map((linea) => importeDe(linea, tasaIgv));
}

/** El valor de venta que muestra cada línea del editor: el del origen si no está marcada, el de la nota si lo está. */
export function valorVentaDeLinea(forma: FormaNotaCredito, origen: LineaComprobante, marcada: LineaMarcada | undefined): string {
  if (!marcada || forma === 'TOTAL' || forma === 'LIBRE') return origen.valorVenta;
  return deUnidades(importeDe(lineaDeItem(forma, marcada, origen), 0n).valorVenta, ESCALA_MONTO);
}

/** Vista previa: el back manda y la nota emitida muestra su total real. */
export function totalesDeNota(edicion: EdicionNotaCredito, origen: OrigenNota): TotalesNotaCredito {
  const importes = importesDe(edicion, origen);
  const valorVenta = importes.reduce((suma, importe) => suma + importe.valorVenta, 0n);
  const igv = importes.reduce((suma, importe) => suma + importe.igv, 0n);
  return { valorVenta: deUnidades(valorVenta, ESCALA_MONTO), igv: deUnidades(igv, ESCALA_MONTO), total: deUnidades(valorVenta + igv, ESCALA_MONTO) };
}

function esDescripcionValida(descripcion: string): boolean {
  const recortada = descripcion.trim();
  return recortada.length > 0 && recortada.length <= LARGO_MAXIMO_DESCRIPCION;
}

function esMontoPositivo(texto: string): boolean {
  const unidades = aUnidades(texto, ESCALA_MONTO);
  return unidades !== null && unidades > 0n;
}

function esMarcadaValida(forma: FormaNotaCredito, marcada: LineaMarcada, origen: LineaComprobante): boolean {
  if (forma === 'DEVOLUCION') return Number.isInteger(marcada.cantidad) && marcada.cantidad >= 1 && marcada.cantidad <= cantidadMaxima(origen);
  if (forma === 'CORRECCION') return esDescripcionValida(marcada.descripcion);
  const descuento = aUnidades(marcada.descuento, ESCALA_MONTO);
  return descuento !== null && descuento > 0n && descuento <= (aUnidades(origen.valorVenta, ESCALA_MONTO) ?? 0n);
}

function sonLineasValidas(edicion: EdicionNotaCredito, lineas: readonly LineaComprobante[]): boolean {
  const forma = formaDeTipo(edicion.tipoNota);
  if (forma === 'TOTAL') return true;
  if (forma === 'LIBRE') return esDescripcionValida(edicion.libre.descripcion) && esMontoPositivo(edicion.libre.monto) && edicion.libre.afectacionIgv !== '';
  const marcadas = marcadasConOrigen(edicion, lineas);
  return marcadas.length > 0 && marcadas.every(([marcada, origen]) => esMarcadaValida(forma, marcada, origen));
}

export function esMotivoValido(motivo: string): boolean {
  const largo = motivo.trim().length;
  return largo >= LARGO_MINIMO_MOTIVO_NOTA && largo <= LARGO_MAXIMO_MOTIVO_NOTA;
}

/** El total supera el saldo: el back respondería MONTO_SUPERA_SALDO. Sin saldo (una nota) nunca cabe. */
export function superaSaldo(totales: TotalesNotaCredito, saldo: string | null): boolean {
  const saldoEnUnidades = saldo === null ? null : aUnidades(saldo, ESCALA_MONTO);
  if (saldoEnUnidades === null) return true;
  return (aUnidades(totales.total, ESCALA_MONTO) ?? 0n) > saldoEnUnidades;
}

export function validezDe(edicion: EdicionNotaCredito, detalle: Pick<DetalleMonitor, 'lineas' | 'tasaIgv' | 'saldo'>): ValidezNotaCredito {
  return {
    motivo: esMotivoValido(edicion.motivo),
    lineas: sonLineasValidas(edicion, detalle.lineas),
    saldo: !superaSaldo(totalesDeNota(edicion, detalle), detalle.saldo),
  };
}

export function esEmitible(validez: ValidezNotaCredito): boolean {
  return validez.motivo && validez.lineas && validez.saldo;
}
