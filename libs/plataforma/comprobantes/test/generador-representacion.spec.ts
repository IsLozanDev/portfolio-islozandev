import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import { armarRepresentacion, type EmpresaImpresa } from '../src/domain/representacion/armar-representacion.js';
import type { RepresentacionImpresa } from '../src/domain/representacion/representacion-impresa.js';
import { GeneradorRepresentacionPdfkit, pngDelQr } from '../src/infrastructure/pdf/generador-representacion.pdfkit.js';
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

function decodificarQr(png: Buffer): string | null {
  const imagen = PNG.sync.read(png);
  return jsQR(Uint8ClampedArray.from(imagen.data), imagen.width, imagen.height)?.data ?? null;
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

    expect(decodificarQr(await pngDelQr(representacion.cadenaQr))).toBe(representacion.cadenaQr);
  });

  it('dibuja un logo png, y con bytes que no son imagen usa el nombre sin fallar', async () => {
    const logo = await pngDelQr('logo de prueba');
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
    console.log(duraciones);

    expect(Math.min(...duraciones)).toBeLessThan(LIMITE_TICKET_MS);
  });
});
