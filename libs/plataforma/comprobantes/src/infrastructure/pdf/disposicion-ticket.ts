import type { RepresentacionImpresa } from '../../domain/representacion/representacion-impresa.js';
import {
  apilar,
  bloqueColumnas,
  bloqueEspacio,
  bloqueImagen,
  bloqueSeparador,
  bloqueTexto,
  FUENTE_NEGRITA,
  FUENTE_NORMAL,
  type Bloque,
  type DocumentoPdf,
} from './bloques-pdf.js';
import { bloqueQr } from './qr-vectorial.js';
import { lineaDeHash, lineasDeAdquirente, lineasDeContacto, lineasDeNota, lineasDeOperacion, milimetros } from './textos-impresos.js';

/** Papel de 80 mm con 72 mm útiles. */
export const ANCHO_TICKET = milimetros(80);
export const MARGEN_LATERAL_TICKET = milimetros(4);
export const MARGEN_VERTICAL_TICKET = milimetros(4);
const ANCHO_UTIL = ANCHO_TICKET - MARGEN_LATERAL_TICKET * 2;
const X = MARGEN_LATERAL_TICKET;
const LOGO_MAXIMO = { ancho: milimetros(30), alto: milimetros(20) };
const LADO_QR = milimetros(30);
const ANCHO_IMPORTE = milimetros(18);
const ANCHO_DESCRIPCION = ANCHO_UTIL - ANCHO_IMPORTE;
const ESPACIO = milimetros(1.5);
const ALTO_SEPARADOR = milimetros(3);

const NOMBRE = { fuente: FUENTE_NEGRITA, tamano: 11 };
const TITULO = { fuente: FUENTE_NEGRITA, tamano: 9 };
const NEGRITA = { fuente: FUENTE_NEGRITA, tamano: 7.5 };
const NORMAL = { fuente: FUENTE_NORMAL, tamano: 7.5 };
const PEQUENA = { fuente: FUENTE_NORMAL, tamano: 6.5 };

function centrado(documento: DocumentoPdf, texto: string, estilo = NORMAL): Bloque {
  return bloqueTexto(documento, texto, X, ANCHO_UTIL, estilo, 'center');
}

function izquierda(documento: DocumentoPdf, texto: string, estilo = NORMAL): Bloque {
  return bloqueTexto(documento, texto, X, ANCHO_UTIL, estilo);
}

function separador(): Bloque {
  return bloqueSeparador(X, ANCHO_UTIL, ALTO_SEPARADOR);
}

function logoONombre(documento: DocumentoPdf, representacion: RepresentacionImpresa): Bloque {
  const { logo, nombreEnLugarDelLogo } = representacion.emisor;
  const imagen = logo === null ? null : bloqueImagen(documento, logo, X, ANCHO_UTIL, LOGO_MAXIMO, 'center');
  return imagen ?? centrado(documento, nombreEnLugarDelLogo, NOMBRE);
}

function emisor(documento: DocumentoPdf, representacion: RepresentacionImpresa): Bloque {
  const { razonSocial, ruc } = representacion.emisor;
  return apilar([
    logoONombre(documento, representacion),
    bloqueEspacio(ESPACIO),
    centrado(documento, razonSocial, NEGRITA),
    centrado(documento, `RUC ${ruc}`, NEGRITA),
    ...lineasDeContacto(representacion.emisor).map((linea) => centrado(documento, linea)),
  ]);
}

function lineas(documento: DocumentoPdf, representacion: RepresentacionImpresa): Bloque[] {
  return representacion.lineas.map((linea) =>
    bloqueColumnas(
      documento,
      [
        { texto: `${linea.descripcion}\n${linea.cantidad} ${linea.unidad} x ${linea.precioUnitario}`, x: X, ancho: ANCHO_DESCRIPCION },
        { texto: linea.importe, x: X + ANCHO_DESCRIPCION, ancho: ANCHO_IMPORTE, alineacion: 'right' },
      ],
      NORMAL,
    ),
  );
}

function filaDerecha(documento: DocumentoPdf, etiqueta: string, valor: string, estilo = NORMAL): Bloque {
  return bloqueColumnas(
    documento,
    [
      { texto: etiqueta, x: X, ancho: ANCHO_DESCRIPCION },
      { texto: valor, x: X + ANCHO_DESCRIPCION, ancho: ANCHO_IMPORTE, alineacion: 'right' },
    ],
    estilo,
  );
}

function cuotas(documento: DocumentoPdf, representacion: RepresentacionImpresa): Bloque[] {
  if (representacion.cuotas.length === 0) return [];
  return [
    separador(),
    izquierda(documento, 'Cuotas', NEGRITA),
    ...representacion.cuotas.map((cuota) => filaDerecha(documento, `${cuota.numero} · vence ${cuota.fechaVencimiento}`, cuota.monto)),
  ];
}

function pie(documento: DocumentoPdf, representacion: RepresentacionImpresa): Bloque[] {
  const hash = lineaDeHash(representacion.hash);
  return [
    separador(),
    ...representacion.leyendas.map((leyenda) => centrado(documento, leyenda, PEQUENA)),
    ...(hash === null ? [] : [centrado(documento, hash, PEQUENA)]),
    bloqueEspacio(ESPACIO),
    bloqueQr(representacion.cadenaQr, X, ANCHO_UTIL, LADO_QR, 'center'),
  ];
}

/** Una columna: emisor, comprobante, adquirente, líneas, totales, cuotas, leyendas, hash y QR. */
export function contenidoTicket(documento: DocumentoPdf, representacion: RepresentacionImpresa): Bloque {
  const ultimaFila = representacion.totales.length - 1;
  return apilar([
    emisor(documento, representacion),
    separador(),
    centrado(documento, representacion.titulo, TITULO),
    centrado(documento, representacion.serieNumero, TITULO),
    separador(),
    ...lineasDeOperacion(representacion).map((linea) => izquierda(documento, linea)),
    ...lineasDeAdquirente(representacion.adquirente).map((linea) => izquierda(documento, linea)),
    ...lineasDeNota(representacion.nota).map((linea) => izquierda(documento, linea)),
    separador(),
    ...lineas(documento, representacion),
    separador(),
    ...representacion.totales.map((fila, indice) => filaDerecha(documento, fila.etiqueta, fila.importe, indice === ultimaFila ? NEGRITA : NORMAL)),
    ...cuotas(documento, representacion),
    ...pie(documento, representacion),
  ]);
}
