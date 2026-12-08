import { Decimal, ESCALA_MONTO } from '../comprobante/dinero.js';
import { esNotaDeCredito, type FilaRegistroVentas } from './fila-registro-ventas.js';
import { esAnteriorAlPeriodo, type Periodo } from './periodo.js';

/**
 * TXT de reemplazo de la propuesta RVIE de SIRE: Anexo 3 de la R.S. 112-2021/SUNAT con lo que cambió la R.S.
 * 138-2023/SUNAT (Anexo III). La sección «Estructura del TXT» del spec 119 trae la fuente y el origen de cada campo.
 * Una línea lleva los campos 1 a 33, sin los 34 a 40 (los completa SUNAT) ni los CLU (Anexo 2, nota 7).
 */

/** Quien lleva el registro: la empresa emisora (campos 1 y 2). */
export interface GeneradorRegistro {
  ruc: string;
  razonSocial: string;
}

export interface ContextoLineaRvie {
  generador: GeneradorRegistro;
  periodo: Periodo;
}

interface CampoRvie {
  numero: number;
  nombre: string;
  valor(fila: FilaRegistroVentas, contexto: ContextoLineaRvie): string;
}

/** Tabla 5 del Anexo 1: los campos van separados por el palote. */
export const SEPARADOR_RVIE = '|';
export const FIN_DE_LINEA_RVIE = '\r\n';
const VACIO = '';
/** Un palote o un salto de línea dentro de un texto rompería la línea. */
const CARACTERES_QUE_ROMPEN_LA_LINEA = /[|\r\n]/g;
const ESPACIO = ' ';

const CERO = Decimal.cero(ESCALA_MONTO).aTexto();

/** «2026-11-28» → «28/11/2026», el formato DD/MM/AAAA del Anexo 3. */
export function fechaSunat(fecha: string): string {
  const [anio, mes, dia] = fecha.split('-');
  return `${dia}/${mes}/${anio}`;
}

function texto(valor: string): string {
  return valor.replace(CARACTERES_QUE_ROMPEN_LA_LINEA, ESPACIO);
}

/**
 * Campos 15 a 18: la nota de crédito de un comprobante de un periodo anterior va como descuento (16 y 18); si no, en la
 * base y el IGV (15 y 17).
 */
function vaComoDescuento(fila: FilaRegistroVentas, periodo: Periodo): boolean {
  return esNotaDeCredito(fila) && fila.origen !== null && esAnteriorAlPeriodo(fila.origen.fechaEmision, periodo);
}

function delOrigen(fila: FilaRegistroVentas, dato: (origen: NonNullable<FilaRegistroVentas['origen']>) => string): string {
  return fila.origen === null ? VACIO : dato(fila.origen);
}

export const CAMPOS_RVIE: readonly CampoRvie[] = [
  { numero: 1, nombre: 'RUC', valor: (_fila, { generador }) => generador.ruc },
  { numero: 2, nombre: 'ID', valor: (_fila, { generador }) => texto(generador.razonSocial) },
  { numero: 3, nombre: 'Periodo', valor: (_fila, { periodo }) => periodo.sunat },
  { numero: 4, nombre: 'CAR SUNAT', valor: () => VACIO },
  { numero: 5, nombre: 'Fecha de emisión', valor: (fila) => fechaSunat(fila.fechaEmision) },
  { numero: 6, nombre: 'Fecha Vcto/Pago', valor: () => VACIO },
  { numero: 7, nombre: 'Tipo CP/Doc.', valor: (fila) => fila.tipo },
  { numero: 8, nombre: 'Serie del CDP', valor: (fila) => fila.serie },
  { numero: 9, nombre: 'Nro CP o Doc. Nro Inicial (Rango)', valor: (fila) => String(fila.numero) },
  { numero: 10, nombre: 'Nro Final (Rango)', valor: () => VACIO },
  { numero: 11, nombre: 'Tipo Doc Identidad', valor: (fila) => fila.adquirente.tipoDocumento },
  { numero: 12, nombre: 'Nro Doc Identidad', valor: (fila) => texto(fila.adquirente.numero) },
  { numero: 13, nombre: 'Apellidos Nombres/ Razón Social', valor: (fila) => texto(fila.adquirente.nombre) },
  { numero: 14, nombre: 'Valor Facturado Exportación', valor: () => CERO },
  { numero: 15, nombre: 'BI Gravada', valor: (fila, { periodo }) => (vaComoDescuento(fila, periodo) ? CERO : fila.montos.gravado.aTexto()) },
  { numero: 16, nombre: 'Dscto BI', valor: (fila, { periodo }) => (vaComoDescuento(fila, periodo) ? fila.montos.gravado.aTexto() : CERO) },
  { numero: 17, nombre: 'IGV / IPM', valor: (fila, { periodo }) => (vaComoDescuento(fila, periodo) ? CERO : fila.montos.igv.aTexto()) },
  { numero: 18, nombre: 'Dscto IGV / IPM', valor: (fila, { periodo }) => (vaComoDescuento(fila, periodo) ? fila.montos.igv.aTexto() : CERO) },
  { numero: 19, nombre: 'Mto Exonerado', valor: (fila) => fila.montos.exonerado.aTexto() },
  { numero: 20, nombre: 'Mto Inafecto', valor: (fila) => fila.montos.inafecto.aTexto() },
  { numero: 21, nombre: 'ISC', valor: () => CERO },
  { numero: 22, nombre: 'BI Grav IVAP', valor: () => CERO },
  { numero: 23, nombre: 'IVAP', valor: () => CERO },
  { numero: 24, nombre: 'ICBPER', valor: () => CERO },
  { numero: 25, nombre: 'Otros Tributos', valor: () => CERO },
  { numero: 26, nombre: 'Total CP', valor: (fila) => fila.montos.total.aTexto() },
  { numero: 27, nombre: 'Moneda', valor: (fila) => fila.moneda },
  { numero: 28, nombre: 'Tipo Cambio', valor: (fila) => fila.tipoCambio?.aTexto() ?? VACIO },
  { numero: 29, nombre: 'Fecha Emisión Doc Modificado', valor: (fila) => delOrigen(fila, (origen) => fechaSunat(origen.fechaEmision)) },
  { numero: 30, nombre: 'Tipo CP Modificado', valor: (fila) => delOrigen(fila, (origen) => origen.tipo) },
  { numero: 31, nombre: 'Serie CP Modificado', valor: (fila) => delOrigen(fila, (origen) => origen.serie) },
  { numero: 32, nombre: 'Nro CP Modificado', valor: (fila) => delOrigen(fila, (origen) => String(origen.numero)) },
  { numero: 33, nombre: 'ID Proyecto Operadores Atribución', valor: () => VACIO },
];

/** Una línea del TXT, sin el fin de línea. */
export function armarLineaRvie(fila: FilaRegistroVentas, contexto: ContextoLineaRvie): string {
  return CAMPOS_RVIE.map((campo) => campo.valor(fila, contexto)).join(SEPARADOR_RVIE);
}

/** Tabla 6 del Anexo 1: libro 140400, oportunidad 02 (reemplaza la propuesta). */
const PREFIJO_NOMBRE = 'LE';
const DIA_DEL_RVIE = '00';
const LIBRO_RVIE = '140400';
const OPORTUNIDAD_REEMPLAZO = '02';
const EMPRESA_OPERATIVA = '1';
const CON_INFORMACION = '1';
const SIN_INFORMACION = '0';
/** El modelo no guarda la moneda de la contabilidad: soles. */
const CONTABILIDAD_EN_SOLES = '1';
const GENERADO_POR_SIRE = '2';
const EXTENSION_TXT = '.txt';

/** `LE` + RUC + AAAAMM + `00` + `140400` + `02` + operaciones, contenido, moneda y `2`. */
export function nombreArchivoRvie(ruc: string, periodo: Periodo, conOperaciones: boolean): string {
  const contenido = conOperaciones ? CON_INFORMACION : SIN_INFORMACION;
  return [
    PREFIJO_NOMBRE,
    ruc,
    periodo.sunat,
    DIA_DEL_RVIE,
    LIBRO_RVIE,
    OPORTUNIDAD_REEMPLAZO,
    EMPRESA_OPERATIVA,
    contenido,
    CONTABILIDAD_EN_SOLES,
    GENERADO_POR_SIRE,
    EXTENSION_TXT,
  ].join(VACIO);
}
