import QRCode from 'qrcode';
import { desplazamientoPorAlineacion, type Alineacion, type Bloque } from './bloques-pdf.js';

/**
 * El QR (TR-RF-061) se dibuja con cuadrados en vez de incrustar un PNG: sale nítido en la térmica y evita codificar y
 * decodificar una imagen en cada pedido (decisión del spec 53, 2026-11-27).
 */
const NIVEL_CORRECCION_QR = 'M';
/** Zona de silencio alrededor del código, en módulos. */
export const MODULOS_DE_MARGEN_QR = 1;
const COLOR_MODULO = 'black';

export interface MatrizQr {
  tamano: number;
  esOscuro(fila: number, columna: number): boolean;
}

export function matrizQr(cadena: string): MatrizQr {
  const { modules } = QRCode.create(cadena, { errorCorrectionLevel: NIVEL_CORRECCION_QR });
  return { tamano: modules.size, esOscuro: (fila, columna) => modules.get(fila, columna) === 1 };
}

/** Cuadrado de `lado` puntos con el QR de `cadena`, alineado en `ancho`. */
export function bloqueQr(cadena: string, x: number, ancho: number, lado: number, alineacion: Alineacion): Bloque {
  const matriz = matrizQr(cadena);
  const modulo = lado / (matriz.tamano + MODULOS_DE_MARGEN_QR * 2);
  const desplazamiento = desplazamientoPorAlineacion(ancho, lado, alineacion);
  return {
    alto: lado,
    dibujar(destino, y) {
      const origenX = x + desplazamiento + modulo * MODULOS_DE_MARGEN_QR;
      const origenY = y + modulo * MODULOS_DE_MARGEN_QR;
      for (let fila = 0; fila < matriz.tamano; fila++) {
        for (let columna = 0; columna < matriz.tamano; columna++) {
          if (matriz.esOscuro(fila, columna)) destino.rect(origenX + columna * modulo, origenY + fila * modulo, modulo, modulo);
        }
      }
      destino.fillColor(COLOR_MODULO).fill();
    },
  };
}
