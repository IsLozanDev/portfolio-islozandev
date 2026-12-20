import { esTipoEstatico, type TipoEstatico } from '@vitrina/plataforma/cms-render';
import type { TipoBloque } from './pagina';

/** Zoom de calle, el más usado para un local. */
const ZOOM_INICIAL_MAPA = 16;

export interface EntradaCatalogoBloque {
  nombre: string;
  icono: string;
  descripcion: string;
  /** Con lo que abre el formulario al agregar: los obligatorios vacíos dejan «Aceptar» deshabilitado. */
  contenidoInicial: () => Record<string, unknown>;
}

/** Nombres del canvas «84b · Páginas»: «Encabezado destacado» y no «Portada», que es la página de inicio del sitio. */
export const CATALOGO_BLOQUES: Readonly<Record<TipoEstatico, EntradaCatalogoBloque>> = {
  hero: {
    nombre: 'Encabezado destacado',
    icono: 'web_asset',
    descripcion: 'Título grande, imagen y un botón.',
    contenidoInicial: () => ({ titulo: '' }),
  },
  texto: {
    nombre: 'Texto',
    icono: 'notes',
    descripcion: 'Párrafos con negrita, listas y enlaces.',
    contenidoInicial: () => ({ cuerpo: '' }),
  },
  galeria: {
    nombre: 'Galería',
    icono: 'photo_library',
    descripcion: 'Hasta 24 imágenes en rejilla.',
    contenidoInicial: () => ({ imagenes: [] }),
  },
  servicios: {
    nombre: 'Servicios',
    icono: 'view_list',
    descripcion: 'Lista de lo que ofrece, con precio.',
    contenidoInicial: () => ({ items: [{ nombre: '' }] }),
  },
  testimonios: {
    nombre: 'Testimonios',
    icono: 'format_quote',
    descripcion: 'Lo que dicen sus clientes.',
    contenidoInicial: () => ({ items: [{ autor: '', cita: '' }] }),
  },
  mapa: {
    nombre: 'Mapa',
    icono: 'map',
    descripcion: 'Dirección y ubicación del local.',
    contenidoInicial: () => ({ direccion: '', latitud: null, longitud: null, zoom: ZOOM_INICIAL_MAPA }),
  },
  llamada_accion: {
    nombre: 'Llamada a la acción',
    icono: 'ads_click',
    descripcion: 'Una frase y un botón que invita a actuar.',
    contenidoInicial: () => ({ titulo: '', accion: { texto: '', enlace: '' } }),
  },
};

/** Para los tipos del producto, que traen su propio nombre. */
export const ICONO_BLOQUE_DINAMICO = 'extension';

/** Cómo se muestra un bloque en la lista y en el selector. */
export interface PresentacionBloque {
  nombre: string;
  icono: string;
  dinamico: boolean;
}

/** Código → nombre de los tipos del producto, para `presentacionDe` y la vista previa. */
export function nombresDeTipos(tipos: readonly TipoBloque[]): Readonly<Record<string, string>> {
  return Object.fromEntries(tipos.map((tipo) => [tipo.codigo, tipo.nombre]));
}

/** Un tipo que no es estático ni está en `nombresDinamicos` se muestra con su código. */
export function presentacionDe(tipo: string, nombresDinamicos: Readonly<Record<string, string>>): PresentacionBloque {
  if (esTipoEstatico(tipo)) return { nombre: CATALOGO_BLOQUES[tipo].nombre, icono: CATALOGO_BLOQUES[tipo].icono, dinamico: false };
  return { nombre: nombresDinamicos[tipo] ?? tipo, icono: ICONO_BLOQUE_DINAMICO, dinamico: true };
}
