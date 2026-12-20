import type { BloquePagina } from '@vitrina/plataforma/cms-render';
import {
  aPaginaDetalle,
  aPaginaResumen,
  type DetallePaginaRespuesta,
  type PaginaDetalle,
  type PaginaResumen,
  type ResumenPaginaRespuesta,
  type SitioDePaginasRespuesta,
  type TipoBloque,
} from '../lib/models/pagina';
import { SITIO_ID } from './sitio-de-prueba';

export const PAGINA_ID = '0193f3a0-0000-7000-8000-000000000801';
export const BLOQUE_ID = '0193f3a0-0000-7000-8000-000000000901';
export const IMAGEN_ID = '0193f3a0-0000-7000-8000-000000000a01';
export const URL_IMAGEN = 'https://archivos.test/fachada.webp';
export const ACTUALIZADO_EN = '2026-12-18T15:00:00.000Z';
export const PUBLICADA_EN = '2026-12-10T15:00:00.000Z';

export const bloqueTextoDePrueba = (cambios: Partial<BloquePagina> = {}): BloquePagina => ({
  id: BLOQUE_ID,
  tipo: 'texto',
  contenido: { titulo: 'Nuestra historia', cuerpo: 'Tres **generaciones**' },
  ...cambios,
});

export function respuestaResumenPagina(cambios: Partial<ResumenPaginaRespuesta> = {}): ResumenPaginaRespuesta {
  return {
    id: PAGINA_ID,
    slug: 'especialistas',
    titulo: 'Nuestros especialistas',
    estado: 'BORRADOR',
    es_portada: false,
    version_publicada: null,
    publicada_en: null,
    tiene_borrador: true,
    actualizado_en: ACTUALIZADO_EN,
    version: 1,
    ...cambios,
  };
}

export function respuestaDetallePagina(cambios: Partial<DetallePaginaRespuesta> = {}): DetallePaginaRespuesta {
  return {
    ...respuestaResumenPagina(),
    borrador: { numero: 1, titulo: 'Nuestros especialistas', bloques: [bloqueTextoDePrueba()] },
    publicada: null,
    imagenes: [],
    urls_expiran_en: null,
    ...cambios,
  };
}

export const paginaResumenDePrueba = (cambios: Partial<ResumenPaginaRespuesta> = {}): PaginaResumen =>
  aPaginaResumen(respuestaResumenPagina(cambios));

export const paginaDetalleDePrueba = (cambios: Partial<DetallePaginaRespuesta> = {}): PaginaDetalle =>
  aPaginaDetalle(respuestaDetallePagina(cambios));

/** Publicada sin borrador, como queda después de publicar. */
export const publicadaDePrueba = (cambios: Partial<ResumenPaginaRespuesta> = {}): PaginaResumen =>
  paginaResumenDePrueba({ estado: 'PUBLICADA', version_publicada: 1, publicada_en: PUBLICADA_EN, tiene_borrador: false, ...cambios });

export function respuestaSitioDePaginas(cambios: Partial<SitioDePaginasRespuesta> = {}): SitioDePaginasRespuesta {
  return {
    id: SITIO_ID,
    producto_codigo: 'SAZ',
    producto_nombre: 'SazónPOS',
    host: 'donlucho.sazonpos.pe',
    marca: { color_primario: '#a63a12', color_secundario: '#2b2118', tipografia: 'Poppins', logo_url: null, urls_expiran_en: null },
    marco: { navegacion: [], legales: {} },
    ...cambios,
  };
}

/** El tipo dinámico de ejemplo del 84. */
export const TIPO_SUCURSALES: TipoBloque = {
  codigo: 'plat.sucursales',
  nombre: 'Sucursales',
  dinamico: true,
  esquema: {
    type: 'object',
    properties: {
      titulo: { type: 'string', maxLength: 120, title: 'Título' },
      mostrar_telefono: { type: 'boolean', title: 'Mostrar teléfono' },
      mostrar_mapa: { type: 'boolean', title: 'Mostrar mapa' },
    },
    required: ['mostrar_telefono', 'mostrar_mapa'],
  },
};
