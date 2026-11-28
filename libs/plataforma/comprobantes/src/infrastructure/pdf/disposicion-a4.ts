import type { RepresentacionImpresa } from '../../domain/representacion/representacion-impresa.js';
import {
  apilar,
  bloqueColumnas,
  bloqueEspacio,
  bloqueImagen,
  bloqueTexto,
  enRecuadro,
  FUENTE_NEGRITA,
  FUENTE_NORMAL,
  ladoALado,
  type Bloque,
  type Celda,
  type DocumentoPdf,
} from './bloques-pdf.js';
import { bloqueQr } from './qr-vectorial.js';
import { lineaDeHash, lineasDeAdquirente, lineasDeContacto, lineasDeNota, lineasDeOperacion } from './textos-impresos.js';

/** A4 vertical en puntos. */
export const ANCHO_A4 = 595.28;
export const ALTO_A4 = 841.89;
export const MARGEN_A4 = 40;
const ANCHO_UTIL = ANCHO_A4 - MARGEN_A4 * 2;
const X = MARGEN_A4;
const ANCHO_RECUADRO = 190;
const X_RECUADRO = X + ANCHO_UTIL - ANCHO_RECUADRO;
const SEPARACION_COLUMNAS = 20;
const ANCHO_EMISOR = ANCHO_UTIL - ANCHO_RECUADRO - SEPARACION_COLUMNAS;
const RELLENO_RECUADRO = 10;
const LOGO_MAXIMO = { ancho: 180, alto: 70 };
const LADO_QR = 90;
const ANCHO_TOTALES = 210;
const X_TOTALES = X + ANCHO_UTIL - ANCHO_TOTALES;
const ANCHO_IMPORTE_TOTAL = 90;
const ANCHO_LEYENDAS = ANCHO_UTIL - LADO_QR - SEPARACION_COLUMNAS;
const ESPACIO = 12;
const ESPACIO_FILA = 4;

const NOMBRE = { fuente: FUENTE_NEGRITA, tamano: 16 };
const RECUADRO = { fuente: FUENTE_NEGRITA, tamano: 12 };
const NEGRITA = { fuente: FUENTE_NEGRITA, tamano: 9 };
const NORMAL = { fuente: FUENTE_NORMAL, tamano: 9 };
const PEQUENA = { fuente: FUENTE_NORMAL, tamano: 8 };

const ANCHO_CANTIDAD = 45;
const ANCHO_UNIDAD = 40;
const ANCHO_CODIGO = 60;
const ANCHO_PRECIO = 80;
const ANCHO_IMPORTE = 80;
const ANCHO_DESCRIPCION = ANCHO_UTIL - ANCHO_CANTIDAD - ANCHO_UNIDAD - ANCHO_CODIGO - ANCHO_PRECIO - ANCHO_IMPORTE;
const COLUMNAS_LINEAS = [
  { titulo: 'Cant.', ancho: ANCHO_CANTIDAD, alineacion: 'right' },
  { titulo: 'Unid.', ancho: ANCHO_UNIDAD, alineacion: 'center' },
  { titulo: 'Código', ancho: ANCHO_CODIGO, alineacion: 'left' },
  { titulo: 'Descripción', ancho: ANCHO_DESCRIPCION, alineacion: 'left' },
  { titulo: 'P. Unit.', ancho: ANCHO_PRECIO, alineacion: 'right' },
  { titulo: 'Importe', ancho: ANCHO_IMPORTE, alineacion: 'right' },
] as const;
const RELLENO_CELDA = 4;

function celdasDeFila(textos: readonly string[]): Celda[] {
  let x = X;
  return COLUMNAS_LINEAS.map((columna, indice) => {
    const celda: Celda = { texto: textos[indice], x: x + RELLENO_CELDA, ancho: columna.ancho - RELLENO_CELDA * 2, alineacion: columna.alineacion };
    x += columna.ancho;
    return celda;
  });
}

function texto(documento: DocumentoPdf, contenido: string, x: number, ancho: number, estilo = NORMAL): Bloque {
  return bloqueTexto(documento, contenido, x, ancho, estilo);
}

function logoONombre(documento: DocumentoPdf, representacion: RepresentacionImpresa): Bloque {
  const { logo, nombreEnLugarDelLogo } = representacion.emisor;
  const imagen = logo === null ? null : bloqueImagen(documento, logo, X, ANCHO_EMISOR, LOGO_MAXIMO, 'left');
  return imagen ?? texto(documento, nombreEnLugarDelLogo, X, ANCHO_EMISOR, NOMBRE);
}

/** Logo con domicilio y contacto a la izquierda; recuadro del RUC, título y serie-número a la derecha. */
function encabezado(documento: DocumentoPdf, representacion: RepresentacionImpresa): Bloque {
  const { emisor } = representacion;
  const datosEmisor = apilar([
    logoONombre(documento, representacion),
    bloqueEspacio(ESPACIO_FILA),
    texto(documento, emisor.razonSocial, X, ANCHO_EMISOR, NEGRITA),
    ...lineasDeContacto(emisor).map((linea) => texto(documento, linea, X, ANCHO_EMISOR, PEQUENA)),
  ]);
  const anchoInterior = ANCHO_RECUADRO - RELLENO_RECUADRO * 2;
  const xInterior = X_RECUADRO + RELLENO_RECUADRO;
  const centrado = (contenido: string) => bloqueTexto(documento, contenido, xInterior, anchoInterior, RECUADRO, 'center');
  const recuadro = enRecuadro(
    apilar([centrado(`R.U.C. ${emisor.ruc}`), bloqueEspacio(ESPACIO_FILA), centrado(representacion.titulo), bloqueEspacio(ESPACIO_FILA), centrado(representacion.serieNumero)]),
    X_RECUADRO,
    ANCHO_RECUADRO,
    RELLENO_RECUADRO,
  );
  return ladoALado([datosEmisor, recuadro]);
}

function adquirenteYOperacion(documento: DocumentoPdf, representacion: RepresentacionImpresa): Bloque {
  const mitad = ANCHO_UTIL / 2;
  const [nombre, ...documentoAdquirente] = lineasDeAdquirente(representacion.adquirente);
  const adquirente = apilar([
    texto(documento, `Señor(es): ${nombre}`, X, mitad, NEGRITA),
    ...documentoAdquirente.map((linea) => texto(documento, linea, X, mitad)),
  ]);
  const operacion = apilar(lineasDeOperacion(representacion).map((linea) => texto(documento, linea, X + mitad, mitad)));
  return ladoALado([adquirente, operacion]);
}

/** Spec 54: debajo del adquirente, el documento que modifica la nota, su tipo y su motivo. */
function referenciaDeNota(documento: DocumentoPdf, representacion: RepresentacionImpresa): Bloque[] {
  const lineas = lineasDeNota(representacion.nota);
  if (lineas.length === 0) return [];
  return [bloqueEspacio(ESPACIO), ...lineas.map((linea) => texto(documento, linea, X, ANCHO_UTIL))];
}

function cabeceraDeLineas(documento: DocumentoPdf): Bloque {
  const fila = bloqueColumnas(documento, celdasDeFila(COLUMNAS_LINEAS.map((columna) => columna.titulo)), NEGRITA);
  return {
    alto: fila.alto + ESPACIO_FILA * 2,
    dibujar(destino, y) {
      destino.rect(X, y, ANCHO_UTIL, fila.alto + ESPACIO_FILA * 2).stroke();
      fila.dibujar(destino, y + ESPACIO_FILA);
    },
  };
}

function filaDeLinea(documento: DocumentoPdf, textos: readonly string[]): Bloque {
  return apilar([bloqueEspacio(ESPACIO_FILA), bloqueColumnas(documento, celdasDeFila(textos), NORMAL)]);
}

function filaDeTotal(documento: DocumentoPdf, etiqueta: string, importe: string, estilo = NORMAL): Bloque {
  return bloqueColumnas(
    documento,
    [
      { texto: etiqueta, x: X_TOTALES, ancho: ANCHO_TOTALES - ANCHO_IMPORTE_TOTAL },
      { texto: importe, x: X_TOTALES + ANCHO_TOTALES - ANCHO_IMPORTE_TOTAL, ancho: ANCHO_IMPORTE_TOTAL, alineacion: 'right' },
    ],
    estilo,
  );
}

function totales(documento: DocumentoPdf, representacion: RepresentacionImpresa): Bloque[] {
  const ultimaFila = representacion.totales.length - 1;
  return representacion.totales.map((fila, indice) => filaDeTotal(documento, fila.etiqueta, fila.importe, indice === ultimaFila ? NEGRITA : NORMAL));
}

function cuotas(documento: DocumentoPdf, representacion: RepresentacionImpresa): Bloque[] {
  if (representacion.cuotas.length === 0) return [];
  return [
    bloqueEspacio(ESPACIO),
    texto(documento, 'Cuotas', X, ANCHO_UTIL, NEGRITA),
    ...representacion.cuotas.map((cuota) => texto(documento, `${cuota.numero} · vence ${cuota.fechaVencimiento} · ${cuota.monto}`, X, ANCHO_UTIL)),
  ];
}

/** Leyendas y hash a la izquierda; QR a la derecha. */
function pie(documento: DocumentoPdf, representacion: RepresentacionImpresa): Bloque {
  const hash = lineaDeHash(representacion.hash);
  const textos = [...representacion.leyendas, ...(hash === null ? [] : [hash])];
  const leyendas = apilar(textos.map((leyenda) => texto(documento, leyenda, X, ANCHO_LEYENDAS, PEQUENA)));
  const codigoQr = bloqueQr(representacion.cadenaQr, X + ANCHO_LEYENDAS, ANCHO_UTIL - ANCHO_LEYENDAS, LADO_QR, 'right');
  return ladoALado([leyendas, codigoQr]);
}

/** Bloques en orden; el generador los reparte en páginas sin cortar ninguno. */
export function contenidoA4(documento: DocumentoPdf, representacion: RepresentacionImpresa): Bloque[] {
  return [
    encabezado(documento, representacion),
    bloqueEspacio(ESPACIO),
    adquirenteYOperacion(documento, representacion),
    ...referenciaDeNota(documento, representacion),
    bloqueEspacio(ESPACIO),
    cabeceraDeLineas(documento),
    ...representacion.lineas.map((linea) =>
      filaDeLinea(documento, [linea.cantidad, linea.unidad, linea.codigo ?? '', linea.descripcion, linea.precioUnitario, linea.importe]),
    ),
    bloqueEspacio(ESPACIO),
    ...totales(documento, representacion),
    ...cuotas(documento, representacion),
    bloqueEspacio(ESPACIO),
    pie(documento, representacion),
  ];
}
