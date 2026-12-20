/** País en el que se buscan las direcciones, del parámetro `plat.cms.geocodificacion_pais` (ISO 3166-1 alfa-2, minúsculas). */
export interface PaisGeocodificacion {
  actual(): Promise<string>;
}

export const PARAMETRO_PAIS_GEOCODIFICACION = 'plat.cms.geocodificacion_pais';
