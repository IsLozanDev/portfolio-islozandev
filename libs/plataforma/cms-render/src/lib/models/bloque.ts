import type { Animacion } from './animacion';
import type { FondoBloque } from './fondo';

/** Un bloque de una versión de página, en el orden en que se muestra. El contenido llega como lo guarda la API. */
export interface BloquePagina {
  id: string;
  tipo: string;
  contenido: Record<string, unknown>;
  /** Sección a la que puede bajar la navegación del sitio (84d): es el `id` del bloque. */
  ancla?: string;
  /** Sin él, el del tipo (84e). */
  fondo?: FondoBloque;
}

export const TIPOS_ESTATICOS = ['hero', 'texto', 'galeria', 'servicios', 'testimonios', 'mapa', 'llamada_accion', 'secuencia', 'cinta'] as const;
export type TipoEstatico = (typeof TIPOS_ESTATICOS)[number];

export function esTipoEstatico(tipo: string): tipo is TipoEstatico {
  return (TIPOS_ESTATICOS as readonly string[]).includes(tipo);
}

/** Imagen de ARC; la URL firmada llega aparte, en el mapa de imágenes. */
export interface ImagenBloque {
  archivo_id: string;
  alt: string;
}

export interface AccionBloque {
  texto: string;
  /** Ruta del sitio (`/…`), `https://`, `mailto:` o `tel:`. */
  enlace: string;
}

export interface ContenidoHero {
  titulo: string;
  subtitulo?: string;
  imagen?: ImagenBloque;
  accion?: AccionBloque;
  animacion?: Animacion;
}

export interface ContenidoTexto {
  titulo?: string;
  /** Markdown sin HTML. */
  cuerpo: string;
  animacion?: Animacion;
}

export interface ImagenGaleria extends ImagenBloque {
  leyenda?: string;
}

/** `lateral` (84c): la sección queda fija y las imágenes avanzan de lado. Ausente equivale a `rejilla`. */
export type DisposicionGaleria = 'rejilla' | 'lateral';
export const DISPOSICION_LATERAL: DisposicionGaleria = 'lateral';

export interface ContenidoGaleria {
  titulo?: string;
  imagenes: ImagenGaleria[];
  disposicion?: DisposicionGaleria;
  animacion?: Animacion;
}

export interface ServicioBloque {
  nombre: string;
  descripcion?: string;
  precio?: string;
}

export interface ContenidoServicios {
  titulo?: string;
  items: ServicioBloque[];
  animacion?: Animacion;
}

export interface TestimonioBloque {
  autor: string;
  cargo?: string;
  cita: string;
  foto?: ImagenBloque;
}

export interface ContenidoTestimonios {
  titulo?: string;
  items: TestimonioBloque[];
  animacion?: Animacion;
}

export interface ContenidoMapa {
  titulo?: string;
  direccion: string;
  latitud: number;
  longitud: number;
  zoom: number;
  animacion?: Animacion;
}

export interface ContenidoLlamadaAccion {
  titulo: string;
  texto?: string;
  accion: AccionBloque;
  animacion?: Animacion;
}

/** Franja de frases que avanza con el desplazamiento (84c). */
export interface ContenidoCinta {
  frases: string[];
}

export interface CapaSecuencia {
  /** Fondo transparente, mismo tamaño y encuadre que la base. */
  imagen: ImagenBloque;
  titulo: string;
  texto?: string;
}

/** Sección fija que deja caer una capa por tramo de desplazamiento sobre la imagen base (84c). */
export interface ContenidoSecuencia {
  antetitulo?: string;
  titulo: string;
  base: ImagenBloque;
  capas: CapaSecuencia[];
}

/** `archivo_id` → URL firmada. Una imagen sin URL se pinta como recuadro con su `alt`. */
export type ImagenesPagina = Readonly<Record<string, string>>;
