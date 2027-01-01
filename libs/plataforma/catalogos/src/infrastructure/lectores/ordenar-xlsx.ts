import JSZip from 'jszip';
import { ArchivoInvalidoError } from '../../domain/importacion/errores.js';

const RELACIONES = 'xl/_rels/workbook.xml.rels';
const LIBRO = 'xl/workbook.xml';
const TEXTOS = 'xl/sharedStrings.xml';
const PARTES_PREVIAS = [RELACIONES, LIBRO, TEXTOS];
const SIN_TEXTOS = '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"/>';

/**
 * Pone las relaciones, el libro y los textos antes que las hojas. Si una hoja llega antes, exceljs 4.4.0
 * la guarda en un archivo temporal y a veces termina sin leer el resto del ZIP: las celdas salen como
 * `{"sharedString":0}`. Las partes se copian comprimidas, para no expandir un archivo bomba.
 */
export async function ordenarXlsx(archivo: Buffer): Promise<Buffer> {
  const original = await JSZip.loadAsync(archivo);
  if (!original.files[RELACIONES] || !original.files[LIBRO]) throw new ArchivoInvalidoError('El archivo XLSX no es válido');
  if (!original.files[TEXTOS]) original.file(TEXTOS, SIN_TEXTOS);

  const ordenado = new JSZip();
  const demasPartes = Object.keys(original.files).filter((nombre) => !PARTES_PREVIAS.includes(nombre));
  for (const nombre of [...PARTES_PREVIAS, ...demasPartes]) ordenado.files[nombre] = original.files[nombre];
  return ordenado.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
