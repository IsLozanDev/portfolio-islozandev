import { formatoTelefono } from '@vitrina/plataforma/org';
import { TIPO_DOCUMENTO_SIN_DOCUMENTO, type Adquirente } from '../comprobante/adquirente.js';
import type { Comprobante, ComprobanteProps } from '../comprobante/comprobante.js';
import { Decimal, ESCALA_MONTO, redondear2 } from '../comprobante/dinero.js';
import { TEXTO_LEYENDA } from '../comprobante/leyendas.js';
import type { LineaCalculada } from '../comprobante/linea-comprobante.js';
import type { Cuota } from '../comprobante/reglas-factura.js';
import {
  CODIGO_SUNAT_POR_TIPO,
  DIGITOS_NUMERO_COMPROBANTE,
  esNota,
  formatearNumero,
  type FormaPago,
  type Moneda,
  type TipoComprobante,
} from '../comprobante/tipo-comprobante.js';
import type { Totales } from '../comprobante/totales.js';
import { montoEnLetras } from '../monto-en-letras.js';
import type { ReferenciaNota } from '../nota/referencia-nota.js';
import { DESCRIPCION_TIPO_NOTA } from '../nota/tipo-nota.js';
import { cadenaQr } from './cadena-qr.js';
import { exigirImprimible } from './huella-representacion.js';
import type {
  AdquirenteImpreso,
  CuotaImpresa,
  EmisorImpreso,
  FilaTotal,
  LineaImpresa,
  NotaImpresa,
  RepresentacionImpresa,
} from './representacion-impresa.js';

/** Lo que se imprime de la empresa (spec 17d): `EmpresaEmisora` lo cumple. Teléfono en E.164. */
export interface EmpresaImpresa {
  ruc: string;
  razonSocial: string;
  nombreComercial: string | null;
  domicilioFiscal: string | null;
  telefono: string | null;
  correo: string | null;
  sitioWeb: string | null;
}

export interface EmisorRepresentado {
  leyendaPie: string | null;
}

/** También es el tipo que nombra el correo de entrega (spec 59). */
export const TITULO_POR_TIPO: Readonly<Record<TipoComprobante, string>> = {
  FACTURA: 'FACTURA ELECTRÓNICA',
  BOLETA: 'BOLETA DE VENTA ELECTRÓNICA',
  NOTA_CREDITO: 'NOTA DE CRÉDITO ELECTRÓNICA',
  NOTA_DEBITO: 'NOTA DE DÉBITO ELECTRÓNICA',
};
const NOMBRE_DOCUMENTO_POR_TIPO: Readonly<Record<TipoComprobante, string>> = {
  FACTURA: 'factura',
  BOLETA: 'boleta de venta',
  NOTA_CREDITO: 'nota de crédito',
  NOTA_DEBITO: 'nota de débito',
};
const NOMBRE_MONEDA: Readonly<Record<Moneda, string>> = { PEN: 'SOLES', USD: 'DÓLARES AMERICANOS' };
const SIMBOLO_MONEDA: Readonly<Record<Moneda, string>> = { PEN: 'S/', USD: 'US$' };
const NOMBRE_FORMA_PAGO: Readonly<Record<FormaPago, string>> = { CONTADO: 'Contado', CREDITO: 'Crédito' };
const ESTADO_CON_MARCA_DE_AGUA = 'ANULADO';
const PREFIJO_MONTO_EN_LETRAS = 'SON: ';
const LEYENDA_CONSULTA = 'Consulte su comprobante en www.sunat.gob.pe';
const DIGITOS_NUMERO_CUOTA = 3;
const PORCENTAJE = Decimal.desdeTexto('100', ESCALA_MONTO, 'porcentaje');
const CEROS_DECIMALES_FINALES = /\.?0+$/;
const FECHA_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** «2.5000» → «2.5»; «18.00» → «18». */
function sinCerosFinales(texto: string): string {
  return texto.includes('.') ? texto.replace(CEROS_DECIMALES_FINALES, '') : texto;
}

/** `AAAA-MM-DD` → «DD/MM/AAAA». */
export function fechaImpresa(fechaIso: string): string {
  const partes = FECHA_ISO.exec(fechaIso);
  if (!partes) return fechaIso;
  const [, anio, mes, dia] = partes;
  return `${dia}/${mes}/${anio}`;
}

function importe(valor: Decimal): string {
  return redondear2(valor).aTexto();
}

function emisorImpreso(empresa: EmpresaImpresa, logo: Uint8Array | null): EmisorImpreso {
  return {
    ruc: empresa.ruc,
    razonSocial: empresa.razonSocial,
    nombreComercial: empresa.nombreComercial,
    domicilioFiscal: empresa.domicilioFiscal,
    telefono: empresa.telefono === null ? null : formatoTelefono(empresa.telefono),
    correo: empresa.correo,
    sitioWeb: empresa.sitioWeb,
    logo,
    nombreEnLugarDelLogo: empresa.nombreComercial ?? empresa.razonSocial,
  };
}

function adquirenteImpreso(adquirente: Adquirente): AdquirenteImpreso {
  const sinDocumento = adquirente.tipoDocumento === TIPO_DOCUMENTO_SIN_DOCUMENTO;
  return { nombre: adquirente.nombre, documento: sinDocumento ? null : `${adquirente.tipoDocumento} ${adquirente.numero}` };
}

/** «01 - Anulación de la operación»; solo el código si el tipo no está entre los soportados. */
function tipoNotaImpreso(tipo: TipoComprobante, referencia: ReferenciaNota): string {
  const descripcion = esNota(tipo) ? DESCRIPCION_TIPO_NOTA[tipo][referencia.tipoNota] : undefined;
  return descripcion === undefined ? referencia.tipoNota : `${referencia.tipoNota} - ${descripcion}`;
}

function notaImpresa(tipo: TipoComprobante, referencia: ReferenciaNota | null): NotaImpresa | null {
  if (referencia === null) return null;
  return {
    documentoQueModifica: formatearNumero(referencia.serieOrigen, referencia.numeroOrigen),
    tipoNota: tipoNotaImpreso(tipo, referencia),
    motivo: referencia.motivo,
  };
}

function lineaImpresa(linea: LineaCalculada): LineaImpresa {
  return {
    cantidad: sinCerosFinales(linea.cantidad.aTexto()),
    unidad: linea.unidad,
    codigo: linea.codigo,
    descripcion: linea.descripcion,
    precioUnitario: importe(linea.precioUnitario),
    importe: importe(linea.valorVenta.sumar(linea.igv)),
  };
}

function filasTotales(totales: Totales, tasaIgv: Decimal, moneda: Moneda): FilaTotal[] {
  const simbolo = SIMBOLO_MONEDA[moneda];
  const fila = (etiqueta: string, valor: Decimal): FilaTotal => ({ etiqueta, importe: `${simbolo} ${importe(valor)}` });
  const porcentajeIgv = sinCerosFinales(tasaIgv.multiplicar(PORCENTAJE, ESCALA_MONTO).aTexto());
  const operaciones: FilaTotal[] = [];
  if (!totales.gravado.esCero()) operaciones.push(fila('OP. GRAVADA', totales.gravado));
  if (!totales.exonerado.esCero()) operaciones.push(fila('OP. EXONERADA', totales.exonerado));
  if (!totales.inafecto.esCero()) operaciones.push(fila('OP. INAFECTA', totales.inafecto));
  return [...operaciones, fila(`IGV ${porcentajeIgv}%`, totales.igv), fila('IMPORTE TOTAL', totales.total)];
}

function cuotaImpresa(cuota: Cuota, moneda: Moneda): CuotaImpresa {
  return {
    numero: `Cuota ${String(cuota.numero).padStart(DIGITOS_NUMERO_CUOTA, '0')}`,
    monto: `${SIMBOLO_MONEDA[moneda]} ${importe(cuota.monto)}`,
    fechaVencimiento: fechaImpresa(cuota.fechaVencimiento),
  };
}

/** Cat. 52 (la 1000 y las del comprobante) y las leyendas de la representación impresa, con la del pie del emisor al final. */
function leyendasImpresas({ tipo, totales, moneda, leyendas }: Readonly<ComprobanteProps>, leyendaPie: string | null): string[] {
  const todas = [
    `${PREFIJO_MONTO_EN_LETRAS}${montoEnLetras(totales.total, moneda)}`,
    ...leyendas.map((codigo) => TEXTO_LEYENDA[codigo]),
    `Representación impresa de la ${NOMBRE_DOCUMENTO_POR_TIPO[tipo]} electrónica`,
    LEYENDA_CONSULTA,
  ];
  return leyendaPie ? [...todas, leyendaPie] : todas;
}

/**
 * TR-RF-061: el comprobante tal como se imprime. `tipoDocumentoSunat` es el código del cat. 06 del adquirente;
 * `logo`, los bytes ya leídos de ARC o null. ComprobanteRechazadoError si es RECHAZADO.
 */
export function armarRepresentacion(
  comprobante: Comprobante,
  empresa: EmpresaImpresa,
  emisor: EmisorRepresentado,
  tipoDocumentoSunat: string | null,
  logo: Uint8Array | null,
): RepresentacionImpresa {
  const datos = comprobante.datos;
  exigirImprimible(datos.estado);
  const hash = datos.respuesta?.hash ?? null;
  return {
    emisor: emisorImpreso(empresa, logo),
    titulo: TITULO_POR_TIPO[datos.tipo],
    serieNumero: comprobante.numeroFormateado,
    fechaEmision: fechaImpresa(datos.fechaEmision),
    moneda: NOMBRE_MONEDA[datos.moneda],
    formaPago: NOMBRE_FORMA_PAGO[datos.formaPago],
    adquirente: adquirenteImpreso(datos.adquirente),
    nota: notaImpresa(datos.tipo, datos.referencia),
    lineas: datos.lineas.map(lineaImpresa),
    totales: filasTotales(datos.totales, datos.tasaIgv, datos.moneda),
    cuotas: datos.cuotas.map((cuota) => cuotaImpresa(cuota, datos.moneda)),
    leyendas: leyendasImpresas(datos, emisor.leyendaPie),
    hash,
    cadenaQr: cadenaQr({
      ruc: empresa.ruc,
      tipo: CODIGO_SUNAT_POR_TIPO[datos.tipo],
      serie: datos.serie,
      numero: String(datos.numero).padStart(DIGITOS_NUMERO_COMPROBANTE, '0'),
      igv: importe(datos.totales.igv),
      total: importe(datos.totales.total),
      fechaEmision: datos.fechaEmision,
      tipoDocumentoAdquirente: datos.adquirente.tipoDocumento,
      tipoDocumentoSunatAdquirente: tipoDocumentoSunat,
      numeroDocumentoAdquirente: datos.adquirente.numero,
      hash,
    }),
    marcaAgua: datos.estado === ESTADO_CON_MARCA_DE_AGUA ? ESTADO_CON_MARCA_DE_AGUA : null,
  };
}
