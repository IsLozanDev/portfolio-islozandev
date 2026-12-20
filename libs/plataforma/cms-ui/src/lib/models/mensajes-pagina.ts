export const CODIGOS_ERROR_PAGINA = {
  slugEnUso: 'SLUG_EN_USO',
  bloqueInvalido: 'BLOQUE_INVALIDO',
  paginaDemasiadoGrande: 'PAGINA_DEMASIADO_GRANDE',
  paginaNoEncontrada: 'PAGINA_NO_ENCONTRADA',
} as const;

/** Código de la API → texto en español, para las rutas de páginas de /v1/cms (spec 84). */
export const MENSAJES_ERROR_PAGINA: Readonly<Record<string, string>> = {
  SLUG_INVALIDO: 'Use minúsculas y dígitos separados por un guion, sin guion al inicio ni al final.',
  [CODIGOS_ERROR_PAGINA.slugEnUso]: 'El slug ya está en uso en este sitio',
  SLUG_FIJO: 'El slug no cambia después de publicar.',
  [CODIGOS_ERROR_PAGINA.bloqueInvalido]: 'Revise el bloque marcado.',
  [CODIGOS_ERROR_PAGINA.paginaDemasiadoGrande]: 'La página es demasiado grande.',
  PAGINA_SIN_BLOQUES: 'Agregue al menos un bloque antes de publicar.',
  LIMITE_PAGINAS: 'El sitio ya tiene el máximo de 200 páginas.',
  PAGINA_ES_PORTADA: 'Es la portada del sitio: marque otra página como portada antes.',
  PAGINA_NO_PUBLICADA: 'La página no está publicada. Se recargaron los datos.',
  PAGINA_YA_PUBLICADA: 'La página ya se publicó: despublíquela en vez de eliminarla.',
  SIN_BORRADOR: 'La página no tiene borrador. Se recargaron los datos.',
  [CODIGOS_ERROR_PAGINA.paginaNoEncontrada]: 'La página ya no existe.',
};

/** El conflicto de versión de una página: el mismo código que el del sitio, con otro texto. */
export const MENSAJE_CONFLICTO_PAGINA = 'Otro usuario modificó la página; recargue';
