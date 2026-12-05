import { DetectorTipoFileType } from '../src/infrastructure/tipo/detector-tipo.file-type.js';
import { MIME_DOCX } from './support/categorias.js';
import { docx, ejecutable, jpeg, pdf, png, texto, webp, zip } from './support/contenidos.js';

const MARCA_DE_ORDEN_UTF8 = [0xef, 0xbb, 0xbf];
const UTF8_INVALIDO = Uint8Array.from([0x48, 0x6f, 0xc3, 0x28]);
const BINARIO_SIN_FIRMA = Uint8Array.from([0x13, 0x00, 0x37, 0x00, 0x42, 0x99, 0x00, 0x01]);

describe('DetectorTipoFileType', () => {
  const detector = new DetectorTipoFileType();

  it.each([
    ['PDF', pdf(), 'application/pdf'],
    ['DOCX', docx(), MIME_DOCX],
    ['JPEG', jpeg(), 'image/jpeg'],
    ['PNG', png(), 'image/png'],
    ['WebP', webp(), 'image/webp'],
    ['ZIP', zip(), 'application/zip'],
  ])('reconoce %s por sus bytes', async (_formato, contenido, mimeEsperado) => {
    expect(await detector.detectar(contenido)).toBe(mimeEsperado);
  });

  it('un .exe renombrado a .pdf sigue siendo un ejecutable (TR-CA-200)', async () => {
    const mimeReal = await detector.detectar(ejecutable());

    expect(mimeReal).toBe('application/x-msdownload');
    expect(mimeReal).not.toBe('application/pdf');
  });

  it.each([
    ['con declaración', texto('<?xml version="1.0" encoding="UTF-8"?>\n<Invoice><ID>F001-1</ID></Invoice>')],
    ['sin declaración', texto('<Invoice><ID>F001-1</ID></Invoice>')],
    ['con espacios antes del marcado', texto('  \n<Invoice/>')],
    ['con marca de orden de bytes', Uint8Array.from([...MARCA_DE_ORDEN_UTF8, ...texto('<?xml version="1.0"?><Invoice/>')])],
  ])('trata como XML el texto que empieza con marcado, %s', async (_caso, contenido) => {
    expect(await detector.detectar(contenido)).toBe('application/xml');
  });

  it('reconoce un ICO por sus bytes', async () => {
    const cabeceraIco = [0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x10, 0x10, 0x00, 0x00, 0x01, 0x00, 0x20, 0x00, 0x68, 0x04, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00];
    expect(await detector.detectar(Uint8Array.from([...cabeceraIco, ...new Array(1_200).fill(0)]))).toBe('image/x-icon');
  });

  it.each([
    ['solo', texto('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>')],
    ['con declaración, comentario y DOCTYPE', texto('<?xml version="1.0"?>\n<!-- logo -->\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "x">\n<svg>\n</svg>')],
    ['con marca de orden de bytes', Uint8Array.from([...MARCA_DE_ORDEN_UTF8, ...texto('<svg/>')])],
  ])('reconoce un SVG por su raíz <svg>, %s (spec 83)', async (_caso, contenido) => {
    expect(await detector.detectar(contenido)).toBe('image/svg+xml');
  });

  it('un XML cuya raíz no es <svg> sigue siendo XML aunque lleve un <svg> adentro', async () => {
    expect(await detector.detectar(texto('<Invoice><svg/></Invoice>'))).toBe('application/xml');
    expect(await detector.detectar(texto('<svgx/>'))).toBe('application/xml');
  });

  it('trata como texto plano el UTF-8 que no empieza con marcado', async () => {
    expect(await detector.detectar(texto('Adjunto la captura del error.\nGracias, Ñandú.'))).toBe('text/plain');
    expect(await detector.detectar(Uint8Array.from([...MARCA_DE_ORDEN_UTF8, ...texto('hola')]))).toBe('text/plain');
  });

  it.each([
    ['un binario sin firma conocida', BINARIO_SIN_FIRMA],
    ['bytes que no son UTF-8 válido', UTF8_INVALIDO],
    ['un contenido vacío', new Uint8Array()],
  ])('no reconoce %s', async (_caso, contenido) => {
    expect(await detector.detectar(contenido)).toBeNull();
  });
});
