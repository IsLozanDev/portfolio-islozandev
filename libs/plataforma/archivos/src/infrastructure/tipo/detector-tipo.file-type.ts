import { fileTypeFromBuffer } from 'file-type';
import type { DetectorTipo } from '../../application/ports/detector-tipo.js';

const MIME_XML = 'application/xml';
const MIME_SVG = 'image/svg+xml';
const MIME_TEXTO = 'text/plain';
const BYTE_NUL = 0;
const MARCA_DE_ORDEN = '﻿';
const INICIO_DE_MARCADO = '<';
/** Raíz `<svg>`, tras la declaración XML, comentarios y DOCTYPE opcionales. */
const RAIZ_SVG = /^(?:<\?xml[^>]*>\s*)?(?:(?:<!--[\s\S]*?-->|<!DOCTYPE[^>]*>)\s*)*<svg[\s>/]/i;

/**
 * `file-type` reconoce los formatos binarios por sus bytes mágicos (PDF, DOCX, JPEG, PNG, WebP, ICO, ZIP,
 * ejecutables) y no los de texto. Lo que no reconoce y es UTF-8 válido sin bytes NUL se trata como SVG si su
 * raíz es `<svg>` (logo y favicon del CMS, spec 83), como XML si empieza con otro marcado, y si no como texto plano.
 */
export class DetectorTipoFileType implements DetectorTipo {
  async detectar(contenido: Uint8Array): Promise<string | null> {
    const binario = await fileTypeFromBuffer(contenido);
    // file-type reconoce como XML lo que empieza con `<?xml`: un SVG con declaración también.
    if (binario && binario.mime !== MIME_XML) return binario.mime;
    const texto = decodificarTexto(contenido);
    if (texto === null) return binario?.mime ?? null;
    const recortado = texto.trimStart();
    if (RAIZ_SVG.test(recortado)) return MIME_SVG;
    return recortado.startsWith(INICIO_DE_MARCADO) ? MIME_XML : MIME_TEXTO;
  }
}

/** `null` si está vacío, trae bytes NUL o no es UTF-8 válido. Devuelve el texto sin la marca de orden. */
function decodificarTexto(contenido: Uint8Array): string | null {
  if (contenido.length === 0 || contenido.includes(BYTE_NUL)) return null;
  try {
    const texto = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(contenido);
    return texto.startsWith(MARCA_DE_ORDEN) ? texto.slice(MARCA_DE_ORDEN.length) : texto;
  } catch {
    return null;
  }
}
