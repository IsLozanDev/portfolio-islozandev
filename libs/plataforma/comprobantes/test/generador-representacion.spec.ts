import jsqr from 'jsqr';
import { armarRepresentacion, type EmpresaImpresa } from '../src/domain/representacion/armar-representacion.js';
import type { RepresentacionImpresa } from '../src/domain/representacion/representacion-impresa.js';
import { GeneradorRepresentacionPdfkit } from '../src/infrastructure/pdf/generador-representacion.pdfkit.js';
import { matrizQr, MODULOS_DE_MARGEN_QR, type MatrizQr } from '../src/infrastructure/pdf/qr-vectorial.js';
import { comprobante, linea } from './support/comprobante-de-prueba.js';

const EMPRESA: EmpresaImpresa = {
  ruc: '20601234561',
  razonSocial: 'RESTAURANTE EL SAZÓN SAC',
  nombreComercial: 'EL SAZÓN',
  domicilioFiscal: 'AV. LARCO 123, MIRAFLORES, LIMA',
  telefono: '+51987654321',
  correo: 'ventas@elsazon.pe',
  sitioWeb: 'https://elsazon.pe',
};
const ANCHO_TICKET_PUNTOS = 226.77;
const LIMITE_TICKET_MS = 200;
const CABECERA_PDF = '%PDF-';
/** PNG de 1 × 1 píxel. */
const LOGO_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const PIXELES_POR_MODULO = 4;
const CANALES_RGBA = 4;
const NEGRO = 0;
const BLANCO = 255;
const generador = new GeneradorRepresentacionPdfkit();

function boletaDe(cantidadLineas: number, logo: Uint8Array | null = null): RepresentacionImpresa {
  const lineas = Array.from({ length: cantidadLineas }, (_, indice) => ({ ...linea('2', '1.5'), descripcion: `Ají de gallina con arroz y papa sancochada ${indice + 1}` }));
  return armarRepresentacion(comprobante({ tipo: 'BOLETA', serie: 'B002', adquirente: null, lineas }, 125), EMPRESA, { leyendaPie: 'Gracias por su preferencia' }, '0', logo);
}

function texto(pdf: Uint8Array): string {
  return Buffer.from(pdf).toString('latin1');
}

/** [ancho, alto] de cada página, del /MediaBox del diccionario de la página (no va comprimido). */
function paginas(pdf: Uint8Array): [number, number][] {
  return [...texto(pdf).matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map(([, ancho, alto]) => [Number(ancho), Number(alto)]);
}

/** La matriz que se dibuja, pasada a píxeles RGBA con su zona de silencio, para leerla como lo haría un celular. */
function decodificarQr(matriz: MatrizQr): string | null {
  const modulos = matriz.tamano + MODULOS_DE_MARGEN_QR * 2;
  const lado = modulos * PIXELES_POR_MODULO;
  const pixeles = new Uint8ClampedArray(lado * lado * CANALES_RGBA);
  for (let y = 0; y < lado; y++) {
    for (let x = 0; x < lado; x++) {
      const fila = Math.floor(y / PIXELES_POR_MODULO) - MODULOS_DE_MARGEN_QR;
      const columna = Math.floor(x / PIXELES_POR_MODULO) - MODULOS_DE_MARGEN_QR;
      const dentro = fila >= 0 && columna >= 0 && fila < matriz.tamano && columna < matriz.tamano;
      const valor = dentro && matriz.esOscuro(fila, columna) ? NEGRO : BLANCO;
      pixeles.set([valor, valor, valor, BLANCO], (y * lado + x) * CANALES_RGBA);
    }
  }
  return jsqr.default(pixeles, lado, lado)?.data ?? null;
}

describe('GeneradorRepresentacionPdfkit', () => {
  it('genera un PDF A4 vertical y un ticket de 80 mm (226,77 pt) de una sola página', async () => {
    const a4 = await generador.generar(boletaDe(3), 'A4');
    const ticket = await generador.generar(boletaDe(3), 'TICKET80');

    expect(texto(a4).startsWith(CABECERA_PDF)).toBe(true);
    expect(texto(ticket).startsWith(CABECERA_PDF)).toBe(true);
    expect(paginas(a4)).toEqual([[595.28, 841.89]]);
    expect(paginas(ticket)).toHaveLength(1);
    expect(paginas(ticket)[0][0]).toBeCloseTo(ANCHO_TICKET_PUNTOS, 2);
  });

  it('el alto del ticket crece con el contenido y sigue en una sola página con 1 y con 50 líneas', async () => {
    const [[, altoUna]] = paginas(await generador.generar(boletaDe(1), 'TICKET80'));
    const conCincuenta = paginas(await generador.generar(boletaDe(50), 'TICKET80'));

    expect(conCincuenta).toHaveLength(1);
    expect(conCincuenta[0][1]).toBeGreaterThan(altoUna * 3);
  });

  it('el A4 con muchas líneas sigue en otra página', async () => {
    expect(paginas(await generador.generar(boletaDe(60), 'A4')).length).toBeGreaterThan(1);
  });

  it('el QR decodificado devuelve la cadena de TR-RF-061', async () => {
    const representacion = boletaDe(1);

    expect(decodificarQr(matrizQr(representacion.cadenaQr))).toBe(representacion.cadenaQr);
  });

  it('dibuja un logo png, y con bytes que no son imagen usa el nombre sin fallar', async () => {
    const logo = Uint8Array.from(LOGO_PNG);
    const ilegible = Uint8Array.from([1, 2, 3, 4]);

    for (const formato of ['A4', 'TICKET80'] as const) {
      expect(texto(await generador.generar(boletaDe(2, logo), formato)).startsWith(CABECERA_PDF)).toBe(true);
      expect(texto(await generador.generar(boletaDe(2, ilegible), formato)).startsWith(CABECERA_PDF)).toBe(true);
    }
  });

  it('con marca de agua ANULADO genera los dos formatos', async () => {
    const anulada = { ...boletaDe(2), marcaAgua: 'ANULADO' as const };

    expect(paginas(await generador.generar(anulada, 'A4'))).toHaveLength(1);
    expect(paginas(await generador.generar(anulada, 'TICKET80'))).toHaveLength(1);
  });

  it(`un ticket de 20 líneas se genera en menos de ${LIMITE_TICKET_MS} ms (base de TR-RNF-001)`, async () => {
    const representacion = boletaDe(20);
    await generador.generar(representacion, 'TICKET80');

    const duraciones: number[] = [];
    for (let intento = 0; intento < 5; intento++) {
      const inicio = performance.now();
      await generador.generar(representacion, 'TICKET80');
      duraciones.push(performance.now() - inicio);
    }

    expect(Math.min(...duraciones)).toBeLessThan(LIMITE_TICKET_MS);
  });
});
