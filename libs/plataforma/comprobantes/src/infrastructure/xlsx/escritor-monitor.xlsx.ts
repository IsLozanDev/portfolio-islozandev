import ExcelJS from 'exceljs';
import type { EscritorMonitor } from '../../application/ports/escritor-monitor.js';
import type { ComprobanteMonitor } from '../../application/ports/lectura-monitor.js';
import { formatearNumero, type CodigoTipoComprobante } from '../../domain/comprobante/tipo-comprobante.js';

const FILA_ENCABEZADO = 1;
const HOJA = 'Comprobantes';
/** Clave de la columna, su título y su ancho. */
const COLUMNAS = [
  ['fecha', 'Fecha de emisión', 14],
  ['tipo', 'Tipo', 16],
  ['numero', 'Serie-número', 16],
  ['sucursal', 'Sucursal', 38],
  ['tipoDocumento', 'Tipo de documento', 12],
  ['documento', 'Documento', 16],
  ['adquirente', 'Adquirente', 40],
  ['moneda', 'Moneda', 8],
  ['total', 'Total', 12],
  ['estado', 'Estado', 28],
  ['codigo', 'Código SUNAT', 12],
  ['descripcion', 'Descripción SUNAT', 60],
  ['intentos', 'Intentos', 10],
  ['vencido', 'Vencido', 10],
] as const;
const TIPOS: Record<CodigoTipoComprobante, string> = { '01': 'Factura', '03': 'Boleta', '07': 'Nota de crédito', '08': 'Nota de débito' };
const SI = 'Sí';
const NO = 'No';

/** «2026-11-28» → «28/11/2026»; como texto, así Excel no lo corre a la zona del equipo. */
function fechaPeruana(fecha: string): string {
  const [anio, mes, dia] = fecha.split('-');
  return `${dia}/${mes}/${anio}`;
}

/** «A1:N1»: el filtro automático cubre todas las columnas del encabezado. */
function rangoDelEncabezado(): string {
  const ultimaColumna = String.fromCharCode('A'.charCodeAt(0) + COLUMNAS.length - 1);
  return `A${FILA_ENCABEZADO}:${ultimaColumna}${FILA_ENCABEZADO}`;
}

/**
 * Hoja «Comprobantes» del monitor en streaming con exceljs (spec 57, como la auditoría del 20b): cada fila se confirma
 * al escribirse y no queda en memoria. El libro se crea en `abrir`: su constructor ya escribe en el destino.
 */
export class EscritorMonitorXlsx implements EscritorMonitor {
  private libro: ExcelJS.stream.xlsx.WorkbookWriter | null = null;
  private hoja: ExcelJS.Worksheet | null = null;

  constructor(private readonly destino: NodeJS.WritableStream) {}

  abrir(): void {
    this.libro = new ExcelJS.stream.xlsx.WorkbookWriter({ stream: this.destino as never, useStyles: true, useSharedStrings: false });
    this.hoja = this.libro.addWorksheet(HOJA, { views: [{ state: 'frozen', ySplit: FILA_ENCABEZADO }] });
    this.hoja.columns = COLUMNAS.map(([key, header, width]) => ({ header, key, width }));
    this.hoja.autoFilter = rangoDelEncabezado();
    const encabezado = this.hoja.getRow(FILA_ENCABEZADO);
    encabezado.font = { bold: true };
    encabezado.commit();
  }

  async escribir(comprobantes: readonly ComprobanteMonitor[]): Promise<void> {
    const hoja = this.hojaAbierta();
    for (const comprobante of comprobantes) {
      hoja
        .addRow({
          fecha: fechaPeruana(comprobante.fechaEmision),
          tipo: TIPOS[comprobante.tipo],
          numero: formatearNumero(comprobante.serie, comprobante.numero),
          sucursal: comprobante.sucursalId,
          tipoDocumento: comprobante.adquirente.tipoDocumento,
          documento: comprobante.adquirente.numero,
          adquirente: comprobante.adquirente.nombre,
          moneda: comprobante.moneda,
          total: Number(comprobante.total),
          estado: comprobante.estado,
          codigo: comprobante.codigoRespuesta ?? '',
          descripcion: comprobante.descripcionRespuesta ?? '',
          intentos: comprobante.intentos,
          vencido: comprobante.vencido ? SI : NO,
        })
        .commit();
    }
  }

  async terminar(): Promise<void> {
    this.hojaAbierta().commit();
    await this.libro?.commit();
  }

  private hojaAbierta(): ExcelJS.Worksheet {
    if (!this.hoja) throw new Error('EscritorMonitorXlsx: abrir() antes de escribir');
    return this.hoja;
  }
}
