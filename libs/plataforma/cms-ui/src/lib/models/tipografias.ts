/** Copia de `TIPOGRAFIAS_SITIO` del dominio de cms: si cambia, cambia en los dos lados en el mismo spec (spec 83b). */
export const TIPOGRAFIAS_SITIO = ['Roboto', 'Inter', 'Lato', 'Montserrat', 'Poppins', 'Merriweather'] as const;
export type TipografiaSitio = (typeof TIPOGRAFIAS_SITIO)[number];
