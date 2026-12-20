import type { TonoEstado } from '@vitrina/shared/ui';

/** Los mismos que el CHECK de cms.pagina.estado. */
export const ESTADOS_PAGINA = ['BORRADOR', 'PUBLICADA', 'DESPUBLICADA'] as const;
export type EstadoPagina = (typeof ESTADOS_PAGINA)[number];

export const TONOS_ESTADO_PAGINA: Record<EstadoPagina, TonoEstado> = {
  PUBLICADA: 'exito',
  BORRADOR: 'neutro',
  DESPUBLICADA: 'advertencia',
};

export const ETIQUETAS_ESTADO_PAGINA: Record<EstadoPagina, string> = {
  PUBLICADA: 'Publicada',
  BORRADOR: 'Borrador',
  DESPUBLICADA: 'Despublicada',
};

/** Chip extra de una página publicada con borrador. */
export const TONO_CAMBIOS_SIN_PUBLICAR: TonoEstado = 'info';
export const ETIQUETA_CAMBIOS_SIN_PUBLICAR = 'Cambios sin publicar';
export const ETIQUETA_PORTADA = 'Portada';
