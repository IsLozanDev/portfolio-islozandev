/** Un bloque de una versión de página, en el orden en que se muestra. El contenido llega como lo guarda la API. */
export interface BloquePagina {
  id: string;
  tipo: string;
  contenido: Record<string, unknown>;
}

export const TIPOS_ESTATICOS = ['hero', 'texto', 'galeria', 'servicios', 'testimonios', 'mapa', 'llamada_accion'] as const;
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
}

export interface ContenidoTexto {
  titulo?: string;
  /** Markdown sin HTML. */
  cuerpo: string;
}

export interface ImagenGaleria extends ImagenBloque {
  leyenda?: string;
}

export interface ContenidoGaleria {
  titulo?: string;
  imagenes: ImagenGaleria[];
}

export interface ServicioBloque {
  nombre: string;
  descripcion?: string;
  precio?: string;
}

export interface ContenidoServicios {
  titulo?: string;
  items: ServicioBloque[];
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
}

export interface ContenidoMapa {
  titulo?: string;
  direccion: string;
  latitud: number;
  longitud: number;
  zoom: number;
}

export interface ContenidoLlamadaAccion {
  titulo: string;
  texto?: string;
  accion: AccionBloque;
}

/** `archivo_id` → URL firmada. Una imagen sin URL se pinta como recuadro con su `alt`. */
export type ImagenesPagina = Readonly<Record<string, string>>;
