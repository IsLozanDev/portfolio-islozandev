import { formatoContraste, MENSAJE_ERROR_DESCONOCIDO_CMS, MENSAJES_MARCA, mensajeErrorCms } from './mensajes-sitio';

/** Los códigos de error de las rutas de /v1/cms del spec 83. */
const CODIGOS_DEL_83 = [
  'PRODUCTO_SIN_SITIO',
  'SUBDOMINIO_INVALIDO',
  'SUBDOMINIO_NO_DISPONIBLE',
  'SITIO_YA_EXISTE',
  'DOMINIO_INVALIDO',
  'DOMINIO_EN_USO',
  'DOMINIO_PROPIO_EXISTENTE',
  'TRANSICION_DOMINIO_INVALIDA',
  'MARCA_INVALIDA',
  'CONFLICTO_VERSION',
  'SITIO_NO_ENCONTRADO',
];

describe('mensajes del sitio', () => {
  it.each(CODIGOS_DEL_83)('%s tiene su mensaje en español', (codigo) => {
    expect(mensajeErrorCms(codigo)).not.toBe(MENSAJE_ERROR_DESCONOCIDO_CMS);
  });

  it('textos fijados por el spec', () => {
    expect(mensajeErrorCms('SUBDOMINIO_NO_DISPONIBLE')).toBe('El subdominio no está disponible.');
    expect(mensajeErrorCms('CONFLICTO_VERSION')).toBe('Otro usuario modificó el sitio; recargue.');
    expect(mensajeErrorCms('OTRO')).toBe(MENSAJE_ERROR_DESCONOCIDO_CMS);
  });

  it('el contraste con un decimal y coma', () => {
    expect(formatoContraste(2.03)).toBe('2,0:1');
    expect(MENSAJES_MARCA.advertenciaContraste(2.03)).toBe(
      'Contraste 2,0:1 sobre fondo blanco. Los enlaces y títulos en este color pueden leerse mal; los botones usarán el texto más legible.',
    );
  });
});
