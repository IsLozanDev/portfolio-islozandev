/**
 * Piezas de dibujo que conocen su alto antes de dibujarse: el ticket suma los altos para crear su página y el A4
 * decide el salto de página sin cortar una fila. Se mide con `heightOfString` en la misma fuente con que se dibuja.
 */
export type DocumentoPdf = PDFKit.PDFDocument;
export type Alineacion = 'left' | 'center' | 'right';

export interface Bloque {
  alto: number;
  dibujar(documento: DocumentoPdf, y: number): void;
}

export interface EstiloTexto {
  fuente: string;
  tamano: number;
}

export interface Celda {
  texto: string;
  x: number;
  ancho: number;
  alineacion?: Alineacion;
  estilo?: EstiloTexto;
}

export const FUENTE_NORMAL = 'Helvetica';
export const FUENTE_NEGRITA = 'Helvetica-Bold';
const GROSOR_SEPARADOR = 0.5;

/** Cuánto se corre desde `x` algo de `anchoContenido` para quedar alineado dentro de `ancho`. */
export function desplazamientoPorAlineacion(ancho: number, anchoContenido: number, alineacion: Alineacion): number {
  const sobrante = ancho - anchoContenido;
  return { left: 0, center: sobrante / 2, right: sobrante }[alineacion];
}

function aplicarEstilo(documento: DocumentoPdf, estilo: EstiloTexto): DocumentoPdf {
  return documento.font(estilo.fuente).fontSize(estilo.tamano);
}

/** Varias celdas en la misma fila; el alto es el de la celda más alta. */
export function bloqueColumnas(documento: DocumentoPdf, celdas: readonly Celda[], estilo: EstiloTexto): Bloque {
  const estiloDe = (celda: Celda) => celda.estilo ?? estilo;
  const alturas = celdas.map((celda) => aplicarEstilo(documento, estiloDe(celda)).heightOfString(celda.texto, { width: celda.ancho, align: celda.alineacion }));
  return {
    alto: Math.max(0, ...alturas),
    dibujar(destino, y) {
      for (const celda of celdas) {
        aplicarEstilo(destino, estiloDe(celda)).text(celda.texto, celda.x, y, { width: celda.ancho, align: celda.alineacion });
      }
    },
  };
}

export function bloqueTexto(documento: DocumentoPdf, texto: string, x: number, ancho: number, estilo: EstiloTexto, alineacion: Alineacion = 'left'): Bloque {
  return bloqueColumnas(documento, [{ texto, x, ancho, alineacion }], estilo);
}

/** Medidas de la imagen que lee pdfkit; `openImage` existe en pdfkit 0.21 pero no en @types/pdfkit 0.17. */
interface ImagenAbierta {
  width: number;
  height: number;
}
type DocumentoConImagenes = DocumentoPdf & { openImage(fuente: Buffer): ImagenAbierta };

/** Una imagen escalada para caber en `maximo`, alineada en `ancho`. Null si los bytes no son una imagen que pdfkit lea. */
export function bloqueImagen(
  documento: DocumentoPdf,
  bytes: Uint8Array,
  x: number,
  ancho: number,
  maximo: { ancho: number; alto: number },
  alineacion: Alineacion,
): Bloque | null {
  const fuente = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const imagen = medirImagen(documento, fuente);
  if (!imagen) return null;
  const escala = Math.min(maximo.ancho / imagen.width, maximo.alto / imagen.height, 1);
  const anchoFinal = imagen.width * escala;
  const altoFinal = imagen.height * escala;
  const desplazamiento = desplazamientoPorAlineacion(ancho, anchoFinal, alineacion);
  return {
    alto: altoFinal,
    dibujar(destino, y) {
      destino.image(fuente, x + desplazamiento, y, { width: anchoFinal, height: altoFinal });
    },
  };
}

function medirImagen(documento: DocumentoPdf, fuente: Buffer): ImagenAbierta | null {
  try {
    const imagen = (documento as DocumentoConImagenes).openImage(fuente);
    return imagen.width > 0 && imagen.height > 0 ? imagen : null;
  } catch {
    return null;
  }
}

export function bloqueSeparador(x: number, ancho: number, alto: number): Bloque {
  return {
    alto,
    dibujar(destino, y) {
      const medio = y + alto / 2;
      destino.lineWidth(GROSOR_SEPARADOR).moveTo(x, medio).lineTo(x + ancho, medio).stroke();
    },
  };
}

export function bloqueEspacio(alto: number): Bloque {
  return { alto, dibujar: () => undefined };
}

/** Uno debajo del otro. */
export function apilar(bloques: readonly Bloque[]): Bloque {
  return {
    alto: bloques.reduce((suma, bloque) => suma + bloque.alto, 0),
    dibujar(destino, y) {
      let cursor = y;
      for (const bloque of bloques) {
        bloque.dibujar(destino, cursor);
        cursor += bloque.alto;
      }
    },
  };
}

/** Uno al lado del otro, desde la misma altura: cada bloque ya trae su x. */
export function ladoALado(bloques: readonly Bloque[]): Bloque {
  return {
    alto: Math.max(0, ...bloques.map((bloque) => bloque.alto)),
    dibujar(destino, y) {
      for (const bloque of bloques) bloque.dibujar(destino, y);
    },
  };
}

/** Un recuadro alrededor de `contenido`, con `relleno` por dentro. */
export function enRecuadro(contenido: Bloque, x: number, ancho: number, relleno: number): Bloque {
  return {
    alto: contenido.alto + relleno * 2,
    dibujar(destino, y) {
      destino.lineWidth(GROSOR_SEPARADOR).rect(x, y, ancho, contenido.alto + relleno * 2).stroke();
      contenido.dibujar(destino, y + relleno);
    },
  };
}
