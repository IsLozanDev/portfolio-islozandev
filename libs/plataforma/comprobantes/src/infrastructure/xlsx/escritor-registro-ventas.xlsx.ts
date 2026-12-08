import ExcelJS from 'exceljs';
import type { CabeceraRegistro, EscritorRegistroVentas } from '../../application/ports/escritor-registro-ventas.js';
import type { CodigoTipoComprobante } from '../../domain/comprobante/tipo-comprobante.js';
import { fechaSunat } from '../../domain/registro-ventas/estructura-rvie.js';
import { faltaTipoCambio, type FilaRegistroVentas, type MontosRegistro } from '../../domain/registro-ventas/fila-registro-ventas.js';
import type { ResumenRegistro } from '../../domain/registro-ventas/resumen-registro.js';

const FILA_ENCABEZADO = 1;
const HOJA_DETALLE = 'Detalle';
const HOJA_RESUMEN = 'Resumen';
export const SIN_TIPO_DE_CAMBIO = 'Sin tipo de cambio';
export const SIN_OPERACIONES = 'Sin operaciones';
/** Celda vacía: sin valor, no una cadena vacía. */
const VACIO = null;
const NOMBRES_TIPO: Record<CodigoTipoComprobante, string> = { '01': 'Factura', '03': 'Boleta', '07': 'Nota de crédito', '08': 'Nota de débito' };

/** Clave de la columna, su título y su ancho: los campos del TXT con cabeceras legibles, más el estado. */
const COLUMNAS_DETALLE = [
  ['fecha', 'Fecha de emisión', 14],
  ['tipo', 'Tipo', 6],
  ['nombreTipo', 'Comprobante', 16],
  ['serie', 'Serie', 8],
  ['numero', 'Número', 12],
  ['estado', 'Estado', 28],
  ['tipoDocumento', 'Tipo de documento', 12],
  ['documento', 'Documento', 16],
  ['cliente', 'Cliente', 40],
  ['gravado', 'Base gravada', 14],
  ['exonerado', 'Exonerado', 14],
  ['inafecto', 'Inafecto', 14],
  ['igv', 'IGV', 14],
  ['total', 'Total', 14],
  ['moneda', 'Moneda', 8],
  ['tipoCambio', 'Tipo de cambio', 18],
  ['fechaOrigen', 'Fecha del comprobante modificado', 16],
  ['tipoOrigen', 'Tipo del comprobante modificado', 12],
  ['serieOrigen', 'Serie del comprobante modificado', 12],
  ['numeroOrigen', 'Número del comprobante modificado', 14],
] as const;

const COLUMNAS_RESUMEN = [
  ['concepto', 'Comprobante', 44],
  ['cantidad', 'Cantidad', 10],
  ['gravado', 'Base gravada (PEN)', 18],
  ['exonerado', 'Exonerado (PEN)', 18],
  ['inafecto', 'Inafecto (PEN)', 18],
  ['igv', 'IGV (PEN)', 18],
  ['total', 'Total (PEN)', 18],
] as const;

/** «A1:T1»: el filtro automático cubre todas las columnas del encabezado. */
function rangoDelEncabezado(cantidadColumnas: number): string {
  const ultimaColumna = String.fromCharCode('A'.charCodeAt(0) + cantidadColumnas - 1);
  return `A${FILA_ENCABEZADO}:${ultimaColumna}${FILA_ENCABEZADO}`;
}

function montosComoNumeros(montos: MontosRegistro): Record<keyof MontosRegistro, number> {
  return {
    gravado: Number(montos.gravado.aTexto()),
    exonerado: Number(montos.exonerado.aTexto()),
    inafecto: Number(montos.inafecto.aTexto()),
    igv: Number(montos.igv.aTexto()),
    total: Number(montos.total.aTexto()),
  };
}

function tipoCambioDe(fila: FilaRegistroVentas): number | string | null {
  if (faltaTipoCambio(fila)) return SIN_TIPO_DE_CAMBIO;
  return fila.tipoCambio === null ? VACIO : Number(fila.tipoCambio.aTexto());
}

function filaDetalle(fila: FilaRegistroVentas): Record<string, string | number | null> {
  const { origen } = fila;
  return {
    fecha: fechaSunat(fila.fechaEmision),
    tipo: fila.tipo,
    nombreTipo: NOMBRES_TIPO[fila.tipo],
    serie: fila.serie,
    numero: fila.numero,
    estado: fila.estado,
    tipoDocumento: fila.adquirente.tipoDocumento,
    documento: fila.adquirente.numero,
    cliente: fila.adquirente.nombre,
    ...montosComoNumeros(fila.montos),
    moneda: fila.moneda,
    tipoCambio: tipoCambioDe(fila),
    fechaOrigen: origen ? fechaSunat(origen.fechaEmision) : VACIO,
    tipoOrigen: origen?.tipo ?? VACIO,
    serieOrigen: origen?.serie ?? VACIO,
    numeroOrigen: origen?.numero ?? VACIO,
  };
}

function hojaConEncabezado(
  libro: ExcelJS.stream.xlsx.WorkbookWriter,
  nombre: string,
  columnas: readonly (readonly [string, string, number])[],
): ExcelJS.Worksheet {
  const hoja = libro.addWorksheet(nombre, { views: [{ state: 'frozen', ySplit: FILA_ENCABEZADO }] });
  hoja.columns = columnas.map(([key, header, width]) => ({ header, key, width }));
  const encabezado = hoja.getRow(FILA_ENCABEZADO);
  encabezado.font = { bold: true };
  encabezado.commit();
  return hoja;
}

function escribirResumen(hoja: ExcelJS.Worksheet, resumen: ResumenRegistro, { generador, periodo }: CabeceraRegistro): void {
  if (resumen.cantidad === 0) hoja.addRow({ concepto: SIN_OPERACIONES }).commit();
  for (const { tipo, cantidad, montos } of resumen.porTipo) {
    hoja.addRow({ concepto: `${tipo} ${NOMBRES_TIPO[tipo]}`, cantidad, ...montosComoNumeros(montos) }).commit();
  }
  const filaTotal = hoja.addRow({ concepto: 'Total', cantidad: resumen.cantidad });
  filaTotal.font = { bold: true };
  filaTotal.commit();
  hoja.addRow({}).commit();
  hoja.addRow({ concepto: 'Pendientes de respuesta de SUNAT (no incluidos)', cantidad: resumen.pendientesExcluidos }).commit();
  hoja.addRow({ concepto: 'En moneda extranjera sin tipo de cambio (no suman en PEN)', cantidad: resumen.sinTipoCambio }).commit();
  hoja.addRow({ concepto: `Empresa: RUC ${generador.ruc}, ${generador.razonSocial}` }).commit();
  hoja.addRow({ concepto: `Periodo: ${periodo.texto}` }).commit();
}

/** Lo que `abrir` deja listo: el libro, su hoja «Detalle» y la cabecera que el «Resumen» repite. */
interface LibroAbierto {
  libro: ExcelJS.stream.xlsx.WorkbookWriter;
  detalle: ExcelJS.Worksheet;
  cabecera: CabeceraRegistro;
}

/**
 * Registro de ventas en XLSX (spec 119) en streaming con exceljs, como el monitor (spec 57): hoja «Detalle» con una
 * fila por comprobante, confirmada al escribirse, y hoja «Resumen» con cantidad y totales en PEN por tipo, los
 * pendientes excluidos y los USD sin tipo de cambio. El libro se crea en `abrir`: su constructor ya escribe en el destino.
 */
export class EscritorRegistroVentasXlsx implements EscritorRegistroVentas {
  private abierto: LibroAbierto | null = null;

  constructor(private readonly destino: NodeJS.WritableStream) {}

  abrir(cabecera: CabeceraRegistro): void {
    const libro = new ExcelJS.stream.xlsx.WorkbookWriter({ stream: this.destino as never, useStyles: true, useSharedStrings: false });
    const detalle = hojaConEncabezado(libro, HOJA_DETALLE, COLUMNAS_DETALLE);
    detalle.autoFilter = rangoDelEncabezado(COLUMNAS_DETALLE.length);
    this.abierto = { libro, detalle, cabecera };
  }

  async escribir(filas: readonly FilaRegistroVentas[]): Promise<void> {
    const { detalle } = this.libroAbierto();
    for (const fila of filas) detalle.addRow(filaDetalle(fila)).commit();
  }

  async terminar(resumen: ResumenRegistro): Promise<void> {
    const { libro, detalle, cabecera } = this.libroAbierto();
    detalle.commit();
    const hoja = hojaConEncabezado(libro, HOJA_RESUMEN, COLUMNAS_RESUMEN);
    escribirResumen(hoja, resumen, cabecera);
    hoja.commit();
    await libro.commit();
  }

  private libroAbierto(): LibroAbierto {
    if (!this.abierto) throw new Error('EscritorRegistroVentasXlsx: abrir() antes de escribir');
    return this.abierto;
  }
}
