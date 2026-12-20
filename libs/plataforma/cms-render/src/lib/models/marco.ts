/** Un enlace de la navegación como lo resuelve la API: `href` es `ruta` o `ruta#ancla`. */
export interface EnlaceSitio {
  etiqueta: string;
  ruta: string;
  href: string;
  ancla: string | null;
  /** Falso si la página no está publicada o su versión publicada no tiene el ancla: no se muestra. */
  publicada: boolean;
}

export interface EnlaceLegalSitio {
  href: string;
  publicada: boolean;
}

export interface ContactoSitio {
  direccion?: string;
  telefono?: string;
  /** Nueve dígitos, sin espacios. */
  whatsapp?: string;
  correo?: string;
}

export interface FilaHorario {
  dias: string;
  horas: string;
}

export const REDES_SITIO = ['facebook', 'instagram', 'tiktok'] as const;
export type RedSitio = (typeof REDES_SITIO)[number];

export const ENLACES_LEGALES = ['libro_reclamaciones', 'privacidad', 'terminos'] as const;
export type EnlaceLegal = (typeof ENLACES_LEGALES)[number];

/** La cabecera y el pie del sitio (84d), tal como los devuelve la API: un sitio sin configurar no tiene `nombre`. */
export interface MarcoResuelto {
  nombre?: string;
  frase?: string;
  contacto?: ContactoSitio;
  horario?: FilaHorario[];
  redes?: Partial<Record<RedSitio, string>>;
  navegacion: EnlaceSitio[];
  legales: Partial<Record<EnlaceLegal, EnlaceLegalSitio>>;
  razon_social?: string;
}

export const MARCO_RENDER_VACIO: MarcoResuelto = { navegacion: [], legales: {} };
